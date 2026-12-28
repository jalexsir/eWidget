"use strict";
// Заглушка дзеркала й WebHook: contracts/alert-server.md, «Заглушка для розробки».
const http = require("node:http");
const readline = require("node:readline");

const REGIONS = { if: "632", kyiv: "31" };
const LEVELS = { red: "Red", yellow: "Yellow" };
const HELP = `Команди: red|yellow|none if|kyiv [--no-webhook] [--lag <с>]
         --forged if|kyiv     подія без зміни дзеркала
         --down | --up        вимкнути або ввімкнути дзеркало`;

function createSimulator({ hookUrl, now = Date.now, fetch = globalThis.fetch }) {
  const cities = { if: { level: "none" }, kyiv: { level: "none" } };
  let index = 1;
  let down = false;
  const timers = new Set();

  function answer(city) {
    const { level, createdAt } = cities[city];
    const alert = { regionId: REGIONS[city], regionType: "State", type: "AIR", lastUpdate: createdAt, activeAlertLevels: [{ alertLevel: LEVELS[level], reason: "", createdAt }] };
    return JSON.stringify([{ regionId: REGIONS[city], activeAlerts: level === "none" ? [] : [alert] }]);
  }

  // Модель WebHookMessageModel зі Swagger; значення status справжніх подій ще не відомі.
  const send = (city, level, createdAt) => fetch(hookUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status: level === "none" ? "Deactivate" : "Activate", regionId: Number(REGIONS[city]), alarmType: "AIR", createdAt, alertLevel: LEVELS[level] ?? null }),
  }).then(({ status }) => `подію надіслано, код ${status}`, () => "сервер не відповідає");

  async function run(line) {
    const words = line.trim().split(/\s+/);
    const city = words.find((word) => REGIONS[word]);
    const createdAt = new Date(now()).toISOString();
    if (words.includes("--down") || words.includes("--up")) {
      down = words.includes("--down");
      return down ? "дзеркало вимкнено" : "дзеркало ввімкнено";
    }
    if (words.includes("--forged") && city) return send(city, "red", createdAt);
    const level = words.find((word) => word === "none" || LEVELS[word]);
    if (!city || !level) return HELP;
    const change = () => {
      cities[city] = { level, createdAt };
      index++;
    };
    const lag = Number(words[words.indexOf("--lag") + 1]) * 1000;
    if (words.includes("--lag") && lag > 0) {
      const timer = setTimeout(() => { timers.delete(timer); change(); }, lag);
      timers.add(timer);
    } else change();
    return words.includes("--no-webhook") ? "дзеркало змінено" : send(city, level, createdAt);
  }

  const server = http.createServer((request, response) => {
    const city = Object.keys(REGIONS).find((name) => request.url === `/api/v3/alerts/${REGIONS[name]}`);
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
  const simulator = createSimulator({ hookUrl: `http://127.0.0.1:${process.env.PORT || 8787}/hook/${secret}` });
  simulator.server.listen(8788, "127.0.0.1", () => console.log(HELP));
  readline.createInterface({ input: process.stdin }).on("line", async (line) => console.log(await simulator.run(line))).on("close", simulator.stop);
}
