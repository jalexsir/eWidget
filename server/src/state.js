"use strict";
// Стан міст і його публікація: specs/007-finish-alerts-release/data-model.md, CityState.
const fs = require("node:fs");
const path = require("node:path");
const { CITIES } = require("./config");

const LEVELS = ["none", "yellow", "red"];
// Дзеркало після перезапуску може почати лік знімків спочатку.
const INDEX_RESET = 60_000;
// Стільки часу знімок дзеркала не може скасувати стан із події.
const HOLD = 60_000;
// Після довшої перерви в роботі стан регіонів невідомий до першої звірки.
const KNOWN_FOR = 120_000;

const keyOf = ({ level, since }) => `${level}:${since}`;

const rank = (level) => LEVELS.indexOf(level);

/** Стан міста за станом регіонів: найвищий рівень; відбій — лише коли відомі всі регіони. */
function combine(saved, regions, ids, at) {
  const known = ids.map((id) => regions[id]).filter((region) => region?.level);
  let level = known.reduce((top, region) => (rank(region.level) > rank(top) ? region.level : top), "none");
  const uncertain = known.length < ids.length && rank(level) < rank(saved?.level ?? "yellow");
  if (uncertain) {
    if (!saved) return { state: null, uncertain };
    level = saved.level;
  }
  const same = saved?.level === level;
  const started = Math.min(...known.filter((region) => region.level === level).map(({ since }) => since));
  let since;
  if (uncertain) since = saved.since;
  // Відбій — коли скінчилася остання тривога, але не раніше за її початок.
  else if (level === "none") since = same ? saved.since : Math.max(saved?.since ?? 0, ...known.map((region) => region.since));
  // Той самий рівень, оголошений після попередньої перевірки, — нова тривога: відбій між ними пропущено.
  else since = same && !(started > Math.max(saved.checkedAt, saved.since)) ? saved.since : started;
  const changed = !saved || saved.level !== level || saved.since !== since;
  // Телефон відкидає стан, підтверджений не пізніше за відомий йому.
  const checkedAt = saved ? Math.max(at, saved.checkedAt + (changed ? 1 : 0)) : at;
  const state = { ...saved, level, since, checkedAt, published: saved?.published ?? null, regions };
  // Перший відомий стан без тривоги нікому не цікавий.
  if (!saved && level === "none") state.published = keyOf(state);
  return { state, uncertain };
}

/** Звірка: новий стан або null, якщо знімок старіший за відомий. corrected — де вона скасувала стан із події. */
function applySnapshot(saved, reading, ids) {
  const { index, checkedAt } = reading;
  const previousAt = saved?.snapshotAt ?? (saved?.regions ? null : saved?.checkedAt) ?? null;
  if (previousAt !== null) {
    if (checkedAt < previousAt) return null;
    if (index !== null && saved.snapshotIndex != null && index < saved.snapshotIndex && checkedAt - previousAt < INDEX_RESET) return null;
  }
  const corrected = [];
  const regions = {};
  for (const id of ids) {
    const old = saved?.regions?.[id];
    const { level, announcedAt } = reading.regions[id];
    const same = old?.level === level;
    const fromEvent = Boolean(old?.level) && old.heldFrom !== null;
    const held = fromEvent && checkedAt < old.heldFrom + HOLD;
    const later = level !== "none" && announcedAt !== null && old?.eventAt != null && announcedAt > old.eventAt;
    if (held && (same || !later)) {
      regions[id] = old;
      continue;
    }
    if (fromEvent && !same && !later) corrected.push({ region: id, from: old.level, to: level });
    // Дзеркало може назвати трохи інший час тієї самої тривоги.
    const confirms = fromEvent && announcedAt !== null && announcedAt < old.heldFrom + HOLD;
    const renewed = same && !confirms && level !== "none" && announcedAt !== null && announcedAt > Math.max(saved.checkedAt, old.since);
    regions[id] = { level, since: same && !renewed ? old.since : announcedAt ?? checkedAt, eventAt: old?.eventAt ?? null, heldFrom: null };
  }
  const { state } = combine(saved, regions, ids, checkedAt);
  return { state: { ...state, snapshotIndex: index ?? saved?.snapshotIndex ?? null, snapshotAt: checkedAt }, corrected };
}

/** Подія: новий стан або null, якщо вона вже нічого не додає чи стану міста ще не визначити. */
function applyEvent(saved, { region, level, at }, now, ids) {
  const old = saved?.regions?.[region];
  if (old?.eventAt != null && at <= old.eventAt) return null;
  // Знімок, зроблений через хвилину після події, точніший за неї.
  if (saved?.snapshotAt != null && saved.snapshotAt - at >= HOLD) return null;
  const since = old?.level === level ? old.since : Math.min(at, now);
  const { state, uncertain } = combine(saved, { ...saved?.regions, [region]: { level, since, eventAt: at, heldFrom: now } }, ids, now);
  return state && { state: { snapshotIndex: null, snapshotAt: null, ...state }, uncertain };
}

const isPending = (state) => Boolean(state) && state.published !== keyOf(state);

function isValid(state) {
  return state && LEVELS.includes(state.level) && Number.isFinite(state.since) && Number.isFinite(state.checkedAt)
    && (state.snapshotIndex === null || Number.isFinite(state.snapshotIndex)) && (state.published === null || typeof state.published === "string");
}

/** Регіони зі збереженого файлу; пошкоджені або давні — невідомі. */
function restoreRegions({ regions, checkedAt }, now) {
  if (!regions || typeof regions !== "object") return undefined;
  const time = (value) => (Number.isFinite(value) ? value : null);
  return Object.fromEntries(Object.entries(regions).filter(([, region]) => region && typeof region === "object").map(([id, region]) => {
    const known = now - checkedAt <= KNOWN_FOR && LEVELS.includes(region.level) && Number.isFinite(region.since);
    return [id, { level: known ? region.level : null, since: known ? region.since : null, eventAt: time(region.eventAt), heldFrom: time(region.heldFrom) }];
  }));
}

/** Зберігає лише зміни рівня й публікації; пошкоджений файл дорівнює відсутньому. */
function createStore({ file, log, now = Date.now }) {
  const cities = {};
  try {
    const saved = JSON.parse(fs.readFileSync(file, "utf8"));
    for (const [city, state] of Object.entries(saved.cities ?? {})) if (isValid(state)) cities[city] = { ...state, regions: restoreRegions(state, now()) };
  } catch (error) {
    if (error.code !== "ENOENT") log("файл стану не прочитано");
  }

  function save() {
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(`${file}.tmp`, JSON.stringify({ version: 1, cities }), { mode: 0o600 });
      fs.renameSync(`${file}.tmp`, file);
    } catch (error) {
      log(`файл стану не записано: ${error.code}`);
    }
  }

  return {
    get: (city) => cities[city] ?? null,
    /** Звірка; changed — змінився рівень або почалася нова тривога. */
    accept(city, reading) {
      const saved = cities[city] ?? null;
      const result = applySnapshot(saved, reading, CITIES[city].eventRegions);
      if (!result) return { changed: false, corrected: [] };
      const changed = !saved || keyOf(saved) !== keyOf(result.state);
      cities[city] = result.state;
      if (changed) save();
      return { changed, corrected: result.corrected };
    },
    /** Довірена подія; uncertain — потрібна негайна звірка. */
    apply(city, event) {
      const saved = cities[city] ?? null;
      const result = applyEvent(saved, event, now(), CITIES[city].eventRegions);
      if (!result) return { changed: false, uncertain: true };
      cities[city] = result.state;
      save();
      return { changed: !saved || keyOf(saved) !== keyOf(result.state), uncertain: result.uncertain };
    },
    published(city, key) {
      cities[city] = { ...cities[city], published: key };
      save();
    },
    save,
  };
}

module.exports = { applyEvent, applySnapshot, createStore, isPending, keyOf };
