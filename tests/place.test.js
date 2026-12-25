"use strict";
// Вибір міста за параметром: contracts/widget-behavior.md, розділ Parameter.
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadWidget, runWidget, at } = require("./helpers/load-widget");
const data = require("./fixtures/schedule");

const read = async (options) => {
  const { api, env } = await loadWidget(options);
  const { place, alertsKey } = api.readSettings();
  return { city: place && place.city, value: place && place.value, id: place && place.id, alertsKey, place, api, env };
};

test("номер черги означає Івано-Франківськ, інший текст Київ", async () => {
  const cases = {
    "4.2": ["if", "4.2", ""], "4,2": ["if", "4.2", ""], "1.1": ["if", "1.1", ""], "22.22": ["if", "22.22", ""],
    "12.3; KEY": ["if", "12.3", "KEY"], " 22.22 | KEY ": ["if", "22.22", "KEY"], "4.2;ab;cd": ["if", "4.2", "ab;cd"],
    "вул. Хрещатик, 12; KEY": ["kyiv", "вул. Хрещатик, 12", "KEY"], "Хрещатик 12|KEY": ["kyiv", "Хрещатик 12", "KEY"],
    "Хрещатик 10 ввод 1": ["kyiv", "Хрещатик 10 ввод 1", ""],
    "42": ["kyiv", "42", ""], "4.": ["kyiv", "4.", ""], "4.2.1": ["kyiv", "4.2.1", ""], "123.4": ["kyiv", "123.4", ""],
    "": [null, null, ""], "  ": [null, null, ""], ";KEY": [null, null, "KEY"],
  };
  for (const [parameter, expected] of Object.entries(cases)) {
    const { city, value, alertsKey } = await read({ parameter });
    assert.deepEqual([city, value, alertsKey], expected, parameter);
  }
});

test("без першої частини діє GROUP: черга або адреса", async () => {
  assert.equal((await read({ parameter: ";KEY", config: { GROUP: "1.1" } })).value, "1.1");
  assert.equal((await read({ config: { GROUP: "Хрещатик, 12" } })).city, "kyiv");
  assert.equal((await read({ parameter: "4.2", config: { GROUP: "Хрещатик, 12" } })).city, "if");
});

test("ідентифікатор місця: черга або відбиток без адреси", async () => {
  assert.equal((await read({ parameter: "4.2" })).id, "4.2");
  const { id } = await read({ parameter: "вул. Хрещатик, 12" });
  assert.match(id, /^kyiv-[0-9a-z]+$/);
  assert.notEqual((await read({ parameter: "вул. Хрещатик, 5" })).id, id);
});

test("регіон тривог залежить від міста", async () => {
  assert.equal((await read({ parameter: "4.2" })).place.regionId, "632");
  assert.equal((await read({ parameter: "Хрещатик 12" })).place.regionId, "31");
  assert.equal((await read({ parameter: "Хрещатик 12", config: { ALERTS_REGION_ID_KYIV: "77" } })).place.regionId, "77");
});

test("дотик і запуск із застосунку повертають те саме місце", async () => {
  const keychain = new Map();
  const { api, place } = await read({ parameter: "Сім'ї Житецьких, 5;KEY", keychain });
  const url = new URL(api.scriptUrl(place, "small"));
  assert.equal(url.searchParams.get("address"), "Сім'ї Житецьких, 5");
  assert.equal(url.searchParams.get("size"), "small");
  assert.equal(url.searchParams.has("queue"), false);
  assert.ok(!url.href.includes("KEY"));
  const tapped = await read({ inWidget: false, query: { address: "Сім'ї Житецьких, 5" }, keychain });
  assert.deepEqual([tapped.id, tapped.alertsKey], [place.id, "KEY"]);
  assert.equal((await read({ inWidget: false, keychain })).id, place.id);
  assert.equal((await read({ inWidget: false, query: { queue: "4.2" }, keychain })).city, "if");
});

test("дотик до київського віджета показує середній розмір", async () => {
  const { env } = await runWidget({
    now: at("10:10"), inWidget: false, query: { address: "Хрещатик 12" }, config: { PREVIEW_SIZE: "small" }, respond: () => ({ body: data.empty }),
  });
  assert.equal(env.presentedSize, "medium");
});
