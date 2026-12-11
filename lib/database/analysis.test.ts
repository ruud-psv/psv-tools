import { test } from "node:test";
import assert from "node:assert/strict";

import { analyzeCampaign, isNewRecord, newAcrossCampaigns, participantsAcross } from "./analysis";
import { dedupe, IndexBuilder, isoToDay, type PackedIndex } from "./index-format";
import type { SourceVersion } from "./types";

function index(records: [id: string, dag: string][]): PackedIndex {
  const builder = new IndexBuilder();
  for (const [id, dag] of records) builder.add(id, isoToDay(dag));
  return dedupe(builder.finish()).index;
}

// SSO-export: a al lang bekend, b en c later aangemaakt, d staat er niet in.
const bron = index([
  ["a", "2026-06-01"],
  ["b", "2026-08-10"],
  ["c", "2026-09-20"],
]);
const versie = { id: "v1", lastRecordDate: "2026-12-01" } as SourceVersion;

// Campagne A start 1 juli, B start 1 augustus. b is bij allebei nieuw.
const A = {
  startDate: "2026-07-01",
  endDate: "2026-08-31",
  index: index([
    ["a", "2026-07-05"],
    ["b", "2026-08-15"],
    ["d", "2026-07-10"],
    ["b", "2026-08-20"],
  ]),
};
const B = {
  startDate: "2026-08-01",
  endDate: "2026-09-30",
  index: index([
    ["b", "2026-08-12"],
    ["c", "2026-09-21"],
    ["a", "2026-08-02"],
  ]),
};

test("nieuw: aangemaakt op of na de startdatum", () => {
  const start = isoToDay("2026-07-01");
  assert.equal(isNewRecord(start, start), true);
  assert.equal(isNewRecord(start + 40, start), true);
  assert.equal(isNewRecord(start - 1, start), false);
});

test("per campagne: wie vaker meedeed telt één keer, dezelfde regel als de pagina", () => {
  const a = analyzeCampaign(A.index, bron, A, versie);
  assert.deepEqual([a.isNew, a.existing, a.unknown], [1, 1, 1]);
  const b = analyzeCampaign(B.index, bron, B, versie);
  assert.deepEqual([b.isNew, b.existing, b.unknown], [2, 1, 0]);
});

test("over campagnes heen: iemand die bij twee campagnes nieuw is, telt één keer", () => {
  const nieuw = newAcrossCampaigns([A, B], bron);
  // Opgeteld 1 + 2 = 3, maar b telt bij allebei: 2 unieke nieuwe personen.
  assert.deepEqual(nieuw.perCampaign, [1, 2]);
  assert.equal(nieuw.unique, 2);
  assert.equal(nieuw.inMultiple, 1);

  const iedereen = participantsAcross([A.index, B.index]);
  assert.deepEqual(iedereen, { unique: 4, inMultiple: 2 });
});

test("over campagnes heen: alleen deelnames in de periode, op de dag van de eerste deelname", () => {
  const vanaf = { from: "2026-08-13" };
  // A: b deed eerst mee op 15 augustus; B: b op 12 augustus (valt af), c op 21 september.
  const nieuw = newAcrossCampaigns([A, B], bron, vanaf);
  assert.deepEqual(nieuw.perCampaign, [1, 1]);
  assert.deepEqual({ unique: nieuw.unique, inMultiple: nieuw.inMultiple }, { unique: 2, inMultiple: 0 });

  // Klopt met de pagina: de deelnames per dag van analyzeCampaign in dezelfde periode.
  const perDag = analyzeCampaign(B.index, bron, B, versie).daily.filter((d) => d.date >= "2026-08-13");
  assert.equal(perDag.reduce((som, d) => som + d.isNew, 0), nieuw.perCampaign[1]);

  assert.deepEqual(participantsAcross([A.index, B.index], { from: "2026-08-13", to: "2026-08-31" }), { unique: 1, inMultiple: 0 });
  assert.throws(() => participantsAcross([A.index], { from: "gisteren" }));
});
