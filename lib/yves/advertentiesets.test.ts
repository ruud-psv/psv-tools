import { test } from "node:test";
import assert from "node:assert/strict";

import { benutting, budgetVan, cijfersVoor, cpaTekst, dagenOnline, euro, inFocus, itemVoor, selecteer, tabelTekst, vensters } from "./advertentiesets";
import { RESULTAAT_DEFINITIES } from "@/lib/paid-ads/resultaten";
import { CPA_TEAM_DOELEN } from "@/lib/paid-ads/cpa-doelen";
import { derive } from "@/lib/paid-ads/derive";
import type { CampaignContext, MetaAdSetInstellingen } from "@/lib/paid-ads/connectors/meta";
import type { PaidAdsAd, PaidAdsAdSet, PaidMetrics } from "@/lib/paid-ads/types";

const m = (spend: number, results: number, extra: Partial<PaidMetrics> = {}): PaidMetrics => ({
  spend,
  impressions: 10_000,
  reach: 5_000,
  clicks: 150,
  results,
  revenue: 0,
  ...extra,
});

const set = (id: string, name: string, campaignId: string, metrics: PaidMetrics): PaidAdsAdSet => ({
  id,
  name,
  campaignId,
  platform: "meta",
  phase: "conversie",
  audienceType: null,
  targeting: null,
  metrics,
});

const ad = (id: string, adSetId: string, spend: number, active: boolean | null): PaidAdsAd => ({
  id,
  name: `Advertentie ${id}`,
  adSetId,
  campaignId: "c1",
  platform: "meta",
  phase: "conversie",
  format: "Video 9:16",
  hook: null,
  videoViews3s: null,
  thumbnailUrl: null,
  active,
  metrics: m(spend, 10),
});

const NU = new Date("2026-12-09T08:00:00.000Z");

test("vensters: de laatste volledige dagen tot en met gisteren, en even lang daarvoor", () => {
  assert.deepEqual(vensters("2026-12-09", 10), {
    nu: { from: "2026-11-29", to: "2026-12-08" },
    vorige: { from: "2026-11-19", to: "2026-11-28" },
  });
});

test("dagenOnline: met de tijdzone zoals Meta hem schrijft", () => {
  assert.equal(dagenOnline("2026-11-25T10:00:00+0100", NU), 13);
  assert.equal(dagenOnline("2026-12-09T06:00:00+0100", NU), 0);
  assert.equal(dagenOnline(undefined, NU), null);
  assert.equal(dagenOnline("onzin", NU), null);
});

test("budgetVan: op de advertentieset, of op de campagne (CBO), in euro's", () => {
  assert.deepEqual(budgetVan({ daily_budget: "5000" }, "s1", "c1"), { niveau: "advertentieset", soort: "dag", euro: 50, entityId: "s1" });
  assert.deepEqual(budgetVan({ daily_budget: "0", lifetime_budget: "150000" }, "s1", "c1"), {
    niveau: "advertentieset",
    soort: "looptijd",
    euro: 1500,
    entityId: "s1",
  });
  assert.deepEqual(budgetVan({ campaign: { id: "c9", daily_budget: "12000" } }, "s1", "c1"), {
    niveau: "campagne",
    soort: "dag",
    euro: 120,
    entityId: "c9",
  });
  assert.equal(budgetVan({}, "s1", "c1"), null);
});

test("selecteer: aan, langer dan de leerfase, met CPA-doel, trend en advertenties; jongere apart", () => {
  const context = new Map<string, CampaignContext>([
    ["c1", { phase: "conversie", businessUnit: "Museum", campaignGroup: null, name: "PSV | Museum | Conversie | Kerst" }],
    ["c2", { phase: "conversie", businessUnit: "FANclub", campaignGroup: null, name: "PSV | FANclub | Conversie | Lid" }],
  ]);
  const instellingen = new Map<string, MetaAdSetInstellingen>([
    ["s1", { effective_status: "ACTIVE", start_time: "2026-11-20T10:00:00+0100", daily_budget: "5000", bid_strategy: "LOWEST_COST_WITHOUT_CAP" }],
    ["s2", { effective_status: "ACTIVE", start_time: "2026-12-05T10:00:00+0100", daily_budget: "2000" }],
    ["s3", { effective_status: "ADSET_PAUSED", start_time: "2026-10-01T10:00:00+0100" }],
    ["s4", { effective_status: "ACTIVE", start_time: "2026-10-01T10:00:00+0100", campaign: { id: "c2", daily_budget: "10000" } }],
    // Afgelopen: Meta laat hem op ACTIVE staan, maar hij levert niets.
    ["s5", { effective_status: "ACTIVE", start_time: "2026-10-01T10:00:00+0100", end_time: "2026-12-05T23:59:00+0100" }],
  ]);
  const uit = selecteer({
    context,
    adSets: [
      set("s1", "Museum | Nostalgie", "c1", m(400, 100)),
      set("s2", "Museum | Nieuw", "c1", m(100, 5)),
      set("s3", "Museum | Uit", "c1", m(50, 1)),
      set("s4", "FANclub | Trots", "c2", m(800, 40)),
      set("s5", "Museum | Afgelopen", "c1", m(900, 10)),
    ],
    ads: [ad("a1", "s1", 100, true), ad("a2", "s1", 300, true), ad("a3", "s1", 50, false)],
    vorige: [set("s1", "Museum | Nostalgie", "c1", m(300, 100))],
    instellingen,
    totaal: new Map([["s1", 1234.5]]),
    doelen: { Museum: 6 },
    nu: NU,
    minDagen: 10,
  });

  // Grootste besteding eerst; de gepauzeerde, de afgelopen en de jonge doen niet mee.
  assert.deepEqual(uit.regels.map((r) => r.id), ["s4", "s1"]);
  assert.deepEqual(uit.start.map((r) => [r.naam, r.dagenOnline]), [["Museum | Nieuw", 3]]);

  const [fanclub, museum] = uit.regels;
  assert.equal(museum.exploitatie, "Museum");
  assert.equal(museum.cpaDoel, 6);
  assert.equal(museum.nu.costPerResult, 4);
  assert.equal(museum.vorige?.costPerResult, 3);
  assert.equal(museum.totaalBesteed, 1234.5);
  assert.deepEqual(museum.budget, { niveau: "advertentieset", soort: "dag", euro: 50, entityId: "s1" });
  // Alleen advertenties die aan staan, grootste besteding eerst.
  assert.deepEqual(museum.advertenties.map((a) => a.id), ["a2", "a1"]);

  assert.equal(fanclub.cpaDoel, null);
  assert.equal(fanclub.vorige, null);
  assert.equal(fanclub.budget?.niveau, "campagne");
  assert.equal(fanclub.budget?.entityId, "c2");
});

test("cpaTekst en euro: zoals een marketeer het leest", () => {
  assert.equal(euro(4.1), "€ 4,10");
  assert.equal(euro(1234.5), "€ 1.235");
  assert.equal(cpaTekst(derive(m(400, 100)), 6, "Museum"), "CPA € 4,00 (doel € 6,00, 33% eronder)");
  assert.equal(cpaTekst(derive(m(700, 100)), 6, "Museum"), "CPA € 7,00 (doel € 6,00, 17% erboven)");
  assert.equal(cpaTekst(derive(m(400, 100)), null, "FANclub"), "CPA € 4,00 (geen CPA-doel voor FANclub)");
  assert.equal(cpaTekst(derive(m(80, 0)), 6, "Museum"), "geen resultaten (besteed € 80,00)");
});

test("inFocus: tekst in de campagnenaam, hoofdletters maken niet uit", () => {
  assert.ok(inFocus("PSV | Museum | Conversie", "museum"));
  assert.ok(inFocus("PSV | Museum | Conversie", " "));
  assert.ok(!inFocus("PSV | FANclub | Conversie", "museum"));
});

test("tabelTekst: periodes, instellingen, cijfers en de startcontrole", () => {
  const context = new Map<string, CampaignContext>([
    ["c1", { phase: "conversie", businessUnit: "Museum", campaignGroup: null, name: "PSV | Museum | Conversie | Kerst" }],
  ]);
  const selectie = selecteer({
    context,
    adSets: [set("s1", "Museum | Nostalgie", "c1", m(400, 100)), set("s2", "Museum | Nieuw", "c1", m(30, 0))],
    ads: [ad("a1", "s1", 100, true)],
    vorige: [],
    instellingen: new Map([
      ["s1", { effective_status: "ACTIVE", start_time: "2026-11-20T10:00:00+0100", daily_budget: "5000" }],
      // Drie dagen online met € 50 per dag: € 30 is 20% van wat het budget zou uitgeven.
      ["s2", { effective_status: "ACTIVE", start_time: "2026-12-06T08:00:00+0100", daily_budget: "5000" }],
    ]),
    totaal: new Map(),
    doelen: { Museum: 6 },
    nu: NU,
    minDagen: 10,
  });
  const tekst = tabelTekst(selectie, vensters("2026-12-09", 10), 10);
  assert.match(tekst, /"Nu" is 29 november t\/m 8 december; "daarvoor" is 19 november t\/m 28 november/);
  assert.match(tekst, /- Museum \| Nostalgie \(advertentieset s1\)/);
  assert.match(tekst, /dagbudget € 50,00 op de advertentieset \(ID s1\)/);
  assert.match(tekst, /nu: besteed € 400, 100 resultaten, CPA € 4,00 \(doel € 6,00, 33% eronder\), CTR 1,50%, frequentie 2,0, CPM € 40,00/);
  assert.match(tekst, /daarvoor: liep toen niet of nauwelijks/);
  assert.match(tekst, /"Advertentie a1" \(ID a1, Video 9:16\)/);
  assert.match(tekst, /STARTCONTROLE: advertentiesets in de leerfase \(10 dagen of korter\)\. Alleen de levering; geen oordeel over de CPA\./);
  assert.match(tekst, /- Museum \| Nieuw \(advertentieset s2\)/);
  assert.match(tekst, /3 dagen online, dagbudget € 50,00 op de advertentieset \(ID s2\); besteed € 30,00 \(20% van wat het budget in die dagen zou uitgeven\), 0 resultaten/);
});

test("itemVoor: de advertentie, de campagne of de advertentieset waar de aanbeveling over gaat", () => {
  const regel = {
    id: "120200000000001",
    campagneId: "120200000000009",
    advertenties: [{ id: "120200000000777", naam: "Video", format: null, m: derive(m(100, 10)) }],
  };
  // Wat de wijziging raakt, gaat voor.
  assert.deepEqual(itemVoor({ argumenten: { entity_id: "120200000000777" }, itemId: "120200000000001" }, regel), {
    itemId: "120200000000777",
    niveau: "advertentie",
    campagneId: "120200000000009",
  });
  assert.deepEqual(itemVoor({ argumenten: { entity_id: 120200000000009 } }, regel), {
    itemId: "120200000000009",
    niveau: "campagne",
    campagneId: "120200000000009",
  });
  // Zonder wijziging: het item dat het model noemde.
  assert.equal(itemVoor({ itemId: "120200000000777" }, regel).niveau, "advertentie");
  // Onbekend of niets: de advertentieset.
  assert.deepEqual(itemVoor({ itemId: "999999999" }, regel), { itemId: "120200000000001", niveau: "advertentieset", campagneId: "120200000000009" });
  assert.deepEqual(itemVoor({}, regel), { itemId: "120200000000001", niveau: "advertentieset", campagneId: "120200000000009" });
});

test("selecteer en tabelTekst: een eigen resultaat met zijn eigen CPA-doel", () => {
  const context = new Map<string, CampaignContext>([
    ["c1", { phase: "conversie", businessUnit: "Museum & Tours", campaignGroup: null, name: "PSV | Museum | Conversie | Tours" }],
    ["c2", { phase: "conversie", businessUnit: "FANclub", campaignGroup: null, name: "PSV | FANclub | Conversie | Lid" }],
  ]);
  const actief = { effective_status: "ACTIVE", start_time: "2026-11-20T10:00:00+0100", daily_budget: "5000" };
  const invoer = {
    context,
    adSets: [set("s1", "Tours | Nostalgie", "c1", m(230, 100)), set("s2", "FANclub | Trots", "c2", m(100, 10))],
    ads: [],
    vorige: [],
    instellingen: new Map([
      ["s1", actief],
      ["s2", actief],
    ]),
    totaal: new Map(),
    // Het dashboard-doel van Museum & Tours telt hier niet: de definitie gaat voor.
    doelen: { "Museum & Tours": 12, FANclub: 8 },
    nu: NU,
    minDagen: 10,
    definities: RESULTAAT_DEFINITIES,
  };

  const status = (precies: boolean, sinds: string | null = null) => new Map([["Tours | bestel nu", { precies, sinds }]]);
  const precies = selecteer({ ...invoer, status: status(true, "2026-08-01") });
  const tours = precies.regels.find((r) => r.id === "s1")!;
  const fanclub = precies.regels.find((r) => r.id === "s2")!;
  assert.equal(tours.cpaDoel, 4);
  assert.equal(tours.resultaat, "Tours | bestel nu");
  assert.equal(fanclub.cpaDoel, 8);
  assert.equal(fanclub.resultaat, null);
  assert.deepEqual(precies.resultaten, [
    { definitie: RESULTAAT_DEFINITIES[0], precies: true, vorigePrecies: true, sinds: "2026-08-01" },
  ]);
  assert.equal(cijfersVoor(tours).resultaat, "Tours | bestel nu");
  assert.equal(cijfersVoor(fanclub).resultaat, undefined);

  const tekst = tabelTekst(precies, vensters("2026-12-09", 10), 10);
  assert.match(tekst, /EIGEN RESULTAAT: Voor conversiecampagnes van Museum & Tours/);
  assert.match(tekst, /resultaat: "Tours \| bestel nu" \(de CPA is de kosten per "Tours \| bestel nu"\)/);
  assert.match(tekst, /CPA € 2,30 \(doel € 4,00, 43% eronder\)/);
  assert.doesNotMatch(tekst, /Let op/);

  const v = vensters("2026-12-09", 10);
  // Niet gevonden in het account: de tabel zegt dat er breder geteld is.
  const breed = tabelTekst(selecteer(invoer), v, 10);
  assert.match(breed, /"Tours \| bestel nu" is niet gevonden in het account\. Daarom is elke InitiateCheckout geteld/);

  // Pas aangemaakt: beide periodes breder.
  const nieuw = tabelTekst(selecteer({ ...invoer, status: status(false, "2026-12-01") }), v, 10);
  assert.match(nieuw, /bestaat pas sinds 1 december 2026\. Daarom is in deze periodes elke InitiateCheckout geteld/);

  // Nu precies, daarvoor nog niet: voorzichtig vergelijken.
  const overgang = tabelTekst(
    selecteer({ ...invoer, status: status(true, "2026-11-25"), statusVorige: status(false, "2026-11-25") }),
    v,
    10
  );
  assert.match(overgang, /in de periode "daarvoor" bestond "Tours \| bestel nu" nog niet \(aangemaakt op 25 november 2026\); daar is elke InitiateCheckout geteld/);

  // Zonder Tours in de selectie geen uitleg over het eigen resultaat.
  const zonder = selecteer({ ...invoer, adSets: [invoer.adSets[1]] });
  assert.deepEqual(zonder.resultaten, []);
});

test("selecteer en tabelTekst: Kaartverkoop met een CPA-doel per team", () => {
  const context = new Map<string, CampaignContext>([
    ["c1", { phase: "conversie", businessUnit: "Ticketing", campaignGroup: null, name: "PSV | Ticketing | Conversie | PSV Vrouwen - Ajax" }],
    ["c2", { phase: "conversie", businessUnit: "Ticketing", campaignGroup: null, name: "PSV | Ticketing | Conversie | December" }],
    ["c3", { phase: "verkeer", businessUnit: "Ticketing", campaignGroup: null, name: "PSV | Ticketing | Verkeer | Jong PSV" }],
  ]);
  const actief = { effective_status: "ACTIVE", start_time: "2026-11-20T10:00:00+0100", daily_budget: "5000" };
  const selectie = selecteer({
    context,
    adSets: [
      set("s1", "Vrouwen | Broad", "c1", m(300, 100)),
      set("s2", "Jong PSV | Retargeting", "c2", m(200, 100)),
      set("s3", "PSV 1 | Broad", "c2", m(100, 10)),
      { ...set("s4", "Jong PSV | Verkeer", "c3", m(50, 100)), phase: "verkeer" },
    ],
    ads: [],
    vorige: [],
    instellingen: new Map(["s1", "s2", "s3", "s4"].map((id) => [id, actief])),
    totaal: new Map(),
    // Het doel van Ticketing uit het dashboard telt alleen waar geen teamdoel is.
    doelen: { Ticketing: 5 },
    nu: NU,
    minDagen: 10,
    teamDoelen: CPA_TEAM_DOELEN,
  });
  const per = Object.fromEntries(selectie.regels.map((r) => [r.id, [r.team, r.cpaDoel]]));
  assert.deepEqual(per, {
    s1: ["PSV Vrouwen", 2.11],
    s2: ["Jong PSV", 1.53],
    s3: ["PSV 1", 3.19],
    s4: [null, 5],
  });

  const benchmarks = {
    van: "2026-09-10",
    tot: "2026-12-08",
    gemaakt: "2026-12-09T06:00:00.000Z",
    groepen: [
      {
        exploitatie: "Ticketing",
        fase: "conversie" as const,
        team: "PSV Vrouwen",
        resultaat: null,
        advertentiesets: 6,
        besteed: 2400,
        resultaten: 1000,
        cpa: 2.4,
        ctr: 1.8,
        cpc: 0.6,
        cpm: 9,
        cvr: 4,
        frequentie: 2.1,
        roas: null,
        cpaSpreiding: { goed: 1.9, mediaan: 2.3, slecht: 2.9 },
      },
    ],
  };
  const tekst = tabelTekst(selectie, vensters("2026-12-09", 10), 10, benchmarks);
  assert.match(tekst, /team: PSV Vrouwen \(CPA-doel € 2,11\)/);
  // De benchmark van dezelfde exploitatie, fase en team; PSV 1 heeft er hier geen.
  assert.match(tekst, /benchmark 2026-09-10 t\/m 2026-12-08: Ticketing · conversie · PSV Vrouwen: CPA € 2,40, CPA per advertentieset: beste kwart ≤ € 1,90/);
  assert.equal(tekst.match(/benchmark 2026/g)?.length, 1);
  assert.match(tekst, /CPA € 3,00 \(doel € 2,11, 42% erboven\)/);
});

test("benutting: wat er is uitgegeven tegen wat het budget zou uitgeven", () => {
  const nu = derive(m(150, 0));
  const dag = { niveau: "advertentieset" as const, soort: "dag" as const, euro: 50, entityId: "s1" };
  assert.equal(benutting({ budget: dag, dagenOnline: 3, looptijdDagen: null, nu }), 100);
  const looptijd = { ...dag, soort: "looptijd" as const, euro: 1000 };
  // 3 van 20 dagen: € 150 verwacht.
  assert.equal(benutting({ budget: looptijd, dagenOnline: 3, looptijdDagen: 20, nu }), 100);
  assert.equal(benutting({ budget: looptijd, dagenOnline: 3, looptijdDagen: null, nu }), null);
  assert.equal(benutting({ budget: { ...dag, niveau: "campagne" }, dagenOnline: 3, looptijdDagen: null, nu }), null);
  assert.equal(benutting({ budget: dag, dagenOnline: 0, looptijdDagen: null, nu }), null);
  assert.equal(benutting({ budget: null, dagenOnline: 3, looptijdDagen: null, nu }), null);
});
