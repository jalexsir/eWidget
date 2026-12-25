"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadWidget, at } = require("./helpers/load-widget");
const data = require("./fixtures/schedule");

function phone() {
  const files = new Map();
  return async (clock, body, date) => {
    const { api, env } = await loadWidget({ now: at(clock, date), files, respond: () => (body === "offline" ? { error: "offline" } : { body }) });
    return (await api.loadSchedule(api.placeOf("4.2"), env.now)).state.change;
  };
}

test("перший запуск не є зміною", async () => {
  assert.equal(await phone()("10:00", data.typical), null);
});

test("зміна суми зберігається до півночі", async () => {
  const run = phone();
  await run("09:00", data.today("17:00-20:30"));
  const expected = { date: "2026-12-25", fromHours: 3.5, changedAt: at("10:10") };
  assert.deepEqual(await run("10:10", data.typical), expected);
  assert.deepEqual(await run("12:00", data.typical), expected);
  assert.deepEqual(await run("13:00", "offline"), expected);
  assert.equal(await run("00:05", [data.day("26.12.2026", [])], "2026-12-26"), null);
});

test("перенесення без зміни суми не має попередньої суми", async () => {
  const run = phone();
  await run("10:00", data.today("15:00-18:00"));
  assert.deepEqual(await run("10:10", data.today("17:00-20:00")), { date: "2026-12-25", fromHours: null, changedAt: at("10:10") });
});

test("нова дата порівнюється з учорашнім «завтра»", async () => {
  const known = phone();
  await known("20:00", data.twoDays([], ["03:00-06:00"]));
  assert.equal(await known("00:10", [data.day("26.12.2026", ["03:00-06:00"])], "2026-12-26"), null);
  assert.equal((await known("01:10", [data.day("26.12.2026", ["03:00-05:00"])], "2026-12-26")).fromHours, 3);
  const unknown = phone();
  await unknown("20:00", data.today());
  assert.equal(await unknown("00:10", [data.day("26.12.2026", ["03:00-06:00"])], "2026-12-26"), null);
});

test("поява графіка після порожньої відповіді є зміною від нуля", async () => {
  const run = phone();
  await run("07:00", data.empty);
  assert.equal((await run("08:00", data.today("17:00-20:30"))).fromHours, 0);
});

test("непідтверджене зникнення ще не є зміною", async () => {
  const run = phone();
  await run("10:00", data.typical);
  assert.equal(await run("10:10", data.empty), null);
  assert.equal((await run("10:16", data.empty)).fromHours, 6);
});
