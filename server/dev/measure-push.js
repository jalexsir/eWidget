"use strict";
// Затримка від надсилання до сповіщення на емуляторі: node server/dev/measure-push.js if|kyiv [кількість]
// Потрібні GOOGLE_APPLICATION_CREDENTIALS, один емулятор і налагоджувальна збірка з цим містом та ввімкненими сповіщеннями.
// Firebase пропускає 20 повідомлень з collapse_key поспіль, далі одне на 3 хвилини, а зайві затримує.
// Між серіями потрібна перерва: година на 20 замірів.
const { execFileSync, spawn } = require("node:child_process");
const path = require("node:path");
const { CITIES, loadConfig } = require("../src/config");
const { createFcm } = require("../src/fcm");

const LIMIT = 30_000;
const PAUSE = 1000;
const BURST = 20;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Час сповіщення про тривогу з рядка журналу подій Android або null. */
function noticeTime(line) {
  const match = /^\s*(\d+\.\d+)\s.*notification_enqueue: \[[^[]*io\.github\.jalexsir\.ewidget,1,alert,/.exec(line);
  return match ? Math.round(Number(match[1]) * 1000) : null;
}

/** Найменше значення, не менше за яке — частка share замірів. */
const percentile = (sorted, share) => sorted[Math.max(0, Math.ceil(sorted.length * share) - 1)];

async function main([city, count = "20"]) {
  const total = Number(count);
  if (!Object.hasOwn(CITIES, city ?? "") || !Number.isInteger(total) || total < 2 || total > BURST) throw new Error(`Використання: measure-push.js if|kyiv [кількість від 2 до ${BURST}]`);
  const config = { ...loadConfig({ HOOK_SECRET: "x".repeat(32), GOOGLE_APPLICATION_CREDENTIALS: process.env.GOOGLE_APPLICATION_CREDENTIALS }), mode: "test" };
  if (!config.credentials) throw new Error("Задайте GOOGLE_APPLICATION_CREDENTIALS: шлях до ключа Firebase");
  const sdk = process.env.ANDROID_HOME || path.join(process.env.LOCALAPPDATA || "", "Android/Sdk");
  const adb = path.join(sdk, "platform-tools", process.platform === "win32" ? "adb.exe" : "adb");
  const shell = (...words) => execFileSync(adb, ["-e", "shell", ...words], { encoding: "utf8" }).trim();
  const fcm = createFcm({ config, fetch, now: Date.now, log: console.log });

  // Різниця годинників: емулятор мінус комп'ютер.
  const before = Date.now();
  const offset = Number(shell("date", "+%s%3N")) - (before + Date.now()) / 2;
  let waiting = null;
  const watcher = spawn(adb, ["-e", "logcat", "-b", "events", "-v", "epoch", "-T", "1", "notification_enqueue:I", "*:S"]);
  let rest = "";
  watcher.stdout.on("data", (chunk) => {
    const lines = (rest + chunk).split(/\r?\n/);
    rest = lines.pop();
    for (const line of lines) {
      const time = noticeTime(line);
      if (time !== null && waiting && time - offset >= waiting.sentAt - 100) waiting.done(time - offset);
    }
  });

  const results = [];
  try {
    await sleep(500);
    for (let i = 0; i < total; i++) {
      const asleep = i >= Math.floor(total / 2);
      if (asleep) {
        shell("input", "keyevent", "223");
        shell("dumpsys", "battery", "unplug");
        shell("dumpsys", "deviceidle", "force-idle");
      }
      const level = i % 2 ? "none" : "red";
      const sentAt = Date.now();
      const received = new Promise((resolve) => { waiting = { sentAt, done: resolve }; });
      await fcm.send(city, { level, since: sentAt, checkedAt: sentAt });
      const at = await Promise.race([received, sleep(LIMIT).then(() => null)]);
      waiting = null;
      results.push({ asleep, delay: at === null ? null : Math.round(at - sentAt) });
      console.log(`${String(i + 1).padStart(2)} ${level.padEnd(4)} ${asleep ? "уві сні" : "активний"}: ${at === null ? "не надійшло за 30 с" : `${results.at(-1).delay} мс`}`);
      await sleep(PAUSE);
    }
  } finally {
    watcher.kill();
    shell("dumpsys", "deviceidle", "unforce");
    shell("dumpsys", "battery", "reset");
    shell("input", "keyevent", "224");
  }
  for (const [name, part] of [["активний", results.filter(({ asleep }) => !asleep)], ["уві сні", results.filter(({ asleep }) => asleep)], ["разом", results]]) {
    const times = part.map(({ delay }) => delay).filter((delay) => delay !== null).sort((a, b) => a - b);
    console.log(`${name}: до 30 с — ${times.length} з ${part.length}${times.length ? `, медіана ${percentile(times, 0.5)} мс, 95% до ${percentile(times, 0.95)} мс, найдовше ${times.at(-1)} мс` : ""}`);
  }
}

module.exports = { noticeTime, percentile };

if (require.main === module) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
