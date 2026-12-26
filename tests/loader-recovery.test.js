"use strict";
// Невдалі версії, пошкоджений стан і перервані запуски: data-model.md «Переходи».
const test = require("node:test");
const assert = require("node:assert/strict");
const { runLoader, createGithub, createPhone, makeModule, realModule, minutes } = require("./helpers/load-loader");
const { runWidget, at } = require("./helpers/load-widget");
const schedule = require("./fixtures/schedule");

const NOW = at("10:00");
const LATER = NOW + minutes(60);
const app = { inWidget: false };
const good = makeModule("перша");
const fail = (text) => `throw new Error(${JSON.stringify(text)});`;

async function installed(defaults) {
  const phone = createPhone(createGithub(good), defaults);
  await phone.run({ now: NOW });
  return phone;
}

const wrap = (body) => `// eWidget module api=1 version=1.02\n${body}\n// ${"x".repeat(1200)}\n// eWidget module end\n`;

test("збій доставки не відхиляє версію, і наступна перевірка пробує знову", async () => {
  const second = makeModule("друга", { version: "1.02" });
  const damaged = {
    "код 404": { status: 404, body: "404: Not Found" }, "код 429": { status: 429, body: "" },
    "це не модуль віджета": { body: `<html>${"x".repeat(2000)}</html>` },
    "неприпустимий розмір": { body: "" }, "файл неповний": { body: second.slice(0, -30) },
    offline: { error: "offline" },
  };
  damaged["неприпустимий розмір "] = { body: second.replace("// eWidget module end", `// ${"x".repeat(1100000)}\n// eWidget module end`) };
  for (const [reason, answer] of Object.entries(damaged)) {
    const phone = await installed();
    phone.github.publish(second);
    phone.github.fail.raw = answer;
    const { texts, log } = await phone.run({ now: LATER });
    assert.ok(texts.includes("перша"), reason);
    assert.ok(log.includes(`Оновлення не перевірено: ${reason.trim()}`), log);
    assert.equal(phone.state().rejected, null);
    assert.equal(phone.modules().length, 1);
    delete phone.github.fail.raw;
    assert.ok((await phone.run({ now: LATER + minutes(60) })).texts.includes("друга"));
  }
});

const BROKEN = {
  "синтаксична помилка": [wrap("const = ;"), /./],
  "помилка імпорту": [makeModule("x", { version: "1.02", top: fail("імпорт") }), /імпорт/],
  "await на верхньому рівні": [makeModule("x", { version: "1.02", top: "await 1;" }), /./],
  "немає build": [makeModule("x", { version: "1.02", exports: "{}" }), /build/],
  "не віджет": [makeModule("x", { version: "1.02", result: "{ widget: {}, present: 'presentMedium' }" }), /віджет/],
  "нічого не повернуто": [makeModule("x", { version: "1.02", result: "undefined" }), /віджет/],
  "немає методу перегляду": [makeModule("x", { version: "1.02", result: "{ widget, present: 'presentHuge' }" }), /перегляд/],
  "чужий метод": [makeModule("x", { version: "1.02", result: "{ widget, present: 'addText' }" }), /перегляд/],
  "помилка в пробі": [makeModule("x", { version: "1.02", trialBody: fail("проба") }), /проба/],
  "нова угода": [makeModule("x", { version: "1.02", api: 2 }), /потрібен новий завантажувач/],
};

for (const [name, [text, reason]] of Object.entries(BROKEN)) {
  test(`версію відхилено, працює попередня: ${name}`, async () => {
    const phone = await installed();
    const active = phone.state().active;
    const revision = phone.github.publish(text);
    const { texts, env } = await phone.run({ now: LATER });
    assert.ok(texts.includes("перша"));
    assert.equal(env.completed, true);
    const state = phone.state();
    assert.deepEqual(state.active, active);
    assert.deepEqual([state.rejected.revision, state.rejected.version, state.seen, state.trial], [revision, "1.02", revision, null]);
    assert.match(state.rejected.reason, reason);
    assert.equal(phone.modules().length, 1);
  });
}

test("відхилений текст: у фоні не пробується, у застосунку пробується, інший установлюється", async () => {
  const phone = await installed();
  phone.keychain.set("trials", "0");
  const counted = makeModule("x", { version: "1.02", trialBody: `Keychain.set("trials", String(Number(Keychain.get("trials")) + 1)); ${fail("проба")}` });
  phone.github.publish(counted);
  const trials = () => Number(phone.keychain.get("trials"));
  await phone.run({ now: LATER });
  assert.equal(trials(), 1);
  assert.match((await phone.run({ now: LATER + minutes(60) })).log, /Версію v1\.02 \(\w{7}\) вже відхилено: проба/);
  assert.equal(phone.github.count.raw, 2);
  // Інша ревізія з тим самим текстом.
  phone.github.publish(counted);
  await phone.run({ now: LATER + minutes(120) });
  assert.equal(trials(), 1);
  await phone.run({ now: LATER + minutes(125), ...app });
  assert.equal(trials(), 2);
  phone.github.publish(makeModule("третя", { version: "1.03" }));
  assert.ok((await phone.run({ now: LATER + minutes(200) })).texts.includes("третя"));
  assert.equal(phone.state().rejected, null);
});

test("відкат у тому ж запуску, коли активна зламалася під час показу", async () => {
  const phone = await installed();
  const first = phone.state().active;
  const revision = phone.github.publish(makeModule("друга", { version: "1.02", realBody: fail("показ") }));
  const { texts, log } = await phone.run({ now: LATER });
  assert.ok(texts.includes("перша"));
  assert.match(log, /Версія v1\.02 \(\w{7}\) не працює: показ\. Повернуто v1\.01 \(\w{7}\)/);
  const state = phone.state();
  assert.deepEqual([state.active, state.previous, state.rejected.revision], [first, null, revision]);
  // У фоні та сама версія більше не ставиться.
  const { log: next } = await phone.run({ now: LATER + minutes(60) });
  assert.match(next, /вже відхилено/);
});

const both = async () => {
  const phone = createPhone(createGithub(makeModule("перша", { realBody: `if (Keychain.contains("broken")) ${fail("перша")}` })));
  await phone.run({ now: NOW });
  phone.github.publish(makeModule("друга", { version: "1.02", realBody: `if (Keychain.contains("broken")) ${fail("друга")}` }));
  await phone.run({ now: LATER });
  phone.keychain.set("broken", "1");
  return phone;
};

test("не працюють обидві версії: позачергова перевірка", async () => {
  const phone = await both();
  const before = phone.state();
  phone.github.publish(makeModule("третя", { version: "1.03" }));
  assert.ok((await phone.run({ now: LATER + minutes(1) })).texts.includes("третя"));
  assert.equal(phone.state().previous.file, before.active.file);
});

test("не працюють обидві версії й немає зв'язку: заглушка, стан не змінено", async () => {
  const phone = await both();
  const before = phone.state();
  Object.assign(phone.github.fail, { git: { error: "offline" }, api: { error: "offline" } });
  const { texts, env } = await phone.run({ now: LATER + minutes(1) });
  assert.ok(texts.includes("Віджет не запустився"));
  assert.equal(env.completed, true);
  const after = phone.state();
  assert.deepEqual([after.active, after.previous, after.rejected], [before.active, before.previous, before.rejected]);
  phone.keychain.delete("broken");
  assert.ok((await phone.run({ now: LATER + minutes(6) })).texts.includes("друга"));
});

test("відхилена версія не змінює даних віджета й не сповіщає", async () => {
  const phone = createPhone(createGithub(realModule()), { parameter: "4.2" });
  await phone.run({ now: NOW, respond: () => ({ body: schedule.empty }) });
  const data = () => JSON.stringify([...phone.files].filter(([name]) => !name.includes("ewidget-loader")));
  const direct = { files: phone.snapshot().files };
  phone.github.publish(realModule().replace("version=1.", "version=9.").replace("function circularWidget(", "function circularWidget(...x) { throw new Error('коло'); }\nfunction unused("));
  const { env } = await phone.run({ now: LATER, respond: () => ({ body: schedule.typical }) });
  assert.match(phone.state().rejected.reason, /коло/);
  // Стара версія помітила зміну й сповістила про неї рівно один раз.
  const expected = await runWidget({ now: LATER, parameter: "4.2", ...direct, respond: () => ({ body: schedule.typical }) });
  assert.deepEqual(env.scheduled.map((item) => item.identifier), expected.env.scheduled.map((item) => item.identifier));
  assert.equal(data(), JSON.stringify([...expected.env.files].filter(([name]) => !name.includes("ewidget-loader"))));
});

// ---------- Стан ----------

test("пошкоджений основний стан: береться копія", async () => {
  for (const text of ["", "{", "null", "[]", '{"version":2}', '{"version":1,"checkedAt":"x"}', '{"version":1,"checkedAt":1,"active":{"file":"../module-1-a.js"}}']) {
    const phone = await installed();
    phone.files.set(phone.path("state.json"), text);
    const { texts, env } = await phone.run({ now: NOW + minutes(1) });
    assert.ok(texts.includes("перша"), text);
    assert.equal(env.requests.length, 0, text);
  }
});

test("пошкоджено обидва файли стану: перший запуск", async () => {
  const phone = await installed();
  for (const name of ["state.json", "state.backup.json"]) phone.files.set(phone.path(name), "{");
  assert.ok((await phone.run({ now: NOW + minutes(1) })).texts.includes("перша"));
  assert.ok(phone.state().active);
});

test("файл активної версії зник: працює попередня або нове завантаження", async () => {
  const phone = await installed();
  phone.files.delete(phone.path(phone.state().active.file));
  assert.ok((await phone.run({ now: NOW + minutes(1) })).texts.includes("перша"));
  phone.github.publish(makeModule("друга", { version: "1.02" }));
  await phone.run({ now: LATER + minutes(1) });
  phone.files.delete(phone.path(phone.state().active.file));
  Object.assign(phone.github.fail, { git: { error: "offline" }, api: { error: "offline" } });
  assert.ok((await phone.run({ now: LATER + minutes(2) })).texts.includes("перша"));
});

test("переривання після будь-якої зміни на диску не ламає наступний запуск", async () => {
  let cut = 0;
  for (let killAfter = 1; killAfter < 50; killAfter++) {
    const phone = await installed();
    phone.github.publish(makeModule("друга", { version: "1.02" }));
    const { env } = await phone.run({ now: LATER, killAfter });
    if (!env.killed) break;
    cut += 1;
    // Після основного файлу стану може лишитися ще й обрізаний запис.
    for (const tear of [false, true]) {
      const { files } = phone.snapshot();
      if (tear) files.set(phone.path("state.json"), files.get(phone.path("state.json")).slice(0, 20));
      const offline = createGithub();
      Object.assign(offline.fail, { git: { error: "offline" }, api: { error: "offline" } });
      const calm = await runLoader({ github: offline, files, now: LATER + minutes(1) });
      assert.ok(calm.texts.some((text) => ["перша", "друга"].includes(text)), `після ${killAfter}`);
    }
    assert.ok((await phone.run({ now: LATER + minutes(60) })).texts.includes("друга"), `після ${killAfter}`);
  }
  assert.ok(cut >= 5, `перервано ${cut}`);
});

test("дві перервані проби відхиляють версію у фоні", async () => {
  const phone = await installed();
  const text = makeModule("друга", { version: "1.02", trialBody: "if (Keychain.contains('hang')) await new Promise(() => {});" });
  phone.github.publish(text);
  phone.keychain.set("hang", "1");
  for (const time of [LATER, LATER + minutes(60)]) {
    // Зависла проба ніколи не завершується: iOS зупиняє віджет.
    await Promise.race([phone.run({ now: time }), new Promise((resolve) => setTimeout(resolve, 100))]);
  }
  assert.equal(phone.state().trial.attempts, 2);
  const { texts } = await phone.run({ now: LATER + minutes(120) });
  assert.ok(texts.includes("перша"));
  assert.match(phone.state().rejected.reason, /перервано двічі/);
  phone.keychain.delete("hang");
  assert.ok((await phone.run({ now: LATER + minutes(125), ...app })).texts.includes("друга"));
});

test("одночасні запуски завершуються спільним робочим станом", async () => {
  for (const start of [async () => createPhone(createGithub(good)), async () => {
    const phone = await installed();
    phone.github.publish(makeModule("друга", { version: "1.02" }));
    return phone;
  }]) {
    const phone = await start();
    let seed = 0;
    const random = () => ((seed += 0.137) % 1);
    const results = await Promise.all([1, 2, 3].map(() => phone.run({ now: LATER, random })));
    // Під час оновлення сусідній віджет ще може показати збережену версію.
    for (const { texts } of results) assert.ok(["перша", "друга"].includes(texts[0]), texts[0]);
    const newest = phone.github.texts.get(phone.github.revision);
    assert.equal(phone.files.get(phone.path(phone.state().active.file)), newest);
    const { active, previous } = phone.state();
    assert.ok(phone.files.has(phone.path(active.file)));
    if (previous) {
      assert.ok(phone.files.has(phone.path(previous.file)));
      assert.notEqual(phone.files.get(phone.path(previous.file)), phone.files.get(phone.path(active.file)));
    }
  }
});

test("зайві файли версій видаляються за годину", async () => {
  const phone = await installed();
  const [old, fresh] = [phone.path(`module-${LATER - minutes(61)}-aaaa.js`), phone.path(`module-${LATER - minutes(30)}-bbbb.js`)];
  const foreign = phone.path("notes.txt");
  for (const name of [old, fresh, foreign]) phone.files.set(name, "x");
  phone.github.publish(makeModule("друга", { version: "1.02" }));
  await phone.run({ now: LATER });
  assert.deepEqual([old, fresh, foreign].map((name) => phone.files.has(name)), [false, true, true]);
  const { active, previous } = phone.state();
  for (const { file } of [active, previous]) assert.ok(phone.files.has(phone.path(file)));
});

test("диск не приймає запис: працює збережена версія", async () => {
  const phone = await installed();
  phone.github.publish(makeModule("друга", { version: "1.02" }));
  assert.ok((await phone.run({ now: LATER, failWrites: true })).texts.includes("перша"));
  // Не записується лише стан: нову версію видно, хоч вона й не збережеться.
  const { texts } = await phone.run({ now: LATER, failWrites: (name) => name.includes("state") });
  assert.ok(texts.includes("друга"));
  assert.ok((await runLoader({ github: createGithub(good), now: NOW, failWrites: true })).texts.includes("Віджет ще не завантажено"));
});
