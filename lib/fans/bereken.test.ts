import { test } from "node:test";
import assert from "node:assert/strict";
import { activeStand, alleReeksen, engagedStand, groeiIntervallen, maakOverzicht, maandWaarden, tabelPunten, activePunten } from "./bereken";
import { DOELEN, doelenVoor, niveauVan } from "./doelen";
import { HANDMATIG, type Handmatig } from "./handmatig";
import { REGISTRATIES, registratiesOp, type RegistratieStand } from "./registraties";
import { amsterdamDag, amsterdamMiddernacht, laatsteDag, maandenTussen } from "./tijd";
import { legeHistorie, type DagStand } from "./types";

const SEIZOEN = DOELEN[0];

function dag(datum: string, engaged: Partial<DagStand["engaged"]>, active: Partial<DagStand["active"]> = {}): DagStand {
  return {
    datum,
    engaged: { maand: datum.slice(0, 7), maileon: 0, mijnpsv: null, overlap: null, totaal: null, ...engaged },
    active: { maileon: 0, mijnpsv: null, overlap: null, totaal: null, ...active },
  };
}

test("een dag en middernacht lopen in Nederlandse tijd, ook rond de zomertijd", () => {
  assert.equal(amsterdamDag(Date.parse("2026-10-31T23:30:00Z")), "2026-11-01");
  assert.equal(amsterdamDag(Date.parse("2026-07-31T22:30:00Z")), "2026-08-01");
  assert.equal(new Date(amsterdamMiddernacht("2026-11-01")).toISOString(), "2026-10-31T23:00:00.000Z");
  assert.equal(new Date(amsterdamMiddernacht("2026-07-01")).toISOString(), "2026-06-30T22:00:00.000Z");
  // De nacht van de wintertijd: 25 oktober begint nog in zomertijd.
  assert.equal(new Date(amsterdamMiddernacht("2026-10-25")).toISOString(), "2026-10-24T22:00:00.000Z");
  assert.equal(new Date(amsterdamMiddernacht("2026-10-26")).toISOString(), "2026-10-25T23:00:00.000Z");
});

test("maanden en laatste dagen", () => {
  assert.deepEqual(maandenTussen("2026-11-15", "2027-02-01"), ["2026-11", "2026-12", "2027-01", "2027-02"]);
  assert.equal(laatsteDag("2027-02"), "2027-02-28");
  assert.equal(laatsteDag("2026-11"), "2026-11-30");
});

test("niveaus: de hoogste gehaalde ondergrens, ook tussen twee grenzen in", () => {
  assert.equal(niveauVan(SEIZOEN.engaged, 42_749.5), 1);
  assert.equal(niveauVan(SEIZOEN.engaged, 44_549), 2);
  assert.equal(niveauVan(SEIZOEN.engaged, 44_550), 3);
  assert.equal(niveauVan(SEIZOEN.engaged, 47_346.25), 5);
  assert.equal(niveauVan(SEIZOEN.active, 104_494), 1);
  assert.equal(niveauVan(SEIZOEN.active, 141_750), 5);
  assert.equal(doelenVoor("2026-11-26")?.seizoen, "2026-27");
  assert.equal(doelenVoor("2027-07-01"), null);
});

test("handmatige maanden: gemiddelde alleen over volle maanden, de lopende apart", () => {
  const maanden = maandWaarden(SEIZOEN, HANDMATIG, [], "2026-11-26");
  assert.deepEqual(maanden.map((m) => [m.maand, m.status]), [
    ["2026-07", "volledig"],
    ["2026-08", "volledig"],
    ["2026-09", "volledig"],
    ["2026-10", "volledig"],
    ["2026-11", "lopend"],
  ]);
  const stand = engagedStand(SEIZOEN, maanden)!;
  assert.equal(Math.round(stand.gemiddelde), 47_346);
  assert.equal(stand.maanden, 4);
  assert.equal(stand.niveau, 5);
  assert.equal(stand.boven, 96);
  assert.equal(stand.volgende, null);
  assert.equal(Math.round(stand.inclLopend!.gemiddelde), 46_260);
  assert.equal(stand.inclLopend!.niveau, 4);
  assert.equal(stand.inclLopend!.tm, "2026-11-25");
});

test("een voorbije maand met een handmatige tussenstand telt niet mee", () => {
  const maanden = maandWaarden(SEIZOEN, HANDMATIG, [], "2026-12-03");
  const nov = maanden.find((m) => m.maand === "2026-11")!;
  assert.equal(nov.status, "onvolledig");
  assert.equal(engagedStand(SEIZOEN, maanden)!.inclLopend, null);
});

test("een automatische maand met beide bronnen gaat voor de handmatige, en is pas na de laatste dag volledig", () => {
  const dagen = [
    dag("2026-11-27", { maileon: 20_000, mijnpsv: 30_000, overlap: 5_000, totaal: 45_000 }),
    dag("2026-11-30", { maileon: 22_000, mijnpsv: 33_000, overlap: 6_000, totaal: 49_000 }),
  ];
  const lopend = maandWaarden(SEIZOEN, HANDMATIG, dagen.slice(0, 1), "2026-11-27").at(-1)!;
  assert.deepEqual([lopend.bron, lopend.status, lopend.totaal], ["automatisch", "lopend", 45_000]);

  const dec = maandWaarden(SEIZOEN, HANDMATIG, dagen, "2026-12-01");
  const nov = dec.find((m) => m.maand === "2026-11")!;
  assert.deepEqual([nov.bron, nov.status, nov.totaal, nov.tm], ["automatisch", "volledig", 49_000, null]);
});

test("zonder MijnPSV blijft de handmatige maand staan; zonder iets anders alleen Maileon", () => {
  const leeg: Handmatig = { engaged: [], active: [] };
  const dagen = [dag("2026-12-10", { maileon: 18_000 })];
  const [dec] = maandWaarden(SEIZOEN, leeg, dagen, "2026-12-10").filter((m) => m.maand === "2026-12");
  assert.deepEqual([dec.totaal, dec.maileon, dec.status], [null, 18_000, "lopend"]);

  const nov = maandWaarden(SEIZOEN, HANDMATIG, [dag("2026-11-27", { maileon: 20_000 })], "2026-11-27").at(-1)!;
  assert.deepEqual([nov.bron, nov.totaal], ["handmatig", 41_914]);
});

test("Active Fans: tempo van de laatste periode, prognose met verzadiging, en wat er per dag nodig is", () => {
  const punten = activePunten(HANDMATIG, []);
  const stand = activeStand(SEIZOEN, punten)!;
  assert.equal(stand.laatste.totaal, 104_494);
  assert.equal(stand.niveau, 1);
  assert.deepEqual([stand.tempo!.van, stand.tempo!.dagen, stand.tempo!.groei], ["2026-10-13", 44, 8_879]);
  assert.equal(Math.round(stand.tempo!.perDag), 202);
  assert.equal(stand.dagenResterend, 216);

  // 270 per dag (half sep tot half okt), daarna 202 per dag: een afname van
  // zo'n 22% per maand. Doorgetrokken komt dat uit rond 121.700, niet 148.100.
  const m = stand.model!;
  assert.equal(m.methode, "verzadiging");
  assert.equal(Math.round(m.afnamePerMaand * 100), 22);
  assert.equal(Math.round(m.tempoNu), 169);
  assert.equal(stand.prognose, 121_700);
  assert.equal(stand.niveauPrognose, 1);
  assert.equal(m.lijn[0].datum, "2026-11-26");
  assert.equal(m.lijn[0].waarde, 104_494);
  assert.equal(m.lijn.at(-1)!.datum, "2027-06-30");
  assert.ok(m.plafond! > stand.prognose! && m.plafond! < 130_000);
  // Zonder registraties rust de prognose op de verzadiging, en is er geen voorzichtige variant ernaast.
  assert.equal(stand.methode, "verzadiging");
  assert.equal(stand.registraties, null);
  assert.equal(stand.voorzichtig, null);
  assert.deepEqual(stand.nodig, [
    { niveau: 3, aantal: 29_156, perDag: 135 },
    { niveau: 5, aantal: 37_256, perDag: 173 },
  ]);
});

test("verzadiging: één periode of geen afname geeft een rechte lijn", () => {
  const twee = activePunten({ engaged: [], active: HANDMATIG.active.slice(1) }, []);
  const lineair = activeStand(SEIZOEN, twee)!;
  assert.equal(lineair.model!.methode, "lineair");
  assert.equal(lineair.prognose, Math.round((104_494 + (8_879 / 44) * 216) / 100) * 100);

  const gelijk = activePunten(
    {
      engaged: [],
      active: [
        { datum: "2026-09-01", maileon: 0, mijnpsv: 0, overlap: 0, totaal: 80_000 },
        { datum: "2026-10-01", maileon: 0, mijnpsv: 0, overlap: 0, totaal: 86_000 },
        { datum: "2026-10-31", maileon: 0, mijnpsv: 0, overlap: 0, totaal: 92_000 },
      ],
    },
    []
  );
  assert.equal(activeStand(SEIZOEN, gelijk)!.model!.methode, "lineair");
});

test("verzadiging: geen periode over de grens van handmatig naar automatisch, en elke dag opnieuw", () => {
  // De automatische telling ligt hoger dan de handmatige; die sprong is geen groei.
  const dagen = [
    dag("2026-11-26", {}, { maileon: 80_000, mijnpsv: 64_800, overlap: 36_000, totaal: 108_800 }),
    dag("2026-12-10", {}, { maileon: 81_000, mijnpsv: 66_400, overlap: 36_600, totaal: 110_800 }),
  ];
  const reeksen = alleReeksen(HANDMATIG, dagen);
  const intervallen = groeiIntervallen(reeksen);
  assert.deepEqual(
    intervallen.map((i) => [i.van, i.tot, i.bron]),
    [
      ["2026-09-15", "2026-10-13", "handmatig"],
      ["2026-10-13", "2026-11-26", "handmatig"],
      ["2026-11-26", "2026-12-10", "automatisch"],
    ]
  );
  const stand = activeStand(SEIZOEN, activePunten(HANDMATIG, dagen), reeksen)!;
  assert.equal(stand.laatste.datum, "2026-12-10");
  assert.equal(stand.tempo!.van, "2026-11-26");
  assert.equal(stand.model!.lijn[0].waarde, 110_800);
  assert.equal(stand.model!.intervallen.length, 3);
});

test("automatische dagstanden vullen de reeks aan; de tabel houdt per maand de laatste", () => {
  const dagen = [
    dag("2026-11-27", {}, { maileon: 74_000, mijnpsv: 65_000, overlap: 34_200, totaal: 104_800 }),
    dag("2026-11-28", {}, { maileon: 74_100, mijnpsv: 65_200, overlap: 34_250, totaal: 105_050 }),
    dag("2026-12-01", {}, { maileon: 74_500 }),
  ];
  const punten = activePunten(HANDMATIG, dagen);
  assert.deepEqual(punten.map((p) => p.datum), ["2026-09-15", "2026-10-13", "2026-11-26", "2026-11-27", "2026-11-28"]);
  assert.deepEqual(tabelPunten(punten).map((p) => p.datum), ["2026-09-15", "2026-10-13", "2026-11-26", "2026-11-28"]);
});

test("het overzicht neemt de peildatum en de automatische status mee", () => {
  const historie = { ...legeHistorie("2026-27"), bijgewerkt: "2026-11-26T21:35:00.000Z", maileon: { tot: "2026-11-25", endpoint: null } };
  const o = maakOverzicht({ seizoen: SEIZOEN, handmatig: HANDMATIG, historie, vandaag: "2026-11-26", mijnpsvGekoppeld: false });
  assert.equal(o.peildatum, "2026-11-26");
  assert.equal(o.automatisch.maileonTot, "2026-11-25");
  assert.equal(o.automatisch.mijnpsvGekoppeld, false);
  assert.equal(o.tabel.length, 3);
});

test("een dalend uniek totaal geeft geen prognose", () => {
  const punten = activePunten({ engaged: [], active: [] }, [
    dag("2026-10-01", {}, { maileon: 50_000, mijnpsv: 50_000, overlap: 10_000, totaal: 90_000 }),
    dag("2026-11-01", {}, { maileon: 50_000, mijnpsv: 40_000, overlap: 10_000, totaal: 80_000 }),
  ]);
  const stand = activeStand(SEIZOEN, punten)!;
  assert.ok(stand.tempo!.perDag < 0);
  assert.equal(stand.prognose, null);
  assert.equal(stand.niveauPrognose, null);
});

/*
 * Registraties met ronde getallen. Vorig seizoen: 50.000 van 1 juli tot 26
 * november, daarna nog 46.000 tot 30 juni. Dit seizoen: 45.550 tot 26 november
 * (0,911 keer vorig seizoen), waarvan 9.000 tussen de eerste twee peilingen en
 * 11.550 tussen de laatste twee.
 */
const REG: RegistratieStand[] = [
  { datum: "2025-07-01", totaal: 300_000 },
  { datum: "2025-11-26", totaal: 350_000 },
  { datum: "2026-06-30", totaal: 396_000 },
  { datum: "2026-07-01", totaal: 396_100 },
  { datum: "2026-09-15", totaal: 421_100 },
  { datum: "2026-10-13", totaal: 430_100 },
  { datum: "2026-11-26", totaal: 441_650 },
];

test("registraties: rechtlijnig tussen twee standen, niets buiten de reeks", () => {
  assert.equal(registratiesOp(REG, "2026-10-13"), 430_100);
  assert.equal(registratiesOp(REG, "2025-09-13"), 300_000 + (50_000 * 74) / 148);
  assert.equal(registratiesOp([...REG].reverse(), "2026-07-01"), 396_100);
  assert.equal(registratiesOp(REG, "2025-06-30"), null);
  assert.equal(registratiesOp(REG, "2026-11-27"), null);
  assert.equal(registratiesOp([], "2026-11-01"), null);
});

test("prognose op registraties: groei per registratie, maal de registraties van vorig seizoen in de rest van het seizoen", () => {
  const stand = activeStand(SEIZOEN, activePunten(HANDMATIG, []), undefined, REG)!;
  const r = stand.registraties!;
  assert.equal(stand.methode, "registraties");
  assert.deepEqual(
    r.perioden.map((p) => [p.van, p.tot, p.groei, p.registraties]),
    [
      ["2026-09-15", "2026-10-13", 7_560, 9_000],
      ["2026-10-13", "2026-11-26", 8_879, 11_550],
    ]
  );
  // 16.439 Active Fans op 20.550 registraties: 0,8 per registratie.
  assert.equal(r.perRegistratie.toFixed(3), "0.800");
  assert.equal(r.schaal.toFixed(3), "0.911");
  assert.equal(r.schaalTot, "2026-11-26");
  assert.equal(r.vorigSeizoen, 46_000);
  assert.equal(Math.round(r.verwacht), 41_906);
  assert.equal(r.geschat, false);
  // 104.494 + 0,8 · 41.906 ≈ 138.000: niveau 4, waar de verzadiging op 121.700 uitkomt.
  assert.equal(stand.prognose, 138_000);
  assert.equal(stand.niveauPrognose, 4);
  assert.equal(stand.voorzichtig, 121_700);
  assert.equal(r.lijn[0].datum, "2026-11-26");
  assert.equal(r.lijn[0].waarde, 104_494);
  assert.equal(r.lijn.at(-1)!.datum, "2027-06-30");
  for (let i = 1; i < r.lijn.length; i++) assert.ok(r.lijn[i].waarde >= r.lijn[i - 1].waarde);
});

test("prognose op registraties: hooguit één Active Fan per registratie, en terug naar verzadiging zonder vorig seizoen", () => {
  const weinig = REG.map((s) => (s.datum >= "2026-09-15" ? { ...s, totaal: 421_100 + (s.totaal - 421_100) / 4 } : s));
  const stand = activeStand(SEIZOEN, activePunten(HANDMATIG, []), undefined, weinig)!;
  assert.equal(stand.registraties!.perRegistratie, 1);

  const zonderVorig = REG.filter((s) => s.datum >= "2026-07-01");
  const terug = activeStand(SEIZOEN, activePunten(HANDMATIG, []), undefined, zonderVorig)!;
  assert.equal(terug.registraties, null);
  assert.equal(terug.methode, "verzadiging");
  assert.equal(terug.prognose, 121_700);
});

test("prognose op registraties: standen die niet tot de peilingen reiken tellen niet, de schaal stopt bij de laatste stand", () => {
  // De automatische periode na 26 november heeft (nog) geen registraties: alleen de handmatige tellen.
  const dagen = [
    dag("2026-11-26", {}, { maileon: 80_000, mijnpsv: 64_800, overlap: 36_000, totaal: 108_800 }),
    dag("2026-12-10", {}, { maileon: 81_000, mijnpsv: 66_400, overlap: 36_600, totaal: 110_800 }),
  ];
  const stand = activeStand(SEIZOEN, activePunten(HANDMATIG, dagen), alleReeksen(HANDMATIG, dagen), REG)!;
  const r = stand.registraties!;
  assert.equal(r.perioden.length, 2);
  assert.equal(r.schaalTot, "2026-11-26");
  assert.equal(r.lijn[0].waarde, 110_800);
  assert.equal(r.vorigSeizoen, 396_000 - registratiesOp(REG, "2025-12-10")!);
});

test("de registraties in Tools geven een prognose tussen verzadiging en een rechte lijn", () => {
  const o = maakOverzicht({ seizoen: SEIZOEN, handmatig: HANDMATIG, historie: null, vandaag: "2026-12-02", mijnpsvGekoppeld: false, registraties: REGISTRATIES });
  const a = o.active!;
  assert.equal(a.methode, "registraties");
  assert.ok(a.prognose! > 121_700 && a.prognose! < 148_100, String(a.prognose));
  assert.equal(a.voorzichtig, 121_700);
});
