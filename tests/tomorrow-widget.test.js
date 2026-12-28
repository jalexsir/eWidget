"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { runWidget, at } = require("./helpers/load-widget");
const data = require("./fixtures/schedule");

const TWO = data.twoDays(["09:00-11:30", "17:00-20:30"], ["03:00-06:30", "13:00-16:30"]);
const run = (clock, body, options = {}) => runWidget({ now: at(clock), parameter: "4.2", respond: () => ({ body }), ...options });
const strike = (text) => [...text].map((char) => `${char}\u0336`).join("");
const has = (texts, ...expected) => { for (const text of expected) assert.ok(texts.includes(text), `${text}: ${texts.join(" | ")}`); };

test("S03: дві шкали без наступного періоду", async () => {
  const { texts } = await run("10:10", TWO);
  has(texts, "Всього:6г", "Завтра:7г", "Сьогодні", "Завтра", "09:00", "11:30");
  assert.ok(!texts.some((text) => /^З \d/.test(text)));
  assert.equal(texts.filter((text) => text === "12").length, 1);
});

test("S05: обидва дні без відключень", async () => {
  const { texts } = await run("10:10", data.twoDays([], []));
  has(texts, "Без відкл.", "Завтра:0г", "До кінця дня без відключень", "Сьогодні та завтра без відключень");
  assert.ok(!texts.includes("Завтра"));
});

test("невідоме завтра нічого не обіцяє", async () => {
  const { texts } = await run("10:10", data.today());
  assert.ok(!texts.some((text) => text.includes("завтра") || text.includes("Завтра")));
});

test("S06: змінена сума, закреслена стара", async () => {
  const files = new Map();
  await run("09:00", data.today("17:00-20:30"), { files });
  has((await run("10:10", data.typical, { files })).texts, "Всього:6г", strike("3,5г"), "Змінено 10:10");
});

test("перенесення: «Змінено» без закресленої суми", async () => {
  const files = new Map();
  await run("10:00", data.today("15:00-18:00"), { files });
  const { texts } = await run("10:10", data.today("17:00-20:00"), { files });
  has(texts, "Змінено 10:10", "Всього:3г");
  assert.ok(!texts.some((text) => text.includes("\u0336")));
});

test("другий рядок: перевірка тривоги, потім завтра, потім зміна", async () => {
  const files = new Map();
  await run("09:00", data.today("17:00-20:30"), { files });
  const { texts } = await run("10:10", TWO, { files });
  has(texts, "Завтра:7г", strike("3,5г"));
  assert.ok(!texts.includes("Змінено 10:10"));
});

test("S10 і S12: тривога з двома шкалами", async () => {
  for (const [level, title] of [["red", "Ракетна небезпека!"], ["yellow", "Дронова небезпека!"]]) {
    const { texts } = await run("10:10", TWO, { config: { ALERT_PREVIEW: level } });
    has(texts, title, "Оголошено 10:00", "Завтра:7г", "Сьогодні", "Завтра");
  }
});

test("назва шкали поступається підпису відключення зліва", async () => {
  const { texts } = await run("10:10", data.twoDays(["00:00-02:00"], ["12:00-13:00"]));
  assert.ok(!texts.includes("Сьогодні"));
  has(texts, "Завтра", "2г");
});

test("чорні кубики мають сірий контур, жовті ні", async () => {
  const { widget } = await run("10:10", TWO);
  const chart = widget.children.flatMap((row) => row.children ?? []).find((item) => item.backgroundImage);
  const count = (hex) => chart.backgroundImage.shapes.filter((shape) => shape.hex === hex).length;
  assert.equal(count("000000"), 26); // 6 + 7 годин відключень двома шкалами
  assert.equal(count("77777C"), 26);
});
