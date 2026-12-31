"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { createVerify } = require("node:crypto");
const { writeFileSync } = require("node:fs");
const { loadConfig } = require("../src/config");
const { messageOf } = require("../src/fcm");
const { SECRET, START, createWorld, makeConfig, makeCredentials } = require("../testing/world");

test("усі поля повідомлення", () => {
  assert.deepEqual(messageOf("live", "kyiv", { level: "red", since: 1798404000000, checkedAt: 1798404003000 }), {
    message: {
      topic: "alerts-kyiv",
      data: { v: "1", city: "kyiv", level: "red", since: "1798404000000", checkedAt: "1798404003000" },
      android: { priority: "high", collapse_key: "alerts-kyiv", ttl: "3600s" },
    },
  });
});

test("режим test ніколи не надсилає у справжні теми", async () => {
  const world = createWorld(makeConfig({ credentials: makeCredentials() }));
  for (const [region, city] of [[632, "if"], [31, "kyiv"]]) {
    world.set(region, "red");
    await world.service.check(city, "planned");
    await world.settle(city);
  }
  assert.deepEqual(world.sent.map(({ topic }) => topic), ["alerts-test-if", "alerts-test-kyiv"]);
});

test("вхід у Google: правильний підпис і один вхід на багато повідомлень", async () => {
  const credentials = makeCredentials();
  const world = createWorld(makeConfig({ credentials }));
  for (const level of ["red", "none", "yellow"]) {
    world.now += 10_000;
    world.set(31, level);
    await world.service.check("kyiv", "planned");
    await world.settle("kyiv");
  }
  const logins = world.requests.filter(({ url }) => url.includes("oauth2"));
  assert.equal(logins.length, 1);
  const [head, claims, signature] = logins[0].options.body.get("assertion").split(".");
  assert.ok(createVerify("RSA-SHA256").update(`${head}.${claims}`).verify(credentials.publicKey, signature, "base64url"));
  const { iat, exp, iss } = JSON.parse(Buffer.from(claims, "base64url"));
  assert.deepEqual([iat, exp, iss], [(START + 10_000) / 1000, (START + 10_000) / 1000 + 3600, credentials.email]);
});

test("без ключа Firebase повідомлення лише в журналі", async () => {
  const world = createWorld();
  world.set(31, "red");
  await world.service.check("kyiv", "planned");
  await world.settle("kyiv");
  assert.ok(world.logs.some((line) => line.includes("\"level\":\"red\"")));
  assert.ok(world.requests.every(({ url }) => url.includes("mirror.test")));
});

test("секретів немає в журналі та /health", async () => {
  const credentials = makeCredentials();
  const world = createWorld(makeConfig({ credentials, alarmKey: "secret-alarm-key", publicUrl: "https://alerts.test/" }));
  world.set(31, "red");
  world.fcmStatus = 403;
  world.onPause = () => { world.fcmStatus = 200; };
  await world.service.check("kyiv", "planned");
  await world.settle("kyiv");
  world.mirrorStatus = "offline";
  world.now += 70_000;
  await world.service.check("if", "planned");
  const text = world.logs.join("\n") + JSON.stringify(world.service.health.report());
  for (const secret of [SECRET, "secret-alarm-key", "token", credentials.email, "PRIVATE KEY", "alerts.test"]) assert.ok(!text.includes(secret), secret.slice(0, 6));
});

test("налаштування: безпечні типові значення й помилки без секретів", () => {
  const base = { HOOK_SECRET: SECRET };
  const config = loadConfig(base);
  assert.deepEqual([config.mode, config.port, config.mirrorBudget, config.mirrorUrl], ["test", 8787, 40, "https://siren.pp.ua/api/v3/alerts/"]);
  const world = makeConfig();
  writeFileSync(world.stateFile, "{}");
  for (const changes of [
    { HOOK_SECRET: "short-secret" }, { HOOK_SECRET: undefined }, { MODE: "prod" }, { MODE: "live" }, { PORT: "x" }, { MIRROR_BUDGET: "500" },
    { MIRROR_URL: "http://example.com/" }, { PUBLIC_URL: "http://127.0.0.1/" }, { GOOGLE_APPLICATION_CREDENTIALS: world.stateFile },
    { MODE: "live", GOOGLE_APPLICATION_CREDENTIALS: "none", MIRROR_URL: "http://127.0.0.1:1/" },
  ]) {
    assert.throws(() => loadConfig({ ...base, ...changes }), (error) => /^Змінна /.test(error.message) && !error.message.includes("short-secret") && !error.message.includes(SECRET));
  }
});

test("заміри: час сповіщення про тривогу з журналу Android", () => {
  const { noticeTime, percentile } = require("../dev/measure-push");
  const line = (tag) => `         1798668619.697   703   703 I notification_enqueue: [10236,28767,io.github.jalexsir.ewidget,1,${tag},0,Notification(channel=alert-silent shortcut=null),0,1]`;
  assert.equal(noticeTime(line("alert")), 1798668619697);
  assert.equal(noticeTime(line("ewidget-kyiv-emergency")), null);
  assert.equal(noticeTime(line("alert").replace("enqueue", "canceled")), null);
  assert.equal(percentile([1, 2, 3, 4], 0.5), 2);
  assert.equal(percentile([1, 2, 3, 4], 0.95), 4);
});
