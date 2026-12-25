"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadWidget, runWidget, at } = require("./helpers/load-widget");
const data = require("./fixtures/schedule");

const respond = () => ({ body: data.typical });
const base = { now: at("10:10"), parameter: "4.2;SECRETKEY", respond };

test("розмір віджета визначає розкладку", async () => {
  for (const [family, kind] of [["medium", "medium"], ["small", "small"], ["accessoryCircular", "circular"], ["accessoryRectangular", "rectangular"]]) {
    const { api } = await loadWidget({ ...base, family });
    assert.equal(api.widgetKind(), kind);
  }
});

test("непідтримувані розміри: повідомлення без запитів", async () => {
  for (const family of ["large", "extraLarge"]) {
    const { env, text } = await runWidget({ ...base, family });
    assert.match(text, /середній, малий, а також маленький і прямокутний/);
    assert.equal(env.requests.length, 0);
    assert.equal(env.completed, true);
  }
  const { widget, texts } = await runWidget({ ...base, family: "accessoryInline" });
  assert.deepEqual(texts, ["Оберіть інший віджет"]);
  assert.equal(widget.children.length, 1);
});

test("перегляд у застосунку: розмір з URL, потім PREVIEW_SIZE", async () => {
  const shown = async (query, config = {}) => (await runWidget({ ...base, inWidget: false, query, config })).env.presentedSize;
  assert.equal(await shown({ queue: "4.2" }), "medium");
  assert.equal(await shown({ queue: "4.2", size: "small" }), "small");
  assert.equal(await shown({ queue: "4.2", size: "circular" }), "circular");
  assert.equal(await shown({ queue: "4.2", size: "rectangular" }), "rectangular");
  assert.equal(await shown({ queue: "4.2", size: "huge" }), "medium");
  assert.equal(await shown({ queue: "4.2" }, { PREVIEW_SIZE: "small" }), "medium");
  assert.equal(await shown({}, { PREVIEW_SIZE: "circular" }), "circular");
  assert.equal(await shown({}, { PREVIEW_SIZE: "huge" }), "medium");
  assert.equal(await shown({}), "medium");
});

test("дотик передає чергу й розмір, але не ключ", async () => {
  const url = async (family) => (await runWidget({ ...base, family })).widget.url;
  assert.equal(await url("medium"), "scriptable:///run/Svitlo.if.widget?queue=4.2");
  assert.equal(await url("small"), "scriptable:///run/Svitlo.if.widget?queue=4.2&size=small");
  assert.equal(await url("accessoryRectangular"), "scriptable:///run/Svitlo.if.widget?queue=4.2&size=rectangular");
  assert.equal(await url("accessoryCircular"), "scriptable:///run/Svitlo.if.widget?queue=4.2&size=circular");
});
