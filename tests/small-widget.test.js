"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { runWidget, at } = require("./helpers/load-widget");
const data = require("./fixtures/schedule");
const alerts = require("./fixtures/alerts");

const TWO = data.twoDays(["09:00-11:30", "17:00-20:30"], ["03:00-06:30"]);
const run = (clock, body, options = {}) =>
  runWidget({ now: at(clock), parameter: "4.2", family: "small", respond: () => ({ body }), ...options });
const has = (texts, ...expected) => { for (const text of expected) assert.ok(texts.includes(text), `${text}: ${texts.join(" | ")}`); };

function findText(node, text) {
  if (node.type === "text" && node.text === text) return node;
  for (const child of node.children ?? []) {
    const found = findText(child, text);
    if (found) return found;
  }
  return null;
}

test("Q01: світло є", async () => {
  const { texts } = await run("10:10", data.today("17:00-20:30"));
  has(texts, "Є світло", "черга 4.2", "10:10", "Наступне відключення", "17:00", "20:30", "~ через 6г 50хв", "00", "06", "12", "18", "24");
  assert.ok(!texts.includes("03"));
});

test("Q02: відключення триває", async () => {
  has((await run("10:10", data.typical)).texts, "Відсутнє", "Відключення триває", "09:00", "11:30", "залишилось ~ 1г 20хв");
});

test("Q03: без відключень", async () => {
  const { texts } = await run("10:10", data.empty);
  has(texts, "Є світло", "До кінця дня", "без відключень", "00", "24");
});

test("Q04: «Зараз буде» та «Можливо»", async () => {
  const files = new Map();
  await run("15:10", data.today("15:00-18:00"), { files });
  has((await run("16:59", data.today("15:00-17:00"), { files })).texts, "Зараз буде", "17:00");
  has((await run("10:10", data.today("10:00-12:00/2"))).texts, "Можливо", "Можливе відключення");
});

test("Q05 і Q06: тривога разом зі станом світла", async () => {
  for (const [level, title] of [["red", "Ракетна небезпека!"], ["yellow", "Дронова небезпека!"]]) {
    const { texts, widget } = await run("10:10", data.typical, { config: { ALERT_PREVIEW: level } });
    has(texts, title, "Відсутнє", "09:00", "11:30", "10:10");
    assert.ok(!texts.includes("черга 4.2"));
    const { textColor } = findText(widget, "09:00");
    if (level === "red") assert.equal(textColor.hex, "FF3B30");
    else assert.deepEqual([textColor.light.hex, textColor.dark.hex], ["000000", "FFD60A"]);
  }
});

test("Q07: непідтверджена тривога", async () => {
  const files = new Map();
  const respond = (alert) => (url) => (url.includes("ukrainealarm") ? alert : { body: data.typical });
  const options = { files, parameter: "4.2;KEY" };
  await run("10:05", null, { ...options, respond: respond({ body: alerts.red }) });
  const { texts } = await run("10:15", null, { ...options, respond: respond({ error: "offline" }) });
  has(texts, "Ракетна небезпека!", "Перев. 10:05");
  assert.ok(!texts.includes("10:15"));
});

test("Q08 і Q09: повідомлення", async () => {
  const noQueue = await run("10:10", null, { parameter: "" });
  has(noQueue.texts, "Вкажіть чергу в Parameter, напр. 4.2", "черга ?");
  assert.equal(findText(noQueue.widget, "Вкажіть чергу в Parameter, напр. 4.2").lineLimit, 0);
  const offline = await run("10:10", null, { respond: () => ({ error: "offline" }) });
  has(offline.texts, "Не вдалося отримати дані", "черга 4.2");
  assert.ok(!offline.texts.includes("Є світло"));
  const alarm = await run("10:10", null, { respond: () => ({ error: "offline" }), config: { ALERT_PREVIEW: "red" } });
  has(alarm.texts, "Ракетна небезпека!", "Не вдалося отримати дані");
});

test("зайвого немає", async () => {
  const files = new Map();
  await run("09:00", data.today("17:00-20:30"), { files });
  for (const { text } of [await run("10:10", data.typical, { files }), await run("10:10", TWO)]) {
    assert.doesNotMatch(text, /Всього|Змінено|Завтра|Потім|Сьогодні|\u0336/);
  }
});

test("стан і період такі самі, як у середньому", async () => {
  for (const body of [data.typical, data.empty, TWO, data.today("17:00-20:30"), data.today("10:00-12:00/2")]) {
    for (const clock of ["08:15", "10:10", "19:00", "22:40"]) {
      const small = (await run(clock, body)).texts;
      const medium = (await run(clock, body, { family: "medium" })).texts;
      const same = (pattern) => assert.deepEqual(small.filter((text) => pattern.test(text)), medium.filter((text) => pattern.test(text)));
      same(/^(Є світло|Відсутнє|Можливо|Зараз буде)$/);
      same(/^\d\d:\d\d$/);
    }
  }
});

test("Q09: помилка віджета показує пояснення", async () => {
  const { texts } = await run("10:10", data.empty, { random: () => { throw new Error("зламалось"); } });
  has(texts, "Помилка віджета", "зламалось");
});
