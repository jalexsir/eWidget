"use strict";
// Джерела стану: дзеркало siren.pp.ua, а коли воно мовчить — офіційний API.
const { CITIES, OFFICIAL_URL } = require("./config");

// О рівній годині дзеркало відповідає по 3–12 с; довше за паузу між перевірками (10 с) не чекаємо.
const TIMEOUT = 8000;
const MAX_AGE = 120;
const MINUTE = 60_000;
const FALLBACK_AFTER = 60_000;

/** Рівень визначається так само, як в eWidget.js: лише AIR; без відомого рівня — ракетна. */
function parseAlert({ status, age = 0, body }) {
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
  const levels = list(json).flatMap((region) => list(region.activeAlerts)).filter(({ type }) => type === "AIR").flatMap((alert) => {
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
  const lastOfficial = {};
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
    return { ...parseAlert({ status: reply.status, age, body }), index: numberFrom(reply.headers, "x-snapshot-index"), checkedAt: now() - age * 1000 };
  }

  async function fromMirror(city) {
    const reading = await request(config.mirrorUrl + CITIES[city].mirrorRegion);
    if (reading.limited) {
      pausedUntil = now() + reading.limited;
      throw new Error("код 429");
    }
    return { ...reading, source: "mirror" };
  }

  async function fromOfficial(city) {
    lastOfficial[city] = now();
    const reading = await request(`${OFFICIAL_URL}alerts/${CITIES[city].mirrorRegion}`, { Authorization: config.alarmKey });
    if (reading.limited) throw new Error("офіційний API: код 429");
    return { ...reading, index: null, source: "official" };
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
    if (config.alarmKey && silentFor > FALLBACK_AFTER && now() - (lastOfficial[city] ?? -Infinity) >= MINUTE) return fromOfficial(city);
    if (error) throw error;
    return null;
  }

  return { read, interval: Math.max(10_000, (MINUTE * Object.keys(CITIES).length) / plannedPerMinute) };
}

module.exports = { createMirror, parseAlert };
