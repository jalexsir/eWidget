"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { createPublicKey, sign } = require("node:crypto");
const { citiesFor, describe, readEvent } = require("../src/webhook");
const { loadConfig } = require("../src/config");
const { SECRET, START, createWorld, eventOf, makeConfig, makeCredentials } = require("../testing/world");

async function withServer(world, action) {
  const { server } = world.service;
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    await action((path, options) => fetch(base + path, options).then(({ status }) => status));
  } finally {
    await new Promise((resolve) => server.close(resolve).closeAllConnections());
  }
}
const post = (body) => ({ method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) });

test("регіон події", () => {
  assert.deepEqual(citiesFor({ regionId: 31 }), ["kyiv"]);
  for (const id of [632, "68", 13]) assert.deepEqual(citiesFor({ regionId: id }), ["if"]);
  assert.deepEqual(citiesFor({ regionId: 5 }), []);
  for (const event of [{}, { regionId: null }, { regionId: "Київ" }, null, [], "текст"]) assert.deepEqual(citiesFor(event), ["if", "kyiv"]);
});

test("коди відповідей", async () => {
  const world = createWorld();
  await withServer(world, async (ask) => {
    assert.equal(await ask(`/hook/${SECRET}`, post({ regionId: 5 })), 204);
    assert.equal(await ask("/hook/wrong", post({ regionId: 31 })), 404);
    assert.equal(await ask(`/hook/${SECRET}?a=1`, post({})), 404);
    assert.equal(await ask(`/hook/${SECRET}`), 404);
    assert.equal(await ask("/"), 404);
    assert.equal(await ask(`/hook/${SECRET}`, post("{зламане")), 400);
    assert.equal(await ask(`/hook/${SECRET}`, post("x".repeat(17_000))), 413);
    assert.equal(await ask("/health"), 200);
  });
  assert.equal(world.requests.length, 0, "жодна з цих подій не запускає перевірки");
});

test("підпис: приймається лише свіжа подія з незміненим тілом", async () => {
  const { privateKey, publicKey } = makeCredentials();
  const world = createWorld(makeConfig({ webhookKey: createPublicKey(publicKey) }));
  const body = '{ "regionId": 5, "reason": "Загроза" }';
  const signed = (time = START / 1000, changes = {}) => ({
    method: "POST", body,
    headers: { "X-Webhook-Timestamp": String(time), "X-Webhook-Signature-Alg": "rsa-sha256", "X-Webhook-Signature": sign("RSA-SHA256", Buffer.from(`${time}.${body}`), privateKey).toString("base64") },
    ...changes,
  });
  await withServer(world, async (ask) => {
    const send = (options) => ask(`/hook/${SECRET}`, options);
    assert.equal(await send(signed()), 204);
    assert.equal(await send(signed(START / 1000 - 299)), 204);
    assert.equal(await send(signed(START / 1000 - 301)), 401);
    assert.equal(await send(signed(START / 1000 + 301)), 401);
    assert.equal(await send(signed(undefined, { body: body.replace("5", "31") })), 401);
    assert.equal(await send(post(body)), 401);
    const other = signed();
    other.headers["X-Webhook-Signature-Alg"] = "none";
    assert.equal(await send(other), 401);
    other.headers = { ...signed().headers, "X-Webhook-Signature": "не base64".replace(/[^a-z0-9]/g, "") };
    assert.equal(await send(other), 401);
    assert.equal(await ask("/hook/wrong", signed()), 404);
  });
  assert.equal(world.requests.length, 0);
});

test("підроблена подія не змінює стану, лише перевіряє дзеркало", async () => {
  const world = createWorld(makeConfig({ credentials: makeCredentials() }));
  await world.service.check("kyiv", "planned");
  world.requests.length = 0;
  await world.service.onEvent(["kyiv"]);
  assert.equal(world.service.store.get("kyiv").level, "none");
  assert.equal(world.sent.length, 0);
  assert.equal(world.requests.length, 4);
  assert.deepEqual(world.pauses, [2000, 2000, 4000]);
});

test("дзеркало відстало: зміну знайдено під час повторів", async () => {
  const world = createWorld(makeConfig({ credentials: makeCredentials() }));
  await world.service.check("if", "planned");
  world.onPause = () => { if (world.pauses.length === 2) world.set(632, "red"); };
  await world.service.onEvent(["if"]);
  await world.settle("if");
  assert.deepEqual(world.pauses, [2000, 2000]);
  assert.deepEqual(world.sent.map(({ data }) => data.level), ["red"]);
});

test("одночасні події об'єднуються", async () => {
  const world = createWorld();
  await world.service.check("if", "planned");
  world.requests.length = 0;
  await Promise.all(Array.from({ length: 20 }, () => world.service.onEvent(["if"])));
  assert.ok(world.requests.length <= 5, `запитів: ${world.requests.length}`);
});

test("подія: рівень регіону після неї", () => {
  const read = (event, signedAt = START) => readEvent(event, signedAt).event;
  assert.deepEqual(read(eventOf(68, "yellow", START - 1000)), { city: "if", region: "68", level: "yellow", at: START - 1000 });
  assert.deepEqual(read(eventOf("31", "none", START)), { city: "kyiv", region: "31", level: "none", at: START });
  assert.equal(read(eventOf(31, "red", START, { status: "ACTIVATE", alarmType: "air" })).level, "red");
  const both = [{ alertLevel: "Yellow" }, { alertLevel: "Red" }];
  assert.equal(read(eventOf(31, "red", START, { activeAlertLevels: both })).level, "red");
  assert.equal(read(eventOf(31, "none", START, { activeAlertLevels: [{ alertLevel: "Yellow" }] })).level, "yellow", "червоний скасовано, жовтий лишився");
});

test("подія з незрозумілим змістом лише запускає звірку свого міста", () => {
  const changes = [
    { status: "Changed" }, { status: undefined }, { alarmType: undefined }, { alarmType: "SOMETHING_NEW" },
    { activeAlertLevels: undefined }, { activeAlertLevels: [] }, { activeAlertLevels: [{ alertLevel: "Blue" }] }, { activeAlertLevels: [null] }, { activeAlertLevels: [{ alertLevel: "Yellow" }] },
    { createdAt: undefined }, { createdAt: "учора" }, { createdAt: new Date(START - 301_000).toISOString() }, { createdAt: new Date(START + 301_000).toISOString() },
  ];
  for (const change of changes) assert.deepEqual(readEvent(eventOf(31, "red", START, change), START), { cities: ["kyiv"], event: null }, JSON.stringify(change));
  assert.equal(readEvent(eventOf(31, "none", START, { activeAlertLevels: [{ alertLevel: "Red" }] }), START).event, null, "скасований рівень досі активний");
  assert.deepEqual(readEvent({ ...eventOf(31, "red", START), regionId: "Київ" }, START), { cities: ["if", "kyiv"], event: null });
});

test("інший вид тривоги й чужий регіон нічого не запускають", () => {
  assert.deepEqual(readEvent(eventOf(31, "red", START, { alarmType: "ARTILLERY" }), START), { cities: [], event: null });
  assert.deepEqual(readEvent(eventOf(5, "red", START), START), { cities: [], event: null });
});

test("журнал події: лише дозволені поля", () => {
  const line = describe(eventOf(68, "yellow", START, { reason: "таємна причина", signature: "abc", createdAt: `2026\n${"x".repeat(99)}` }));
  assert.match(line, /^подія: Activate AIR Yellow регіон 68 рівні Yellow@2026-12-25T08:00:00\.000Z створено 2026 x+…; інші поля: signature$/);
  assert.doesNotMatch(line, /причина|abc|\n/);
  assert.ok(line.length < 200);
  for (const value of [null, [], "текст", {}, { activeAlertLevels: "x", regionId: { a: 1 } }]) assert.match(describe(value), /^подія: /);
});

test("журнал: чужі регіони видно лише в режимі test", async () => {
  for (const [mode, expected] of [["test", 2], ["live", 1]]) {
    const world = createWorld(makeConfig({ mode }));
    await withServer(world, async (ask) => {
      for (const region of [5, 31]) await ask(`/hook/${SECRET}`, post(eventOf(region, "red", START)));
    });
    assert.equal(world.logs.filter((line) => line.startsWith("подія: ")).length, expected, mode);
    assert.equal(world.service.store.get("if"), null);
  }
});

test("WEBHOOK_TRUST: типово вимкнено, без публічного ключа не вмикається", () => {
  const load = (changes) => loadConfig({ HOOK_SECRET: SECRET, ...changes });
  assert.equal(load().webhookTrust, false);
  assert.equal(load({ WEBHOOK_TRUST: "off" }).webhookTrust, false);
  assert.throws(() => load({ WEBHOOK_TRUST: "on" }), /WEBHOOK_PUBLIC_KEY/);
  assert.throws(() => load({ WEBHOOK_TRUST: "yes" }), /WEBHOOK_TRUST/);
});

// Справжні події 2026-12-31 з журналу; номери регіонів замінено на наші того самого виду.
test("справжні події змінюють стан", async () => {
  const world = createWorld(makeConfig({ webhookTrust: true }));
  for (const { receivedAt, body, expected } of require("./fixtures/webhook-events.json")) {
    world.now = Date.parse(receivedAt);
    const { cities, event } = readEvent(body, world.now);
    assert.equal(event?.level, expected);
    assert.equal(event.at, Date.parse(body.createdAt));
    await world.service.onEvent(cities, event);
    if (expected !== "none") assert.equal(world.service.store.get(cities[0]).level, expected);
  }
  const { event } = readEvent(require("./fixtures/webhook-events.json")[2].body, Date.parse("2026-12-31T13:25:47Z"));
  assert.deepEqual([event.city, event.region, event.level], ["kyiv", "31", "none"]);
  assert.equal(world.service.store.get("kyiv").level, "none");
});
