"use strict";
// Заглушки, сповіщення й журнал: contracts/loader-behavior.md.
const test = require("node:test");
const assert = require("node:assert/strict");
const { runLoader, createGithub, createPhone, makeModule, minutes } = require("./helpers/load-loader");
const { at } = require("./helpers/load-widget");

const NOW = at("10:00");
const LATER = NOW + minutes(60);
const NOTICES = { constants: { UPDATE_NOTICES: true } };
const fail = (text) => `throw new Error(${text});`;
const offline = () => Object.assign(createGithub(), { fail: { git: { error: "offline" }, api: { error: "offline" } } });

async function installed(defaults) {
  const phone = createPhone(createGithub(makeModule("перша")), defaults);
  await phone.run({ now: NOW });
  return phone;
}

const FAMILIES = ["medium", "small", "accessoryCircular", "accessoryRectangular", "accessoryInline", "large"];
const nodes = (node) => [node, ...(node.children ?? []).flatMap(nodes)];

test("заглушки в усіх розмірах: текст, повтор за 5 хвилин, посилання", async () => {
  const first = { full: ["Віджет ще не завантажено", "Під'єднайтеся до інтернету й запустіть скрипт у Scriptable"], lock: ["Немає віджета"] };
  const broken = { full: ["Віджет не запустився", "Спробуємо ще раз за 5 хвилин"], lock: ["Помилка віджета"] };
  for (const [texts, broke] of [[first, false], [broken, true]]) {
    for (const family of [...FAMILIES, null]) {
      const phone = createPhone(broke ? createGithub(makeModule("x", { realBody: fail("'x'") })) : offline());
      const options = family ? { family } : { inWidget: false };
      const result = await phone.run({ now: NOW, ...options });
      const lock = family?.startsWith("accessory");
      assert.deepEqual(result.texts, lock ? texts.lock : texts.full, family);
      assert.equal(result.widget.refreshAfterDate.getTime(), NOW + minutes(5));
      assert.equal(result.widget.url, "scriptable:///run/eWidget");
      assert.equal(result.env.presentedSize, family ? undefined : "medium");
      for (const item of nodes(result.widget).filter((node) => node.type === "text")) {
        // Довгий напис переноситься й за потреби зменшується.
        assert.ok(item.minimumScaleFactor <= 0.7);
        assert.equal(item.lineLimit, 0);
      }
    }
  }
});

const sent = ({ env }) => env.scheduled.filter((item) => item.identifier.startsWith("ewidget-loader"));

test("невстановлене оновлення: сповіщення лише розробнику й один раз", async () => {
  for (const body of [{ trialBody: fail("'проба'") }, { realBody: fail("'показ'") }]) {
    const text = makeModule("друга", { version: "1.02", ...body });
    const quiet = await installed();
    quiet.github.publish(text);
    assert.equal(sent(await quiet.run({ now: LATER })).length, 0);

    const phone = await installed(NOTICES);
    phone.github.publish(text);
    const [push, ...rest] = sent(await phone.run({ now: LATER }));
    assert.equal(rest.length, 0);
    assert.deepEqual([push.title, push.body, push.sound, push.openURL], ["Оновлення v1.02 не встановлено", "Працює v1.01", null, "https://github.com/jalexsir/eWidget"]);
    phone.github.publish(text);
    for (const options of [{ now: LATER + minutes(60) }, { now: LATER + minutes(66), inWidget: false }]) {
      assert.equal(sent(await phone.run(options)).length, 0);
    }
    phone.github.publish(makeModule("третя", { version: "1.03", ...body }));
    assert.equal(sent(await phone.run({ now: LATER + minutes(130) })).length, 1);
  }
});

test("застарілий завантажувач: сповіщення всім, один раз", async () => {
  const phone = await installed();
  phone.github.publish(makeModule("друга", { version: "2.00", api: 2 }));
  const result = await phone.run({ now: LATER });
  const [push, ...rest] = sent(result);
  assert.equal(rest.length, 0);
  assert.deepEqual([push.title, push.body, push.sound], ["Потрібно оновити скрипт", "Нова версія віджета потребує заміни скрипта в Scriptable", null]);
  assert.equal(push.openURL, "https://github.com/jalexsir/eWidget#update-loader");
  assert.match(result.log, /Версія v2\.00 \(\w{7}\) потребує нового завантажувача: замініть скрипт на eWidget-loader\.js з репозиторію/);
  assert.equal(sent(await phone.run({ now: LATER + minutes(60) })).length, 0);
  assert.equal(sent(await phone.run({ now: LATER + minutes(66), inWidget: false })).length, 0);
});

test("одночасні запуски надсилають одне сповіщення", async () => {
  const phone = await installed(NOTICES);
  phone.github.publish(makeModule("друга", { version: "1.02", trialBody: fail("'проба'") }));
  const results = await Promise.all([phone.run({ now: LATER }), phone.run({ now: LATER })]);
  assert.equal(results.flatMap(sent).length, 1);
});

test("збій доставки не сповіщає, заборонені сповіщення не заважають віджету", async () => {
  const phone = await installed(NOTICES);
  phone.github.publish(makeModule("друга", { version: "1.02", trialBody: fail("'проба'") }));
  phone.github.fail.raw = { status: 500, body: "" };
  assert.equal(sent(await phone.run({ now: LATER })).length, 0);
  delete phone.github.fail.raw;
  const { texts } = await phone.run({ now: LATER + minutes(60), denyNotifications: true });
  assert.ok(texts.includes("перша"));
});

test("журнал: один рядок про перевірку й один про версію", async () => {
  const phone = await installed();
  assert.equal((await phone.run({ now: NOW + minutes(1) })).env.logs.length, 1);
  assert.equal((await phone.run({ now: LATER })).env.logs.length, 2);
  phone.github.publish(makeModule("друга", { version: "1.02", trialBody: fail("'проба'") }));
  const { env } = await phone.run({ now: LATER + minutes(60) });
  assert.equal(env.logs.length, 2);
  assert.match(env.logs[0], /Версію v1\.02 \(\w{7}\) відхилено: проба/);
  assert.match(env.logs[1], /Працює версія v1\.01 \(\w{7}\)/);
});

test("у журналі, стані й сповіщеннях немає параметра, адреси та ключа", async () => {
  const leak = "`не вийшло ${args.widgetParameter} / ${args.widgetParameter.split(';')[0]} / ${encodeURIComponent('Хрещатик, 12')} / ${Keychain.get('ewidget.alertsKey')} ${'я'.repeat(400)}`";
  for (const body of [{ trialBody: fail(leak) }, { realBody: fail(leak) }]) {
    const phone = await installed({ ...NOTICES, parameter: "Хрещатик, 12;SECRETKEY" });
    phone.keychain.set("ewidget.alertsKey", "OLDSECRET");
    phone.github.publish(makeModule("друга", { version: "1.02", ...body }));
    const { env, log } = await phone.run({ now: LATER });
    const { reason } = phone.state().rejected;
    assert.match(reason, /не вийшло/);
    assert.ok(reason.length <= 200, String(reason.length));
    const visible = JSON.stringify([log, phone.state(), phone.state("state.backup.json"), env.scheduled]);
    for (const secret of ["Хрещатик", "SECRET", encodeURIComponent("Хрещатик")]) assert.ok(!visible.includes(secret), secret);
  }
});

test("ключ із SETTINGS теж не потрапляє в журнал", async () => {
  const constants = { SETTINGS: { ALERTS_API_KEY: "SECRETKEY", GROUP: "Хрещатик, 12" } };
  const { log } = await runLoader({ github: createGithub(makeModule("x", { trialBody: fail("JSON.stringify(settings)") })), now: NOW, constants });
  assert.match(log, /відхилено/);
  assert.doesNotMatch(log, /SECRETKEY|Хрещатик/);
});
