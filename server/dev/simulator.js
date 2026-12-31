"use strict";
// Заглушка дзеркала й WebHook: contracts/alert-server.md, «Заглушка для розробки».
const { generateKeyPairSync, sign } = require("node:crypto");
const { writeFileSync } = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const readline = require("node:readline");

const { CITIES } = require("../src/config");
const LEVELS = { red: "Red", yellow: "Yellow" };
const HELP = `Команди: red|yellow|none if|kyiv [--region <номер>] [--no-webhook | --no-mirror] [--lag <с>]
         --forged if|kyiv     подія без правильного підпису
         --down | --up        вимкнути або ввімкнути дзеркало`;

function createSimulator({ hookUrl, privateKey = null, now = Date.now, fetch = globalThis.fetch }) {
  const alerts = {}; // регіон → { level, createdAt }
  let index = 1;
  let down = false;
  const timers = new Set();

  function answer(city) {
    const { mirrorRegion, eventRegions } = CITIES[city];
    const activeAlerts = eventRegions.filter((id) => alerts[id]).map((regionId) => {
      const { level, createdAt } = alerts[regionId];
      return { regionId, type: "AIR", lastUpdate: createdAt, activeAlertLevels: [{ alertLevel: LEVELS[level], reason: "", createdAt }] };
    });
    return JSON.stringify([{ regionId: mirrorRegion, activeAlerts }]);
  }

  // Модель WebHookMessageModel: activeAlertLevels — повний стан регіону після події.
  const sent = {};
  const send = (region, level, createdAt, forged = false) => {
    const body = JSON.stringify({
      status: level === "none" ? "DEACTIVATE" : "Activate", regionId: Number(region), alarmType: "AIR", createdAt, alertLevel: LEVELS[level] ?? sent[region] ?? "Red", reason: "",
      activeAlertLevels: level === "none" ? [] : [{ alertLevel: LEVELS[level], createdAt }],
    });
    const time = String(Math.floor(now() / 1000));
    const headers = { "Content-Type": "application/json", "X-Webhook-Timestamp": time, "X-Webhook-Signature-Alg": "rsa-sha256" };
    if (privateKey) headers["X-Webhook-Signature"] = forged ? "AAAA" : sign("RSA-SHA256", Buffer.from(`${time}.${body}`), privateKey).toString("base64");
    if (!forged) sent[region] = LEVELS[level];
    return post(headers, body);
  };
  const post = (headers, body) => fetch(hookUrl, { method: "POST", headers, body }).then(({ status }) => `подію надіслано, код ${status}`, () => "сервер не відповідає");

  async function run(line) {
    const words = line.trim().split(/\s+/);
    const city = words.find((word) => Object.hasOwn(CITIES, word));
    const createdAt = new Date(now()).toISOString();
    if (words.includes("--down") || words.includes("--up")) {
      down = words.includes("--down");
      return down ? "дзеркало вимкнено" : "дзеркало ввімкнено";
    }
    const region = words.includes("--region") ? words[words.indexOf("--region") + 1] : CITIES[city]?.mirrorRegion;
    if (city && !CITIES[city].eventRegions.includes(region)) return `Регіони ${city}: ${CITIES[city].eventRegions.join(", ")}`;
    if (words.includes("--forged") && city) return send(region, "red", createdAt, true);
    const level = words.find((word) => word === "none" || LEVELS[word]);
    if (!city || !level) return HELP;
    if (words.includes("--no-mirror")) return send(region, level, createdAt);
    const change = () => {
      if (level === "none") delete alerts[region];
      else alerts[region] = { level, createdAt };
      index++;
    };
    const lag = Number(words[words.indexOf("--lag") + 1]) * 1000;
    if (words.includes("--lag") && lag > 0) {
      const timer = setTimeout(() => { timers.delete(timer); change(); }, lag);
      timers.add(timer);
    } else change();
    return words.includes("--no-webhook") ? "дзеркало змінено" : send(region, level, createdAt);
  }

  const server = http.createServer((request, response) => {
    const city = Object.keys(CITIES).find((name) => request.url === `/api/v3/alerts/${CITIES[name].mirrorRegion}`);
    if (down) return response.writeHead(503).end();
    if (!city) return response.writeHead(404).end();
    response.writeHead(200, { "Content-Type": "application/json", "X-Snapshot-Age": "1", "X-Snapshot-Index": String(index) });
    return response.end(answer(city));
  });
  return { server, run, stop: () => { timers.forEach(clearTimeout); server.close(); } };
}

module.exports = { createSimulator };

if (require.main === module) {
  const secret = process.env.HOOK_SECRET || "local-simulator-secret-local-simulator";
  // Сервер читає цей ключ під час запуску, тому заглушка має бути запущена перша.
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  writeFileSync(path.join(__dirname, "webhook-public.pem"), publicKey.export({ type: "spki", format: "pem" }));
  const simulator = createSimulator({ privateKey, hookUrl: `http://127.0.0.1:${process.env.PORT || 8787}/hook/${secret}` });
  simulator.server.listen(8788, "127.0.0.1", () => console.log(HELP));
  readline.createInterface({ input: process.stdin }).on("line", async (line) => console.log(await simulator.run(line))).on("close", simulator.stop);
}
