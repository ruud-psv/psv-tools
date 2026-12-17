import { test } from "node:test";
import assert from "node:assert/strict";

import {
  beginStap,
  bronEnWat,
  duurTekst,
  laterGelukt,
  leesbareInvoer,
  leesStap,
  meldingVoorMens,
  NIETS_GEVONDEN,
  overzichtTekst,
  overzichtVan,
  perRonde,
  rondStapAf,
  standaardUitkomst,
  waaromVan,
  zetStap,
} from "./stappen";
import { alsChatTool } from "./toegang";
import { ASSISTENT_TOOLS } from "./tools";
import { vaardigheidTool } from "./vaardigheden";
import type { GesprekStap } from "../kennisbank-gesprekken";

test("leesbare invoer: veldnamen in gewone taal, datums en id's kort", () => {
  assert.deepEqual(
    leesbareInvoer(
      {
        van: "2026-10-01",
        vergelijk_tot: "2026-09-30",
        wedstrijd_id: "3f2a1b9c-1234-4abc-8def-0123456789ab",
        dimensies: ["pagePath", "pageTitle"],
        filter: { veld: "pagePath", bevat: "coendillen" },
        oplopend: false,
        limiet: 1500,
        leeg: "",
      },
      { wedstrijd_id: "Wedstrijd" }
    ),
    [
      { naam: "Van", waarde: "1 okt 2026" },
      { naam: "Vergelijk tot", waarde: "30 sep 2026" },
      { naam: "Wedstrijd", waarde: "3f2a1b9c…" },
      { naam: "Dimensies", waarde: "pagePath, pageTitle" },
      { naam: "Filter", waarde: "veld: pagePath, bevat: coendillen" },
      { naam: "Oplopend", waarde: "nee" },
      { naam: "Limiet", waarde: "1.500" },
    ]
  );
  assert.deepEqual(leesbareInvoer({ sorteerOp: "sessions" }), [{ naam: "Sorteer op", waarde: "sessions" }]);
  assert.deepEqual(leesbareInvoer("geen object"), []);
});

test("standaard uitkomst: rijen tellen, niets gevonden herkennen, nooit de inhoud", () => {
  assert.equal(standaardUitkomst("GOOGLE ANALYTICS · psv.nl\n50 van 1204 rijen, gesorteerd op sessions.\n\na | b"), "50 van 1204 rijen");
  assert.equal(standaardUitkomst("GOOGLE ANALYTICS · psv.nl\n12 van 12 rijen, gesorteerd."), "12 rijen");
  assert.equal(standaardUitkomst("GOOGLE ANALYTICS · psv.nl · 1 t/m 30\nGeen rijen voor deze vraag en periode."), NIETS_GEVONDEN);
  assert.equal(standaardUitkomst("META ADS · account · campagnes\nGeen campagnes gevonden."), NIETS_GEVONDEN);
  assert.equal(standaardUitkomst("Voor deze wedstrijd is geen stoelstatus gevonden."), NIETS_GEVONDEN);
  assert.equal(standaardUitkomst("De tool gaf geen uitkomst terug."), NIETS_GEVONDEN);
  assert.equal(standaardUitkomst(""), NIETS_GEVONDEN);
  assert.equal(standaardUitkomst("META ADS · account · advertenties\n4 advertenties."), "4 advertenties");
  assert.equal(standaardUitkomst("Ongeldige periode: van ligt na tot."), "Ongeldige invoer");
  assert.equal(standaardUitkomst("KOP\nnaam | aantal\nA | 1\nB | 2\nTOTAAL | 3"), "2 rijen");
  assert.equal(standaardUitkomst("Een lap tekst over Jan Jansen\nmet meer tekst."), "Opgehaald");
});

test("bron en wat uit het label", () => {
  assert.deepEqual(bronEnWat("Google Analytics · Rapport"), { bron: "Google Analytics", wat: "Rapport" });
  assert.deepEqual(bronEnWat("Ticketing Stadion · wedstrijd"), { bron: "Ticketing Stadion", wat: "Wedstrijd" });
  assert.deepEqual(bronEnWat("FANdesk"), { bron: "FANdesk" });
});

test("waarom: de tussenzin van het model zonder opmaak, afgekapt", () => {
  assert.equal(waaromVan("Ik zoek eerst in **Meta Ads**\nen Google Analytics."), "Ik zoek eerst in Meta Ads en Google Analytics.");
  assert.equal(waaromVan("   "), undefined);
  assert.ok(waaromVan("x".repeat(1000))!.length <= 240);
});

test("een stap van begin tot eind, met de samenvatting van de tool", () => {
  const tool = alsChatTool(ASSISTENT_TOOLS.find((t) => t.name === "kennisbank_pagina")!);
  const aanroep = { id: "toolu_1", name: tool.name, input: { slug: "bestaat-niet" } };
  const begin = beginStap(tool, aanroep, 2, "Ik kijk in de kennisbank.");
  assert.equal(begin.bezig, true);
  assert.equal(begin.soort, "pagina");
  assert.equal(begin.bron, "Kennisbank");
  assert.equal(begin.wat, "Pagina");
  assert.equal(begin.ronde, 2);
  assert.equal(begin.waarom, "Ik kijk in de kennisbank.");
  assert.deepEqual(begin.velden, [{ naam: "Pagina", waarde: "bestaat-niet" }]);

  const klaar = rondStapAf(begin, tool, aanroep.input, { tekst: "Er is geen pagina met de slug.", fout: false }, 1234.4);
  assert.equal(klaar.bezig, undefined);
  assert.equal(klaar.ok, true);
  assert.equal(klaar.uitkomst, NIETS_GEVONDEN);
  assert.equal(klaar.ms, 1234);

  const mislukt = rondStapAf(begin, tool, aanroep.input, { tekst: "Het veld slug ontbreekt.", fout: true }, 10);
  assert.equal(mislukt.ok, false);
  assert.equal(mislukt.melding, "Het veld slug ontbreekt.");
  assert.equal(mislukt.uitkomst, undefined);
});

test("een vaardigheid: de naam als titel, zonder invoervelden", () => {
  const tool = vaardigheidTool([
    { id: "campagne-zoeken", naam: "Campagne zoeken", wanneer: "Bij een campagne", instructies: "…", aan: true, assistent: "mag", paginas: [] },
  ])!;
  const begin = beginStap(tool, { id: "a", name: tool.name, input: { naam: "campagne-zoeken" } }, 1);
  assert.equal(begin.soort, "vaardigheid");
  assert.equal(begin.wat, "Campagne zoeken");
  assert.deepEqual(begin.velden, []);
  assert.equal(rondStapAf(begin, tool, { naam: "campagne-zoeken" }, { tekst: "Vaardigheid…", fout: false }, 1).uitkomst, "Gelezen");
});

test("een onbekende tool wordt toch een stap", () => {
  const stap = beginStap(undefined, { id: "x", name: "bestaat_niet", input: null }, 1);
  assert.equal(stap.label, "bestaat_niet");
  assert.equal(stap.invoer, "{}");
});

test("leesStap: houdt alleen wat klopt, en leest oudere stappen", () => {
  assert.equal(leesStap(null), null);
  assert.equal(leesStap({ label: "X" }), null);
  assert.deepEqual(leesStap({ label: "FANdesk", invoer: "{}", ok: true }), { label: "FANdesk", invoer: "{}", ok: true });
  const stap = leesStap({
    t: "stap",
    label: "Meta Ads · Rapport",
    invoer: "{}",
    ok: true,
    soort: "extern",
    bron: "Meta Ads",
    velden: [{ naam: "Periode", waarde: "maand" }, { naam: 3 }],
    ronde: 1,
    ms: 120,
    bezig: true,
    onzin: "weg",
  });
  assert.deepEqual(stap, {
    label: "Meta Ads · Rapport",
    invoer: "{}",
    ok: true,
    soort: "extern",
    bron: "Meta Ads",
    velden: [{ naam: "Periode", waarde: "maand" }],
    ronde: 1,
    ms: 120,
    bezig: true,
  });
  assert.equal(leesStap({ label: "X", invoer: "{}", soort: "hack" })?.soort, undefined);
});

test("zetStap: een lopende stap wordt bijgewerkt, niet verdubbeld", () => {
  const begin: GesprekStap = { id: "a", label: "X", invoer: "{}", ok: true, ronde: 1, waarom: "Eerst zoeken.", bezig: true };
  let stappen = zetStap([], begin);
  stappen = zetStap(stappen, { id: "b", label: "Y", invoer: "{}", ok: true, ronde: 1, bezig: true });
  stappen = zetStap(stappen, { id: "a", label: "X", invoer: "{}", ok: false, ronde: 1, melding: "fout" });
  assert.equal(stappen.length, 2);
  assert.equal(stappen[0].ok, false);
  assert.equal(stappen[0].bezig, undefined);
  assert.equal(stappen[0].waarom, "Eerst zoeken.");
  assert.equal(stappen[1].bezig, true);
});

const voorbeeld: GesprekStap[] = [
  { label: "Meta Ads · Campagnes", invoer: "{}", ok: true, soort: "extern", bron: "Meta Ads", ronde: 1, ms: 800 },
  { label: "Google Analytics · Rapport", invoer: "{}", ok: true, soort: "extern", bron: "Google Analytics", ronde: 1, ms: 1800 },
  { label: "Vaardigheid lezen", invoer: "{}", ok: true, soort: "vaardigheid", wat: "Campagne zoeken", ronde: 1, ms: 5 },
  { label: "Google Analytics · Rapport", invoer: "{}", ok: false, soort: "extern", bron: "Google Analytics", ronde: 2, ms: 300 },
  { label: "Google Analytics · Rapport", invoer: "{}", ok: true, soort: "extern", bron: "Google Analytics", ronde: 3, ms: 9900 },
  { label: "Stuk · Maken", invoer: "{}", ok: true, soort: "actie", bron: "Stuk", ronde: 4, ms: 400 },
];

test("overzicht: bronnen, vaardigheden, zoekacties en de zoektijd per ronde", () => {
  const o = overzichtVan(voorbeeld, ["Huisstijl", "Campagne zoeken"]);
  assert.deepEqual(o, { bronnen: 2, vaardigheden: 2, zoekacties: 4, acties: 1, mislukt: 1, ms: 1800 + 300 + 9900 + 400 });
  assert.equal(overzichtTekst(o), "2 bronnen · 2 vaardigheden · 4 zoekacties · 1 actie · 1 mislukt · 12 s");
  // Oudere stappen: alleen label en invoer.
  assert.equal(overzichtTekst(overzichtVan([{ label: "FANdesk", invoer: "{}", ok: true }])), "1 bron · 1 zoekactie");
});

test("per ronde, met het waarom van de eerste stap", () => {
  const rondes = perRonde([{ ...voorbeeld[0], waarom: "Eerst breed zoeken." }, ...voorbeeld.slice(1)]);
  assert.deepEqual(rondes.map((r) => [r.ronde, r.stappen.length]), [[1, 3], [2, 1], [3, 1], [4, 1]]);
  assert.equal(rondes[0].waarom, "Eerst breed zoeken.");
  assert.deepEqual(perRonde([{ label: "X", invoer: "{}", ok: true }]).map((r) => r.ronde), [null]);
});

test("een mislukte stap die later wel lukte", () => {
  assert.equal(laterGelukt(voorbeeld, 3), 5);
  assert.equal(laterGelukt(voorbeeld, 0), null);
});

test("duur en meldingen in gewone taal", () => {
  assert.equal(duurTekst(40), "0,1 s");
  assert.equal(duurTekst(420), "0,4 s");
  assert.equal(duurTekst(12_400), "12 s");
  assert.equal(duurTekst(65_000), "1 min 5 s");
  assert.equal(meldingVoorMens("De data kon niet worden geladen. Probeer het niet opnieuw; meld dat."), "De bron was niet bereikbaar.");
  assert.equal(meldingVoorMens("Google Analytics gaf een fout: ongeldig veld"), "Google Analytics gaf een fout: ongeldig veld");
});
