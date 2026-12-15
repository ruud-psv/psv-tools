import { test } from "node:test";
import assert from "node:assert/strict";

import { RESULTAAT_DEFINITIES, actieTypes, definitieTekst, definitieVoor, definitiesTekst, zoekConversie } from "./resultaten";

const tours = RESULTAAT_DEFINITIES[0];

test("de afspraak voor Museum & Tours: Tours | bestel nu, € 4 per resultaat", () => {
  assert.equal(tours.exploitatie, "Museum & Tours");
  assert.equal(tours.fase, "conversie");
  assert.equal(tours.naam, "Tours | bestel nu");
  assert.equal(tours.gebeurtenis, "InitiateCheckout");
  assert.equal(tours.cpaDoel, 4);
});

test("definitieVoor: alleen de conversiecampagnes van die exploitatie", () => {
  assert.equal(definitieVoor("Museum & Tours", "conversie"), tours);
  assert.equal(definitieVoor("Museum & Tours", "verkeer"), null);
  assert.equal(definitieVoor("FANclub", "conversie"), null);
  assert.equal(definitieVoor("Museum & Tours", "conversie", []), null);
});

test("zoekConversie: op naam, hoofdletters en spaties maken niet uit, niet gearchiveerd", () => {
  const lijst = [
    { id: "1", name: "Tours | bestel nu", is_archived: true },
    { id: "2", name: "Andere" },
    { id: "3", name: "  tours |  Bestel nu " },
  ];
  assert.equal(zoekConversie(lijst, "Tours | bestel nu")?.id, "3");
  assert.equal(zoekConversie(lijst.slice(0, 2), "Tours | bestel nu"), null);
});

test("actieTypes: de aangepaste conversie, of anders elke InitiateCheckout", () => {
  assert.deepEqual(actieTypes(tours, "555"), { acties: ["offsite_conversion.custom.555"], precies: true });
  const breed = actieTypes(tours, null);
  assert.equal(breed.precies, false);
  assert.ok(breed.acties.includes("offsite_conversion.fb_pixel_initiate_checkout"));
});

test("definitieTekst: het doel en de referentie van het Paid Team", () => {
  const tekst = definitieTekst(tours);
  assert.match(tekst, /conversiecampagnes van Museum & Tours/);
  assert.match(tekst, /"Tours \| bestel nu" \(Bestel nu knop; gebeurtenis InitiateCheckout, URL bevat "detail\/stadiontour-1"\)/);
  assert.match(tekst, /doel van € 4,00/);
  assert.match(tekst, /tot en met 15 december € 2\.400 uitgegeven, 1\.044 gebeurtenissen, CPA € 2,30/);
  assert.equal(definitiesTekst(), tekst);
});
