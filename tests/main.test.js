"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { runWidget, at } = require("./helpers/load-widget");
const schedule = require("./fixtures/schedule");
const alerts = require("./fixtures/alerts");

const parameter = "4.2;SECRETKEY";
const isAlert = (url) => url.includes("ukrainealarm");
const online = (url) => ({ body: isAlert(url) ? alerts.red : schedule.typical });

test("від запиту до готового віджета", async () => {
  const { env, texts } = await runWidget({ now: at("10:10"), parameter, respond: online });
  assert.ok(env.widget);
  assert.equal(env.completed, true);
  assert.deepEqual(env.requests.map((request) => isAlert(request.url)).sort(), [false, true]);
  for (const text of ["Ракетна небезпека!", "Відсутнє", "09:00", "11:30"]) assert.ok(texts.includes(text), text);
});

test("графік і тривоги запитуються паралельно", async () => {
  let release;
  const both = new Promise((resolve) => { release = resolve; });
  let started = 0;
  const respond = async (url) => {
    if (++started === 2) release();
    await both;
    return online(url);
  };
  const { texts } = await runWidget({ now: at("10:10"), parameter, respond });
  assert.ok(texts.includes("Ракетна небезпека!"));
});

test("жоден збій не лишає порожнього віджета", async () => {
  const failures = [{ error: "offline" }, { status: 500, body: "" }, { status: 200, body: "<html>" }, { status: 200, body: "null" }, { status: 429, body: "" }];
  for (const first of failures) {
    for (const second of failures) {
      const { texts, widget } = await runWidget({ now: at("10:10"), parameter, respond: (url) => (isAlert(url) ? first : second) });
      assert.ok(texts.includes("Не вдалося отримати дані"));
      assert.ok(widget.refreshAfterDate.getTime() > at("10:10"));
    }
  }
});

test("пошкоджені файли не ламають віджет", async () => {
  for (const content of ["", "{", "null", "[]", "{\"version\":1}", "{\"level\":\"red\"}"]) {
    const files = new Map([["/documents/ewidget-4.2.json", content], ["/documents/ewidget-alert-632.json", content]]);
    const { texts } = await runWidget({ now: at("10:10"), parameter, files, respond: online });
    assert.ok(texts.includes("Ракетна небезпека!") && texts.includes("09:00"), content);
  }
});

test("ключ є лише в заголовку запиту тривог і Keychain", async () => {
  const { env, texts, widget } = await runWidget({ now: at("10:10"), parameter, respond: online });
  const pushes = env.scheduled.map(({ title, body, openURL, identifier }) => [title, body, openURL, identifier]);
  const visible = JSON.stringify([env.logs, [...env.files], texts, widget.url, pushes, env.requests.map((request) => request.url)]);
  assert.ok(!visible.includes("SECRETKEY"));
  for (const request of env.requests) {
    assert.equal(JSON.stringify(request.headers).includes("SECRETKEY"), isAlert(request.url));
  }
});

test("у файлі скрипта немає ключа й увімкненого тестового режиму", () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "Svitlo.if.widget.js"), "utf8");
  assert.match(source, /ALERTS_API_KEY: ""/);
  assert.match(source, /ALERT_PREVIEW: null/);
  assert.match(source, /GROUP: ""/);
});
