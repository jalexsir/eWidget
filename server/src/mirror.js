"use strict";
// Джерела стану: дзеркало siren.pp.ua, а коли воно мовчить — офіційний API.
const { CITIES, OFFICIAL_URL } = require("./config");

// О рівній годині дзеркало відповідає по 3–12 с; довше за паузу між перевірками (10 с) не чекаємо.
const TIMEOUT = 8000;
const MAX_AGE = 120;
const MINUTE = 60_000;
const FALLBACK_AFTER = 60_000;
// Ключ дозволяє один запит на хвилину, тому запит спільний для всіх міст; 5 с — запас на затримки мережі.
const OFFICIAL_PAUSE = 65_000;
// Друге місто бере той самий знімок на своїй черговій перевірці, але не пізніше.
const OFFICIAL_FRESH = 30_000;

/**
 * Рівень визначається так само, як в eWidget.js: лише AIR; без відомого рівня — ракетна.
 * regions — для списку всіх активних тривог: тривога громади, її району чи області.
 */
function parseAlert({ status, age = 0, body, regions = null }) {
  if (status !== 200) throw new Error(`код ${status}`);
  if (!(age <= MAX_AGE)) throw new Error("застарілі дані");
  let json;
  try {
    json = JSON.parse(body);
  } catch {
    throw new Error("не JSON");
  }
  if (!Array.isArray(json)) throw new Error("невідомий формат");
  const list = (value) => (Array.isArray(value) ? value.filter((item) => item && typeof item === "object") : []);
  // Крим є у списку завжди, тож порожній список — збій, а не відбій.
  if (regions && !list(json).length) throw new Error("порожній список");
  const wanted = list(json).filter(({ regionId }) => !regions || regions.includes(String(regionId)));
  const levels = wanted.flatMap((region) => list(region.activeAlerts)).filter(({ type }) => type === "AIR").flatMap((alert) => {
    const known = list(alert.activeAlertLevels);
    return known.length
      ? known.map(({ alertLevel, createdAt }) => ({ level: String(alertLevel).toLowerCase() === "yellow" ? "yellow" : "red", at: momentOf(createdAt) }))
      : [{ level: "red", at: momentOf(alert.lastUpdate) }];
  });
  if (!levels.length) return { level: "none", announcedAt: null };
  const level = levels.some((item) => item.level === "red") ? "red" : "yellow";
  const times = levels.filter((item) => item.level === level && item.at !== null).map(({ at }) => at);
  return { level, announcedAt: times.length ? Math.min(...times) : null };
}

function momentOf(text) {
  if (typeof text !== "string") return null;
  const ms = Date.parse(/(Z|[+-]\d{2}:?\d{2})$/.test(text) ? text : `${text}Z`);
  return Number.isFinite(ms) ? ms : null;
}

const numberFrom = (headers, name) => {
  const value = headers.get(name);
  return value !== null && value.trim() !== "" && Number.isFinite(Number(value)) ? Number(value) : null;
};

function createMirror({ config, fetch, now }) {
  let pausedUntil = 0;
  // Планові перевірки мають власну частку, тож події не можуть її забрати.
  const plannedPerMinute = Math.min(12, config.mirrorBudget);
  const limits = { planned: plannedPerMinute, event: config.mirrorBudget - plannedPerMinute };
  const used = { planned: [], event: [] };
  const lastSuccess = {};
  let official = { at: -Infinity, reply: null, seen: new Set() };
  const startedAt = now();

  function take(kind) {
    used[kind] = used[kind].filter((at) => now() - at < MINUTE);
    if (used[kind].length >= limits[kind]) return false;
    used[kind].push(now());
    return true;
  }

  async function request(url, headers) {
    const reply = await fetch(url, { headers: { Accept: "application/json", ...headers }, redirect: "error", signal: AbortSignal.timeout(TIMEOUT) });
    const body = await reply.text();
    if (reply.status === 429) {
      const seconds = Number(reply.headers.get("retry-after")) || Number(/(\d+)\s*second/i.exec(body)?.[1]) || 0;
      return { limited: Math.max(MINUTE, Math.min(seconds, 900) * 1000) };
    }
    const age = numberFrom(reply.headers, "x-snapshot-age") ?? 0;
    return { status: reply.status, age, body, index: numberFrom(reply.headers, "x-snapshot-index"), checkedAt: now() - age * 1000 };
  }

  async function fromMirror(city) {
    const reading = await request(config.mirrorUrl + CITIES[city].mirrorRegion);
    if (reading.limited) {
      pausedUntil = now() + reading.limited;
      throw new Error("код 429");
    }
    return { ...parseAlert(reading), index: reading.index, checkedAt: reading.checkedAt, source: "mirror" };
  }

  /** Чи є для міста ще не прочитаний свіжий знімок або чи вже можна просити новий. */
  function officialReady(city) {
    const passed = now() - official.at;
    return passed >= OFFICIAL_PAUSE || (passed <= OFFICIAL_FRESH && !official.seen.has(city));
  }

  async function fromOfficial(city) {
    if (now() - official.at >= OFFICIAL_PAUSE) {
      official = { at: now(), reply: request(`${OFFICIAL_URL}alerts`, { Authorization: config.alarmKey }), seen: new Set() };
    }
    official.seen.add(city);
    const reading = await official.reply;
    if (reading.limited) throw new Error("офіційний API: код 429");
    return { ...parseAlert({ ...reading, regions: CITIES[city].eventRegions }), index: null, checkedAt: reading.checkedAt, source: "official" };
  }

  /** Стан міста; null, якщо зараз питати не можна. Помилка означає збій джерела. */
  async function read(city, kind = "planned") {
    let error = null;
    if (now() >= pausedUntil && take(kind)) {
      try {
        const reading = await fromMirror(city);
        lastSuccess[city] = now();
        return reading;
      } catch (reason) {
        error = reason;
      }
    }
    const silentFor = now() - (lastSuccess[city] ?? startedAt);
    if (config.alarmKey && silentFor > FALLBACK_AFTER && officialReady(city)) return fromOfficial(city);
    if (error) throw error;
    return null;
  }

  return { read, interval: Math.max(10_000, (MINUTE * Object.keys(CITIES).length) / plannedPerMinute) };
}

module.exports = { createMirror, parseAlert };
