import { test } from "node:test";
import assert from "node:assert/strict";

import {
  campagneInPeriode,
  campagnesContext,
  dmidUit,
  leesLimiet,
  periodeVoor,
  playableIdUit,
  selecteerCampagnes,
  zoekCampagnes,
  type CampagnesContextInvoer,
  type OverHeen,
} from "./context";
import { formatPercent } from "./format";
import type { Campaign, DailyPoint, SourceVersion } from "./types";

const BRON = "bron-1";

/** Een campagne zoals de pagina hem opslaat; de uitkomst volgt uit de dagen. */
function campagne(id: string, title: string, start: string, eind: string, daily: DailyPoint[], extra: Partial<Campaign> = {}): Campaign {
  const som = (k: "isNew" | "existing" | "unknown") => daily.reduce((t, d) => t + d[k], 0);
  const uniek = som("isNew") + som("existing") + som("unknown");
  return {
    id,
    title,
    startDate: start,
    endDate: eind,
    createdAt: `${start}T09:00:00.000Z`,
    createdBy: "Jan Jansen",
    fileName: `${id}.csv`,
    participations: uniek + 7,
    uniqueParticipants: uniek,
    rowsSkipped: 0,
    hashVersion: 1,
    analysis: {
      sourceVersionId: BRON,
      analyzedAt: "2026-12-10T08:00:00.000Z",
      isNew: som("isNew"),
      existing: som("existing"),
      unknown: som("unknown"),
      daily,
      sourceEndsBeforeCampaign: false,
      sourceLastRecordDate: "2026-12-09",
    },
    ...extra,
  };
}
const dag = (date: string, isNew: number, existing: number, unknown = 0): DailyPoint => ({ date, isNew, existing, unknown });

const UCL = [
  campagne("c1", "Ticketalert UCL 26/27 DMID26-16872", "2026-05-15", "2026-08-31", [dag("2026-05-20", 40, 200, 2), dag("2026-07-02", 120, 500, 3)]),
  campagne("c2", "Bavaria OWUB Real Madrid - PSV DMID26-19931", "2026-09-01", "2026-09-30", [dag("2026-09-03", 80, 900)]),
  campagne("c3", "League Phase DMID26-16721 Playable 244347", "2026-07-15", "2026-08-15", [dag("2026-07-20", 300, 1200, 10)]),
  campagne("c4", "FANseats PSV - Atlético DMID26-23115", "2026-10-01", "2026-10-20", [dag("2026-10-05", 25, 400)]),
  campagne("c5", "FANseats PSV - Atlético DMID26-22647", "2026-10-21", "2026-11-04", [dag("2026-10-22", 15, 300)]),
  campagne("c6", "Real Madrid - PSV, Denzel Dumfries DMID26-22724", "2026-11-01", "2026-11-20", [dag("2026-11-02", 60, 700, 1)]),
  campagne("c7", "FC Porto - PSV DMID26-20352", "2026-11-15", "2026-12-05", [dag("2026-11-16", 45, 650)]),
];
const ANDERS = campagne("c8", "Winactie shirt thuiswedstrijd", "2026-08-01", "2026-08-31", [dag("2026-08-02", 10, 90)]);
const ALLES = [...UCL, ANDERS];
const SEIZOEN = { van: "2026-07-01", tot: "2026-12-11" };
const versie = { id: BRON, lastRecordDate: "2026-12-09", uploadedAt: "2026-12-10T07:00:00.000Z", recordCount: 812345 } as SourceVersion;

function tekst(invoer: Partial<CampagnesContextInvoer> & { zoek?: string }): string {
  const periode = invoer.periode ?? SEIZOEN;
  return campagnesContext({
    selectie: invoer.selectie ?? selecteerCampagnes(ALLES, { zoek: invoer.zoek, periode }),
    totaalOpPagina: ALLES.length,
    periode,
    zoek: invoer.zoek,
    limiet: invoer.limiet ?? 50,
    activeVersionId: BRON,
    bron: versie,
    overHeen: invoer.overHeen ?? null,
  });
}

test("DMID en Playable-id uit titel of bestandsnaam", () => {
  assert.equal(dmidUit("Ticketalert UCL 26/27 DMID26-16872"), "DMID26-16872");
  assert.equal(dmidUit("Zonder nummer", "export_dmid26_19931.csv"), "DMID26-19931");
  assert.equal(dmidUit("Winactie shirt"), null);
  assert.equal(playableIdUit("League Phase Playable 244347"), "244347");
  assert.equal(playableIdUit("playable-id_251002.csv"), "251002");
  // Een los getal is geen Playable-id: het kan een datum of een aantal zijn.
  assert.equal(playableIdUit("Export 20260901 244347"), null);
});

test("zoeken: hoofdletters en spaties tellen niet, deel van het DMID, meerdere termen", () => {
  const titels = (zoek: string) => zoekCampagnes(ALLES, zoek).map((c) => c.id);
  assert.deepEqual(titels("ticketalert ucl"), ["c1"]);
  assert.deepEqual(titels("realmadrid"), ["c2", "c6"]);
  assert.deepEqual(titels("16872"), ["c1"]);
  assert.deepEqual(titels("dmid26-16872, DMID26-20352"), ["c1", "c7"]);
  assert.deepEqual(titels("FANSEATS"), ["c4", "c5"]);
  assert.equal(zoekCampagnes(ALLES, "").length, ALLES.length);
});

test("periode: standaard het lopende seizoen vanaf 1 juli, ongeldige datums geven een melding", () => {
  assert.deepEqual(periodeVoor({}, "2026-12-11"), { van: "2026-07-01", tot: "2026-12-11" });
  assert.deepEqual(periodeVoor({}, "2027-03-02"), { van: "2026-07-01", tot: "2027-03-02" });
  assert.deepEqual(periodeVoor({ tot: "2026-03-31" }, "2026-12-11"), { van: "2025-07-01", tot: "2026-03-31" });
  assert.ok("fout" in periodeVoor({ van: "2026-02-30" }, "2026-12-11"));
  assert.ok("fout" in periodeVoor({ van: "2026-12-01", tot: "2026-11-01" }, "2026-12-11"));
});

test("limiet: standaard 50, hooguit 250", () => {
  assert.equal(leesLimiet(undefined), 50);
  assert.equal(leesLimiet("10"), 10);
  assert.equal(leesLimiet("9999"), 250);
  assert.equal(leesLimiet("0"), 1);
});

test("per campagne dezelfde cijfers als de pagina als hij helemaal in de periode valt", () => {
  for (const c of UCL.slice(1)) {
    const rij = campagneInPeriode(c, SEIZOEN)!;
    assert.equal(rij.volledig, true, c.title);
    // Wat de kaart op de pagina toont: Deelnames, Unieke deelnemers, Nieuw, Bestaand, Onbekend en het aandeel nieuw.
    assert.deepEqual(
      [rij.aanmeldingen, rij.uniek, rij.nieuw, rij.bestaand, rij.onbekend, formatPercent(rij.nieuw, rij.uniek)],
      [c.participations, c.uniqueParticipants, c.analysis!.isNew, c.analysis!.existing, c.analysis!.unknown, formatPercent(c.analysis!.isNew, c.uniqueParticipants)],
      c.title
    );
  }
});

test("per campagne: deels in de periode telt alleen het deel erbinnen", () => {
  const rij = campagneInPeriode(UCL[0], SEIZOEN)!;
  assert.equal(rij.volledig, false);
  assert.deepEqual([rij.aanmeldingen, rij.uniek, rij.nieuw, rij.bestaand, rij.onbekend], [null, 623, 120, 500, 3]);
  assert.equal(campagneInPeriode(UCL[0], { van: "2026-09-01", tot: "2026-12-11" }), null);
  assert.equal(campagneInPeriode({ ...UCL[1], analysis: null }, SEIZOEN), null);
});

test("tekst: tabel met DMID, Playable-id en de cijfers per campagne, nieuwste eerst", () => {
  const uit = tekst({ zoek: "DMID26" });
  assert.match(uit, /Zoals de pagina Database > Campagnes/i);
  assert.match(uit, /7 campagnes met deelnames in de periode, van 8 op de pagina/);
  assert.match(uit, /^FC Porto - PSV DMID26-20352 \| DMID26-20352 \| – \| 2026-11-15 t\/m 2026-12-05 \| 702 \| 695 \| 45 \| 650 \| 0 \| 6,5% \| $/m);
  assert.match(uit, /^League Phase DMID26-16721 Playable 244347 \| DMID26-16721 \| 244347 \|/m);
  assert.match(uit, /^Ticketalert UCL 26\/27 DMID26-16872 \| .* \| – \| 623 \| 120 \| 500 \| 3 \| 19,3% \| deels in de periode; hele campagne: 872 aanmeldingen, 865 uniek, 160 nieuw$/m);
  const volgorde = [...uit.matchAll(/^(.+?) \| DMID\d/gm)].map((m) => m[1]);
  assert.equal(volgorde[0], "FC Porto - PSV DMID26-20352");
  assert.equal(volgorde.at(-1), "Ticketalert UCL 26/27 DMID26-16872");
});

test("tekst: alleen aantallen, geen namen van collega's of bestandsnamen", () => {
  const uit = tekst({ zoek: "DMID26" });
  assert.doesNotMatch(uit, /Jan Jansen/);
  assert.doesNotMatch(uit, /c1\.csv/);
});

test("totaal: ontdubbeld en met een waarschuwing als iemand bij meer campagnes nieuw is", () => {
  const selectie = selecteerCampagnes(ALLES, { zoek: "DMID26", periode: SEIZOEN });
  const perCampaign = Object.fromEntries(selectie.rijen.map((r) => [r.campagne.id, r.nieuw]));
  const overHeen: OverHeen = {
    participants: { unique: 5000, inMultiple: 400 },
    isNew: { unique: 610, inMultiple: 25, perCampaign },
    skipped: [],
  };
  const uit = tekst({ zoek: "DMID26", selectie, overHeen, limiet: 3 });
  assert.match(uit, /3 in de tabel/);
  assert.match(uit, /En nog 4 campagnes; die tellen wel mee in het totaal/);
  assert.match(uit, /TOTAAL OVER ALLE 7 GEVONDEN CAMPAGNES/);
  // Opgeteld per campagne: 120 + 80 + 300 + 25 + 15 + 60 + 45 = 645.
  assert.match(uit, /Nieuwe SSO-records: 610 unieke personen die bij minstens één campagne nieuw zijn \(12,2% van de unieke personen\)\. Opgeteld per campagne: 645\./);
  assert.match(uit, /25 personen tellen bij meer dan één campagne als nieuw/);
  assert.match(uit, /Unieke personen: 5\.000 over de campagnes samen/);
  assert.match(uit, /Aanmeldingen: .* \(alleen de 6 campagnes die helemaal in de periode vallen/);
  assert.doesNotMatch(uit, /wijkt nieuw af/);

  const zonderDubbel = tekst({ zoek: "DMID26", selectie, overHeen: { ...overHeen, isNew: { unique: 645, inMultiple: 0, perCampaign } } });
  assert.match(zonderDubbel, /optellen klopt hier/);

  const verouderd = tekst({ zoek: "DMID26", selectie, overHeen: { ...overHeen, isNew: { ...overHeen.isNew!, perCampaign: { ...perCampaign, c7: 50 } } } });
  assert.match(verouderd, /wijkt nieuw af \(FC Porto - PSV DMID26-20352\)/);
});

test("totaal: zonder ontdubbeling staat erbij dat de som te hoog kan zijn", () => {
  const uit = tekst({ zoek: "fanseats" });
  assert.match(uit, /Nieuwe SSO-records, opgeteld per campagne: 40\. Dit kan te hoog zijn/);
});

test("geen campagnes in de periode, en campagnes die nog niet geteld zijn", () => {
  const leeg = tekst({ zoek: "ticketalert", periode: { van: "2026-09-01", tot: "2026-12-11" } });
  assert.match(leeg, /Geen campagnes met deelnames in deze periode die op de zoekterm passen/);
  assert.match(leeg, /- Ticketalert UCL 26\/27 DMID26-16872 \(2026-05-15 t\/m 2026-08-31\)/);

  const nogNiet = { ...UCL[6], id: "c9", title: "Champions League nieuw", analysis: null };
  const selectie = selecteerCampagnes([...ALLES, nogNiet], { zoek: "champions", periode: SEIZOEN });
  assert.deepEqual(selectie.nietGeteld.map((c) => c.id), ["c9"]);
  assert.match(tekst({ zoek: "champions", selectie }), /NOG NIET GETELD OP DE PAGINA \(1/);
});
