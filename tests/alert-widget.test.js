"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { runWidget, at } = require("./helpers/load-widget");
const schedule = require("./fixtures/schedule");
const alerts = require("./fixtures/alerts");

const respondWith = (alertAnswer, scheduleAnswer = { body: schedule.today("17:00-20:30") }) => (url) =>
  (url.includes("/alerts/") ? alertAnswer : scheduleAnswer);
const run = (clock, respond, options = {}) =>
  runWidget({ now: at(clock), parameter: "4.2;SECRETKEY", respond, ...options });

function findText(node, text) {
  if (node.type === "text" && node.text === text && node.textOpacity > 0) return node;
  for (const child of node.children ?? []) {
    const found = findText(child, text);
    if (found) return found;
  }
  return null;
}

test("S09: ракетна небезпека", async () => {
  const { texts, widget } = await run("10:10", respondWith({ body: alerts.red }));
  for (const text of ["Ракетна небезпека!", "Оголошено 10:00", "Є світло", "Без змін"]) assert.ok(texts.includes(text), text);
  for (const text of ["Івано-Франківськ", "черга 4.2", "Всього:3,5г"]) assert.ok(!texts.includes(text), text);
  assert.equal(findText(widget, "17:00").textColor.hex, "FF3B30");
});

test("S11: дронова небезпека, кольори за темою", async () => {
  const { texts, widget } = await run("10:10", respondWith({ body: alerts.yellow }));
  assert.ok(texts.includes("Дронова небезпека!"));
  const { textColor } = findText(widget, "17:00");
  assert.deepEqual([textColor.light.hex, textColor.dark.hex], ["000000", "FFD60A"]);
});

test("непідтверджена тривога показує час перевірки", async () => {
  const files = new Map();
  await run("10:13", respondWith({ body: alerts.red }), { files });
  const { texts } = await run("10:15", respondWith({ error: "offline" }), { files });
  assert.ok(texts.includes("Ракетна небезпека!"));
  assert.ok(texts.includes("Перевірено 10:13"));
  assert.ok(!texts.includes("Без змін"));
});

test("примусовий перегляд працює без ключа й мережі тривог", async () => {
  for (const [level, title] of [["red", "Ракетна небезпека!"], ["yellow", "Дронова небезпека!"]]) {
    const { texts, env } = await run("10:10", respondWith({ body: [] }), { parameter: "4.2", config: { ALERT_PREVIEW: level } });
    assert.ok(texts.includes(title));
    assert.ok(env.requests.every((request) => !request.url.includes("/alerts/")));
  }
});

test("тривога видна, навіть коли графік недоступний", async () => {
  const { texts } = await run("10:10", respondWith({ body: alerts.red }, { error: "offline" }));
  assert.ok(texts.includes("Ракетна небезпека!"));
  assert.ok(texts.includes("Не вдалося отримати дані"));
});

test("збій тривог не заважає графіку, а ключа немає у віджеті", async () => {
  const { texts, widget } = await run("10:10", respondWith({ status: 500, body: "" }));
  assert.ok(texts.includes("Івано-Франківськ"));
  assert.ok(texts.includes("17:00"));
  assert.ok(!texts.join().includes("SECRETKEY") && !widget.url.includes("SECRETKEY"));
});

test("оновлення: 5 хвилин без тривоги, 1 хвилина під час неї, після 429 — коли дозволено", async () => {
  const minutes = async (answer, options) => {
    const { widget, env } = await run("10:10", respondWith(answer), options);
    return (widget.refreshAfterDate.getTime() - env.now) / 60000;
  };
  for (const parameter of ["4.2", "4.2;KEY"]) {
    assert.equal(await minutes({ body: alerts.none }, { parameter }), 5);
    assert.equal(await minutes({ body: alerts.yellow }, { parameter }), 1);
    assert.equal(await minutes({ body: alerts.red }, { parameter }), 1);
    assert.equal(await minutes({ error: "offline" }, { parameter }), 1);
  }
  assert.equal(await minutes({ status: 429, body: "Try again in 598 seconds" }), 10);
});
