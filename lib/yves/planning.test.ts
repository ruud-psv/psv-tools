import { test } from "node:test";
import assert from "node:assert/strict";

import {
  amsterdamTijdstip,
  controleerEinde,
  eindArgumenten,
  eindTekst,
  isAfgelopen,
  planningRegels,
  wijzigingTekst,
} from "./planning";

const NU = new Date("2026-12-16T09:00:00.000Z"); // 10:00 in Nederland

test("amsterdamTijdstip: Nederlandse tijd, in de winter en in de zomer", () => {
  assert.equal(amsterdamTijdstip("2026-12-24", "18:00"), "2026-12-24T18:00:00+0100");
  assert.equal(amsterdamTijdstip("2027-07-01", "09:30"), "2027-07-01T09:30:00+0200");
  // Rond de wissel naar zomertijd (29 maart 2026, 02:00 → 03:00).
  assert.equal(amsterdamTijdstip("2026-03-29", "01:59"), "2026-03-29T01:59:00+0100");
  assert.equal(amsterdamTijdstip("2026-03-29", "02:30"), null);
  assert.equal(amsterdamTijdstip("2026-03-29", "03:00"), "2026-03-29T03:00:00+0200");
  // Ongeldig.
  assert.equal(amsterdamTijdstip("2026-02-30", "12:00"), null);
  assert.equal(amsterdamTijdstip("2026-12-24", "24:00"), null);
  assert.equal(amsterdamTijdstip("24-12-2026", "18:00"), null);
});

test("controleerEinde: alleen wat aan staat, nog niet afgelopen, en een tijdstip dat kan", () => {
  const aan = { effective_status: "ACTIVE", start_time: "2026-12-01T10:00:00+0100" };
  assert.equal(controleerEinde("2026-12-24T18:00:00+0100", aan, NU), null);
  // Een einddatum verplaatsen mag, ook naar later.
  assert.equal(controleerEinde("2027-01-06T09:00:00+0100", { ...aan, end_time: "2026-12-24T18:00:00+0100" }, NU), null);

  assert.match(controleerEinde("2026-12-24T18:00:00+0100", { ...aan, effective_status: "PAUSED" }, NU) ?? "", /staat niet aan/);
  assert.match(
    controleerEinde("2026-12-24T18:00:00+0100", { ...aan, end_time: "2026-12-15T23:59:00+0100" }, NU) ?? "",
    /al afgelopen/
  );
  assert.match(controleerEinde("2026-12-16T10:05:00+0100", aan, NU) ?? "", /kwartier/);
  assert.match(controleerEinde("2028-01-01T10:00:00+0100", aan, NU) ?? "", /binnen een jaar/);
  assert.match(
    controleerEinde("2026-12-20T10:00:00+0100", { ...aan, start_time: "2026-12-21T00:00:00+0100" }, NU) ?? "",
    /na de start/
  );
  assert.match(controleerEinde("onzin", aan, NU) ?? "", /geen geldig tijdstip/);
});

test("eindArgumenten: entity_id en fields, langs de harde grens van de knop", () => {
  const uit = eindArgumenten("120200000000001", "2026-12-24T18:00:00+0100", null);
  assert.deepEqual(uit, { ok: true, argumenten: { entity_id: "120200000000001", fields: { end_time: "2026-12-24T18:00:00+0100" } } });

  // Vraagt Meta om fields als tekst, dan als JSON-tekst.
  const tekst = eindArgumenten("120200000000001", "2026-12-24T18:00:00+0100", { properties: { fields: { type: "string" } } });
  assert.ok(tekst.ok);
  if (tekst.ok) assert.equal(tekst.argumenten.fields, '{"end_time":"2026-12-24T18:00:00+0100"}');

  assert.equal(eindArgumenten("Museum", "2026-12-24T18:00:00+0100", null).ok, false);
});

test("planningRegels: eerst wat binnenkort stopt, dan zonder einddatum, afgelopen onderaan", () => {
  const regels = planningRegels(
    [
      { id: "1", name: "Zonder einde", campaign: { id: "c1", name: "PSV | Museum | Conversie | Tours" }, daily_budget: "5000" },
      { id: "2", name: "Kerst", end_time: "2026-12-26T23:59:00+0100", campaign: { id: "c1", name: "B" } },
      { id: "3", name: "Afgelopen", end_time: "2026-12-10T23:59:00+0100", campaign: { id: "c1", name: "A" } },
      { id: "4", name: "Morgen", end_time: "2026-12-17T18:00:00+0100", campaign: { id: "c2", name: "C", daily_budget: "10000" } },
    ],
    NU
  );
  assert.deepEqual(regels.map((r) => r.id), ["4", "2", "1", "3"]);
  assert.deepEqual(regels[2].budget, { niveau: "advertentieset", soort: "dag", euro: 50, entityId: "1" });
  assert.deepEqual(regels[0].budget, { niveau: "campagne", soort: "dag", euro: 100, entityId: "c2" });
  assert.equal(regels[2].campagne, "PSV | Museum | Conversie | Tours");
  assert.ok(isAfgelopen(regels[3].eind, NU));
});

test("eindTekst en wijzigingTekst: zoals het Paid Team het leest", () => {
  assert.deepEqual(eindTekst(null, NU), { tekst: "Geen einddatum", nog: null, toon: "geen" });
  assert.deepEqual(eindTekst("2026-12-16T18:00:00+0100", NU), { tekst: "16 december 18:00", nog: "vandaag", toon: "binnenkort" });
  assert.deepEqual(eindTekst("2026-12-17T09:00:00+0100", NU), { tekst: "17 december 09:00", nog: "morgen", toon: "binnenkort" });
  assert.deepEqual(eindTekst("2026-12-24T18:00:00+0100", NU), { tekst: "24 december 18:00", nog: "over 8 dagen", toon: "later" });
  assert.equal(eindTekst("2026-12-10T23:59:00+0100", NU).toon, "afgelopen");

  assert.equal(wijzigingTekst(null, "2026-12-24T18:00:00+0100"), "Einddatum → 24 december 18:00");
  assert.equal(
    wijzigingTekst("2026-12-31T23:59:00+0100", "2026-12-24T18:00:00+0100"),
    "Einddatum 31 december 23:59 → 24 december 18:00"
  );
});
