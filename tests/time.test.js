"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadWidget } = require("./helpers/load-widget");

test("час завжди київський, взимку й улітку", async () => {
  const { api } = await loadWidget();
  assert.deepEqual(api.kyivParts(Date.parse("2026-12-25T08:10:00Z")), { date: "2026-12-25", minute: 610 });
  assert.deepEqual(api.kyivParts(Date.parse("2026-07-01T08:10:00Z")), { date: "2026-07-01", minute: 670 });
  assert.deepEqual(api.kyivParts(Date.parse("2026-12-25T22:00:00Z")), { date: "2026-12-26", minute: 0 });
});

test("стара назва поясу працює, якщо нової немає", async () => {
  class OldFormat extends Intl.DateTimeFormat {
    constructor(locale, options) {
      if (options.timeZone === "Europe/Kyiv") throw new RangeError("Invalid time zone");
      super(locale, options);
    }
  }
  const { api } = await loadWidget({ intl: { DateTimeFormat: OldFormat } });
  assert.equal(api.kyivParts(Date.parse("2026-12-25T08:10:00Z")).minute, 610);
});

test("момент за київською датою, зокрема в дні переведення годинника", async () => {
  const { api } = await loadWidget();
  const iso = (date, minute) => new Date(api.kyivMoment(date, minute)).toISOString();
  assert.equal(iso("2026-12-25", 610), "2026-12-25T08:10:00.000Z");
  assert.equal(iso("2026-12-25", 1440), "2026-12-25T22:00:00.000Z");
  assert.equal(iso("2026-03-29", 120), "2026-03-29T00:00:00.000Z");
  assert.equal(iso("2026-03-29", 600), "2026-03-29T07:00:00.000Z");
  assert.equal(iso("2026-10-25", 600), "2026-10-25T08:00:00.000Z");
});

test("дати та формати", async () => {
  const { api } = await loadWidget();
  assert.equal(api.shiftDate("2026-12-31", 1), "2027-01-01");
  assert.deepEqual([30, 45, 60, 210, 450, 0].map(api.hoursText), ["30хв", "45хв", "1г", "3,5г", "7,5г", "0г"]);
  assert.deepEqual([45, 120, 90, 410].map(api.countdownText), ["45хв", "2г", "1г 30хв", "6г 50хв"]);
  assert.deepEqual([0, 545, 1440, 1500].map(api.clock), ["00:00", "09:05", "00:00", "01:00"]);
});
