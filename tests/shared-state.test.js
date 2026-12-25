"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { runWidget, at } = require("./helpers/load-widget");
const data = require("./fixtures/schedule");
const alerts = require("./fixtures/alerts");

const FAMILIES = ["medium", "small", "accessoryCircular", "accessoryRectangular"];
const isAlert = (url) => url.includes("ukrainealarm");

// Один телефон: спільні файли, Keychain і сповіщення для всіх віджетів.
function createPhone() {
  const shared = { files: new Map(), keychain: new Map(), phone: { pending: [] } };
  const run = (clock, respond, options = {}) =>
    runWidget({ now: at(clock), parameter: "4.2;KEY", respond, ...shared, ...options });
  // Відповіді надходять усім віджетам одночасно.
  const together = async (clock, respond, families = FAMILIES) => {
    let release;
    const gate = new Promise((resolve) => { release = resolve; });
    const runs = families.map((family) => run(clock, async (url) => { await gate; return respond(url); }, { family }));
    setTimeout(release, 5);
    return Promise.all(runs);
  };
  return { run, together, ...shared };
}

const answers = (schedule, alert = alerts.none) => (url) => (isAlert(url) ? alert : { body: schedule });
const respondWith = (schedule, alert = { body: alerts.none }) => answers(schedule, alert);
const changesOf = (results) => results.flatMap(({ env }) => env.scheduled.filter((item) => !item.nextTriggerDate));

test("одночасні оновлення дають одне сповіщення про зміну", async () => {
  const phone = createPhone();
  await phone.run("10:00", respondWith(data.today("17:00-20:30")));
  assert.equal(changesOf(await phone.together("10:10", respondWith(data.typical))).length, 1);
});

test("ідентифікатор залежить від зміни, а не від часу", async () => {
  const idOf = async (clock, before, after) => {
    const phone = createPhone();
    await phone.run("10:00", respondWith(before));
    return changesOf([await phone.run(clock, respondWith(after))])[0].identifier;
  };
  const first = data.today("17:00-20:30");
  const id = await idOf("10:10", first, data.typical);
  assert.match(id, /^ewidget-4\.2-today-2026-12-25-/);
  assert.equal(await idOf("10:12", first, data.typical), id);
  assert.notEqual(await idOf("10:10", first, data.today("18:00-20:30")), id);
  assert.notEqual(await idOf("10:10", data.today("16:00-20:30"), data.typical), id);
});

test("одночасні оновлення роблять один запит тривог, і всі бачать тривогу", async () => {
  const phone = createPhone();
  // Графік відповідає трохи пізніше за тривоги.
  const respond = async (url) => {
    if (!isAlert(url)) await new Promise((resolve) => { setTimeout(resolve, 5); });
    return isAlert(url) ? { body: alerts.red } : { body: data.typical };
  };
  const results = await phone.together("10:10", respond, ["medium", "medium", "medium"]);
  assert.equal(results.flatMap(({ env }) => env.requests).filter(({ url }) => isAlert(url)).length, 1);
  for (const { texts } of results) assert.ok(texts.includes("Ракетна небезпека!"));
});

test("якщо інший віджет ще чекає відповіді, попередня тривога лишається", async () => {
  const phone = createPhone();
  await phone.run("10:05", respondWith(data.typical, { body: alerts.red }));
  let release;
  const slow = new Promise((resolve) => { release = resolve; });
  const first = phone.run("10:10", async (url) => { if (isAlert(url)) await slow; return respondWith(data.typical)(url); });
  const second = await phone.run("10:10", respondWith(data.typical));
  assert.ok(second.texts.includes("Ракетна небезпека!"));
  assert.equal(second.widget.refreshAfterDate.getTime(), at("10:11"));
  release();
  assert.ok(!(await first).texts.includes("Ракетна небезпека!"));
});

test("збій після позначки запиту не скидає тривогу", async () => {
  const phone = createPhone();
  await phone.run("10:05", respondWith(data.typical, { body: alerts.red }));
  const { texts } = await phone.run("10:10", respondWith(data.typical, { error: "offline" }));
  assert.ok(texts.includes("Ракетна небезпека!") && texts.includes("Перевірено 10:05"));
});

// ---------- Чотири розміри разом ----------

const CHANGED = data.today("17:00-20:30", "22:00-23:00");
const reminders = (phone) => phone.phone.pending.map((item) => item.identifier).sort();

for (const mode of ["послідовно", "одночасно"]) {
  test(`чотири розміри ${mode}: одне сповіщення, нагадування без дублікатів`, async () => {
    const phone = createPhone();
    const update = async (clock, respond) => {
      if (mode === "одночасно") return phone.together(clock, respond);
      const results = [];
      for (const family of FAMILIES) results.push(await phone.run(clock, respond, { family }));
      return results;
    };
    await update("10:00", respondWith(data.today("17:00-20:30")));
    const before = reminders(phone);
    assert.ok(before.length > 0);
    assert.equal(new Set(before).size, before.length);

    const results = await update("10:15", respondWith(CHANGED));
    assert.equal(new Set(changesOf(results).map((item) => item.identifier)).size, 1);
    assert.equal(changesOf(results).length, 1);
    const after = reminders(phone);
    assert.equal(new Set(after).size, after.length);
    assert.ok(after.length > before.length);
    assert.equal(results.flatMap(({ env }) => env.requests).filter(({ url }) => isAlert(url)).length, 1);
  });
}

test("чотири розміри показують той самий стан, період і тривогу", async () => {
  const phone = createPhone();
  const [medium, small, circular, rectangular] = await phone.together("10:10", respondWith(data.typical, { body: alerts.red }));
  assert.ok(["Відсутнє", "09:00", "11:30", "Ракетна небезпека!"].every((text) => medium.texts.includes(text)));
  assert.ok(small.texts.includes("Відсутнє") && small.texts.includes("11:30"));
  assert.deepEqual(rectangular.texts, ["Ракетна небезпека!", "09:00 – 11:30"]);
  assert.deepEqual(circular.texts, ["11:30"]);
});

test("зміну першим помітив малий віджет: середній показує «Змінено» без другого сповіщення", async () => {
  const phone = createPhone();
  await phone.run("10:00", respondWith(data.today("17:00-20:30")));
  const small = await phone.run("10:15", respondWith(CHANGED), { family: "small" });
  const medium = await phone.run("10:20", respondWith(CHANGED));
  assert.equal(changesOf([small]).length, 1);
  assert.equal(changesOf([medium]).length, 0);
  assert.match(medium.text, /Змінено 10:15/);
});
