"use strict";
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { generateKeyPairSync } = require("node:crypto");
const { createService } = require("../src/service");

const SECRET = "secret-of-the-hook-0123456789-abcdef";
const START = Date.parse("2026-12-25T08:00:00Z");
let keys;

function makeConfig(changes = {}) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "ewidget-server-"));
  return {
    mode: "test", hookSecret: SECRET, mirrorUrl: "https://mirror.test/", credentials: null, publicUrl: null, alarmKey: null,
    port: 0, mirrorBudget: 40, stateFile: path.join(folder, "state.json"), ...changes,
  };
}

function makeCredentials() {
  keys ??= generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } });
  return { projectId: "sample", email: "server@sample.test", privateKey: keys.privateKey, publicKey: keys.publicKey };
}

const alertBody = (level, createdAt = START) => JSON.stringify([{ activeAlerts: level === "none" ? [] : [
  { type: "AIR", activeAlertLevels: [{ alertLevel: level, createdAt: new Date(createdAt).toISOString() }] },
] }]);

/** Світ із керованим часом: дзеркало, офіційний API й FCM. */
function createWorld(config = makeConfig()) {
  const world = {
    now: START, logs: [], requests: [], sent: [], index: 1, age: 0, fcmStatus: 200, mirrorStatus: 200, mirrorBody: null, officialStatus: 200, officialBody: null,
    levels: { 632: ["none"], 31: ["none"] }, pauses: [], onPause: null,
  };
  const reply = (body, { status = 200, headers = {} } = {}) => new Response(body, { status, headers });
  world.fetch = async (url, options = {}) => {
    world.requests.push({ url, options });
    if (url.includes("oauth2")) return reply(JSON.stringify({ access_token: "token", expires_in: 3600 }));
    if (url.includes("fcm.googleapis.com")) {
      if (world.fcmStatus !== 200) return reply("{}", { status: world.fcmStatus });
      world.sent.push(JSON.parse(options.body).message);
      return reply("{}");
    }
    if (url.includes("ukrainealarm")) {
      if (world.officialStatus !== 200) return reply("", { status: world.officialStatus });
      // Список усіх активних тривог: регіонів без тривоги в ньому немає, Крим є завжди.
      const active = Object.entries({ 9999: ["red"], ...world.levels }).filter(([, [level]]) => level !== "none");
      return reply(world.officialBody ?? JSON.stringify(active.map(([regionId, [level, at]]) => ({ regionId, ...JSON.parse(alertBody(level, at))[0] }))));
    }
    const [level, at] = world.levels[url.split("/").pop()];
    if (world.mirrorStatus === "offline") throw new TypeError("fetch failed");
    if (world.mirrorStatus !== 200) return reply(world.mirrorBody ?? "", { status: world.mirrorStatus });
    return reply(alertBody(level, at), { headers: { "X-Snapshot-Age": String(world.age), "X-Snapshot-Index": String(world.index) } });
  };
  world.wait = async (ms) => {
    world.pauses.push(ms);
    world.now += ms;
    await world.onPause?.(ms);
  };
  world.set = (region, level, at = world.now) => {
    world.levels[region] = [level, at];
    world.index++;
  };
  world.create = () => createService({ config, fetch: world.fetch, now: () => world.now, wait: world.wait, log: (text) => world.logs.push(text) });
  world.service = world.create();
  world.settle = (city) => world.service.publish(city);
  return world;
}

module.exports = { SECRET, START, alertBody, createWorld, makeConfig, makeCredentials };
