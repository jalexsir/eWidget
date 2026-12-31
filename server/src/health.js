"use strict";
// GET /health: contracts/alert-server.md. Без секретів і адрес.
const LIMIT = 120_000;
const MISSED_LIMIT = 3;

function createHealth({ cities, webhookExpected, fcmEnabled, trusted = false, now }) {
  const startedAt = now();
  const checked = {};
  const sources = {}; // звідки останній підтверджений стан: mirror або official
  let lastEvent = null;
  let waiting = null; // зміна, для якої ще може прийти подія
  let missed = 0;
  let corrected = 0; // скільки разів звірка скасувала стан із події
  let fcmFailed = false;

  function settle() {
    if (waiting !== null && now() - waiting > LIMIT) {
      waiting = null;
      missed++;
    }
  }

  return {
    checked(city, source) {
      checked[city] = now();
      sources[city] = source;
    },
    changed() {
      settle();
      if (lastEvent !== null && now() - lastEvent <= LIMIT) missed = 0;
      else waiting ??= now();
    },
    event() {
      settle();
      lastEvent = now();
      if (waiting !== null) missed = 0;
      waiting = null;
    },
    corrected(count) {
      corrected += count;
    },
    fcm(success) {
      fcmFailed = !success;
    },
    report() {
      settle();
      const seconds = (at) => (at === null ? null : Math.round((now() - at) / 1000));
      const silent = cities.some((city) => now() - (checked[city] ?? startedAt) > LIMIT);
      const degraded = (webhookExpected && missed >= MISSED_LIMIT) || Object.values(sources).includes("official");
      return {
        status: silent || fcmFailed ? "down" : degraded ? "degraded" : "ok",
        mirror: Object.fromEntries(cities.map((city) => [city, seconds(checked[city] ?? null)])),
        source: Object.fromEntries(cities.map((city) => [city, sources[city] ?? null])),
        webhook: { lastEvent: seconds(lastEvent), missed, trusted, corrected },
        fcm: !fcmEnabled ? "off" : fcmFailed ? "failed" : "ok",
      };
    },
  };
}

module.exports = { createHealth };
