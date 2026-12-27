"use strict";
// Угода між завантажувачем і модулем: specs/004-auto-update-loader/contracts/module-api.md.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { loadWidget, runWidget, at } = require("./helpers/load-widget");
const { createScriptable, textsOf } = require("./helpers/scriptable-mock");
const schedule = require("./fixtures/schedule");

const source = fs.readFileSync(path.join(__dirname, "..", "eWidget.js"), "utf8");
const online = (url) => ({ body: url.includes("ukrainealarm") ? [] : schedule.typical });
const base = { now: at("10:10"), parameter: "4.2;SECRETKEY", respond: online };
const FAMILIES = { medium: "presentMedium", small: "presentSmall", accessoryCircular: "presentAccessoryCircular", accessoryRectangular: "presentAccessoryRectangular" };

// Справжній importModule, без тестового входу.
function importWidget(options = {}) {
  const env = createScriptable({ ...base, ...options });
  env.files.set("/documents/module.js", source);
  const before = env.files.size;
  const loaded = env.globals.importModule("/documents/module.js");
  return { env, loaded, before };
}

test("перший і останній рядки", () => {
  const lines = source.trimEnd().split(/\r?\n/);
  assert.match(lines[0], /^\/\/ eWidget module api=1 version=\d+\.\d\d$/);
  assert.equal(lines.at(-1), "// eWidget module end");
});

test("імпорт лише оголошує build", () => {
  const { env, loaded, before } = importWidget();
  assert.deepEqual(Object.keys(loaded), ["build"]);
  assert.equal(typeof loaded.build, "function");
  assert.equal(env.requests.length, 0);
  assert.equal(env.files.size, before);
  assert.equal(env.keychain.size, 0);
  assert.equal(env.widget, null);
});

test("build повертає віджет і метод перегляду для кожного розміру", async () => {
  for (const [family, method] of Object.entries(FAMILIES)) {
    const { env, loaded } = importWidget({ family });
    const { widget, present } = await loaded.build({ settings: {} });
    assert.equal(present, method);
    assert.equal(typeof widget[present], "function");
    assert.equal(typeof widget.addText, "function");
    assert.ok(widget.refreshAfterDate);
    // Показ і завершення належать завантажувачу.
    assert.deepEqual([env.widget, env.presented, env.completed], [null, null, false]);
  }
  const { widget, present } = await importWidget({ family: "large" }).loaded.build({});
  assert.equal(present, "presentMedium");
  assert.match(textsOf(widget).join(), /Підтримуються/);
});

test("помилка коду викидається", async () => {
  const { loaded } = importWidget({ random: () => { throw new Error("зламалось"); }, respond: () => ({ body: schedule.empty }) });
  await assert.rejects(loaded.build({ settings: {} }), /зламалось/);
});

test("без мережі, графіка чи адреси є звичайний віджет", async () => {
  const build = async (options) => textsOf((await importWidget(options).loaded.build({ settings: {} })).widget);
  assert.ok((await build({ respond: () => ({ error: "offline" }) })).includes("Не вдалося отримати дані"));
  assert.ok((await build({ parameter: "" })).includes("Вкажіть чергу або адресу"));
  assert.ok((await build({ respond: () => ({ body: null }) })).includes("Не вдалося отримати дані"));
});

test("settings змінюють відомі поля CONFIG, невідомі ігноруються", async () => {
  const build = async (settings) => {
    const { env, loaded } = importWidget({ parameter: "" });
    const { widget } = await loaded.build({ settings });
    return { env, widget, texts: textsOf(widget) };
  };
  const colored = await build({ GROUP: "4.2", THEME_COLOR: "34C759", NEW_FIELD: 1, toString: "x" });
  const plain = await build({ GROUP: "4.2" });
  assert.ok(colored.texts.some((text) => text.startsWith("черга 4.2")));
  const gradient = ({ widget }) => widget.children[0].backgroundGradient.colors.map((item) => item.hex);
  assert.deepEqual(gradient(plain), ["FADE4C", "F0BC44"]);
  assert.notDeepEqual(gradient(colored), gradient(plain));
  assert.ok((await build(undefined)).texts.includes("Вкажіть чергу або адресу"));
});

// ---------- Пробна побудова ----------

const LAYOUTS = ["scheduleWidget", "smallWidget", "circularWidget", "rectangularWidget"];

test("проба не змінює файлів, Keychain і сповіщень", async () => {
  const files = new Map();
  await runWidget({ ...base, now: at("09:00"), files, respond: () => ({ body: schedule.empty }) });
  const saved = JSON.stringify([...files]);
  const old = { identifier: "ewidget-4.2-reminder-old", nextTriggerDate: new Date(at("23:00")) };
  const { api, env } = await loadWidget({ ...base, files, parameter: "4.2;OTHER", keychain: new Map([["ewidget.queue", "1.1"]]), pending: [old] });
  const { widget } = await api.build({ settings: {}, trial: true });
  assert.ok(textsOf(widget).includes("Відсутнє"));
  assert.equal(JSON.stringify([...files]), saved);
  assert.deepEqual([...env.keychain], [["ewidget.queue", "1.1"]]);
  assert.deepEqual([env.scheduled.length, env.removed.length, env.pending.length], [0, 0, 1]);
});

test("build після проби не повторює запитів і сповіщає рівно один раз", async () => {
  for (const [parameter, respond] of [["4.2;KEY", online], ["4.2;KEY", () => ({ error: "offline" })]]) {
    const files = new Map();
    await runWidget({ ...base, parameter, now: at("09:00"), files, respond: () => ({ body: schedule.empty }) });
    const direct = await runWidget({ ...base, parameter, files: Object.assign(new Map(files), { folders: files.folders }), respond });
    const { api, env } = await loadWidget({ ...base, parameter, files, respond });
    await api.build({ settings: {}, trial: true });
    const requested = env.requests.length;
    const { widget } = await api.build({ settings: {} });
    assert.equal(env.requests.length, requested);
    assert.deepEqual(env.requests.map((item) => item.url), direct.env.requests.map((item) => item.url));
    assert.deepEqual(textsOf(widget), textsOf(direct.widget));
    const sent = (list) => list.map((item) => [item.identifier, item.title, item.body]);
    assert.deepEqual(sent(env.scheduled), sent(direct.env.scheduled));
    assert.deepEqual([...files], [...direct.env.files]);
  }
});

test("проба для київської адреси теж не повторює запитів", async () => {
  const states = require("../tools/preview-states").kyiv({ at });
  for (const [name, build] of states) {
    let compared = 0;
    const run = async (options) => {
      const files = options.files ?? new Map();
      const copy = Object.assign(new Map(files), files.folders ? { folders: new Set(files.folders) } : {});
      const direct = await runWidget({ ...options, files: copy });
      const { api, env } = await loadWidget({ ...options, files });
      await api.build({ settings: {}, trial: true });
      const { widget } = await api.build({ settings: {} });
      assert.deepEqual(env.requests.map((item) => item.url), direct.env.requests.map((item) => item.url), name);
      assert.deepEqual(textsOf(widget), textsOf(direct.widget), name);
      compared += 1;
      return { widget };
    };
    await build(run);
    assert.ok(compared);
  }
});

test("проба будує всі чотири розкладки й помічає помилку в будь-якій", async () => {
  for (const name of LAYOUTS) {
    for (const family of Object.keys(FAMILIES)) {
      const broken = source.replace(new RegExp(`function ${name}\\(([^)]*)\\) \\{`), (line) => `${line} throw new Error("${name}");`);
      assert.notEqual(broken, source, name);
      const { env } = importWidget({ family });
      env.files.set("/documents/broken.js", broken);
      const loaded = env.globals.importModule("/documents/broken.js");
      await assert.rejects(loaded.build({ settings: {}, trial: true }), new RegExp(name));
    }
  }
});

test("проба повертає розмір поточного віджета", async () => {
  for (const [family, method] of Object.entries(FAMILIES)) {
    const { loaded } = importWidget({ family });
    const trial = await loaded.build({ settings: {}, trial: true });
    const real = await loaded.build({ settings: {} });
    assert.equal(trial.present, method);
    assert.equal(trial.widget.url, real.widget.url);
    assert.deepEqual(textsOf(trial.widget), textsOf(real.widget));
  }
});
