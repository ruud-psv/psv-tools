import { test } from "node:test";
import assert from "node:assert/strict";

import type { Aanbeveling, Analyse } from "../../yves/analyse";
import { paidAdsSource, TOPIC_ANALYSE } from "./paid-ads";

const rec = (id: string, uitvoering: Aanbeveling["uitvoering"], status: Aanbeveling["status"] = "open"): Aanbeveling => ({
  id,
  campagne: "",
  advertentieset: "",
  advertentiesetId: "",
  dagenOnline: 12,
  titel: id,
  onderbouwing: "",
  wijziging: "",
  uitvoering,
  status,
});

const analyse = (extra: Partial<Analyse> = {}): Analyse => ({
  id: "an1",
  gemaakt: "2026-12-09T05:36:00.000Z",
  door: "automatisch",
  focus: "",
  samenvatting: "**Museum** loopt goed.",
  aanbevelingen: [rec("a", "doorvoeren"), rec("b", "zelf"), rec("c", "doorvoeren", "afgewezen")],
  adviezen: [{ campagne: "Museum", onderwerp: "copy", advies: "x", onderbouwing: "", voorstellen: [] }],
  ...extra,
});

const bron = (a: Analyse | null, nu = "2026-12-09T07:00:00.000Z") =>
  paidAdsSource({ leesAnalyse: async () => a, basisUrl: "https://tools.psv.nl", now: () => new Date(nu) });

test("de analyse van de ochtend: één melding met wat er openstaat en een knop naar de werklijst", async () => {
  const [m, ...rest] = await bron(analyse()).detect();
  assert.equal(rest.length, 0);
  assert.equal(m.topic, TOPIC_ANALYSE);
  assert.equal(m.source, "paid-ads");
  assert.equal(m.title, "Paid Ads: 2 aanbevelingen voor vandaag");
  assert.equal(m.summary, "Museum loopt goed.");
  assert.deepEqual(m.facts, [
    { label: "Aanbevelingen", value: "2" },
    { label: "Doorvoeren kan", value: "1" },
    { label: "Adviezen voor opdrachtgevers", value: "1" },
  ]);
  assert.deepEqual(m.actions, [{ label: "Werklijst openen", url: "https://tools.psv.nl/yves/paid-ads" }]);
  assert.equal(m.dedupeKey, "paid-ads:analyse:an1");
});

test("niets melden: geen analyse, met de knop gemaakt, of te oud", async () => {
  assert.deepEqual(await bron(null).detect(), []);
  assert.deepEqual(await bron(analyse({ door: "yves@psv.nl" })).detect(), []);
  assert.deepEqual(await bron(analyse(), "2026-12-10T05:00:00.000Z").detect(), []);
});

test("zonder aanbevelingen: dat ook melden", async () => {
  const [m] = await bron(analyse({ aanbevelingen: [], samenvatting: "" })).detect();
  assert.equal(m.title, "Paid Ads: geen aanbevelingen vandaag");
  assert.equal(m.summary, undefined);
});
