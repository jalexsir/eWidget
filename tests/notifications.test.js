"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { runWidget, at } = require("./helpers/load-widget");
const data = require("./fixtures/schedule");

// Телефон зберігає файли та заплановані сповіщення між запусками.
function phone(options = {}) {
  const files = new Map();
  let pending = options.pending ?? [];
  return async (clock, body, { date, ...extra } = {}) => {
    const result = await runWidget({
      now: at(clock, date), parameter: "4.2", files, pending,
      respond: () => (body === "offline" ? { error: "offline" } : { body }), ...options, ...extra, pending,
    });
    pending = result.env.pending;
    const changes = result.env.scheduled.filter((item) => !item.nextTriggerDate);
    return {
      ...result, pending, changes,
      messages: changes.map((item) => `${item.title}: ${item.body}`),
      reminders: pending.filter((item) => item.identifier.includes("reminder"))
        .map((item) => `${new Date(item.nextTriggerDate).toISOString().slice(5, 16)} ${item.title}: ${item.body}`).sort(),
    };
  };
}

async function change(before, after, clock = "10:10") {
  const run = phone();
  await run("10:00", before);
  return (await run(clock, after)).messages;
}

test("тексти змін на сьогодні", async () => {
  assert.deepEqual(await change(data.today("17:00-20:30"), data.today("15:30-20:30")), ["Графік змінено · 4.2: Було 3,5г, стало 5г"]);
  assert.deepEqual(await change(data.today("17:00-20:30"), data.today()), ["Графік змінено · 4.2: Було 3,5г, тепер без відключень"]);
  assert.deepEqual(await change(data.empty, data.today("17:00-20:30")), ["Графік змінено · 4.2: Було без відключень, стало 3,5г"]);
  assert.deepEqual(await change(data.today("15:00-18:30"), data.today("17:00-20:30")), ["Графік змінено · 4.2: Відключення перенесено, всього 3,5г"]);
});

test("зміна поточного відключення містить новий час світла", async () => {
  const run = phone();
  await run("15:10", data.today("15:00-18:00"));
  assert.deepEqual((await run("16:00", data.today("15:00-17:00"))).messages, ["Графік змінено · 4.2: Було 3г, стало 2г. Світло о 17:00"]);
  assert.deepEqual((await run("16:10", data.today("15:00-19:30"))).messages, ["Графік змінено · 4.2: Було 2г, стало 4,5г. Світло о 19:30"]);
  assert.deepEqual((await run("16:20", data.today("15:00-24:00"))).messages, ["Графік змінено · 4.2: Було 4,5г, стало 9г"]);
});

test("графік на завтра: поява та зміна", async () => {
  const run = phone();
  const today = ["09:00-11:30"];
  await run("10:00", data.today(...today));
  assert.deepEqual((await run("18:00", data.twoDays(today, ["03:00-07:30"]))).messages, ["Графік на завтра · 4.2: Завтра 4,5г без світла"]);
  assert.deepEqual((await run("18:10", data.twoDays(today, ["03:00-06:00"]))).messages, ["Завтра змінено · 4.2: Було 4,5г, стало 3г"]);
  assert.deepEqual((await run("18:20", data.twoDays(today, ["03:00-06:00"]))).messages, []);
  const clear = phone();
  await clear("10:00", data.today(...today));
  assert.deepEqual((await clear("18:00", data.twoDays(today, []))).messages, ["Графік на завтра · 4.2: Завтра без відключень 🎉"]);
});

test("без повторів, без першого запуску й без збоїв", async () => {
  const run = phone();
  assert.deepEqual((await run("10:00", data.twoDays(["17:00-20:30"], ["03:00-04:00"]))).messages, []);
  assert.equal((await run("10:10", data.twoDays(["17:00-19:00"], ["03:00-04:00"]))).messages.length, 1);
  assert.equal((await run("10:20", data.twoDays(["17:00-19:00"], ["03:00-04:00"]))).messages.length, 0);
  assert.equal((await run("10:30", "offline")).messages.length, 0);
  assert.equal((await run("00:10", [data.day("26.12.2026", ["03:00-04:00"])], { date: "2026-12-26" })).messages.length, 0);
});

test("якщо стан не збережено, сповіщення не повторюються щоразу", async () => {
  const run = phone();
  await run("10:00", data.today("17:00-20:30"));
  const { messages, texts } = await run("10:10", data.typical, { failWrites: true });
  assert.deepEqual(messages, []);
  assert.ok(texts.includes("Всього:6г"));
});

test("дотик відкриває сайт", async () => {
  const run = phone();
  await run("10:00", data.today("17:00-20:30"));
  assert.equal((await run("10:10", data.typical)).changes[0].openURL, "https://svitlo.oe.if.ua");
});

test("нагадування за 15 хвилин до кожного переходу", async () => {
  const { reminders } = await phone()("10:00", data.twoDays(["13:30-17:00"], ["00:00-02:00"]));
  assert.deepEqual(reminders, [
    "12-25T11:15 Відключення за 15 хв · 4.2: Світло зникне о 13:30",
    "12-25T14:45 Світло за 15 хв · 4.2: Світло увімкнуть о 17:00",
    "12-25T21:45 Відключення за 15 хв · 4.2: Світло зникне о 00:00",
    "12-25T23:45 Світло за 15 хв · 4.2: Світло увімкнуть о 02:00",
  ]);
});

test("нагадування: без дублікатів, застарілі скасовано, чужі збережено", async () => {
  const foreign = { identifier: "other-script", nextTriggerDate: new Date(at("23:00")) };
  const run = phone({ pending: [foreign] });
  await run("10:00", data.today("13:30-17:00"));
  const same = await run("10:10", data.today("13:30-17:00"));
  assert.equal(same.reminders.length, 2);
  assert.equal(same.env.scheduled.length, 0);
  const moved = await run("10:20", data.today("14:00-17:00"));
  assert.deepEqual(moved.reminders.map((text) => text.slice(0, 11)), ["12-25T11:45", "12-25T14:45"]);
  assert.ok(moved.pending.includes(foreign));
  assert.equal((await run("10:30", data.today("14:00-17:00"), { config: { REMINDER_MINUTES: 30 } })).reminders[0].slice(0, 11), "12-25T11:30");
});

test("минулі нагадування не плануються", async () => {
  const count = async (clock) => (await phone()(clock, data.today("13:30-17:00"))).reminders.length;
  assert.equal(await count("13:14"), 2);
  assert.equal(await count("13:15"), 1);
  assert.equal(await count("16:50"), 0);
});

test("кінець доби без графіка на завтра не є поверненням світла", async () => {
  const { reminders } = await phone()("10:00", data.today("22:00-24:00"));
  assert.equal(reminders.length, 1);
});

test("звук: тиша з 23:00 до 07:00 за часом доставки", async () => {
  const sound = async (clock) => {
    const run = phone();
    await run("00:01", data.today("17:00-20:30"));
    return (await run(clock, data.typical)).changes[0].sound;
  };
  assert.equal(await sound("22:59"), "default");
  assert.equal(await sound("23:00"), null);
  assert.equal(await sound("06:59"), null);
  assert.equal(await sound("07:00"), "default");
  const { pending } = await phone()("20:00", data.twoDays([], ["03:00-07:30"]));
  assert.deepEqual(pending.map((item) => item.sound), [null, "default"]);
});

test("вимкнені налаштування", async () => {
  const run = phone();
  await run("10:00", data.today("13:30-17:00"));
  const off = await run("10:10", data.today("14:00-18:00"), { config: { NOTIFICATIONS: false, REMINDERS: false } });
  assert.deepEqual([off.messages, off.reminders], [[], []]);
});

test("без дозволу на сповіщення віджет працює", async () => {
  const run = phone({ denyNotifications: true });
  await run("10:00", data.today("17:00-20:30"));
  const { texts } = await run("10:10", data.typical);
  assert.ok(texts.includes("Всього:6г"));
});

test("нагадування іншого місця лишаються, ідентифікатори черги незмінні", async () => {
  const others = ["ewidget-1.1-reminder-2026-12-25-1020-off", "ewidget-kyiv-abc-reminder-2026-12-25-1020-off", "ewidget-14.2-reminder-2026-12-25-1020-off"]
    .map((identifier) => ({ identifier, nextTriggerDate: new Date(at("16:45")) }));
  const run = phone({ pending: others });
  await run("10:00", data.today("13:30-17:00"));
  const { pending } = await run("10:10", data.today("14:00-17:00"));
  for (const item of others) assert.ok(pending.includes(item), item.identifier);
  assert.deepEqual(pending.filter((item) => !others.includes(item)).map((item) => item.identifier).sort(),
    ["ewidget-4.2-reminder-2026-12-25-1020-on", "ewidget-4.2-reminder-2026-12-25-840-off"]);
});
