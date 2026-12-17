import { test } from "node:test";
import assert from "node:assert/strict";

import { CPA_TEAM_DOELEN, teamDoelVoor, teamDoelenTekst } from "./cpa-doelen";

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
