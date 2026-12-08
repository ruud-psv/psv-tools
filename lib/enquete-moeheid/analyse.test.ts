import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";

import { analyseer, leesInstellingen, maakHeadline } from "./analyse";
import { codeerMailing, decodeerMailing, type RuweMailing } from "./codering";
import { STANDAARD_INSTELLINGEN, type AnalyseInvoer, type MailingMeta } from "./types";

/**
 * Reproductietest (§10.4 van de bouwbrief): de synthetische data uit Bijlage B
 * (`gen.py`, seed 1) geeft hier dezelfde uitkomst als de referentie-
 * implementatie in Python. De verwachte waarden komen uit een run van
 * `enquete_moeheid.py analyze` op dezelfde data.
 *
 * In die data zit echte moeheid (8% lagere klikkans per eerdere enquête), een
 * confounder (betrokken contacten krijgen meer enquêtes en klikken vaker) en
 * gespreide instroom.
 */

interface Fixture {
  mailings: AnalyseInvoer["mailings"];
  data: RuweMailing[];
  metas: MailingMeta[];
  unsubsAll: number[];
}

const fixture = JSON.parse(
  gunzipSync(readFileSync(new URL("./fixtures/synthetisch-seed1.json.gz", import.meta.url))).toString("utf8")
) as Fixture;

function invoer(wijzig: Partial<AnalyseInvoer> = {}): AnalyseInvoer {
  return {
    mailings: fixture.mailings,
    data: fixture.data.map(decodeerMailing),
    metas: fixture.metas,
    unsubsAll: fixture.unsubsAll,
    tracking: null,
    ...wijzig,
  };
}

const resultaat = analyseer(invoer(), STANDAARD_INSTELLINGEN);

function dichtbij(werkelijk: number | null | undefined, verwacht: number, marge = 1e-6) {
  assert.ok(werkelijk != null, `verwacht ${verwacht}, kreeg ${werkelijk}`);
  assert.ok(Math.abs(werkelijk - verwacht) <= marge, `verwacht ${verwacht}, kreeg ${werkelijk}`);
}

test("reproductie: model 1 −0,21 pp (95%-BI −0,29 tot −0,14)", () => {
  const m1 = resultaat.regressie!.model1!;
  dichtbij(m1.pp, -0.2120431248254485, 1e-9);
  dichtbij(m1.sePp, 0.03919451898548327, 1e-9);
  assert.equal(m1.pp.toFixed(2), "-0.21");
  assert.equal(m1.laagPp.toFixed(2), "-0.29");
  assert.equal(m1.hoogPp.toFixed(2), "-0.14");
});

test("reproductie: model 2 −2,27 pp (95%-BI −2,46 tot −2,07), restvariantie 10,2%", () => {
  const r = resultaat.regressie!;
  dichtbij(r.model2!.pp, -2.266786581149896, 1e-7);
  dichtbij(r.model2!.sePp, 0.09846899855777706, 1e-7);
  assert.equal(r.model2!.pp.toFixed(2), "-2.27");
  assert.equal(r.model2!.laagPp.toFixed(2), "-2.46");
  assert.equal(r.model2!.hoogPp.toFixed(2), "-2.07");
  dichtbij(r.restvariantie, 0.10159552004259308, 1e-9);
  assert.equal(r.rijen, 155_595);
  assert.equal(r.contacten, 27_402);
  assert.equal(r.iteraties, 15);
});

test("reproductie: headline meldt een daling", () => {
  assert.equal(resultaat.headline.soort, "daling");
  assert.equal(
    resultaat.headline.tekst,
    "Per extra eerder ontvangen enquêtemail daalt de click-kans met 2,27 pp (95%-BI −2,46 tot −2,07)."
  );
});

test("reproductie: tabel A (naïef) stijgt van ~11,6% naar ~14,5% en maskeert zo de moeheid", () => {
  const a = resultaat.tabelA;
  assert.deepEqual(
    a.map((r) => [r.nCap, r.contacten, r.ontvangen, r.clicks]),
    [
      [1, 1085, 1085, 126],
      [2, 2662, 5324, 608],
      [3, 4331, 12993, 1425],
      [4, 4754, 19016, 1956],
      [5, 3931, 19655, 2118],
      [6, 2649, 15894, 1761],
      [7, 2037, 14259, 1933],
      [8, 1842, 14736, 2192],
      [9, 1674, 15066, 2332],
      [10, 3522, 38652, 5585],
    ]
  );
  dichtbij(a[0].ctrGepooldPct, 11.612903225806452);
  dichtbij(a[9].ctrGepooldPct, 14.449446341715824);
  dichtbij(a[9].gemCtrPerContactPct, 14.527556013927395);
});

test("reproductie: tabel B per volgnummer, alle contacten en cohort 3", () => {
  const b = resultaat.tabelB;
  assert.deepEqual(
    b.map((r) => [r.kCap, r.alle.ontvangen, r.cohort?.ontvangen ?? null]),
    [
      [1, 28487, 24740],
      [2, 27402, 24740],
      [3, 24740, 24740],
      [4, 20409, null],
      [5, 15655, null],
      [6, 11724, null],
      [7, 9075, null],
      [8, 7038, null],
      [9, 5196, null],
      [10, 6954, null],
    ]
  );
  dichtbij(b[0].alle.ctrPct, 15.396496647593638);
  dichtbij(b[0].alle.afwijkingPp, -0.7328222451103376);
  dichtbij(b[1].cohort!.ctrPct, 15.339531123686337);
  dichtbij(b[1].cohort!.afwijkingPp, 0.3833922508567561);
  dichtbij(b[9].alle.ctrPct, 5.406960023008341);
  dichtbij(b[9].alle.afwijkingPp, -3.9169109683814023);
});

test("reproductie: cohortmatrix B2", () => {
  const { rijen, kolommen, waarden } = resultaat.tabelB2;
  assert.deepEqual(rijen, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.deepEqual(kolommen, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  dichtbij(waarden[4][2], 10.9132536250318);
  dichtbij(waarden[9][9], 5.406960023008341);
  assert.equal(waarden[0][1], null);
});

test("reproductie: tabel D (afmeldingen op de volledige populatie)", () => {
  assert.deepEqual(
    resultaat.tabelD.map((r) => [r.kCap, r.ontvangen, r.afmeldingen]),
    [
      [1, 29812, 69],
      [2, 28723, 115],
      [3, 26047, 157],
      [4, 21656, 164],
      [5, 16803, 155],
      [6, 12746, 153],
      [7, 9992, 158],
      [8, 7849, 111],
      [9, 5865, 113],
      [10, 8033, 162],
    ]
  );
  dichtbij(resultaat.tabelD[9].afmeldratioPct, 2.016681190090875);
});

test("reproductie: dekking 100% / 100%, ratio 1,00, geen waarschuwing", () => {
  const d = resultaat.dekking;
  assert.equal(d.ontvangersMetId, 1);
  assert.equal(d.clickersMetId, 1);
  assert.equal(d.ratio, 1);
  assert.equal(d.waarschuwing, false);
  assert.equal(d.totaalOntvangers, 167_526);
  assert.equal(d.totaalClickers, 21_565);
});

test("reproductie: populatie", () => {
  const p = resultaat.populatie;
  assert.equal(p.afmeldersUitgesloten, 1325);
  assert.equal(p.contacten, 28_487);
  assert.equal(p.ontvangen, 156_680);
  assert.equal(p.mailings, 14);
  assert.equal(p.mediaanDagenTussen, 21);
  assert.equal(p.mailingsZonderData, 0);
});

test("dekkingswaarschuwing (§10.5): een deel van de clickers heeft geen contact-ID", () => {
  // Maileon telt meer unieke clickers dan er met een ID binnenkomen: 40% van de
  // clicks is anoniem, terwijl alle ontvangers een ID hebben.
  const metas = fixture.metas.map((m) => ({
    ...m,
    uniqueClickersAll: Math.round(m.clickersWithId! / 0.6),
    clickersWithoutId: Math.round(m.clickersWithId! / 0.6) - m.clickersWithId,
  }));
  const r = analyseer(invoer({ metas }), STANDAARD_INSTELLINGEN);
  assert.equal(r.dekking.waarschuwing, true);
  assert.ok(r.dekking.ratio! < 0.8);
  dichtbij(r.dekking.ratio, 0.6, 0.01);
  assert.equal(r.dekking.ontvangersMetId, 1);
  dichtbij(r.dekking.clickersMetId, 0.6, 0.01);
});

test("dekking zonder waarschuwing net boven de grens", () => {
  const metas = fixture.metas.map((m) => ({ ...m, uniqueClickersAll: Math.round(m.clickersWithId / 0.85) }));
  const r = analyseer(invoer({ metas }), STANDAARD_INSTELLINGEN);
  assert.equal(r.dekking.waarschuwing, false);
});

test("tracking-lijst beperkt de analyse tot die contacten", () => {
  const tracking = new Set(Array.from({ length: 15_000 }, (_, i) => i + 1));
  const r = analyseer(invoer({ tracking }), STANDAARD_INSTELLINGEN);
  assert.deepEqual(r.populatie.tracking, { voor: 29_812, na: r.populatie.contactenVolledig });
  assert.ok(r.populatie.contactenVolledig <= 15_000);
  assert.ok(r.populatie.contactenVolledig > 14_000);
});

test("afmelders meenemen als die instelling uit staat", () => {
  const r = analyseer(invoer(), { ...STANDAARD_INSTELLINGEN, afmeldersUitsluiten: false });
  assert.equal(r.populatie.afmeldersUitgesloten, 0);
  assert.equal(r.populatie.contacten, 29_812);
});

test("aangevinkte mailing zonder data telt als 'nog niet opgehaald'", () => {
  const r = analyseer(invoer({ data: fixture.data.slice(1).map(decodeerMailing) }), STANDAARD_INSTELLINGEN);
  assert.equal(r.populatie.mailingsZonderData, 1);
  assert.equal(r.populatie.mailingsMetData, 13);
});

test("opslagformaat: coderen en decoderen geeft dezelfde ontvangers, en ontdubbelt op de vroegste tijd", () => {
  const ruw = codeerMailing({
    mailingId: 7,
    contacts: [30, 10, 20, 10],
    ts: [Date.UTC(2025, 0, 2), Date.UTC(2025, 0, 3), NaN, Date.UTC(2025, 0, 1)],
    clicks: [20, 20, 10],
    unsubs: [],
  });
  const terug = decodeerMailing(JSON.parse(JSON.stringify(ruw)));
  assert.deepEqual(Array.from(terug.contacts), [10, 20, 30]);
  assert.deepEqual(Array.from(terug.ts), [Date.UTC(2025, 0, 1), NaN, Date.UTC(2025, 0, 2)]);
  assert.deepEqual(Array.from(terug.clicks), [10, 20]);
});

test("volgnummer volgt de ontvangsttijd per contact, niet de volgorde van de mailings", () => {
  const r = analyseer(
    {
      mailings: [
        { mailingId: 2, scheduleTime: "", name: "Trigger", subject: "" },
        { mailingId: 1, scheduleTime: "2025-03-01 10:00:00", name: "Enquête", subject: "" },
      ],
      data: [
        // Contact 5 kreeg de trigger vóór de enquête, contact 6 erna.
        { mailingId: 2, contacts: [5, 6], ts: [Date.UTC(2025, 1, 1), Date.UTC(2025, 3, 1)], clicks: [5], unsubs: [] },
        { mailingId: 1, contacts: [5, 6], ts: [NaN, NaN], clicks: [6], unsubs: [] },
      ],
      metas: [],
      unsubsAll: [],
      tracking: null,
    },
    STANDAARD_INSTELLINGEN
  );
  // Volgnummer 1: contact 5 via de trigger (klik), contact 6 via de enquête (klik).
  assert.equal(r.tabelB[0].alle.ontvangen, 2);
  assert.equal(r.tabelB[0].alle.ctrPct, 100);
  assert.equal(r.tabelB[1].alle.ctrPct, 0);
});

test("headline: niet betrouwbaar bij te weinig restvariantie, geen effect als het BI 0 bevat", () => {
  const basis = { rijen: 10, contacten: 5, model1: null, iteraties: 1 };
  assert.equal(
    maakHeadline({ ...basis, restvariantie: 0.01, model2: { pp: -3, sePp: 0.1, laagPp: -3.2, hoogPp: -2.8 } }).soort,
    "niet-betrouwbaar"
  );
  assert.equal(maakHeadline({ ...basis, restvariantie: 0.5, model2: { pp: -0.1, sePp: 0.2, laagPp: -0.5, hoogPp: 0.3 } }).soort, "geen-effect");
  const stijging = maakHeadline({ ...basis, restvariantie: 0.5, model2: { pp: 0.8, sePp: 0.15, laagPp: 0.5, hoogPp: 1.1 } });
  assert.equal(stijging.soort, "stijging");
  assert.match(stijging.tekst, /stijgt de click-kans met 0,80 pp \(95%-BI 0,50 tot 1,10\)/);
  assert.equal(maakHeadline(null).soort, "te-weinig-data");
});

test("instellingen uit een verzoek blijven binnen de grenzen", () => {
  assert.deepEqual(leesInstellingen({}), STANDAARD_INSTELLINGEN);
  assert.deepEqual(leesInstellingen({ cohortMin: "1", maxK: 999, afmeldersUitsluiten: false }), {
    cohortMin: 2,
    maxK: 50,
    afmeldersUitsluiten: false,
  });
});

test("CSV-export: Excel-NL (BOM, puntkomma, decimale komma), alleen aggregaten", async () => {
  const { csvTabelA, csvTabelB, csvTabelB2, csvRegressie, csvDekking } = await import("./export");
  const a = csvTabelA(resultaat);
  assert.ok(a.startsWith("﻿aantal enquetemails ontvangen;contacten;ontvangen;clicks;"));
  assert.match(a, /\r\n1;1085;1085;126;11,6129;11,6129\r\n/);
  assert.match(a, /\r\n10\+;3522;38652;5585;14,5276;14,4494\r\n/);
  assert.match(csvTabelB(resultaat), /\r\n4;20409;12,568;0,5521;;;\r\n/);
  assert.match(csvTabelB2(resultaat), /^﻿totaal ontvangen \\ volgnummer;1;2;/);
  assert.match(csvRegressie(resultaat), /Model 2: contact- en mailing-vaste effecten \(headline\);-2,2668;/);
  assert.match(csvDekking(resultaat), /\r\n1000;2025-01-10 00:00:00;Enquête 0;Doe mee aan ons onderzoek;2390;2390;416;416;17,4059;17,4059\r\n/);
});
