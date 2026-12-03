import { test } from "node:test";
import assert from "node:assert/strict";

import { PAGE_GROUPS, pageForPath, pagesForLevel } from "./access";
import { datumTekst, maandTekst, NIEUW, nieuwContext, nieuwVoor, ongezien, perMaand, toegangVan, type NieuwItem } from "./nieuw";

const PAGINAS = PAGE_GROUPS.flatMap((g) => g.pages.map((p) => p.href));

test("elke melding is compleet, met een uniek id en een geldige datum", () => {
  const ids = NIEUW.map((i) => i.id);
  assert.equal(new Set(ids).size, ids.length, "dubbel id");
  for (const item of NIEUW) {
    assert.match(item.datum, /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, item.id);
    assert.ok(item.titel.trim() && item.tekst.trim(), item.id);
    if (item.href) assert.ok(item.href.startsWith("/dashboard/"), item.id);
  }
});

test("meldingen staan nieuwste eerst", () => {
  const datums = NIEUW.map((i) => i.datum);
  assert.deepEqual(datums, [...datums].sort().reverse());
});

test("de toegang van elke melding hoort bij een pagina uit het gebruikersbeheer", () => {
  for (const item of NIEUW) {
    for (const p of toegangVan(item)) assert.ok(PAGINAS.includes(p), `${item.id}: ${p}`);
    // Een link naar een pagina met eigen recht, zonder die pagina in de toegang, zou leiden naar "geen toegang".
    const page = item.href ? pageForPath(item.href) : null;
    if (page) assert.ok(toegangVan(item).includes(page), `${item.id}: ${page} ontbreekt in de toegang`);
  }
});

test("meldingen in gewone taal, zonder technische woorden", () => {
  const verboden = /\b(api|mcp|endpoint|blob|cron|json|bunny|replicate|bugfix|refactor|deploy)\b/i;
  for (const item of NIEUW) assert.doesNotMatch(`${item.titel} ${item.tekst}`, verboden, item.id);
});

const items: NieuwItem[] = [
  { id: "a", datum: "2026-10-01", soort: "verbeterd", titel: "A", tekst: "a" },
  { id: "b", datum: "2026-11-02", soort: "nieuwe-tool", titel: "B", tekst: "b", href: "/dashboard/fanstore" },
  { id: "c", datum: "2026-11-20", soort: "nieuw-in", titel: "C", tekst: "c", href: "/dashboard/ticketing-stadion/seizoen" },
  { id: "d", datum: "2026-11-21", soort: "nieuw-in", titel: "D", tekst: "d", toegang: ["/dashboard/assistent", "/dashboard/paid-ads"] },
];

test("nieuwVoor: alleen meldingen over pagina's die je mag zien, nieuwste eerst", () => {
  assert.deepEqual(nieuwVoor([], items).map((i) => i.id), ["a"]);
  assert.deepEqual(nieuwVoor(["/dashboard/ticketing-stadion"], items).map((i) => i.id), ["c", "a"]);
  assert.deepEqual(nieuwVoor(["/dashboard/assistent"], items).map((i) => i.id), ["a"]);
  assert.deepEqual(
    nieuwVoor(["/dashboard/assistent", "/dashboard/paid-ads", "/dashboard/fanstore"], items).map((i) => i.id),
    ["d", "b", "a"]
  );
});

test("wie alles mag zien, krijgt alle meldingen; zonder beta geen meldingen over beta tools", () => {
  assert.equal(nieuwVoor(pagesForLevel("all-beta")).length, NIEUW.length);
  const zonderBeta = nieuwVoor(pagesForLevel("all")).map((i) => i.id);
  assert.ok(!zonderBeta.includes("2026-11-fans"));
  assert.ok(zonderBeta.includes("2026-11-psv-play"));
});

test("ongezien en perMaand", () => {
  assert.deepEqual(ongezien(items, ["a", "c", "weg"]).map((i) => i.id), ["b", "d"]);
  const groepen = perMaand(nieuwVoor(PAGINAS, items));
  assert.deepEqual(groepen.map((g) => [g.maand, g.items.length]), [["November 2026", 3], ["Oktober 2026", 1]]);
});

test("datums in het Nederlands", () => {
  assert.equal(datumTekst("2026-11-07"), "7 november 2026");
  assert.equal(maandTekst("2026-03-30"), "Maart 2026");
  assert.match(nieuwContext(items.slice(1, 2)), /Nieuwe tool · B: b \(pagina: \/dashboard\/fanstore\)/);
});
