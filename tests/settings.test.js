"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadWidget } = require("./helpers/load-widget");

const read = async (options) => {
  const { api, env } = await loadWidget(options);
  const { place, alertsKey } = api.readSettings();
  return { queue: place && place.city === "if" ? place.value : null, alertsKey, env, api };
};

test("параметр віджета: черга і ключ через крапку з комою", async () => {
  const cases = {
    "4.2": ["4.2", ""], "4,2": ["4.2", ""], "4.2;KEY": ["4.2", "KEY"], " 4,2 ; KEY ": ["4.2", "KEY"],
    "4.2;ab;cd": ["4.2", "ab;cd"], "": [null, ""],
    "4.2 KEY": ["4.2", "KEY"], " 4,2  KEY ": ["4.2", "KEY"], "4.2, KEY": ["4.2", "KEY"], "4.2 ; KEY": ["4.2", "KEY"],
  };
  for (const [parameter, expected] of Object.entries(cases)) {
    const { queue, alertsKey } = await read({ parameter });
    assert.deepEqual([queue, alertsKey], expected, parameter);
  }
});

test("параметр має пріоритет над константами", async () => {
  const config = { GROUP: "1.1", ALERTS_API_KEY: "FILE" };
  const both = await read({ parameter: "4.2;KEY", config });
  assert.deepEqual([both.queue, both.alertsKey], ["4.2", "KEY"]);
  const none = await read({ config });
  assert.deepEqual([none.queue, none.alertsKey], ["1.1", "FILE"]);
});

test("застосунок бере чергу з URL, а ключ із Keychain", async () => {
  const keychain = new Map();
  await read({ parameter: "4.2;KEY", keychain });
  const app = await read({ inWidget: false, query: { queue: "5.1" }, keychain });
  assert.deepEqual([app.queue, app.alertsKey], ["5.1", "KEY"]);
  const manual = await read({ inWidget: false, keychain });
  assert.equal(manual.queue, "4.2");
});

test("ключ, прибраний із параметра, більше не використовується", async () => {
  const keychain = new Map();
  await read({ parameter: "4.2;KEY", keychain });
  assert.equal((await read({ parameter: "4.2", keychain })).alertsKey, "");
  assert.equal((await read({ inWidget: false, keychain })).alertsKey, "");
});

test("порожній параметр віджета не підставляє стару чергу", async () => {
  const keychain = new Map();
  await read({ parameter: "4.2;KEY", keychain });
  assert.equal((await read({ parameter: "", keychain })).queue, null);
});

test("ключ не потрапляє в журнал, файли та URL", async () => {
  const { env, api } = await read({ parameter: "4.2;SECRETKEY" });
  assert.ok(!JSON.stringify([env.logs, [...env.files], api.scriptUrl(api.placeOf("4.2"))]).includes("SECRETKEY"));
  assert.equal(api.scriptUrl(api.placeOf("4.2")), "scriptable:///run/eWidget?queue=4.2");
});

test("хибний колір теми ігнорується", async () => {
  const color = async (THEME_COLOR) => (await loadWidget({ config: { THEME_COLOR } })).api.themeColor();
  assert.equal(await color("#0A84FF"), "0A84FF");
  assert.equal(await color("34C759"), "34C759");
  assert.equal(await color("green"), null);
  assert.equal(await color(""), null);
});

test("розмір віджета: відомі екрани й найближча ширина для нових", async () => {
  const size = async (width, height) => {
    const { api } = await loadWidget({ screen: { width, height } });
    return Object.values(api.widgetSize());
  };
  assert.deepEqual(await size(375, 812), [329, 155, 72, 157, 72]);
  assert.deepEqual(await size(402, 874), [344, 162, 72, 160, 72]);
  assert.deepEqual(await size(440, 956), [364, 170, 76, 172, 76]);
  assert.deepEqual(await size(500, 1100), [364, 170, 76, 172, 76]);
  assert.deepEqual(await size(844, 390), [338, 158, 72, 160, 72]);
});
