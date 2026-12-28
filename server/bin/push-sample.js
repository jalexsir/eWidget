"use strict";
// Надсилає стан лише в тестову тему: node server/bin/push-sample.js if|kyiv red|yellow|none
const { CITIES, loadConfig, topicOf } = require("../src/config");
const { createFcm } = require("../src/fcm");

async function main([city, level]) {
  if (!CITIES[city] || !["red", "yellow", "none"].includes(level)) throw new Error("Використання: push-sample.js if|kyiv red|yellow|none");
  // Режим сервера не має значення: ця команда ніколи не торкається справжніх тем.
  const config = { ...loadConfig({ HOOK_SECRET: "x".repeat(32), GOOGLE_APPLICATION_CREDENTIALS: process.env.GOOGLE_APPLICATION_CREDENTIALS }), mode: "test" };
  if (!config.credentials) throw new Error("Задайте GOOGLE_APPLICATION_CREDENTIALS: шлях до ключа Firebase");
  const now = Date.now();
  await createFcm({ config, fetch, now: Date.now, log: console.log }).send(city, { level, since: now, checkedAt: now });
  console.log(`Надіслано ${level} у ${topicOf("test", city)}`);
}

main(process.argv.slice(2)).catch((error) => {
  console.error(error.message);
  process.exit(1);
});
