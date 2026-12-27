"use strict";
// Відповіді pro.kyiv.ua за specs/003-kyiv-schedule/contracts/kyiv-api.md.
// Адреси громадські; id умовні.
const API = "https://pro.kyiv.ua/wp-json/pk-adresa/v1";

const range = (text) => {
  const [time, type = "Definite"] = text.split("/");
  const [from, to] = time.split("-").map((clock) => {
    const [hour, minute] = clock.split(":").map(Number);
    return hour * 60 + minute;
  });
  return [from, to, type];
};

const applies = (date, ...ranges) => ({ date, status: "ScheduleApplies", off: ranges.map(range) });
const waiting = (date) => ({ date, status: "WaitingForSchedule", off: [] });
const emergency = (date) => ({ date, status: "EmergencyShutdowns", off: [] });
const answer = (today, tomorrow, group = "3.1") => ({
  group, label: group.split(".")[0], today, tomorrow, updated: "2026-12-25T07:04:23+00:00",
});

const TODAY = "2026-12-25";
const TOMORROW = "2026-12-26";
const NEXT = "2026-12-27";

const STREETS = [
  { id: 997, v: "вул. Хрещатик", d: 902 },
  { id: 557, v: "вул. Набережно-Хрещатицька", d: 902 },
  { id: 1551, v: "бул. Шевченка Тараса", d: 902 },
  { id: 1786, v: "вул. Шевченка Тараса (Жуляни)", d: 902 },
  { id: 1825, v: "пров. Шевченка Тараса", d: 902 },
  { id: 1991, v: "вул. Шевченка Тараса (Троєщина)", d: 902 },
  { id: 1641, v: "вул. Житецьких Сім’ї", d: 902 },
  { id: 987, v: "пров. 1-й Дружби", d: 902 },
  { id: 978, v: "наб. Дніпровська", d: 902 },
  { id: 251, v: "вул. Дніпровська", d: 902 },
  { id: 2289, v: "вул. Садово-Набережна", d: 902 },
  { id: 1208, v: "просп. Миру", d: 902 },
];
const HOUSES = ["1", "1/2", "5", "8А", "10 ввод 1", "10 ввод 2", "10/Б", "12", "12 Б", "23-27"].map((v, i) => ({ id: 100 + i, v }));

const plain = (text) => text.toLowerCase().replace(/’/g, "'");
const includes = (v, q) => plain(v).includes(plain(q));

// Підставний сервіс. group: відповідь або функція (запит) => відповідь;
// streets і houses можна замінити функцією (запит) => масив.
function service({ group, streets, houses, alert = [] } = {}) {
  const calls = { streets: 0, houses: 0, group: 0, alerts: [], queries: [], groups: [] };
  const respond = async (text) => {
    const url = new URL(text);
    if (["siren.pp.ua", "api.ukrainealarm.com"].includes(url.host)) {
      calls.alerts.push(text);
      return typeof alert === "function" ? alert(text) : { body: alert };
    }
    if (!text.startsWith(API)) throw new Error(`Unexpected request: ${text}`);
    const kind = url.pathname.split("/").pop();
    const query = Object.fromEntries(url.searchParams);
    if (query.c !== "kyiv") throw new Error("c=kyiv expected");
    calls[kind] += 1;
    let body;
    if (kind === "streets") {
      calls.queries.push(query.q);
      body = streets ? streets(query) : STREETS.filter(({ v }) => query.q.length > 1 && includes(v, query.q)).slice(0, 20);
    } else if (kind === "houses") {
      body = houses ? houses(query) : HOUSES.filter(({ v }) => includes(v, query.q)).slice(0, 20);
    } else {
      calls.groups.push(query);
      body = typeof group === "function" ? group(query) : group;
    }
    return body && (body.error || body.status >= 400) ? body : { body };
  };
  return { respond, calls };
}

module.exports = { API, TODAY, TOMORROW, NEXT, STREETS, HOUSES, applies, waiting, emergency, answer, service };
