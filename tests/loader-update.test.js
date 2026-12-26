"use strict";
// Перевірка й установлення версій: contracts/github-source.md, data-model.md «Коли потрібна перевірка».
const test = require("node:test");
const assert = require("node:assert/strict");
const { runLoader, createGithub, createPhone, makeModule, realModule, minutes } = require("./helpers/load-loader");
const { runWidget, at } = require("./helpers/load-widget");
const schedule = require("./fixtures/schedule");

const NOW = at("10:00");
const total = ({ count }) => count.git + count.api + count.raw;
const app = { inWidget: false };

test("перший запуск завантажує модуль і показує віджет", async () => {
  const phone = createPhone(createGithub(makeModule("перша")));
  const { env, texts, log } = await phone.run({ now: NOW });
  assert.ok(texts.includes("перша"));
  assert.ok(env.widget && env.completed);
  assert.deepEqual(phone.github.count, { git: 1, api: 0, raw: 1 });
  const state = phone.state();
  assert.equal(state.active.revision, phone.github.revision);
  assert.equal(state.active.version, "1.01");
  assert.match(state.active.file, /^module-\d+-[a-z0-9]+\.js$/);
  assert.deepEqual([state.version, state.previous, state.rejected, state.trial, state.checkedAt, state.seen], [1, null, null, null, NOW, phone.github.revision]);
  assert.deepEqual(phone.state("state.backup.json"), state);
  assert.match(log, new RegExp(`Працює версія v1.01 \\(${state.active.revision.slice(0, 7)}\\)`));
});

test("інтервал: 60 хвилин у віджеті, 5 у застосунку", async () => {
  for (const [options, limit] of [[{}, 60], [app, 5]]) {
    const phone = createPhone(createGithub(makeModule("перша")));
    await phone.run({ now: NOW });
    const before = total(phone.github);
    await phone.run({ now: NOW + minutes(limit) - 1, ...options });
    assert.equal(total(phone.github), before);
    await phone.run({ now: NOW + minutes(limit), ...options });
    assert.equal(total(phone.github), before + 1);
  }
});

test("CHECK_MINUTES змінює лише фоновий інтервал", async () => {
  const phone = createPhone(createGithub(makeModule("перша")), { constants: { CHECK_MINUTES: 20 } });
  await phone.run({ now: NOW });
  await phone.run({ now: NOW + minutes(19) });
  assert.equal(phone.github.count.git, 1);
  await phone.run({ now: NOW + minutes(20) });
  assert.equal(phone.github.count.git, 2);
});

test("годинник переведено назад: перевірка виконується", async () => {
  const phone = createPhone(createGithub(makeModule("перша")));
  await phone.run({ now: NOW });
  await phone.run({ now: NOW - minutes(1) });
  assert.equal(phone.github.count.git, 2);
});

test("та сама ревізія: файл не завантажується", async () => {
  const phone = createPhone(createGithub(makeModule("перша")));
  await phone.run({ now: NOW });
  const { log } = await phone.run({ now: NOW + minutes(60) });
  assert.equal(phone.github.count.raw, 1);
  assert.match(log, /Оновлень немає/);
});

test("нова версія видна в тому ж запуску, стара лишається попередньою", async () => {
  const phone = createPhone(createGithub(makeModule("перша")));
  await phone.run({ now: NOW });
  const first = phone.state().active;
  const revision = phone.github.publish(makeModule("друга", { version: "1.02" }));
  const { texts, log } = await phone.run({ now: NOW + minutes(60) });
  assert.ok(texts.includes("друга"));
  assert.deepEqual(phone.state().previous, first);
  assert.equal(phone.state().active.revision, revision);
  assert.ok(phone.github.urls.includes(`https://raw.githubusercontent.com/jalexsir/eWidget/${revision}/eWidget.js`));
  assert.match(log, /Оновлено: v1\.01 \(\w{7}\) → v1\.02 \(\w{7}\)/);
});

test("нова ревізія з тим самим текстом не створює файла", async () => {
  const phone = createPhone(createGithub(makeModule("перша")));
  await phone.run({ now: NOW });
  const modules = phone.modules();
  const revision = phone.github.publish(makeModule("перша"));
  await phone.run({ now: NOW + minutes(60) });
  assert.deepEqual(phone.modules(), modules);
  assert.equal(phone.state().seen, revision);
  await phone.run({ now: NOW + minutes(120) });
  assert.equal(phone.github.count.raw, 2);
});

test("запасний спосіб отримати ревізію", async () => {
  for (const git of [{ error: "offline" }, { status: 500, body: "" }, { body: "<html>" }]) {
    const phone = createPhone(createGithub(makeModule("перша")));
    phone.github.fail.git = git;
    const { env, texts } = await phone.run({ now: NOW });
    assert.ok(texts.includes("перша"));
    assert.equal(phone.github.count.api, 1);
    assert.equal(env.requests.find(({ url }) => url.includes("api.github")).headers.Accept, "application/vnd.github.sha");
  }
});

test("збій перевірки показує збережену версію й теж відлічує інтервал", async () => {
  const phone = createPhone(createGithub(makeModule("перша")));
  await phone.run({ now: NOW });
  Object.assign(phone.github.fail, { git: { error: "offline" }, api: { error: "offline" } });
  const { texts, log } = await phone.run({ now: NOW + minutes(60) });
  assert.ok(texts.includes("перша"));
  assert.match(log, /Оновлення не перевірено/);
  const before = total(phone.github);
  await phone.run({ now: NOW + minutes(64), ...app });
  assert.equal(total(phone.github), before);
});

test("час перевірки записано до першого запиту", async () => {
  const phone = createPhone(createGithub(makeModule("перша")));
  await phone.run({ now: NOW });
  let checkedAt;
  const { respond } = phone.github;
  phone.github.respond = (url) => { checkedAt ??= phone.state().checkedAt; return respond(url); };
  await phone.run({ now: NOW + minutes(60) });
  assert.equal(checkedAt, NOW + minutes(60));
});

test("запити: лише HTTPS, без параметра й ключа, з малим очікуванням", async () => {
  const github = createGithub(makeModule("перша"));
  github.fail.git = { error: "offline" };
  const { env } = await runLoader({ github, now: NOW, parameter: "Хрещатик, 12;SECRETKEY", keychain: new Map([["ewidget.alertsKey", "SECRETKEY"]]) });
  assert.equal(env.requests.length, 3);
  assert.deepEqual(env.requests.map((item) => item.timeout), [4, 4, 7]);
  for (const { url, headers } of env.requests) {
    assert.ok(url.startsWith("https://"));
    assert.doesNotMatch(decodeURIComponent(url) + JSON.stringify(headers), /Хрещатик|SECRET/);
  }
});

// ---------- Справжній модуль ----------

const FAMILIES = [["medium", "medium"], ["small", "small"], ["accessoryCircular", "circular"], ["accessoryRectangular", "rectangular"]];
const copy = (map) => Object.assign(new Map(map), map.folders && { folders: new Set(map.folders) });
const look = (widget) => JSON.stringify(widget);
const pushes = (env) => env.scheduled.map(({ identifier, title, body, nextTriggerDate }) => [identifier, title, body, nextTriggerDate && nextTriggerDate.getTime()]);

test("через завантажувач той самий віджет і ті самі сповіщення", async () => {
  const respond = () => ({ body: schedule.typical });
  for (const [family, size] of FAMILIES) {
    for (const inWidget of [true, false]) {
      const files = new Map();
      await runWidget({ now: at("09:00"), parameter: "4.2", files, respond: () => ({ body: schedule.empty }) });
      const place = inWidget ? { parameter: "4.2", family } : { inWidget, query: { queue: "4.2", size } };
      const direct = await runWidget({ now: NOW, files: copy(files), respond, ...place });
      const loaded = await runLoader({ github: createGithub(realModule()), now: NOW, files: copy(files), respond, ...place });
      assert.equal(look(loaded.widget), look(direct.widget));
      assert.ok(pushes(direct.env).length > 0);
      assert.deepEqual(pushes(loaded.env), pushes(direct.env));
      assert.equal(loaded.env.presentedSize, inWidget ? undefined : size);
      assert.equal(loaded.env.completed, true);
      assert.equal(loaded.env.requests.filter(({ url }) => url.includes("svitlo")).length, 1);
    }
  }
});

test("Script.complete викликано й тоді, коли показати нічого", async () => {
  const github = createGithub();
  Object.assign(github.fail, { git: { error: "offline" }, api: { error: "offline" } });
  for (const options of [{}, app]) assert.equal((await runLoader({ github, now: NOW, ...options })).env.completed, true);
});

// ---------- Гілки ----------

test("тестовий скрипт бере іншу гілку й має власну теку", async () => {
  const github = createGithub(makeModule("основна"));
  github.publish(makeModule("тестова", { version: "1.02" }), "004-auto/новий_вигляд");
  const main = createPhone(github);
  const constants = { BRANCH: "004-auto/новий_вигляд" };
  await main.run({ now: NOW });
  const saved = JSON.stringify(main.state());
  assert.ok((await main.run({ now: NOW, constants })).texts.includes("тестова"));
  assert.equal(JSON.stringify(main.state()), saved);
  const folders = [...main.files.folders].filter((name) => name.includes("loader"));
  assert.deepEqual(folders, ["/documents/ewidget-loader", "/documents/ewidget-loader-004-auto-------------"]);
  assert.ok((await main.run({ now: NOW })).texts.includes("основна"));

  github.fail.git = { error: "offline" };
  assert.ok((await main.run({ now: NOW + minutes(60), constants })).texts.includes("тестова"));
});

test("гілка зі схожою назвою не плутається", async () => {
  const github = createGithub(makeModule("основна"));
  github.publish(makeModule("чужа"), "main-old");
  github.publish(makeModule("чужа"), "x/main");
  assert.ok((await runLoader({ github, now: NOW })).texts.includes("основна"));
});

test("два скрипти зі спільними даними сповіщають один раз", async () => {
  const github = createGithub(realModule());
  github.publish(`${realModule().replace("// eWidget module end", "// інша\n// eWidget module end")}`, "test");
  const phone = createPhone(github, { parameter: "4.2" });
  const both = async (now, body) => {
    const sent = [];
    for (const BRANCH of ["main", "test"]) {
      const { env } = await phone.run({ now, constants: { BRANCH }, respond: () => ({ body }) });
      sent.push(...env.scheduled.filter((item) => item.title.startsWith("Графік змінено")));
    }
    return sent.length;
  };
  assert.equal(await both(at("09:00"), schedule.empty), 0);
  assert.equal(await both(at("10:10"), schedule.typical), 1);
});
