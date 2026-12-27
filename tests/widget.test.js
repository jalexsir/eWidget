"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { runWidget, at } = require("./helpers/load-widget");
const data = require("./fixtures/schedule");

const run = (clock, body, options = {}) =>
  runWidget({ now: at(clock), parameter: "4.2", respond: () => ({ body }), ...options });
const has = (texts, ...expected) => {
  for (const text of expected) assert.ok(texts.includes(text), `немає «${text}» у: ${texts.join(" | ")}`);
};

test("S01: світло є", async () => {
  const { texts, widget, env } = await run("10:10", data.today("17:00-20:30"));
  has(texts, "Всього:3,5г", "Івано-Франківськ", "черга 4.2", "Є світло", "10:10", "17:00", "20:30", "(3,5г)",
    "Потім 20:30 – 00:00 · заживлення", "3,5г", "00", "24");
  assert.equal(widget.url, "scriptable:///run/eWidget?queue=4.2");
  assert.ok(widget.refreshAfterDate.getTime() > env.now);
});

test("S02: відключення триває", async () => {
  const { texts } = await run("10:10", data.typical);
  has(texts, "Всього:6г", "Відсутнє", "09:00", "11:30", "2,5г", "3,5г", "залишилось ~ 1г 20хв");
});

test("S04: без відключень", async () => {
  const { texts } = await run("10:10", data.empty);
  has(texts, "Без відкл.", "Є світло", "До кінця дня без відключень");
  assert.ok(!texts.includes("Немає даних"));
});

test("орнамент випадковий", async () => {
  const picture = async (random) => {
    const { api } = await run("10:10", data.empty, { random: () => random });
    const { red, black } = api.ornamentImages();
    return red.svg + black.svg;
  };
  assert.notEqual(await picture(0.05), await picture(0.95));
});

test("S07: немає зв'язку і кешу", async () => {
  const { texts, widget } = await run("10:10", null, { respond: () => ({ error: "offline" }) });
  has(texts, "25.12", "черга 4.2", "Не вдалося отримати дані", "Торкніться, щоб перевірити ще раз", "Успішного оновлення ще не було");
  assert.ok(widget.refreshAfterDate);
});

test("S08: черги немає, текст повний, запитів немає", async () => {
  const { texts, env } = await run("10:10", data.empty, { parameter: "" });
  has(texts, "eWidget", "Вкажіть чергу або адресу", "Parameter, напр. 4.2 або Хрещатик, 12");
  assert.equal(env.requests.length, 0);
});

test("застарілий кеш", async () => {
  const files = new Map();
  await run("20:00", data.typical, { files });
  const { texts } = await runWidget({
    now: at("00:10", "2026-12-26"), parameter: "4.2", files, respond: () => ({ error: "offline" }),
  });
  has(texts, "Немає графіка на сьогодні", "Останні дані: 25.12.2026");
});

test("непередбачена помилка викидається для завантажувача", async () => {
  await assert.rejects(run("10:10", data.empty, { random: () => { throw new Error("зламалось"); } }), /зламалось/);
});

test("у застосунку показується перегляд", async () => {
  const { env, texts } = await run("10:10", data.typical, { inWidget: false, parameter: null, query: { queue: "4.2" } });
  assert.ok(env.presented);
  assert.equal(env.widget, null);
  has(texts, "черга 4.2");
});

test("оновлення: зміна стану, 15 хвилин, межі «Зараз буде»", async () => {
  const minutes = async (clock, body, files) => {
    const { widget, env } = await run(clock, body, { files, config: { ALERT_PREVIEW: "red" } });
    // Перегляд тривоги не робить запитів, тож лишаються тільки правила графіка.
    return (widget.refreshAfterDate.getTime() - env.now) / 60000;
  };
  assert.equal(await minutes("10:10", data.typical), 15);
  assert.equal(await minutes("11:25", data.typical), 5);
  assert.equal(await minutes("23:50", data.empty), 10);
  const files = new Map();
  await run("15:10", data.today("15:00-18:00"), { files });
  assert.equal(await minutes("17:10", data.today("15:00-17:00"), files), 6);
});
