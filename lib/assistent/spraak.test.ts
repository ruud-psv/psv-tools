import { test } from "node:test";
import assert from "node:assert/strict";

import { MAX_VOORLEES_TEKENS, spreekbareTekst, voorleesStukken } from "./spraak";

test("voorlezen: zonder vet, links en opsommingstekens", () => {
  const antwoord = [
    "Er zijn **312** stoelen over voor PSV - Ajax.",
    "",
    "- Oost: 120",
    "- West: 192",
    "1. Kijk op [Ticketing Stadion](https://tools.psv.nl/dashboard/ticketing)",
    "Meer op https://psv.nl/tickets.",
  ].join("\n");
  assert.equal(
    spreekbareTekst(antwoord),
    ["Er zijn 312 stoelen over voor PSV - Ajax.", "Oost: 120.", "West: 192.", "1. Kijk op Ticketing Stadion.", "Meer op."].join("\n")
  );
});

test("voorlezen: een tabel wordt een opsomming per rij", () => {
  const antwoord = "| Kanaal | Sessies |\n|---|---:|\n| Meta | 1.200 |";
  assert.equal(spreekbareTekst(antwoord), "Kanaal, Sessies.\nMeta, 1.200.");
});

test("voorlezen: korte eerste stuk, daarna grotere, nooit te lang", () => {
  const zin = "Dit is een zin van ongeveer vijftig tekens lang ok. ";
  const stukken = voorleesStukken(zin.repeat(100));
  assert.ok(stukken[0].length <= 300, `eerste stuk ${stukken[0].length}`);
  assert.ok(stukken.length > 2);
  for (const s of stukken) assert.ok(s.length <= MAX_VOORLEES_TEKENS);
  assert.equal(stukken.join(" ").replace(/\s+/g, " "), zin.repeat(100).trim());
});

test("voorlezen: een zin zonder einde langer dan het maximum wordt op een spatie geknipt", () => {
  const lang = "woord ".repeat(1500);
  const stukken = voorleesStukken(lang);
  for (const s of stukken) assert.ok(s.length <= MAX_VOORLEES_TEKENS && !s.startsWith(" "));
  assert.equal(stukken.join(" "), lang.trim());
});

test("voorlezen: lege tekst geeft niets", () => {
  assert.deepEqual(voorleesStukken(""), []);
  assert.equal(spreekbareTekst("\n\n"), "");
});
