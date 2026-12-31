"use strict";
// Збирає частини разом: довірена подія → стан → FCM; таймер та інші події → звірка з дзеркалом → стан → FCM.
const http = require("node:http");
const { CITIES } = require("./config");
const { createFcm } = require("./fcm");
const { createHealth } = require("./health");
const { createMirror } = require("./mirror");
const { createStore, isPending, keyOf } = require("./state");
const { createWebhook } = require("./webhook");

// Дзеркало може відстати від події: паузи до перевірок на 2, 4 і 8 секундах.
const EVENT_PAUSES = [0, 2000, 2000, 4000];
const RETRY_FIRST = 1000;
const RETRY_LAST = 30_000;

function createService({ config, fetch = globalThis.fetch, now = Date.now, wait, log = () => {} }) {
  const cities = Object.keys(CITIES);
  const store = createStore({ file: config.stateFile, log, now });
  const mirror = createMirror({ config, fetch, now });
  const fcm = createFcm({ config, fetch, now, log });
  const health = createHealth({ cities, webhookExpected: Boolean(config.publicUrl && config.alarmKey), fcmEnabled: fcm.enabled, trusted: config.webhookTrust, now });
  const stopping = new AbortController();
  const pause = wait ?? ((ms) => new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      stopping.signal.removeEventListener("abort", done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    stopping.signal.addEventListener("abort", done);
  }));
  const bursts = {};
  const sending = {};
  const failures = {};

  function announce(city, source) {
    const { level, since } = store.get(city);
    log(`${city}: ${level} від ${new Date(since).toISOString()}, джерело ${source}`);
    health.changed();
  }

  /** true, якщо стан змінився. */
  async function check(city, kind) {
    try {
      const reading = await mirror.read(city, kind);
      if (!reading) return false;
      failures[city] = null;
      health.checked(city, reading.source);
      const { changed, corrected } = store.accept(city, reading);
      for (const { region, from, to } of corrected) log(`${city}: регіон ${region}, звірка виправила ${from} на ${to}`);
      health.corrected(corrected.length);
      if (changed) announce(city, `${reading.source}, виявлено ${kind === "event" ? "через webhook" : "плановою перевіркою"}`);
      publish(city);
      return changed;
    } catch (error) {
      const reason = error.name === "TimeoutError" ? "тайм-аут" : error.cause?.code ?? error.message;
      if (failures[city] !== reason) log(`${city}: збій перевірки, ${reason}`);
      failures[city] = reason;
      return false;
    }
  }

  /** Надсилає найновіший стан; одночасно не більше одного запиту на місто. */
  function publish(city) {
    sending[city] ??= (async () => {
      let delay = RETRY_FIRST;
      while (isPending(store.get(city)) && !stopping.signal.aborted) {
        const state = store.get(city);
        try {
          await fcm.send(city, state);
          store.published(city, keyOf(state));
          health.fcm(true);
          log(`${city}: надіслано ${state.level}`);
          delay = RETRY_FIRST;
        } catch (error) {
          health.fcm(false);
          log(`${city}: не надіслано, ${error.cause?.code ?? error.message}`);
          await pause(delay);
          delay = Math.min(delay * 2, RETRY_LAST);
        }
      }
    })().finally(() => { sending[city] = null; });
    return sending[city];
  }

  /** Перевірка після події; події, що надійшли під час неї, лише подовжують її. */
  function burst(city) {
    if (bursts[city]) {
      bursts[city].again = true;
      return bursts[city].done;
    }
    const current = { again: false };
    bursts[city] = current;
    current.done = (async () => {
      for (let i = 0; i < EVENT_PAUSES.length && !stopping.signal.aborted; i++) {
        if (current.again) {
          current.again = false;
          i = Math.min(i, 1);
        }
        if (EVENT_PAUSES[i]) await pause(EVENT_PAUSES[i]);
        if (await check(city, "event") && !current.again) break;
      }
    })().finally(() => { bursts[city] = null; });
    return current.done;
  }

  /** change — зміна з довіреної події; без неї або коли її не досить, стан визначає звірка. */
  function onEvent(affected, change = null) {
    health.event();
    log(`webhook: подія для ${affected.join(", ")}`);
    if (change) {
      const { changed, uncertain } = store.apply(change.city, change);
      if (changed) announce(change.city, "webhook");
      if (store.get(change.city)) publish(change.city);
      if (!uncertain) return Promise.resolve();
    }
    return Promise.all(affected.map(burst));
  }

  const webhook = createWebhook({ secret: config.hookSecret, key: config.webhookKey, trust: config.webhookTrust, logForeign: config.mode === "test", now, log, onEvent });
  const server = http.createServer((request, response) => {
    if (request.method === "GET" && request.url === "/health") {
      const report = health.report();
      response.writeHead(report.status === "down" ? 503 : 200, { "Content-Type": "application/json", "Cache-Control": "no-store" });
      return response.end(JSON.stringify(report));
    }
    return webhook.handle(request, response);
  });
  server.requestTimeout = 10_000;
  server.headersTimeout = 5000;

  const timers = [];
  return {
    server, store, health, check, onEvent, publish,
    async start() {
      await new Promise((resolve, reject) => server.once("error", reject).listen(config.port, "127.0.0.1", resolve));
      cities.forEach((city, i) => {
        // Міста перевіряються по черзі, щоб запити не йшли разом.
        timers.push(setTimeout(() => {
          check(city, "planned");
          timers.push(setInterval(() => check(city, "planned"), mirror.interval));
        }, (i * mirror.interval) / cities.length));
      });
      log(`сервер працює, режим ${config.mode}, порт ${server.address().port}, Firebase ${fcm.enabled ? "увімкнено" : "вимкнено"}`);
    },
    async stop() {
      stopping.abort();
      timers.forEach(clearTimeout);
      server.closeIdleConnections();
      await new Promise((resolve) => server.close(resolve));
      await Promise.all(cities.flatMap((city) => [bursts[city]?.done, sending[city]]));
      store.save();
    },
  };
}

module.exports = { createService };
