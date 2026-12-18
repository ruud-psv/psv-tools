import { test } from "node:test";
import assert from "node:assert/strict";

import { CPA_TEAM_DOELEN, teamDoelVoor, teamDoelenTekst } from "./cpa-doelen";
import { teamPerformance } from "./derive";
import type { PaidAdsCampaign, PaidPhase } from "./types";

const campagne = (id: string, name: string, spend: number, results: number, phase: PaidPhase = "conversie", businessUnit = "Ticketing"): PaidAdsCampaign => ({
  id,
  name,
  platform: "meta",
  phase,
  businessUnit,
  objective: "Aankopen",
  campaignGroup: null,
  metrics: { spend, impressions: 1000, reach: 500, clicks: 50, results, revenue: 0 },
});

test("de afspraak voor Kaartverkoop: een CPA-doel per team", () => {
  assert.deepEqual(
    CPA_TEAM_DOELEN.map((d) => [d.team, d.cpaDoel]),
    [
      ["PSV Vrouwen", 2.11],
      ["Jong PSV", 1.53],
      ["PSV 1", 3.19],
    ]
  );
});

test("teamDoelVoor: het team uit de naam van campagne of advertentieset, anders PSV 1", () => {
  const team = (...namen: string[]) => teamDoelVoor("Ticketing", "conversie", namen)?.team;
  assert.equal(team("PSV | Ticketing | Conversie | PSV Vrouwen - Ajax"), "PSV Vrouwen");
  assert.equal(team("PSV | Ticketing | Conversie | Jong PSV - FC Den Bosch"), "Jong PSV");
  assert.equal(team("PSV | Kaartverkoop | Conversie | JongPSV"), "Jong PSV");
  // Het team in de advertentieset, niet in de campagne.
  assert.equal(team("PSV | Ticketing | Conversie | December", "Vrouwen | Broad"), "PSV Vrouwen");
  assert.equal(team("PSV | Ticketing | Conversie | PSV - Ajax"), "PSV 1");
  // "Jong" alleen is geen Jong PSV.
  assert.equal(team("PSV | Ticketing | Conversie | Jong en oud"), "PSV 1");
});

test("teamDoelVoor: alleen conversiecampagnes van Ticketing", () => {
  assert.equal(teamDoelVoor("Ticketing", "verkeer", ["PSV Vrouwen"]), null);
  assert.equal(teamDoelVoor("Museum & Tours", "conversie", ["PSV Vrouwen"]), null);
});

test("teamDoelenTekst: de afspraak in woorden", () => {
  assert.equal(
    teamDoelenTekst(),
    'Conversiecampagnes van Ticketing (Kaartverkoop) hebben een CPA-doel per team: PSV Vrouwen € 2,11, Jong PSV € 1,53, PSV 1 € 3,19. Het team staat in de naam van de campagne of advertentieset ("vrouwen" is PSV Vrouwen, "jong psv" is Jong PSV); anders PSV 1.'
  );
});

test("teamPerformance: Ticketing per team in het dashboard, met het doel van het team", () => {
  const rijen = teamPerformance([
    campagne("1", "PSV | Ticketing | Conversie | PSV - Ajax", 319, 100),
    campagne("2", "PSV | Ticketing | Conversie | PSV - Feyenoord", 100, 25),
    campagne("3", "PSV | Ticketing | Conversie | PSV Vrouwen - Ajax", 50, 20),
    campagne("4", "PSV | Ticketing | Verkeer | Jong PSV", 80, 400, "verkeer"),
    campagne("5", "PSV | Museum | Conversie | Tours", 200, 50, "conversie", "Museum & Tours"),
  ]);
  // Volgorde van de afspraak; Jong PSV heeft hier geen conversiecampagne.
  assert.deepEqual(rijen.map((r) => r.label), ["PSV Vrouwen", "PSV 1"]);
  const [vrouwen, psv1] = rijen;
  assert.equal(vrouwen.target, 2.11);
  assert.equal(vrouwen.derived.costPerResult, 2.5);
  // CPA € 2,50 tegen € 2,11: index 84, dus "Achter".
  assert.equal(vrouwen.index, 84);
  assert.equal(vrouwen.status, "Achter");
  assert.equal(psv1.metrics.spend, 419);
  assert.equal(psv1.metrics.results, 125);
  assert.equal(psv1.target, 3.19);
  // CPA € 3,35 tegen € 3,19: index 95, dus "Aandacht".
  assert.equal(psv1.index, 95);
  assert.equal(psv1.status, "Aandacht");
});
