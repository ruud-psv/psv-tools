import { test } from "node:test";
import assert from "node:assert/strict";

import { dagEnTijd, wedstrijdenUit } from "./wedstrijden";

test("dagEnTijd: lokale tijd, met of zonder offset, en UTC omgerekend", () => {
  assert.deepEqual(dagEnTijd("2026-12-06T16:45:00"), { dag: "2026-12-06", tijd: "16:45" });
  assert.deepEqual(dagEnTijd("2026-12-06T20:00:00+01:00"), { dag: "2026-12-06", tijd: "20:00" });
  assert.deepEqual(dagEnTijd("2026-12-06T23:30:00Z"), { dag: "2026-12-07", tijd: "00:30" });
  assert.deepEqual(dagEnTijd("2026-12-06"), { dag: "2026-12-06" });
  assert.equal(dagEnTijd("onzin"), null);
});

test("wedstrijdenUit: alleen wedstrijden in de week, met team en thuis/uit, zonder dubbele", () => {
  const w = wedstrijdenUit(
    [
      { name: "PSV - Telstar", eventDate: "2026-12-05T16:45:00" },
      { name: "PSV - Telstar", eventDate: "2026-12-05T16:45:00" },
      { name: "Jong PSV - De Graafschap", eventDate: "2026-12-07T20:00:00" },
      { name: "FC Twente Vrouwen - PSV Vrouwen", eventDate: "2026-12-06T12:00:00" },
      { name: "Ajax - PSV", eventDate: "2026-12-03T21:00:00" },
      { name: "Stadiontour december", eventDate: "2026-12-04T10:00:00" },
      { name: "PSV - Vitesse", eventDate: "2026-12-13T14:30:00" },
    ],
    "2026-11-30",
    "2026-12-06"
  );
  assert.deepEqual(w, [
    { dag: "2026-12-03", tijd: "21:00", team: "PSV 1", naam: "Ajax - PSV", thuis: false },
    { dag: "2026-12-05", tijd: "16:45", team: "PSV 1", naam: "PSV - Telstar", thuis: true },
    { dag: "2026-12-06", tijd: "12:00", team: "PSV Vrouwen", naam: "FC Twente Vrouwen - PSV Vrouwen", thuis: false },
  ]);
});
