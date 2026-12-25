"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadWidget } = require("./helpers/load-widget");
const data = require("./fixtures/schedule");

const parse = async (json) => (await loadWidget()).api.parseSchedule(json, "4.2", "2026-12-25");
const offSlots = (day) => day.cells.flatMap((cell, i) => (cell === "off" ? [i] : []));

test("інтервали розкладаються на 48 клітинок", async () => {
  const { today, tomorrow } = await parse(data.typical);
  assert.equal(today.cells.length, 48);
  assert.deepEqual(offSlots(today), [18, 19, 20, 21, 22, 34, 35, 36, 37, 38, 39, 40]);
  assert.equal(today.published, true);
  assert.equal(today.date, "2026-12-25");
  assert.equal(new Date(today.sourceAt).toISOString(), "2026-12-25T05:57:00.000Z");
  assert.equal(tomorrow, null);
});

test("неповні півгодини округлюються назовні, а 00:00 і 24:00 означають кінець доби", async () => {
  assert.deepEqual(offSlots((await parse(data.today("09:10-09:40"))).today), [18, 19]);
  assert.deepEqual(offSlots((await parse(data.today("23:00-00:00"))).today), [46, 47]);
  assert.deepEqual(offSlots((await parse(data.today("23:00-24:00"))).today), [46, 47]);
});

test("інший статус є можливим відключенням і не перекриває точного", async () => {
  const { today } = await parse(data.today("09:00-10:00", "09:30-11:00/2"));
  assert.deepEqual(today.cells.slice(18, 23), ["off", "off", "possible", "possible", "on"]);
});

test("немає графіка в успішній відповіді: світло є", async () => {
  for (const json of [data.empty, data.otherQueue, data.onlyTomorrow]) {
    const { today } = await parse(json);
    assert.ok(today.cells.every((cell) => cell === "on"));
    assert.equal(today.published, false);
  }
  const explicit = await parse(data.today());
  assert.equal(explicit.today.published, true);
  assert.equal((await parse(data.onlyTomorrow)).tomorrow.date, "2026-12-26");
});

test("нерозпізнана відповідь є помилкою, а не днем без відключень", async () => {
  const bad = [null, {}, "text", data.broken, data.today("ой-11:00"), data.today("25:00-26:00"),
    [{ eventDate: data.TODAY, queues: { "4.2": "зламано" } }]];
  for (const json of bad) await assert.rejects(parse(json), undefined, JSON.stringify(json));
});

test("періоди та сума", async () => {
  const { api } = await loadWidget();
  const { today } = await parse(data.typical);
  assert.deepEqual(api.periodsOf(today.cells).map(({ start, end, state }) => [start, end, state]), [
    [0, 540, "on"], [540, 690, "off"], [690, 1020, "on"], [1020, 1230, "off"], [1230, 1440, "on"],
  ]);
  assert.equal(api.offMinutes(today.cells), 360);
});
