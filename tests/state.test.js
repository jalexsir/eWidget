"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadWidget, at } = require("./helpers/load-widget");
const data = require("./fixtures/schedule");

// Послідовні запуски віджета зі спільними файлами.
function phone() {
  const files = new Map();
  return async (clock, answer, date) => {
    const respond = () => (answer === "offline" ? { error: "offline" } : answer?.status ? answer : { body: answer });
    const { api, env } = await loadWidget({ now: at(clock, date), files, respond });
    const result = await api.loadSchedule(api.placeOf("4.2"), env.now);
    return { ...result, env, off: result.state && api.offMinutes(result.state.today.cells) / 60 };
  };
}

test("збій: одна повторна спроба, тайм-аут 10 секунд", async () => {
  const run = phone();
  const { state, env } = await run("10:00", "offline");
  assert.equal(state, null);
  assert.equal(env.requests.length, 2);
  assert.equal(env.requests[0].timeout, 10);
  assert.equal((await run("10:00", { status: 500, body: "[]" })).state, null);
});

test("без зв'язку діє кеш до 24 годин зі старим часом перевірки", async () => {
  const run = phone();
  await run("10:00", data.typical);
  const cached = await run("20:00", "offline");
  assert.equal(cached.off, 6);
  assert.equal(cached.state.checkedAt, at("10:00"));
  assert.equal((await run("10:01", "offline", "2026-12-26")).state, null);
});

test("пошкоджений або чужий кеш відкидається", async () => {
  const { api } = await loadWidget();
  const { today } = api.parseSchedule(data.typical, "4.2", "2026-12-25");
  const good = { version: 1, queue: "4.2", today, tomorrow: null, checkedAt: at("10:00"), change: null, shortening: null, missingSince: {} };
  const valid = (patch, now = at("10:10")) => Boolean(api.validState({ ...good, ...patch }, api.placeOf("4.2"), now));
  assert.equal(valid({}), true);
  assert.equal(valid({ version: 0 }), false);
  assert.equal(valid({ queue: "1.1" }), false);
  assert.equal(valid({ checkedAt: at("10:16") }), false);
  assert.equal(valid({ today: { ...today, cells: today.cells.slice(1) } }), false);
  assert.equal(valid({ today: { ...today, cells: today.cells.map(() => "x") } }), false);
  assert.equal(api.validState(null, api.placeOf("4.2"), at("10:10")), false);
});

test("опівночі без зв'язку графік на завтра стає сьогоднішнім", async () => {
  const run = phone();
  await run("20:00", data.twoDays(["09:00-11:30"], ["03:00-04:00"]));
  const next = await run("00:10", "offline", "2026-12-26");
  assert.equal(next.state.today.date, "2026-12-26");
  assert.equal(next.off, 1);
  assert.equal(next.state.tomorrow, null);
});

test("зникнення графіка підтверджує друга відповідь через 5 хвилин", async () => {
  const run = phone();
  await run("10:00", data.typical);
  assert.equal((await run("10:10", data.empty)).off, 6);
  assert.equal((await run("10:14", data.empty)).off, 6);
  assert.equal((await run("10:15", data.empty)).off, 0);
});

test("графік між двома порожніми відповідями скидає очікування, а збій ні", async () => {
  const reset = phone();
  await reset("10:00", data.typical);
  await reset("10:10", data.empty);
  await reset("10:12", data.typical);
  assert.equal((await reset("10:16", data.empty)).off, 6);
  const failure = phone();
  await failure("10:00", data.typical);
  await failure("10:10", data.empty);
  await failure("10:12", "offline");
  assert.equal((await failure("10:16", data.empty)).off, 0);
});

test("порожня відповідь без попереднього графіка приймається одразу", async () => {
  const { state, off } = await phone()("10:00", data.empty);
  assert.equal(off, 0);
  assert.equal(state.today.published, false);
});

test("зникнення графіка на завтра теж підтверджується", async () => {
  const run = phone();
  await run("10:00", data.twoDays(["09:00-11:30"], ["03:00-04:00"]));
  assert.ok((await run("10:10", data.today("09:00-11:30"))).state.tomorrow);
  assert.equal((await run("10:20", data.today("09:00-11:30"))).state.tomorrow, null);
});

test("скорочення поточного відключення запам'ятовується між запусками", async () => {
  const run = phone();
  await run("15:10", data.today("15:00-18:00"));
  const { state } = await run("16:59", data.today("15:00-17:00"));
  assert.deepEqual(state.shortening, { date: "2026-12-25", oldEnd: 1080, newEnd: 1020, detectedAt: at("16:59") });
  assert.ok((await run("17:05", data.today("15:00-17:00"))).state.shortening);
  assert.ok((await run("17:10", "offline")).state.shortening);
});

test("скорочення, про яке стало відомо вже після нового кінця", async () => {
  const run = phone();
  await run("15:10", data.today("15:00-18:00"));
  assert.equal((await run("17:05", data.today("15:00-17:00"))).state.shortening.newEnd, 1020);
});

test("подовження, скасування та майбутнє відключення не дають «Зараз буде»", async () => {
  const extended = phone();
  await extended("15:10", data.today("15:00-18:00"));
  await extended("16:50", data.today("15:00-17:00"));
  assert.equal((await extended("16:55", data.today("15:00-19:00"))).state.shortening, null);
  const cancelled = phone();
  await cancelled("15:10", data.today("15:00-18:00"));
  assert.equal((await cancelled("16:00", data.today())).state.shortening, null);
  const future = phone();
  await future("10:00", data.today("15:00-18:00"));
  assert.equal((await future("10:10", data.today("15:00-17:00"))).state.shortening, null);
});

test("файл попередньої версії лишається чинним, назва й поля ті самі", async () => {
  const old = (cells) => ({ version: 1, queue: "4.2", today: { date: "2026-12-25", cells, published: true, sourceAt: null }, tomorrow: null,
    checkedAt: at("10:00"), change: null, shortening: null, missingSince: { today: null, tomorrow: null } });
  const run = phone();
  const { state: known } = await run("10:00", data.typical);
  assert.deepEqual(Object.keys(known), Object.keys(old([])));
  const files = new Map([["/documents/ewidget-4.2.json", JSON.stringify(old(known.today.cells))]]);
  const { api, env } = await loadWidget({ now: at("10:10"), files, respond: () => ({ body: data.typical }) });
  const { events, state } = await api.loadSchedule(api.placeOf("4.2"), env.now);
  assert.deepEqual(events, { today: null, tomorrow: null });
  assert.equal(state.change, null);
  assert.deepEqual([...files.keys()], ["/documents/ewidget-4.2.json"]);
});
