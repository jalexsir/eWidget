"use strict";
// Змінні середовища: specs/005-android-app/contracts/alert-server.md, «Налаштування».
const { createPublicKey } = require("node:crypto");
const { readFileSync } = require("node:fs");

const CITIES = {
  if: { name: "Івано-Франківськ", mirrorRegion: "632", eventRegions: ["632", "68", "13"] },
  kyiv: { name: "Київ", mirrorRegion: "31", eventRegions: ["31"] },
};
const OFFICIAL_URL = "https://api.ukrainealarm.com/api/v3/";

function fail(name, rule) {
  // Значення не показуємо: серед них є таємні.
  throw new Error(`Змінна ${name}: ${rule}`);
}

function urlOf(name, value, httpsOnly) {
  let url;
  try {
    url = new URL(value);
  } catch {
    return fail(name, "потрібна повна адреса");
  }
  const local = url.protocol === "http:" && url.hostname === "127.0.0.1" && !httpsOnly;
  if (url.protocol !== "https:" && !local) fail(name, "потрібна адреса https://");
  return value.endsWith("/") ? value : `${value}/`;
}

function numberOf(name, value, min, max) {
  const number = Number(value);
  return Number.isInteger(number) && number >= min && number <= max ? number : fail(name, `потрібне ціле число від ${min} до ${max}`);
}

function readCredentials(path) {
  const name = "GOOGLE_APPLICATION_CREDENTIALS";
  let json;
  try {
    json = JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return fail(name, "файл не читається або не є JSON");
  }
  if (!json.project_id || !json.client_email || !json.private_key) fail(name, "це не ключ службового облікового запису Firebase");
  return { projectId: json.project_id, email: json.client_email, privateKey: json.private_key };
}

function readPublicKey(path) {
  try {
    return createPublicKey(readFileSync(path));
  } catch {
    return fail("WEBHOOK_PUBLIC_KEY", "файл не читається або не є публічним ключем PEM");
  }
}

function loadConfig(env = process.env) {
  const mode = env.MODE || "test";
  if (mode !== "test" && mode !== "live") fail("MODE", "test або live");
  const live = mode === "live";
  const hookSecret = env.HOOK_SECRET || "";
  if (!/^[\w-]{32,}$/.test(hookSecret)) fail("HOOK_SECRET", "потрібно щонайменше 32 латинські літери, цифри, «-» або «_»");
  const webhookTrust = env.WEBHOOK_TRUST || "off";
  if (webhookTrust !== "on" && webhookTrust !== "off") fail("WEBHOOK_TRUST", "on або off");
  if (webhookTrust === "on" && !env.WEBHOOK_PUBLIC_KEY) fail("WEBHOOK_TRUST", "on потребує WEBHOOK_PUBLIC_KEY: без підпису подію може надіслати будь-хто");
  const credentialsPath = env.GOOGLE_APPLICATION_CREDENTIALS;
  if (live && !credentialsPath) fail("GOOGLE_APPLICATION_CREDENTIALS", "обов'язкова в режимі live");
  return {
    mode,
    hookSecret,
    mirrorUrl: urlOf("MIRROR_URL", env.MIRROR_URL || "https://siren.pp.ua/api/v3/alerts/", live),
    credentials: credentialsPath ? readCredentials(credentialsPath) : null,
    publicUrl: env.PUBLIC_URL ? urlOf("PUBLIC_URL", env.PUBLIC_URL, true) : null,
    alarmKey: env.UKRAINE_ALARM_KEY || null,
    webhookKey: env.WEBHOOK_PUBLIC_KEY ? readPublicKey(env.WEBHOOK_PUBLIC_KEY) : null,
    webhookTrust: webhookTrust === "on",
    port: numberOf("PORT", env.PORT || 8787, 0, 65535),
    mirrorBudget: numberOf("MIRROR_BUDGET", env.MIRROR_BUDGET || 40, 4, 50),
    stateFile: env.STATE_FILE || "/var/lib/ewidget-alerts/state.json",
  };
}

const topicOf = (mode, city) => (mode === "live" ? `alerts-${city}` : `alerts-test-${city}`);

module.exports = { CITIES, OFFICIAL_URL, loadConfig, topicOf };
