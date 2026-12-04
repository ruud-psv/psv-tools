import { test } from "node:test";
import assert from "node:assert/strict";

import { agendaUrl, agendasAlsTekst, agendasUitTekst, leesAgenda, leesDtstart, voegSamen, wedstrijdNaam } from "./agenda";

const ICS = [
  "BEGIN:VCALENDAR",
  "VERSION:2.0",
  "BEGIN:VEVENT",
  "UID:1",
  "SUMMARY:PSV - Telstar",
  "DTSTART:20261212T154500Z",
  "END:VEVENT",
  "BEGIN:VEVENT",
  "UID:2",
  "SUMMARY:Ajax vs PSV",
  "DTSTART;TZID=Europe/Amsterdam:20261209T210000",
  "END:VEVENT",
  "BEGIN:VEVENT",
  "UID:3",
  "SUMMARY:PSV 3 - 1 FC Utr",
  " echt (Eredivisie)",
  "DTSTART:20261207T193000Z",
  "END:VEVENT",
  "BEGIN:VEVENT",
  "UID:4",
  "SUMMARY:PSV - Vitesse",
  "DTSTART:20261220T133000Z",
  "END:VEVENT",
  "BEGIN:VEVENT",
  "UID:5",
  "SUMMARY:Trainingskamp",
  "DTSTART;VALUE=DATE:20261208",
  "END:VEVENT",
  "END:VCALENDAR",
].join("\r\n");

test("leesDtstart: UTC omgerekend, lokale tijd zoals hij is, hele dag zonder tijd", () => {
  assert.deepEqual(leesDtstart("", "20261212T154500Z"), { dag: "2026-12-12", tijd: "16:45" });
  assert.deepEqual(leesDtstart("", "20260712T154500Z"), { dag: "2026-07-12", tijd: "17:45" });
  assert.deepEqual(leesDtstart(";TZID=Europe/Amsterdam", "20261209T210000"), { dag: "2026-12-09", tijd: "21:00" });
  assert.deepEqual(leesDtstart(";TZID=UTC", "20261209T230000"), { dag: "2026-12-10", tijd: "00:00" });
  assert.deepEqual(leesDtstart(";VALUE=DATE", "20261208"), { dag: "2026-12-08" });
  assert.equal(leesDtstart("", "morgen"), null);
});

test("wedstrijdNaam maakt er Thuis - Uit van", () => {
  assert.equal(wedstrijdNaam("PSV vs Ajax")?.naam, "PSV - Ajax");
  assert.equal(wedstrijdNaam("PSV v. Ajax")?.naam, "PSV - Ajax");
  assert.equal(wedstrijdNaam("PSV 2 - 1 Ajax")?.naam, "PSV - Ajax");
  assert.equal(wedstrijdNaam("⚽ Atlético Madrid - PSV (Champions League)")?.naam, "Atlético Madrid - PSV");
  assert.equal(wedstrijdNaam("FC Twente - PSV | Eredivisie Vrouwen")?.naam, "FC Twente - PSV");
  assert.equal(wedstrijdNaam("Trainingskamp"), null);
});

test("leesAgenda: thuis en uit in de week, met ontvouwen regels", () => {
  const w = leesAgenda(ICS, "PSV 1", "2026-12-07", "2026-12-13");
  assert.deepEqual(w, [
    { dag: "2026-12-12", tijd: "16:45", team: "PSV 1", naam: "PSV - Telstar", thuis: true },
    { dag: "2026-12-09", tijd: "21:00", team: "PSV 1", naam: "Ajax - PSV", thuis: false },
    { dag: "2026-12-07", tijd: "20:30", team: "PSV 1", naam: "PSV - FC Utrecht", thuis: true },
  ]);
});

test("voegSamen: de agenda gaat voor, Ringside vult aan per ploeg per dag", () => {
  const samen = voegSamen(
    [{ dag: "2026-12-09", tijd: "21:00", team: "PSV 1", naam: "Ajax - PSV", thuis: false }],
    [
      { dag: "2026-12-09", tijd: "21:00", team: "PSV 1", naam: "Ajax - PSV", thuis: false },
      { dag: "2026-12-07", tijd: "20:00", team: "Jong PSV", naam: "Jong PSV - De Graafschap", thuis: true },
    ]
  );
  assert.deepEqual(samen.map((w) => `${w.dag} ${w.team}`), ["2026-12-07 Jong PSV", "2026-12-09 PSV 1"]);
});

test("agenda's als tekst heen en terug; webcal wordt https", () => {
  const tekst = "PSV 1: webcal://x.nl/a.ics\njong psv: https://x.nl/b.ics\nOnbekend: https://x.nl/c.ics\n\n";
  const agendas = agendasUitTekst(tekst);
  assert.deepEqual(agendas, [
    { team: "PSV 1", url: "webcal://x.nl/a.ics" },
    { team: "Jong PSV", url: "https://x.nl/b.ics" },
  ]);
  assert.equal(agendasAlsTekst(agendas), "PSV 1: webcal://x.nl/a.ics\nJong PSV: https://x.nl/b.ics");
  assert.equal(agendaUrl(" webcal://x.nl/a.ics "), "https://x.nl/a.ics");
});
