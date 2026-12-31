"use strict";
// Увесь шлях через справжні з'єднання: заглушка → сервер → журнал замість Firebase.
const test = require("node:test");
const assert = require("node:assert/strict");
const { createPublicKey } = require("node:crypto");
const { createSimulator } = require("../dev/simulator");
const { createService } = require("../src/service");
const { SECRET, makeConfig, makeCredentials } = require("../testing/world");

async function withSimulator(changes, action) {
  let service;
  const simulator = createSimulator({ hookUrl: null, privateKey: makeCredentials().privateKey, fetch: (_, options) => fetch(`http://127.0.0.1:${service.server.address().port}/hook/${SECRET}`, options) });
  await new Promise((resolve) => simulator.server.listen(0, "127.0.0.1", resolve));
  const sent = [];
  const log = (line) => { if (line.includes("надіслано")) sent.push(line); };
  const mirrorUrl = `http://127.0.0.1:${simulator.server.address().port}/api/v3/alerts/`;
  service = createService({ config: makeConfig({ mirrorUrl, webhookKey: createPublicKey(makeCredentials().publicKey), ...changes }), log });
  const until = async (count) => { while (sent.length < count) await new Promise((resolve) => setTimeout(resolve, 20)); };
  await service.start();
  try {
    while (!service.store.get("kyiv") || !service.store.get("if")) await new Promise((resolve) => setTimeout(resolve, 20));
    await action({ run: simulator.run, sent, until });
  } finally {
    await service.stop();
    simulator.stop();
  }
}

test("звірка з дзеркалом: тривога й відбій проходять за кілька секунд", { timeout: 20_000 }, () => withSimulator({}, async ({ run, sent, until }) => {
  const started = Date.now();
  assert.match(await run("red kyiv"), /204/);
  await until(1);
  assert.ok(Date.now() - started < 1500);
  await run("none kyiv --lag 1");
  await until(2);
  assert.match(await run("--forged if"), /401/);
  await run("yellow if");
  await until(3);
  assert.deepEqual(sent, ["kyiv: надіслано red", "kyiv: надіслано none", "if: надіслано yellow"]);
}));

test("довірена подія: дзеркало мовчить, відбій району не скасовує тривоги громади", { timeout: 20_000 }, () => withSimulator({ webhookTrust: true }, async ({ run, sent, until }) => {
  await run("--down");
  for (const line of ["red if", "yellow if --region 68", "none if --region 68", "none if", "yellow kyiv --no-mirror"]) assert.match(await run(line), /204/);
  await until(3);
  assert.match(await run("red kyiv --region 68"), /Регіони kyiv: 31/);
  assert.deepEqual(sent, ["if: надіслано red", "if: надіслано none", "kyiv: надіслано yellow"]);
}));
