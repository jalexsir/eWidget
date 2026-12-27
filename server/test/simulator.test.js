"use strict";
// Увесь шлях через справжні з'єднання: заглушка → сервер → журнал замість Firebase.
const test = require("node:test");
const assert = require("node:assert/strict");
const { createSimulator } = require("../dev/simulator");
const { createService } = require("../src/service");
const { SECRET, makeConfig } = require("../testing/world");

test("тривога й відбій проходять за кілька секунд", { timeout: 20_000 }, async () => {
  let service;
  const simulator = createSimulator({ hookUrl: null, fetch: (_, options) => fetch(`http://127.0.0.1:${service.server.address().port}/hook/${SECRET}`, options) });
  await new Promise((resolve) => simulator.server.listen(0, "127.0.0.1", resolve));
  const sent = [];
  const log = (line) => { if (line.includes("надіслано")) sent.push(line); };
  service = createService({ config: makeConfig({ mirrorUrl: `http://127.0.0.1:${simulator.server.address().port}/api/v3/alerts/` }), log });
  const until = async (count) => { while (sent.length < count) await new Promise((resolve) => setTimeout(resolve, 20)); };
  await service.start();
  try {
    while (!service.store.get("kyiv") || !service.store.get("if")) await new Promise((resolve) => setTimeout(resolve, 20));
    const started = Date.now();
    assert.match(await simulator.run("red kyiv"), /204/);
    await until(1);
    assert.ok(Date.now() - started < 1500);
    await simulator.run("none kyiv --lag 1");
    await until(2);
    await simulator.run("--forged if");
    await simulator.run("yellow if");
    await until(3);
    assert.deepEqual(sent, ["kyiv: надіслано red", "kyiv: надіслано none", "if: надіслано yellow"]);
  } finally {
    await service.stop();
    simulator.stop();
  }
});
