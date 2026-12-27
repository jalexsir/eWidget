"use strict";
// Перехід зі скрипта, вставленого цілком, на завантажувач.
const test = require("node:test");
const assert = require("node:assert/strict");
const { createGithub, createPhone, makeModule, loaderSource, realModule, minutes } = require("./helpers/load-loader");
const { runWidget, at } = require("./helpers/load-widget");
const schedule = require("./fixtures/schedule");
const states = require("../tools/preview-states");

const respond = () => ({ body: schedule.typical });

test("дані, Keychain і нагадування Івано-Франківська лишаються чинними", async () => {
  const phone = createPhone(createGithub(realModule()), { parameter: "4.2;KEY" });
  const { files, keychain } = phone;
  await runWidget({ now: at("08:00"), parameter: "4.2;KEY", files, keychain, phone: phone.phone, respond });
  const reminders = phone.phone.pending.map((item) => item.identifier);
  assert.ok(reminders.length);
  const { env, texts } = await phone.run({ now: at("08:10"), respond });
  assert.ok(texts.includes("Є світло"));
  assert.equal(env.scheduled.length, 0);
  assert.equal(env.removed.length, 0);
  assert.deepEqual(phone.phone.pending.map((item) => item.identifier), reminders);
  // Застосунок бере місце, яке зберіг попередній скрипт.
  const opened = await phone.run({ now: at("08:11"), respond, inWidget: false, parameter: null });
  assert.ok(opened.texts.some((text) => text.startsWith("черга 4.2")));
});

test("дані Києва лишаються чинними, перший запуск не сповіщає", async () => {
  for (const [name, build] of states.kyiv({ at })) {
    const seen = [];
    await build(async (options) => { seen.push(options); return runWidget(options); });
    const last = seen.at(-1);
    const phone = createPhone(createGithub(realModule()));
    const shared = { ...last, files: phone.files, keychain: phone.keychain, phone: phone.phone };
    const before = await runWidget(shared);
    const { env, widget } = await phone.run({ ...shared, constants: { SETTINGS: last.config ?? {} } });
    assert.equal(JSON.stringify(widget), JSON.stringify(before.widget), name);
    assert.equal(env.scheduled.length, 0, name);
  }
});

test("SETTINGS діють і після оновлення модуля, нове поле не потребує нового завантажувача", async () => {
  const phone = createPhone(createGithub(realModule()), { parameter: "4.2", constants: { SETTINGS: { THEME_COLOR: "34C759", NEW_FIELD: "нове" } } });
  const first = await phone.run({ now: at("10:10"), respond });
  phone.github.publish(realModule().replace("version=1.", "version=9.").replace("const CONFIG = {", "const CONFIG = {\n  NEW_FIELD: \"\",")
    .replace("return { widget: draw(), present", "console.log(CONFIG.NEW_FIELD);\n    return { widget: draw(), present"));
  const second = await phone.run({ now: at("10:10") + minutes(60), respond });
  const gradient = ({ widget }) => JSON.stringify(widget.children[0].backgroundGradient);
  assert.equal(gradient(first), gradient(second));
  assert.notEqual(gradient(first), gradient(await runWidget({ now: at("10:10"), parameter: "4.2", respond })));
  assert.match(second.log, /нове/);
});

test("у репозиторії завантажувач має стандартні значення й попередження", () => {
  const source = loaderSource();
  assert.match(source, /^const CHECK_MINUTES = 60;/m);
  assert.match(source, /^const UPDATE_NOTICES = false;/m);
  assert.match(source, /^const BRANCH = "main";/m);
  const [, settings] = /^const SETTINGS = \{([^]*?)\n\};/m.exec(source);
  assert.ok(settings.split(/\r?\n/).every((line) => !line.trim() || line.trim().startsWith("//")));
  const intro = source.slice(0, source.indexOf("const SETTINGS"));
  for (const word of ["без підтвердження", "адрес", "ключ", "CONFIG", "SETTINGS"]) assert.ok(intro.includes(word), word);
});

test("SETTINGS завантажувача модуль не може змінити", async () => {
  const phone = createPhone(createGithub(makeModule("перша", { trialBody: "settings.X = 2;" })), { constants: { SETTINGS: { X: 1 } } });
  assert.ok((await phone.run({ now: at("10:00") })).texts.includes('settings {"X":1}'));
});
