import { test } from "node:test";
import assert from "node:assert/strict";

import { resolveBusinessUnit } from "./mapping";

test("resolveBusinessUnit: de exploitatie uit deel 2 van de naam", () => {
  assert.equal(resolveBusinessUnit("PSV | FANclub | Conversie | Lid worden | DMID26-1"), "FANclub");
  assert.equal(resolveBusinessUnit("PSV | Fanclub | Bereik | Jeugdleden"), "FANclub");
  assert.equal(resolveBusinessUnit("PSV | Mijn PSV+ | Conversie | Gratis Magazine | DMID26-10478"), "Mijn PSV+");
  assert.equal(resolveBusinessUnit("PSV | Museum | Conversie | Tours"), "Museum & Tours");
  assert.equal(resolveBusinessUnit("PSV | Ticketing | Conversie | CL Shakhtar"), "Ticketing");
});

test("resolveBusinessUnit: zonder conventie op trefwoorden, FANclub vóór Mijn PSV+", () => {
  assert.equal(resolveBusinessUnit("PSV FANclub membership najaar"), "FANclub");
  assert.equal(resolveBusinessUnit("PSV Fan Club - Ledenwerving"), "FANclub");
  assert.equal(resolveBusinessUnit("Mijn PSV abonnement - Winactie"), "Mijn PSV+");
  assert.equal(resolveBusinessUnit("PSV Marketing & Media - Vacatures horeca"), "Overig");
});
