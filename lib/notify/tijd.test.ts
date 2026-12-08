import { test } from "node:test";
import assert from "node:assert/strict";

import { formatMoment, vanAmsterdam } from "./tijd";

const nu = new Date("2026-12-01T12:00:00Z");

test("formatMoment: Rood-Witte Boekje, Nederlandse tijd", () => {
  assert.equal(formatMoment(new Date("2026-12-08T20:00:00Z"), nu), "dinsdag 8 december, 21.00 uur");
  assert.equal(formatMoment(new Date("2026-07-01T07:05:00Z"), nu), "woensdag 1 juli, 09.05 uur");
  assert.equal(formatMoment(new Date("2027-01-05T08:30:00Z"), nu), "dinsdag 5 januari 2027, 09.30 uur");
});

test("vanAmsterdam: winter- en zomertijd, en ongeldig", () => {
  assert.equal(vanAmsterdam("2026-12-08 21:00:00")?.toISOString(), "2026-12-08T20:00:00.000Z");
  assert.equal(vanAmsterdam("2026-07-01 09:05")?.toISOString(), "2026-07-01T07:05:00.000Z");
  assert.equal(vanAmsterdam("2026-10-25 12:00:00")?.toISOString(), "2026-10-25T11:00:00.000Z");
  assert.equal(vanAmsterdam("2026-03-29 12:00:00")?.toISOString(), "2026-03-29T10:00:00.000Z");
  assert.equal(vanAmsterdam("morgen"), null);
});
