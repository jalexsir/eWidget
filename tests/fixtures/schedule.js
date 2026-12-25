"use strict";
// Відповіді за contracts/external-apis.md. day("25.12.2026", ["17:00-20:30"])
const TODAY = "25.12.2026";
const TOMORROW = "26.12.2026";

function day(eventDate, ranges, queue = "4.2") {
  const intervals = ranges.map((range) => {
    const [time, status = "1"] = range.split("/");
    const [from, to] = time.split("-");
    return { from, to, status: Number(status) };
  });
  return { eventDate, queues: { [queue]: intervals }, createdAt: "24.12.2026 21:40", scheduleApprovedSince: "25.12.2026 07:57" };
}

const today = (...ranges) => [day(TODAY, ranges)];
const twoDays = (first, second) => [day(TODAY, first), day(TOMORROW, second)];

module.exports = {
  TODAY, TOMORROW, day, today, twoDays,
  empty: [],
  typical: today("09:00-11:30", "17:00-20:30"),
  onlyTomorrow: [day(TOMORROW, ["03:00-06:30"])],
  otherQueue: [day(TODAY, ["09:00-11:30"], "1.1")],
  broken: [{ eventDate: "колись", queues: null }],
};
