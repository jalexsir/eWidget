"use strict";
const level = (alertLevel, createdAt = "2026-12-25T08:00:00Z") => ({ alertLevel, reason: "", createdAt });
const region = (...activeAlerts) => [{ regionId: "632", regionName: "Івано-Франківськ", activeAlerts }];
const air = (...activeAlertLevels) => ({ regionId: "68", regionType: "District", type: "AIR", lastUpdate: "2026-12-25T08:00:00Z", activeAlertLevels });

module.exports = {
  level, region, air,
  none: region(),
  red: region(air(level("Red"))),
  yellow: region(air(level("Yellow"))),
  both: region(air(level("Yellow", "2026-12-25T07:30:00Z"), level("Red", "2026-12-25T08:05:00Z"), level("Red", "2026-12-25T08:00:00Z"))),
  noLevels: region(air()),
  otherType: region({ type: "ARTILLERY", activeAlertLevels: [level("Red")] }),
  tooMany: { status: 429, body: "Rate limit exceeded. Try again in 90 seconds." },
};
