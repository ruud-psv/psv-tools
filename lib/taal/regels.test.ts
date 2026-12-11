import { test } from "node:test";
import assert from "node:assert/strict";

import { copyNaarBlokken, leesBrief } from "@/lib/asana/brief";
import * as BRIEFS from "@/lib/asana/brief.fixtures";
import { LINK_AAN, LINK_TEKST, LINK_UIT, VET_AAN, VET_UIT, leesbareTekst } from "@/lib/asana/rijke-tekst";
import { TESTTAKEN } from "@/lib/asana/testtaken";

import { REGELS } from "./regels";
import { metSlotteken, verbeterTekens } from "./verbeter";
import { CLUBS, EIGENNAMEN } from "./woordenlijst";

const verbeter = (tekst: string) => verbeterTekens(tekst).tekst;

/* ---------- De voorbeelden bij elke regel ---------- */

for (const regel of REGELS) {
  test(`regel ${regel.id}: voorbeelden`, () => {
    assert.ok(regel.voorbeelden.length, "een regel heeft minstens één voorbeeld");
    for (const [fout, goed] of regel.voorbeelden) {
      assert.equal(verbeter(fout), goed, `"${fout}"`);
      // Twee keer toepassen geeft hetzelfde.
      assert.equal(verbeter(goed), goed, `nog een keer: "${goed}"`);
    }
    for (const tekst of regel.nietAanraken) assert.equal(verbeter(tekst), tekst, `blijft staan: "${tekst}"`);
  });
}

test("regels: elke regel heeft een uniek id en een uitleg", () => {
  const ids = REGELS.map((r) => r.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const r of REGELS) assert.ok(r.uitleg.length > 10, r.id);
});

test("woordenlijst: geen dubbele namen of clubs", () => {
  const namen = EIGENNAMEN.flatMap((n) => [n.goed, ...(n.ook ?? [])].map((s) => s.toLowerCase()));
  assert.equal(new Set(namen).size, namen.length);
  assert.equal(new Set(CLUBS).size, CLUBS.length);
});

/* ---------- Wat de regels nooit aanraken ---------- */

test("verbeterTekens: links, adressen, tokens en placeholders blijven staan", () => {
  for (const tekst of [
    "Ga naar https://www.psv.nl/Tickets.Nu en bestel",
    "Kijk op psv.nl/fanstore voor meer",
    "Mail naar fanstore@psv.nl voor vragen",
    "Hoi [[% contact 'FIRSTNAME' '']],welkom",
    "Hoi {VOORNAAM},welkom",
    "Gebruik de code <KORTINGSCODE> bij het bestellen",
    "Hoi <voornaam >,",
    "www.psv.nl/groepsactie-vitesse",
  ]) {
    const uit = verbeter(tekst);
    for (const stuk of tekst.match(/https?:\/\/\S+|psv\.nl\/\S+|\S+@\S+|\[\[[^\]]+\]\]|\{[^}]+\}|<[^>]+>|www\.\S+/g) ?? []) {
      assert.ok(uit.includes(stuk), `"${stuk}" staat niet meer in "${uit}"`);
    }
  }
});

test("verbeterTekens: kijkt door vet en links heen, en laat het adres van een link staan", () => {
  const vet = `Morgen start ons bekeravontuur!${VET_AAN}🏆We nemen het${VET_UIT} op tegen Vitesse.`;
  assert.equal(leesbareTekst(verbeter(vet)), "Morgen start ons bekeravontuur! 🏆 We nemen het op tegen Vitesse.");

  const link = `Lees het ${LINK_AAN}https://www.psv.nl/a.B,c${LINK_TEKST}op de site,nu${LINK_UIT} en kom.`;
  const uit = verbeter(link);
  assert.ok(uit.includes(`${LINK_AAN}https://www.psv.nl/a.B,c${LINK_TEKST}`), uit);
  assert.equal(leesbareTekst(uit), "Lees het op de site, nu en kom.");
});

test("verbeterTekens: zegt wat er veranderde, met een stukje tekst eromheen", () => {
  const { wijzigingen } = verbeterTekens("Morgen start ons bekeravontuur!🏆We nemen het om 21.00 uur op tegen Vitesse. Tickets al vanaf €15.");
  assert.deepEqual(
    wijzigingen.map((w) => [w.regel, w.fragment]),
    [
      ["bedrag", "…Vitesse. Tickets al vanaf € 15."],
      ["emoji", "Morgen start ons bekeravontuur! 🏆 We nemen het om…"],
    ]
  );
});

test("verbeterTekens: een dubbele spatie verbetert hij zonder melding", () => {
  const uit = verbeterTekens("Ben jij  erbij?");
  assert.equal(uit.tekst, "Ben jij erbij?");
  assert.deepEqual(uit.wijzigingen, []);
});

/* ---------- Punt aan het eind ---------- */

test("metSlotteken: punt of dubbele punt achter een zin, niet na een leesteken, link of kort kopje", () => {
  assert.equal(metSlotteken("Je ontvangt deze e-mail omdat je interesse hebt in PSV Kaartverkoop", ".").regel, "Je ontvangt deze e-mail omdat je interesse hebt in PSV Kaartverkoop.");
  assert.equal(metSlotteken("Dit staat bij ons geregistreerd", ":").regel, "Dit staat bij ons geregistreerd:");
  assert.equal(metSlotteken(`Lees alles op ${LINK_AAN}https://psv.nl${LINK_TEKST}onze site${LINK_UIT}`, ".").regel, `Lees alles op ${LINK_AAN}https://psv.nl${LINK_TEKST}onze site${LINK_UIT}.`);
  for (const regel of [
    "Ben jij erbij?",
    "Tot ziens!",
    "Tot ziens",
    "Meer informatie op https://www.psv.nl/tickets",
    "Meer informatie op psv.nl/tickets",
    "Interesse in {NAAM OPT-IN}",
    "Gebruik de code <KORTINGSCODE>",
    "Morgen spelen we de finale 🏆",
    "Dit kun je verwachten…",
  ]) {
    assert.equal(metSlotteken(regel, ".").regel, regel, regel);
  }
  assert.equal(metSlotteken("Je ontvangt deze e-mail van PSV", ".").wijziging?.fragment, "…deze e-mail van PSV.");
});

/* ---------- De echte briefs ---------- */

const echteBriefs = [
  ...Object.entries(BRIEFS).map(([naam, brief]) => [naam, brief.notes] as const),
  ...TESTTAKEN.map((t) => [`testtaak ${t.template}`, t.notes] as const),
];

for (const [naam, notes] of echteBriefs) {
  test(`echte brief ${naam}: de opbouw blijft gelijk, en nog een keer verbeteren verandert niets`, () => {
    const velden = leesBrief(notes);
    for (const veld of [velden.onderwerp, velden.snippet, velden.copy, velden.footer]) {
      const een = verbeter(veld);
      assert.equal(verbeter(een), een);
      assert.equal(een.split("\n").length, veld.split("\n").length, "evenveel regels");
    }
    const voor = copyNaarBlokken(velden.copy, velden.ctaLinks);
    const na = copyNaarBlokken(verbeter(velden.copy), velden.ctaLinks);
    const opbouw = (c: typeof voor) => ({
      aanhef: Boolean(c.aanhef),
      afsluiting: Boolean(c.afsluiting),
      blokken: c.blocks.map((b) => ({ titel: Boolean(b.titel), knop: b.heeftCta, link: b.ctaUrl })),
    });
    assert.deepEqual(opbouw(na), opbouw(voor));
  });
}
