"use strict";
// Приймання подій: подія лише запускає перевірку дзеркала й ніколи не змінює стан.
const { createHash, timingSafeEqual } = require("node:crypto");
const { CITIES } = require("./config");

const MAX_BODY = 16 * 1024;
const digest = (text) => createHash("sha256").update(text).digest();

/** Міста, які варто перевірити; невідомий або відсутній регіон — обидва. */
function citiesFor(event) {
  const region = event && typeof event === "object" ? event.regionId : undefined;
  if (region === undefined || region === null || !/^\d+$/.test(String(region))) return Object.keys(CITIES);
  return Object.keys(CITIES).filter((city) => CITIES[city].eventRegions.includes(String(region)));
}

function createWebhook({ secret, onEvent }) {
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
      let event;
      try {
        event = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      } catch {
        return answer(400);
      }
      answer(204);
      const cities = citiesFor(event);
      if (cities.length) onEvent(cities);
    });
  }

  return { handle };
}

module.exports = { citiesFor, createWebhook };
