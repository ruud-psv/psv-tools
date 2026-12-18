import { test } from "node:test";
import assert from "node:assert/strict";

import { conceptReactie, foutReactie, wachtReactie } from "./reactie";

function alleenToegestaneTags(html: string) {
  const tags = new Set([...html.matchAll(/<\/?([a-z]+)/g)].map((m) => m[1]));
  for (const tag of tags) assert.ok(["body", "strong", "code", "a", "ul", "li"].includes(tag), tag);
}

test("wachtReactie en foutReactie: geëscapet, alleen toegestane tags", () => {
  const wacht = wachtReactie([
    { soort: "nodig", tekst: "Nog in te vullen: <KORTINGSCODE>." },
    { soort: "let-op", tekst: "Onderwerp is lang." },
  ]);
  assert.match(wacht, /Nog niet klaar voor Maileon/);
  assert.match(wacht, /<strong>Nog nodig<\/strong><ul><li>Nog in te vullen: &lt;KORTINGSCODE&gt;\.<\/li><\/ul>/);
  assert.match(wacht, /<strong>Let op<\/strong>/);
  alleenToegestaneTags(wacht);
  const fout = foutReactie("Maileon gaf een fout (409): name <x> exists");
  assert.match(fout, /name &lt;x&gt; exists/);
  alleenToegestaneTags(fout);
});

test("conceptReactie: link, naam en punten, met geëscapete tekst", () => {
  const html = conceptReactie({
    mailingId: 4317,
    naam: "TEST 2026.11.25 PSV Kaartverkoop - KNVB Beker PSV - DMID26-22461",
    nieuw: true,
    voorbeeldUrl: "https://tools.psv.nl/share/mail/abc",
    punten: [
      { soort: "nodig", tekst: "Nog in te vullen: <KORTINGSCODE>." },
      { soort: "let-op", tekst: "Onderwerp is 78 tekens & lang." },
    ],
  });
  assert.ok(html.startsWith("<body>") && html.endsWith("</body>"));
  assert.match(html, /Concept in Maileon gezet/);
  assert.match(html, /Mailing 4317/);
  assert.match(html, /<a href="https:\/\/tools\.psv\.nl\/share\/mail\/abc">/);
  assert.match(html, /<li>Nog in te vullen: &lt;KORTINGSCODE&gt;\.<\/li>/);
  assert.match(html, /<li>Onderwerp is 78 tekens &amp; lang\.<\/li>/);
  // Alleen tags die Asana in een reactie toestaat.
  const tags = new Set([...html.matchAll(/<\/?([a-z]+)/g)].map((m) => m[1]));
  for (const tag of tags) assert.ok(["body", "strong", "code", "a", "ul", "li"].includes(tag), tag);
});

test("conceptReactie: het account van de mailing", () => {
  const html = conceptReactie({ mailingId: 8340, naam: "x", nieuw: true, voorbeeldUrl: "https://x", punten: [], account: "PSV Operational" });
  assert.match(html, /Mailing 8340 in account PSV Operational: <code>x<\/code>/);
  assert.match(conceptReactie({ mailingId: 1, naam: "x", nieuw: true, voorbeeldUrl: "https://x", punten: [] }), /Mailing 1: <code>/);
});

test("conceptReactie: bijgewerkt en zonder punten", () => {
  const html = conceptReactie({ mailingId: 1, naam: "x", nieuw: false, voorbeeldUrl: "https://x", punten: [] });
  assert.match(html, /bijgewerkt/);
  assert.doesNotMatch(html, /Nog nodig|Let op/);
});

test("conceptReactie: verbeterde taalfouten onder een eigen kopje, na Let op", () => {
  const html = conceptReactie({
    mailingId: 8279,
    naam: "TEST 65538 PSV Kaartverkoop - PSV-Vitesse Zien we - DMID26-23688",
    nieuw: true,
    voorbeeldUrl: "https://tools.psv.nl/share/mail/abc",
    punten: [
      { soort: "let-op", tekst: "Opt-in is leeg." },
      { soort: "verbeterd", tekst: 'Punt aan het eind (footer): "…hebt in PSV Kaartverkoop."' },
    ],
  });
  assert.match(html, /<strong>Let op<\/strong><ul><li>Opt-in is leeg\.<\/li><\/ul>\n<strong>Verbeterd in de mail<\/strong> \(de brief in Asana is niet aangepast\)<ul><li>Punt aan het eind \(footer\): &quot;…hebt in PSV Kaartverkoop\.&quot;<\/li><\/ul>/);
  alleenToegestaneTags(html);

  // Een brief die nog niet klaar is: de verbeteringen komen pas bij het concept.
  assert.doesNotMatch(wachtReactie([{ soort: "nodig", tekst: "Copy ontbreekt." }, { soort: "verbeterd", tekst: "Punt aan het eind" }]), /Verbeterd/);
});
