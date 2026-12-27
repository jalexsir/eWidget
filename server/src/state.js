"use strict";
// Стан міст і його публікація: specs/005-android-app/data-model.md, CityState.
const fs = require("node:fs");
const path = require("node:path");

const LEVELS = ["none", "yellow", "red"];
// Дзеркало після перезапуску може почати лік знімків спочатку.
const INDEX_RESET = 60_000;

const keyOf = ({ level, since }) => `${level}:${since}`;

/** Новий стан міста або null, якщо відповідь старіша за відому. */
function nextState(saved, reading) {
  const { level, announcedAt, index, checkedAt } = reading;
  if (saved) {
    if (checkedAt < saved.checkedAt) return null;
    if (index !== null && saved.snapshotIndex !== null && index < saved.snapshotIndex && checkedAt - saved.checkedAt < INDEX_RESET) return null;
  }
  const same = saved?.level === level;
  let since;
  if (level === "none") since = same ? saved.since : checkedAt;
  // Той самий рівень, оголошений після попередньої перевірки, — нова тривога: відбій між ними пропущено.
  else if (same && !(announcedAt > Math.max(saved.checkedAt, saved.since))) since = saved.since;
  else since = announcedAt ?? checkedAt;
  const state = { level, since, snapshotIndex: index ?? saved?.snapshotIndex ?? null, checkedAt, published: saved?.published ?? null };
  // Перший відомий стан без тривоги нікому не цікавий.
  if (!saved && level === "none") state.published = keyOf(state);
  return state;
}

const isPending = (state) => Boolean(state) && state.published !== keyOf(state);

function isValid(state) {
  return state && LEVELS.includes(state.level) && Number.isFinite(state.since) && Number.isFinite(state.checkedAt)
    && (state.snapshotIndex === null || Number.isFinite(state.snapshotIndex)) && (state.published === null || typeof state.published === "string");
}

/** Зберігає лише зміни рівня й публікації; пошкоджений файл дорівнює відсутньому. */
function createStore({ file, log }) {
  const cities = {};
  try {
    const saved = JSON.parse(fs.readFileSync(file, "utf8"));
    for (const [city, state] of Object.entries(saved.cities ?? {})) if (isValid(state)) cities[city] = state;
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
    /** true, якщо змінився рівень або почалася нова тривога. */
    accept(city, reading) {
      const saved = cities[city] ?? null;
      const state = nextState(saved, reading);
      if (!state) return false;
      const changed = !saved || keyOf(saved) !== keyOf(state);
      cities[city] = state;
      if (changed) save();
      return changed;
    },
    published(city, key) {
      cities[city] = { ...cities[city], published: key };
      save();
    },
    save,
  };
}

module.exports = { createStore, isPending, keyOf, nextState };
