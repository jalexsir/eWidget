"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { createPublicKey, sign } = require("node:crypto");
const { citiesFor } = require("../src/webhook");
const { SECRET, START, createWorld, makeConfig, makeCredentials } = require("../testing/world");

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
