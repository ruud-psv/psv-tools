import { test } from "node:test";
import assert from "node:assert/strict";

import { beoordeelCodes, CODE_ALFABET, codeSleutel, maakCode, maakCodes, normaliseerCode, promotieAan, toonCode, vatSamen } from "./code";
import { leesOpnametijd } from "./exif";
import { leesCodesCsv } from "./import";
import { drukkerCsv, isVoorbij, qrLink, valideerEvent, type FotomomentEvent } from "./event";
import { deelIn, heeftFouten, koppelingen, sorteer, VEEL_FOTOS, type Opname } from "./koppelen";

/* ---------- codes ---------- */

test("een code is 8 tekens uit het alfabet zonder lookalikes", () => {
  for (let i = 0; i < 200; i++) {
    const code = maakCode();
    assert.match(code, new RegExp(`^[${CODE_ALFABET}]{8}$`));
  }
  assert.ok(!/[01OIL]/.test(CODE_ALFABET));
});

test("codes zijn uniek, ook naast bestaande", () => {
  const bestaand = maakCodes(100);
  const nieuw = maakCodes(500, bestaand);
  assert.equal(new Set([...bestaand, ...nieuw]).size, 600);
});

test("normaliseren: intypen, streepje, spaties, kleine letters en een hele link", () => {
  assert.equal(normaliseerCode("abcd-efgh"), "ABCDEFGH");
  assert.equal(normaliseerCode(" ABCD EFGH "), "ABCDEFGH");
  assert.equal(normaliseerCode("https://club.psv.nl/kerstfoto#code=ABCD-EFGH"), "ABCDEFGH");
  assert.equal(normaliseerCode("https://club.psv.nl/kerstfoto?code=abcdefgh"), "ABCDEFGH");
  assert.equal(normaliseerCode("KRST-2026-0815"), "KRST20260815", "codes van buiten: elk formaat letters en cijfers");
  assert.equal(normaliseerCode("ab.12.cd"), "AB12CD");
  assert.equal(normaliseerCode("ABC12"), null, "te kort");
  assert.equal(normaliseerCode("ABCD_EFGH"), null);
  assert.equal(normaliseerCode(42), null);
  assert.equal(toonCode("ABCDEFGH"), "ABCD-EFGH");
  assert.equal(toonCode("KRST20260815"), "KRST20260815", "andere codes zoals ze zijn");
});

test("de sleutel in de opslag hangt af van event en code, en verraadt de code niet", async () => {
  const a = await codeSleutel("kerst-2026", "ABCDEFGH");
  assert.match(a, /^[0-9a-f]{32}$/);
  assert.equal(a, await codeSleutel("kerst-2026", "ABCDEFGH"));
  assert.notEqual(a, await codeSleutel("kerst-2027", "ABCDEFGH"));
  assert.ok(!a.includes("ABCDEFGH"));
});

test("promotie volgt de laatste keuze in het logboek", () => {
  const t = (soort: "bekijken" | "promotie-aan" | "promotie-uit" | "verwijderd", tijd: string) => ({ soort, tijd, tekst: "v1" });
  assert.equal(promotieAan(null), false);
  const logboek = {
    gebeurtenissen: [t("bekijken", "1"), t("promotie-aan", "2"), t("promotie-uit", "3"), t("bekijken", "4")],
  };
  assert.equal(promotieAan(logboek), false);
  logboek.gebeurtenissen.push(t("promotie-aan", "5"));
  assert.equal(promotieAan(logboek), true);
  const samen = vatSamen(logboek);
  assert.equal(samen.eersteBekeken, "1");
  assert.equal(samen.keerBekeken, 2);
  assert.equal(samen.promotieSinds, "5");
});

/* ---------- EXIF ---------- */

/** Een minimale JPEG met EXIF: IFD0 met een verwijzing naar de Exif-IFD, met DateTimeOriginal en SubSec. */
function jpegMetExif(datum: string, subsec = "", le = true): ArrayBuffer {
  const tiff: number[] = [];
  const u16 = (v: number) => (le ? [v & 255, v >> 8] : [v >> 8, v & 255]);
  const u32 = (v: number) => (le ? [v & 255, (v >> 8) & 255, (v >> 16) & 255, v >>> 24] : [v >>> 24, (v >> 16) & 255, (v >> 8) & 255, v & 255]);
  const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0)).concat(0);
  const datumBytes = ascii(datum);
  const subBytes = ascii(subsec);
  // Opbouw: header(8) | IFD0 (2+12+4=18) | ExifIFD (2+24+4=30) | datum | subsec
  const ifd0 = 8;
  const exifIfd = ifd0 + 18;
  const datumOff = exifIfd + 30;
  tiff.push(...(le ? [0x49, 0x49] : [0x4d, 0x4d]), ...u16(42), ...u32(ifd0));
  tiff.push(...u16(1), ...u16(0x8769), ...u16(4), ...u32(1), ...u32(exifIfd), ...u32(0));
  tiff.push(...u16(2));
  tiff.push(...u16(0x9003), ...u16(2), ...u32(datumBytes.length), ...u32(datumOff));
  if (subBytes.length <= 4) {
    const waarde = [...subBytes, 0, 0, 0, 0].slice(0, 4);
    tiff.push(...u16(0x9291), ...u16(2), ...u32(subBytes.length), ...waarde);
  } else {
    tiff.push(...u16(0x9291), ...u16(2), ...u32(subBytes.length), ...u32(datumOff + datumBytes.length));
  }
  tiff.push(...u32(0), ...datumBytes, ...(subBytes.length > 4 ? subBytes : []));
  const app1 = [...ascii("Exif"), 0, ...tiff];
  const lengte = app1.length + 2;
  return new Uint8Array([0xff, 0xd8, 0xff, 0xe1, lengte >> 8, lengte & 255, ...app1, 0xff, 0xda, 0, 2]).buffer;
}

test("EXIF: opnametijd met subseconden, little en big endian", () => {
  assert.equal(leesOpnametijd(jpegMetExif("2026:12:20 14:03:07", "25")), Date.UTC(2026, 11, 20, 14, 3, 7) + 250);
  assert.equal(leesOpnametijd(jpegMetExif("2026:12:20 14:03:07", "", false)), Date.UTC(2026, 11, 20, 14, 3, 7));
  assert.equal(leesOpnametijd(jpegMetExif("2026:12:20 14:03:07", "12345")), Date.UTC(2026, 11, 20, 14, 3, 7) + 123);
});

test("EXIF: geen JPEG of geen datum geeft null", () => {
  assert.equal(leesOpnametijd(new Uint8Array([0x89, 0x50, 0x4e, 0x47]).buffer), null);
  assert.equal(leesOpnametijd(new Uint8Array([0xff, 0xd8, 0xff, 0xda, 0, 2]).buffer), null);
  assert.equal(leesOpnametijd(jpegMetExif("    :  :     :  :  ")), null);
});

/* ---------- koppelen ---------- */

const GELDIG = new Set(["AAAABBBB", "CCCCDDDD", "EEEEFFFF"]);
let teller = 0;
function opname(qr: string | null, minuut: number | null, extra: Partial<Opname> = {}): Opname {
  teller++;
  return {
    id: `o${teller}`,
    naam: `IMG_${String(teller).padStart(4, "0")}.jpg`,
    tijd: minuut === null ? null : Date.UTC(2026, 11, 20, 14, 0, 0) + minuut * 60_000,
    qr,
    ...extra,
  };
}

test("elke foto hoort bij het laatste kaartje ervoor; kaartjes zelf gaan niet mee", () => {
  const reeks = [
    opname(null, 0), // vóór het eerste kaartje
    opname("AAAABBBB", 1),
    opname(null, 1.2),
    opname(null, 1.4),
    opname("CCCCDDDD", 2),
    opname(null, 2.3),
  ];
  const indeling = deelIn(sorteer(reeks), GELDIG);
  assert.deepEqual(indeling.zonderKaartje, [reeks[0].id]);
  assert.equal(indeling.groepen.length, 2);
  assert.deepEqual(indeling.groepen[0].fotos, [reeks[2].id, reeks[3].id]);
  const k = koppelingen(indeling, GELDIG);
  assert.deepEqual(k.get("AAAABBBB"), [reeks[2].id, reeks[3].id]);
  assert.deepEqual(k.get("CCCCDDDD"), [reeks[5].id]);
  assert.equal(heeftFouten(indeling), false);
});

test("sorteren op opnametijd, ook als de bestandsnamen anders lopen; zonder tijd op naam", () => {
  const a = opname("AAAABBBB", 5, { naam: "B.jpg" });
  const b = opname(null, 6, { naam: "A.jpg" });
  assert.deepEqual(sorteer([b, a]).map((o) => o.id), [a.id, b.id]);
  const c = opname(null, null, { naam: "IMG_10.jpg" });
  const d = opname(null, 1, { naam: "IMG_9.jpg" });
  assert.deepEqual(sorteer([c, d]).map((o) => o.naam), ["IMG_9.jpg", "IMG_10.jpg"], "numeriek, en alleen op naam als een tijd ontbreekt");
});

test("handmatig: een niet herkend kaartje aanwijzen en de code overtypen", () => {
  const reeks = [opname("AAAABBBB", 0), opname(null, 0.5), opname(null, 1), opname(null, 1.5)];
  // De derde opname is een kaartje waarvan de QR-code niet leesbaar was.
  reeks[2] = { ...reeks[2], rol: "kaartje", code: "cccc-dddd" };
  const indeling = deelIn(sorteer(reeks), GELDIG);
  assert.equal(indeling.groepen.length, 2);
  assert.equal(indeling.groepen[1].code, "CCCCDDDD");
  assert.deepEqual(indeling.groepen[1].fotos, [reeks[3].id]);
});

test("meldingen: geen code, onbekende code, veel foto's, groot gat, dubbele code", () => {
  const zonderCode = [opname(null, 0, { rol: "kaartje" }), opname(null, 0.2)];
  assert.equal(heeftFouten(deelIn(zonderCode, GELDIG)), true);

  const halfGetypt = deelIn([opname("AAAABBBB", 0, { code: "AAAA" }), opname(null, 0.2)], GELDIG);
  assert.equal(halfGetypt.groepen[0].code, null, "een aangepaste code gaat voor de QR-code, ook als hij nog niet klopt");

  const onbekend = deelIn([opname("ZZZZZZZZ", 0), opname(null, 0.2)], GELDIG);
  assert.equal(onbekend.groepen[0].meldingen[0].soort, "fout");

  const veel = [opname("AAAABBBB", 0), ...Array.from({ length: VEEL_FOTOS + 1 }, (_, i) => opname(null, 0.1 * (i + 1)))];
  assert.ok(deelIn(veel, GELDIG).groepen[0].meldingen.some((m) => m.soort === "controleer"));

  const gat = deelIn([opname("AAAABBBB", 0), opname(null, 0.5), opname(null, 10)], GELDIG);
  assert.ok(gat.groepen[0].meldingen.some((m) => m.tekst.includes("minuten")));

  const dubbel = deelIn([opname("AAAABBBB", 0), opname(null, 0.5), opname("AAAABBBB", 1), opname(null, 1.5)], GELDIG);
  assert.equal(koppelingen(dubbel, GELDIG).get("AAAABBBB")?.length, 2);
});

test("een kaartje zonder foto's is geen fout, en overslaan haalt een foto eruit", () => {
  const reeks = [opname("AAAABBBB", 0), opname("CCCCDDDD", 1), opname(null, 1.2), opname(null, 1.4, { rol: "overslaan" })];
  const indeling = deelIn(reeks, GELDIG);
  assert.equal(heeftFouten(indeling), false);
  assert.equal(koppelingen(indeling, GELDIG).has("AAAABBBB"), false);
  assert.deepEqual(indeling.overgeslagen, [reeks[3].id]);
});

/* ---------- event ---------- */

test("event valideren", () => {
  const goed = valideerEvent({
    slug: "kerst-2026",
    naam: "Kerstfoto 2026",
    einde: "2027-01-31",
    paginaUrl: "https://club.psv.nl/kerstfoto",
    origins: ["https://club.psv.nl/"],
    actief: true,
  });
  assert.ok("event" in goed);
  if ("event" in goed) assert.deepEqual(goed.event.origins, ["https://club.psv.nl"]);
  assert.ok("fout" in valideerEvent({ slug: "Kerst 2026" }));
  assert.ok("fout" in valideerEvent({ slug: "kerst", naam: "x", einde: "2027-01-31", paginaUrl: "http://club.psv.nl", origins: ["https://club.psv.nl"] }));
  assert.ok("fout" in valideerEvent({ slug: "kerst", naam: "x", einde: "2027-01-31", paginaUrl: "https://club.psv.nl", origins: ["https://club.psv.nl/pad"] }));
});

test("QR-link met # en CSV voor de drukker", () => {
  const event = { paginaUrl: "https://club.psv.nl/kerstfoto", codes: [{ code: "AAAABBBB", nummer: 1 }] } as FotomomentEvent;
  assert.equal(qrLink(event, "AAAABBBB"), "https://club.psv.nl/kerstfoto#code=AAAA-BBBB");
  const tekst = drukkerCsv(event);
  assert.ok(tekst.startsWith("﻿nummer;code;qr_link\r\n1;AAAA-BBBB;https://club.psv.nl/kerstfoto#code=AAAA-BBBB"));
});

test("einddatum in Nederlandse tijd", () => {
  assert.equal(isVoorbij("2027-01-31", new Date("2027-01-31T22:30:00Z")), false);
  assert.equal(isVoorbij("2027-01-31", new Date("2027-01-31T23:30:00Z")), true);
});

/* ---------- import ---------- */

test("CSV van de drukker: puntkomma, kopregel, kolom code en nummer, dubbel en ongeldig", () => {
  const u = leesCodesCsv("\uFEFFnummer;Code;qr_link\r\n1;K7XP-92MQ;https://x\r\n2;h3rt 88zw;https://x\r\n3;;\r\n4;K7XP92MQ;x\r\n");
  assert.equal(u.kolom, "code");
  assert.deepEqual(u.codes, [
    { code: "K7XP92MQ", nummer: 1 },
    { code: "H3RT88ZW", nummer: 2 },
  ]);
  assert.deepEqual(u.ongeldig, [{ regel: 4, waarde: "" }]);
  assert.deepEqual(u.dubbel, ["K7XP92MQ"]);
});

test("CSV zonder kopregel, met komma's of één kolom", () => {
  assert.deepEqual(leesCodesCsv("K7XP92MQ,iets\nH3RT88ZW,iets\n").codes.map((c) => c.code), ["K7XP92MQ", "H3RT88ZW"]);
  const een = leesCodesCsv("K7XP92MQ\nH3RT88ZW");
  assert.equal(een.codes.length, 2);
  assert.equal(een.codes[0].nummer, null);
});

test("opvolgende codes houden de import tegen, korte codes geven een waarschuwing", () => {
  const oplopend = Array.from({ length: 50 }, (_, i) => String(100000 + i));
  assert.ok(beoordeelCodes(oplopend).fout);
  assert.ok(beoordeelCodes(["ABC123", "QWE987"]).waarschuwing);
  assert.deepEqual(beoordeelCodes(maakCodes(100)), {});
  assert.ok(beoordeelCodes([]).fout);
});

test("leesCodesCsv: codes die alleen in hoofdletters verschillen botsen, precies dubbel niet", () => {
  const u = leesCodesCsv("code\nXCMy7d\nXCMy7d\nXCMY7D\npQ4kRw\n");
  assert.deepEqual(u.codes.map((c) => c.code), ["XCMY7D", "PQ4KRW"]);
  assert.deepEqual(u.dubbel, ["XCMY7D"]);
  assert.deepEqual(u.botsing, [{ a: "XCMy7d", b: "XCMY7D" }]);
});
