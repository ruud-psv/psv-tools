import { test } from "node:test";
import assert from "node:assert/strict";

import type { CampaignContext } from "@/lib/paid-ads/connectors/meta";
import { CPA_TEAM_DOELEN } from "@/lib/paid-ads/cpa-doelen";
import { RESULTAAT_DEFINITIES } from "@/lib/paid-ads/resultaten";
import type { PaidAdsAdSet, PaidMetrics, PaidPhase } from "@/lib/paid-ads/types";

import { benchmarkRegel, benchmarkVoor, benchmarksTekst, berekenBenchmarks, groepNaam } from "./benchmarks";

const m = (spend: number, results: number): PaidMetrics => ({
  spend,
  impressions: spend * 100,
  reach: spend * 50,
  clicks: spend * 2,
  results,
  revenue: 0,
});

const set = (id: string, name: string, campaignId: string, metrics: PaidMetrics, phase: PaidPhase = "conversie"): PaidAdsAdSet => ({
  id,
  name,
  campaignId,
  platform: "meta",
  phase,
  audienceType: null,
  targeting: null,
  metrics,
});

const context = new Map<string, CampaignContext>([
  ["t1", { phase: "conversie", businessUnit: "Ticketing", campaignGroup: null, name: "PSV | Ticketing | Conversie | PSV - Ajax" }],
  ["t2", { phase: "conversie", businessUnit: "Ticketing", campaignGroup: null, name: "PSV | Ticketing | Conversie | PSV Vrouwen - Ajax" }],
  ["f1", { phase: "conversie", businessUnit: "FANclub", campaignGroup: null, name: "PSV | FANclub | Conversie | Lid" }],
  ["f2", { phase: "verkeer", businessUnit: "FANclub", campaignGroup: null, name: "PSV | FANclub | Verkeer | Lid" }],
  ["m1", { phase: "conversie", businessUnit: "Museum & Tours", campaignGroup: null, name: "PSV | Museum | Conversie | Tours" }],
]);

const VENSTER = { from: "2026-09-18", to: "2026-12-16" };
const NU = new Date("2026-12-17T06:00:00.000Z");

const benchmarks = berekenBenchmarks({
  adSets: [
    // Ticketing PSV 1: vier advertentiesets met resultaten, één te klein voor de spreiding.
    set("1", "Broad", "t1", m(100, 50)), // € 2
    set("2", "Retargeting", "t1", m(300, 100)), // € 3
    set("3", "Lookalike", "t1", m(400, 100)), // € 4
    set("4", "Interesse", "t1", m(500, 100)), // € 5
    set("5", "Klein", "t1", m(20, 1)), // te weinig besteed
    // Ticketing PSV Vrouwen: een eigen groep.
    set("6", "Vrouwen | Broad", "t2", m(200, 100)),
    // FANclub conversie en verkeer: elk apart.
    set("7", "Lid | Broad", "f1", m(450, 30)),
    set("8", "Lid | Verkeer", "f2", m(100, 500), "verkeer"),
    // Museum & Tours conversie: met het eigen resultaat.
    set("9", "Tours | Broad", "m1", m(230, 100)),
  ],
  context,
  venster: VENSTER,
  nu: NU,
  teamDoelen: CPA_TEAM_DOELEN,
  definities: RESULTAAT_DEFINITIES,
});

test("berekenBenchmarks: per exploitatie, fase en team, nooit door elkaar", () => {
  assert.deepEqual(benchmarks.groepen.map(groepNaam), [
    "FANclub · conversie",
    "FANclub · verkeer",
    "Museum & Tours · conversie",
    "Ticketing · conversie · PSV 1",
    "Ticketing · conversie · PSV Vrouwen",
  ]);
  assert.equal(benchmarks.van, "2026-09-18");
  assert.equal(benchmarks.tot, "2026-12-16");
});

test("berekenBenchmarks: totalen en de spreiding van de CPA per advertentieset", () => {
  const psv1 = benchmarkVoor(benchmarks, "Ticketing", "conversie", "PSV 1")!;
  assert.equal(psv1.advertentiesets, 5);
  assert.equal(psv1.besteed, 1320);
  assert.equal(psv1.resultaten, 351);
  assert.equal(psv1.cpa, 3.76);
  assert.equal(psv1.ctr, 2);
  // € 2, 3, 4, 5 (de kleine telt niet mee): kwarten 2,75 / 3,5 / 4,25.
  assert.deepEqual(psv1.cpaSpreiding, { goed: 2.75, mediaan: 3.5, slecht: 4.25 });

  // Te weinig advertentiesets voor een spreiding.
  assert.equal(benchmarkVoor(benchmarks, "FANclub", "conversie", null)?.cpaSpreiding, null);
  // Het eigen resultaat staat erbij.
  assert.equal(benchmarkVoor(benchmarks, "Museum & Tours", "conversie", null)?.resultaat, "Tours | bestel nu");
  // Geen benchmark voor wat er niet is.
  assert.equal(benchmarkVoor(benchmarks, "Ticketing", "conversie", "Jong PSV"), null);
  assert.equal(benchmarkVoor(null, "Ticketing", "conversie", "PSV 1"), null);
});

test("benchmarkRegel en benchmarksTekst: voor het model", () => {
  const psv1 = benchmarkVoor(benchmarks, "Ticketing", "conversie", "PSV 1")!;
  assert.equal(
    benchmarkRegel(psv1),
    "Ticketing · conversie · PSV 1: CPA € 3,76, CPA per advertentieset: beste kwart ≤ € 2,75, mediaan € 3,50, slechtste kwart ≥ € 4,25, CTR 2,00%, CPC € 0,50, CPM € 10,00, conversie 13,30%, frequentie 2,0, 5 advertentiesets, besteed € 1.320"
  );
  const tekst = benchmarksTekst(benchmarks, (g) => g.exploitatie === "FANclub");
  assert.match(tekst, /^Benchmarks van het eigen account, 2026-09-18 t\/m 2026-12-16/);
  assert.match(tekst, /Vergelijk alleen binnen dezelfde exploitatie, fase en team/);
  assert.equal(tekst.split("\n").length, 3);
  assert.match(benchmarksTekst(benchmarks, (g) => g.exploitatie === "Museum & Tours"), /CPA € 2,30 \(per "Tours \| bestel nu"\)/);
  assert.equal(benchmarksTekst(null), "Er zijn nog geen benchmarks berekend.");
});

test("de vaardigheid Paid Ads optimaliseren: per exploitatie vergelijken, met doel en benchmark", async () => {
  const { STANDAARD_OPTIMALISATIE } = await import("./optimalisatie-standaard");
  assert.match(STANDAARD_OPTIMALISATIE, /Nooit FANclub met Kaartverkoop/);
  assert.match(STANDAARD_OPTIMALISATIE, /het CPA-doel .* en de benchmark van het eigen account/);
  assert.match(STANDAARD_OPTIMALISATIE, /Trots & identiteit/);
  const { standaardVaardigheden } = await import("@/lib/assistent/standaard");
  const v = standaardVaardigheden().find((x) => x.koppeling === "paid-ads-optimalisatie");
  assert.equal(v?.naam, "Paid Ads optimaliseren");
  assert.equal(v?.assistent, "nee");
  assert.equal(v?.instructies, STANDAARD_OPTIMALISATIE);
});
