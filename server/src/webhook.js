"use strict";
// Приймання подій: specs/007-finish-alerts-release/contracts/alert-source.md.
const { createHash, timingSafeEqual, verify } = require("node:crypto");
const { CITIES } = require("./config");
const { momentOf } = require("./mirror");

const MAX_BODY = 16 * 1024;
const MAX_AGE = 5 * 60_000;
const digest = (text) => createHash("sha256").update(text).digest();

/** Міста, які варто перевірити; невідомий або відсутній регіон — обидва. */
function citiesFor(event) {
  const region = event && typeof event === "object" ? event.regionId : undefined;
  if (region === undefined || region === null || !/^\d+$/.test(String(region))) return Object.keys(CITIES);
  return Object.keys(CITIES).filter((city) => CITIES[city].eventRegions.includes(String(region)));
}

// Інші відомі види тривог; незнайомий вид краще звірити.
const OTHER_TYPES = ["ARTILLERY", "URBAN_FIGHTS", "CHEMICAL", "NUCLEAR", "INFO"];
const RANKS = { yellow: 1, red: 2 };
const lower = (value) => (typeof value === "string" ? value.toLowerCase() : "");

/** Рівень регіону після події або null, якщо її поля невідомі чи суперечать одне одному. */
function levelOf({ status, alertLevel, activeAlertLevels }) {
  if (!Array.isArray(activeAlertLevels)) return null;
  const active = activeAlertLevels.map((item) => lower(item?.alertLevel));
  const own = lower(alertLevel);
  if (!active.every((level) => RANKS[level])) return null;
  if (lower(status) === "activate") {
    if (!active.includes(own)) return null;
  } else if (lower(status) !== "deactivate" || active.includes(own)) return null;
  return active.reduce((top, level) => (RANKS[level] > (RANKS[top] ?? 0) ? level : top), "none");
}

/** Кого стосується подія; event — зміна стану, якій можна вірити, якщо вірити підпису. */
function readEvent(body, signedAt) {
  const cities = OTHER_TYPES.includes(String(body?.alarmType).toUpperCase()) ? [] : citiesFor(body);
  if (cities.length !== 1 || lower(body.alarmType) !== "air") return { cities, event: null };
  const level = levelOf(body);
  const at = momentOf(body.createdAt);
  if (level === null || at === null || Math.abs(signedAt - at) > MAX_AGE) return { cities, event: null };
  return { cities, event: { city: cities[0], region: String(body.regionId), level, at } };
}

const LOGGED = ["status", "regionId", "alarmType", "createdAt", "alertLevel", "activeAlertLevels", "reason"];
/** Рядок журналу лише з дозволених полів: research.md, R5. */
function describe(body) {
  const event = body && typeof body === "object" ? body : {};
  const show = (value) => {
    if (typeof value !== "string" && typeof value !== "number") return "?";
    const text = String(value).replace(/[^\p{L}\p{N}:.+_-]+/gu, " ");
    return text.length > 40 ? `${text.slice(0, 40)}…` : text;
  };
  const levels = Array.isArray(event.activeAlertLevels)
    ? event.activeAlertLevels.slice(0, 4).map((item) => `${show(item?.alertLevel)}@${show(item?.createdAt)}`).join(", ") || "немає"
    : "?";
  const others = Object.keys(event).filter((name) => !LOGGED.includes(name)).slice(0, 5).map(show);
  return `подія: ${show(event.status)} ${show(event.alarmType)} ${show(event.alertLevel)} регіон ${show(event.regionId)} рівні ${levels} створено ${show(event.createdAt)}${others.length ? `; інші поля: ${others.join(", ")}` : ""}`;
}

/** Підпис Ukraine Alarm: RSA SHA-256 від «час.тіло», де тіло — отримані байти без змін. */
function isSigned({ key, headers, body, now }) {
  const time = headers["x-webhook-timestamp"] ?? "";
  const signature = headers["x-webhook-signature"] ?? "";
  const algorithm = (headers["x-webhook-signature-alg"] || "rsa-sha256").toLowerCase();
  if (!/^\d{1,12}$/.test(time) || !signature || algorithm !== "rsa-sha256") return false;
  if (Math.abs(now - Number(time) * 1000) > MAX_AGE) return false;
  return verify("RSA-SHA256", Buffer.concat([Buffer.from(`${time}.`), body]), key, Buffer.from(signature, "base64"));
}

function createWebhook({ secret, key = null, trust = false, logForeign = false, now = Date.now, log = () => {}, onEvent }) {
  const expected = digest(`/hook/${secret}`);
  const isHook = (url) => timingSafeEqual(digest(url), expected);

  function handle(request, response) {
    const answer = (status) => {
      if (response.headersSent) return;
      response.writeHead(status, status === 413 ? { Connection: "close" } : {}).end();
    };
    if (request.method !== "POST" || !isHook(request.url)) return answer(404);
    if (Number(request.headers["content-length"]) > MAX_BODY) return answer(413);
    const chunks = [];
    let size = 0;
    request.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) answer(413);
      else chunks.push(chunk);
    });
    request.on("error", () => {});
    request.on("end", () => {
      if (size > MAX_BODY) return;
      const body = Buffer.concat(chunks);
      if (key && !isSigned({ key, headers: request.headers, body, now: now() })) {
        log("подію відхилено: підпис або час не збігається");
        return answer(401);
      }
      let event;
      try {
        event = JSON.parse(body.toString("utf8"));
      } catch {
        return answer(400);
      }
      answer(204);
      const { cities, event: change } = readEvent(event, Number(request.headers["x-webhook-timestamp"]) * 1000);
      if (cities.length || logForeign) log(describe(event));
      // Без ключа підпис не перевірено, тож подія лише запускає звірку.
      if (cities.length) onEvent(cities, trust && key ? change : null);
    });
  }

  return { handle };
}

module.exports = { citiesFor, createWebhook, describe, readEvent };
