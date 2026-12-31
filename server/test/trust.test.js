"use strict";
// Подія як джерело стану: specs/007-finish-alerts-release/contracts/alert-source.md.
const test = require("node:test");
const assert = require("node:assert/strict");
const { createPublicKey, sign } = require("node:crypto");
const { SECRET, createWorld, eventOf, makeConfig, makeCredentials } = require("../testing/world");

const { privateKey, publicKey } = makeCredentials();

/** Світ, де події надходять справжнім HTTP-запитом із підписом. */
async function withWorld(changes, action) {
  const config = makeConfig({ credentials: makeCredentials(), webhookKey: createPublicKey(publicKey), webhookTrust: true, ...changes });
  const world = createWorld(config);
  for (const city of ["if", "kyiv"]) await world.service.check(city, "planned");
  const { server } = world.service;
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  world.hook = async (event, { signed = true } = {}) => {
    const body = JSON.stringify(event);
    const time = String(Math.floor(world.now / 1000));
    const headers = signed ? { "X-Webhook-Timestamp": time, "X-Webhook-Signature": sign("RSA-SHA256", Buffer.from(`${time}.${body}`), privateKey).toString("base64") } : {};
    const { status } = await fetch(`http://127.0.0.1:${server.address().port}/hook/${SECRET}`, { method: "POST", body, headers });
    for (const city of ["if", "kyiv"]) await world.settle(city);
    return status;
  };
  world.check = async (city) => { await world.service.check(city, "planned"); await world.settle(city); };
  world.pass = (seconds) => { world.now += seconds * 1000; };
  world.seen = () => world.sent.map(({ data }) => `${data.city}:${data.level}`);
  try {
    await action(world);
  } finally {
    await new Promise((resolve) => server.close(resolve).closeAllConnections());
  }
}

test("обидва джерела мовчать: тривога й відбій надходять за подією", () => withWorld({ alarmKey: "key" }, async (world) => {
  Object.assign(world, { mirrorStatus: "offline", officialStatus: 503 });
  world.pass(300);
  assert.equal(await world.hook(eventOf(31, "red", world.now)), 204);
  world.pass(600);
  assert.equal(await world.hook(eventOf(31, "none", world.now)), 204);
  assert.deepEqual(world.seen(), ["kyiv:red", "kyiv:none"]);
  assert.equal(world.service.health.report().status, "down", "підтвердити стан нічим");
  assert.ok(world.logs.some((line) => /^kyiv: red від .*, джерело webhook$/.test(line)));
}));

test("подія й дзеркало дають одне повідомлення, відстале дзеркало нічого не скасовує", () => withWorld({}, async (world) => {
  world.pass(10);
  const at = world.now;
  await world.hook(eventOf(632, "red", at));
  for (let i = 0; i < 3; i++) { world.pass(10); await world.check("if"); }
  world.set("632", "red", at + 400);
  for (let i = 0; i < 12; i++) { world.pass(10); await world.check("if"); }
  const clearedAt = world.now;
  await world.hook(eventOf(632, "none", clearedAt));
  world.pass(10);
  await world.check("if");
  world.set("632", "none");
  for (let i = 0; i < 12; i++) { world.pass(10); await world.check("if"); }
  assert.deepEqual(world.seen(), ["if:red", "if:none"]);
  assert.equal(world.service.health.report().webhook.corrected, 0);
  const times = world.sent.map(({ data }) => Number(data.checkedAt));
  assert.ok(times[1] > times[0]);
}));

test("звірка ловить пропущену подію", () => withWorld({}, async (world) => {
  world.pass(10);
  world.set("13", "yellow");
  await world.check("if");
  assert.deepEqual(world.seen(), ["if:yellow"]);
  assert.ok(world.logs.some((line) => /джерело mirror, виявлено плановою перевіркою$/.test(line)));
}));

test("розбіжність понад 60 с виправляє дзеркало", () => withWorld({}, async (world) => {
  world.pass(10);
  await world.hook(eventOf(31, "red", world.now));
  for (let i = 0; i < 7; i++) { world.pass(10); await world.check("kyiv"); }
  assert.deepEqual(world.seen(), ["kyiv:red", "kyiv:none"]);
  assert.equal(world.service.health.report().webhook.corrected, 1);
  assert.ok(world.logs.includes("kyiv: регіон 31, звірка виправила red на none"));
}));

test("відбій району за чинної тривоги громади повідомлення не дає", () => withWorld({}, async (world) => {
  world.pass(10);
  await world.hook(eventOf(632, "red", world.now));
  world.pass(1);
  await world.hook(eventOf(68, "red", world.now));
  world.pass(1);
  await world.hook(eventOf(68, "none", world.now));
  assert.deepEqual(world.seen(), ["if:red"]);
}));

test("непідписана, незрозуміла й недовірена подія стану не змінює", async () => {
  await withWorld({}, async (world) => {
    assert.equal(await world.hook(eventOf(31, "red", world.now), { signed: false }), 401);
    assert.equal(world.requests.filter(({ url }) => url.includes("mirror")).length, 2);
    assert.equal(await world.hook(eventOf(31, "red", world.now, { status: "New" })), 204);
    assert.equal(world.service.store.get("kyiv").level, "none");
    assert.ok(world.requests.filter(({ url }) => url.includes("mirror")).length > 2, "запущено звірку");
    assert.equal(world.service.health.report().webhook.trusted, true);
  });
  await withWorld({ webhookTrust: false }, async (world) => {
    await world.hook(eventOf(31, "red", world.now));
    assert.equal(world.service.store.get("kyiv").level, "none");
    assert.deepEqual(world.seen(), []);
    assert.equal(world.service.health.report().webhook.trusted, false);
  });
});
