"use strict";
// Підписка WebHook, лише вручну: node server/bin/subscribe.js add|update|remove
const readline = require("node:readline/promises");
const { OFFICIAL_URL, loadConfig } = require("../src/config");

const METHODS = { add: "POST", update: "PATCH", remove: "DELETE" };

async function main([action]) {
  const method = METHODS[action];
  if (!method) throw new Error("Використання: subscribe.js add|update|remove");
  const { publicUrl, hookSecret, alarmKey } = loadConfig();
  if (!publicUrl || !alarmKey) throw new Error("Потрібні PUBLIC_URL і UKRAINE_ALARM_KEY");
  console.log(`${method} ${OFFICIAL_URL}webhook\nАдреса: ${publicUrl}hook/…`);
  console.log("Якщо цей ключ уже використовує інший проєкт, його підписка може зникнути.");
  const input = readline.createInterface({ input: process.stdin, output: process.stdout });
  const reply = await input.question("Виконати? Введіть «так»: ");
  input.close();
  if (reply.trim().toLowerCase() !== "так") return console.log("Скасовано, нічого не надіслано");
  const response = await fetch(`${OFFICIAL_URL}webhook`, {
    method,
    headers: { Authorization: alarmKey, "Content-Type": "application/json" },
    body: JSON.stringify({ webHookUrl: `${publicUrl}hook/${hookSecret}` }),
    signal: AbortSignal.timeout(15_000),
  });
  console.log(`Відповідь: код ${response.status}`);
  if (!response.ok) process.exitCode = 1;
}

main(process.argv.slice(2)).catch((error) => {
  console.error(error.message);
  process.exit(1);
});
