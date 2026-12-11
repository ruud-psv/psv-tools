import { test } from "node:test";
import assert from "node:assert/strict";

import { afstand, codevakBeeld, CODEVAK, keerOm, lichteGebieden, otsu, vakNaarFoto, vakMaat, zoekCode } from "./ocr";
import { deelIn, koppelingen, rolVan, sorteer, teBevestigen, type Opname } from "./koppelen";

/* ---------- zoekCode ---------- */

const LIJST = ["XCMY7D", "PQ4KRW", "HN8SVB", "TG2MZC", "LW9EFJ", "RV6HTN"];

test("zoekCode vindt een exact gelezen code, ook tussen andere tekst", () => {
  assert.deepEqual(zoekCode("Jouw unieke code\nXCMy7d\n", LIJST), { code: "XCMY7D", gelezen: "XCMY7D", afstand: 0 });
  assert.equal(zoekCode("J XCMy7d i", LIJST)?.code, "XCMY7D");
});

test("zoekCode herstelt lookalikes en een gemist teken", () => {
  assert.equal(zoekCode("RVEHTN", LIJST)?.code, "RV6HTN", "bij 6 tekens mag 1 verschil");
  assert.equal(zoekCode("RVEHTX", LIJST), null, "maar geen 2");
  assert.equal(zoekCode("HN8SV8", LIJST)?.code, "HN8SVB", "8 voor B telt half");
  assert.equal(zoekCode("LW9EF", LIJST)?.code, "LW9EFJ", "laatste teken gemist");
  assert.equal(zoekCode("TG2MZC", LIJST)?.afstand, 0);
});

test("zoekCode plakt een code die over twee regels is gelezen", () => {
  assert.equal(zoekCode("B8WD\n23HF", ["B8WD23HF", "Q2LM47VD"])?.code, "B8WD23HF");
});

test("zoekCode kiest niet als twee codes even dichtbij liggen", () => {
  assert.equal(zoekCode("AAAA1111", ["AAAA1112", "AAAA1113"]), null);
  assert.equal(zoekCode("AAAA1112", ["AAAA1112", "AAAA1113"])?.code, "AAAA1112");
});

test("zoekCode vindt niets in ruis of zonder lijst", () => {
  assert.equal(zoekCode("Fijne feestdagen\nPSV", LIJST), null);
  assert.equal(zoekCode("", LIJST), null);
  assert.equal(zoekCode("XCMY7D", []), null);
});

test("afstand telt lookalikes half en stopt boven de grens", () => {
  assert.equal(afstand("ABC", "ABC"), 0);
  assert.equal(afstand("A0C", "AOC"), 0.5);
  assert.equal(afstand("ABC", "AXC"), 1);
  assert.equal(afstand("ABCDEFGH", "ZZZZZZZZ", 2), Infinity);
});

/* ---------- beeld ---------- */

function beeld(b: number, h: number, achtergrond: number): Uint8Array {
  return new Uint8Array(b * h).fill(achtergrond);
}
function vul(data: Uint8Array, b: number, x0: number, y0: number, x1: number, y1: number, waarde: number) {
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) data[y * b + x] = waarde;
}

test("lichteGebieden vindt het witte vak, grootste eerst, en laat kleine vlekjes weg", () => {
  const b = 200, h = 100;
  const data = beeld(b, h, 30);
  vul(data, b, 20, 20, 120, 50, 250); // groot vak
  vul(data, b, 150, 60, 180, 80, 240); // kleiner vak
  vul(data, b, 5, 90, 6, 91, 255); // vlekje
  const g = lichteGebieden(data, b, h);
  assert.equal(g.length, 2);
  assert.ok(g[0].x < 20 / b && g[0].x + g[0].b > 120 / b, "marge rond het grote vak");
  assert.ok(g[1].x > 0.7);
});

test("codevakBeeld maakt zwart-op-wit met marge, of null zonder wit vak", () => {
  const b = 300, h = 100;
  const data = beeld(b, h, 20);
  vul(data, b, 30, 20, 270, 80, 240);
  vul(data, b, 120, 40, 180, 60, 15); // "tekst"
  const uit = codevakBeeld({ data, b, h }, 10);
  assert.ok(uit);
  assert.ok([...uit.data].every((v) => v === 0 || v === 255));
  assert.equal(uit.data[0], 255, "marge is wit");
  assert.ok(uit.data.includes(0), "tekst blijft zwart");
  assert.equal(codevakBeeld({ data: beeld(b, h, 20), b, h }), null);
});

test("otsu legt de drempel tussen donker en licht", () => {
  const t = otsu([10, 12, 11, 200, 210, 205]);
  assert.ok(t >= 12 && t < 200);
});

test("vakNaarFoto volgt de QR-code: verschoven, groter en gedraaid", () => {
  const { b, h } = vakMaat(CODEVAK);
  // QR van 100 px recht op (1000, 500)
  const m = vakNaarFoto({ linksBoven: { x: 1000, y: 500 }, rechtsBoven: { x: 1100, y: 500 }, linksOnder: { x: 1000, y: 600 } }, CODEVAK, b, h);
  const naar = (x: number, y: number) => ({ x: m.a * x + m.c * y + m.e, y: m.b * x + m.d * y + m.f });
  const lb = naar(0, 0);
  assert.ok(Math.abs(lb.x - (1000 + CODEVAK.s0 * 100)) < 1e-9 && Math.abs(lb.y - (500 + CODEVAK.t0 * 100)) < 1e-9);
  const ro = naar(b, h);
  assert.ok(Math.abs(ro.x - (1000 + CODEVAK.s1 * 100)) < 1e-9 && Math.abs(ro.y - (500 + CODEVAK.t1 * 100)) < 1e-9);
  // 90 graden gedraaid: "rechts" van de QR wijst nu naar beneden
  const d = vakNaarFoto({ linksBoven: { x: 0, y: 0 }, rechtsBoven: { x: 0, y: 100 }, linksOnder: { x: -100, y: 0 } }, CODEVAK, b, h);
  const p = { x: d.a * b + d.e, y: d.b * b + d.f };
  assert.ok(Math.abs(p.y - CODEVAK.s1 * 100) < 1e-9);
  // keerOm is echt de inverse
  const inv = keerOm(m);
  const terug = { x: inv.a * ro.x + inv.c * ro.y + inv.e, y: inv.b * ro.x + inv.d * ro.y + inv.f };
  assert.ok(Math.abs(terug.x - b) < 1e-6 && Math.abs(terug.y - h) < 1e-6);
});

/* ---------- koppelen met gelezen codes ---------- */

const GELDIG = new Set(["XCMY7D", "PQ4KRW"]);
function op(id: string, minuut: number, extra: Partial<Opname> = {}): Opname {
  return { id, naam: `${id}.jpg`, tijd: Date.UTC(2026, 11, 20, 14) + minuut * 60_000, qr: null, ...extra };
}

test("een gelezen code gaat pas online als de collega hem bevestigt", () => {
  const reeks = [
    op("k1", 0, { kaartjeQr: true, ocr: { code: "XCMY7D", gelezen: "XCMY7D", afstand: 0 } }),
    op("f1", 1),
    op("k2", 2, { kaartjeQr: true, ocr: { code: "PQ4KRW", gelezen: "PQ4KRW", afstand: 0 }, bevestigd: true }),
    op("f2", 3),
  ];
  const indeling = deelIn(sorteer(reeks), GELDIG);
  assert.deepEqual(teBevestigen(indeling).map((g) => g.kaartje), ["k1"]);
  assert.deepEqual([...koppelingen(indeling, GELDIG).keys()], ["PQ4KRW"]);

  reeks[0].bevestigd = true;
  const daarna = deelIn(sorteer(reeks), GELDIG);
  assert.equal(teBevestigen(daarna).length, 0);
  assert.deepEqual([...koppelingen(daarna, GELDIG).keys()], ["XCMY7D", "PQ4KRW"]);
});

test("een kaartje met een algemene QR-code maar zonder gelezen code vraagt om de code", () => {
  const reeks = [op("k1", 0, { kaartjeQr: true, ocr: null }), op("f1", 1)];
  assert.equal(rolVan(reeks[0]), "kaartje");
  const g = deelIn(reeks, GELDIG).groepen[0];
  assert.equal(g.code, null);
  assert.ok(g.meldingen.some((m) => m.soort === "fout"));
});

test("een getypte code gaat voor de gelezen code en hoeft niet bevestigd", () => {
  const reeks = [op("k1", 0, { kaartjeQr: true, ocr: { code: "XCMY7D", gelezen: "XCMY7D", afstand: 0 }, code: "pq4krw" }), op("f1", 1)];
  const indeling = deelIn(reeks, GELDIG);
  assert.equal(indeling.groepen[0].code, "PQ4KRW");
  assert.equal(indeling.groepen[0].bron, "hand");
  assert.equal(teBevestigen(indeling).length, 0);
});
