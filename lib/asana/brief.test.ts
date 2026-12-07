import { test } from "node:test";
import assert from "node:assert/strict";

import { briefNaarMail, copyNaarBlokken, dmidVan, kiesTemplate, leesBrief, maakMailnaam, onderwerpUitTaaknaam } from "./brief";
import {
  FANCLUB_MM,
  FLASH_SALE,
  KNVB_VITESSE,
  LOSSE_STOELTJES,
  LOSSE_STOELTJES_BORD,
  PHOXY_MINI_CLUB,
  POKEMON_GO,
  REAL_MADRID,
  WINTERITEMS,
  YOU_JUMP,
} from "./brief.fixtures";
import { mailUitOpzet } from "./mail";
import { htmlNaarBrief, leesbareTekst, zonderOpmaak } from "./rijke-tekst";

const VANDAAG = "2026-11-20";

/* ---------- Velden ---------- */

test("leesBrief: Real Madrid", () => {
  const v = leesBrief(REAL_MADRID.notes);
  assert.equal(v.gevonden, true);
  assert.equal(v.doelgroep, "Alle meereizende supporters Real Madrid");
  assert.equal(v.optIn, "");
  assert.equal(v.ctaLink, "https://www.psv.nl/ticketinfo/persoonsgegevens-real-madrid");
  assert.deepEqual(v.dynamisch, { keuze: "onbekend", velden: ["Relatienummer", "Voornaam", "Tusenvoegsel", "Achternaam", "geboortedatum"] });
  assert.equal(v.onderwerp, "🎟️ Belangrijke ticketinformatie Real Madrid - PSV");
  assert.equal(v.snippet, "Lees deze informatie goed door");
  assert.equal(v.footer, "Je ontvangt deze e-mail omdat je een ticket hebt gekocht voor Real Madrid - PSV");
  assert.match(v.header, /get_asset/);
  assert.ok(v.copy.startsWith(" Hi (voornaam),"));
  assert.ok(v.copy.endsWith("PSV Kaartverkoop"));
});

test("leesBrief: KNVB, met link zonder https en een separator na de snippet", () => {
  const v = leesBrief(KNVB_VITESSE.notes);
  assert.equal(v.optIn, "PSV1");
  assert.equal(v.ctaLink, "www.psv.nl/groepsactie-vitesse");
  assert.equal(v.snippet, "Scoor tickets met de speciale actiecode voor jouw vereniging!");
  assert.deepEqual(v.dynamisch, { keuze: "onbekend", velden: [] });
  assert.match(v.doelgroep, /sharepoint/);
});

test("leesBrief: kopjes Template en DMID horen niet bij Dynamic content, en Template-regels niet bij de copy", () => {
  const v = leesBrief(LOSSE_STOELTJES.notes);
  assert.deepEqual(v.dynamisch, { keuze: "onbekend", velden: [] });
  assert.equal(v.doelgroep, "Lijst losse stoeltjes vanuit tools");
  assert.equal(v.ctaLink, "https://ticketshop.psv.nl/nl-NL/categories/PSV-1");
  assert.ok(v.copy.startsWith("Hi John,"));
  assert.ok(v.copy.endsWith("Tot ziens in het Philips Stadion!"), v.copy);
  assert.doesNotMatch(v.copy, /template/i);
});

test("leesBrief: stopt bij de creative brief (die heeft ook een kopje Copy)", () => {
  const v = leesBrief(WINTERITEMS.notes);
  assert.equal(v.copy, "");
  assert.equal(v.onderwerp, "");
  assert.match(v.footer, /\{NAAM OPT-IN\}/);
});

test("leesBrief: zonder content brief", () => {
  assert.equal(leesBrief("Gewoon een taak").gevonden, false);
});

/* ---------- Copy naar blokken ---------- */

test("copyNaarBlokken: Real Madrid", () => {
  const c = copyNaarBlokken(leesBrief(REAL_MADRID.notes).copy);
  assert.equal(c.aanhef, "Hi {VOORNAAM}");
  assert.equal(c.blocks.length, 5);

  const [een, twee, drie, vier, vijf] = c.blocks;
  assert.match(een.content, /^In aanloop naar Real Madrid/);
  assert.match(een.content, /<b>Relatienummer:<\/b> \[\[% contact 'MEMBERNUMBERPRIOR' ''\]\]/);
  assert.match(een.content, /<b>Tussenvoegsel:<\/b> \[onbekend veld\]/);
  assert.match(een.content, /We verzoeken je de gegevens te controleren/);
  assert.equal(een.heeftCta, true);
  assert.equal(een.ctaLabel, "GEGEVENS CONTROLEREN EN BEVESTIGEN");
  assert.equal(een.ctaUrl, "https://www.psv.nl/ticketinfo/persoonsgegevens-real-madrid");
  assert.equal(een.blockBg, "wit");

  assert.match(twee.content, /^Zorg ervoor/);
  assert.equal(twee.titel, undefined);

  assert.equal(drie.titel, "Ontvangst van je ticket");
  assert.equal(drie.blockBg, "grijs");
  assert.match(drie.content, /spamfolder terechtkomt\.<br>Het ticket wordt/);

  assert.equal(vier.titel, "Ondersteuning bij het stadion");
  assert.equal(vier.blockBg, "wit");

  assert.equal(vijf.titel, "Overige belangrijke informatie");
  assert.equal(vijf.blockBg, "grijs");
  assert.equal((vijf.content.match(/• /g) ?? []).length, 3);

  assert.equal(c.afsluiting, "Met vriendelijke groet,<br><br>PSV Kaartverkoop");
  assert.deepEqual(c.onbekendeVelden, ["Tussenvoegsel"]);
  assert.deepEqual(c.teControlerenVelden, ["geboortedatum"]);
});

test("copyNaarBlokken: KNVB, knop zonder 'Button:', placeholders geëscapet en de slotzin als afsluiting", () => {
  const c = copyNaarBlokken(leesBrief(KNVB_VITESSE.notes).copy);
  assert.equal(c.aanhef, "Hi");
  assert.equal(c.blocks.length, 2);
  const [een, twee] = c.blocks;
  assert.equal(een.ctaLabel, "BESTEL TICKETS!");
  assert.equal(een.ctaUrl, "www.psv.nl/groepsactie-vitesse");
  assert.match(een.content, /&lt;KORTINGSCODE&gt;/);
  assert.equal((een.content.match(/<br><br>/g) ?? []).length, 2);
  assert.equal(twee.ctaLabel, "ALLE INFORMATIE");
  assert.match(twee.content, /^Belangrijk!/);
  assert.match(twee.content, /&lt;kortingscode&gt;/);
  // De slotzin als laatste alinea is de afsluitregel.
  assert.equal(c.afsluiting, "Hopelijk tot ziens bij PSV - Vitesse!");
});

/* ---------- Naam en DMID ---------- */

test("onderwerpUitTaaknaam haalt TEST, exploitatie en E-mail weg; leeg bij een template-taak", () => {
  assert.equal(onderwerpUitTaaknaam(REAL_MADRID.naam), "Real Madrid-PSV Bezoekersinfo ticketing");
  assert.equal(onderwerpUitTaaknaam(KNVB_VITESSE.naam), "KNVB Beker PSV-Vitesse Verenigingen al eerder gebruikt");
  assert.equal(onderwerpUitTaaknaam("MKT | Winteritems | E-mail"), "Winteritems");
  assert.equal(onderwerpUitTaaknaam("TEST KAARTVERKOOP TEMPLATE | ALLEEN DUPLICEREN"), "");
  assert.equal(onderwerpUitTaaknaam("Duplicate of TEST KAARTVERKOOP TEMPLATE | ALLEEN DUPLICEREN"), "");
});

test("maakMailnaam: in de test met een uniek stuk, anders volgens de conventie, ingekort tot 64", () => {
  const test = maakMailnaam({ label: "PSV Kaartverkoop", taaknaam: REAL_MADRID.naam, dmid: "DMID26-22619", test: true, uniek: "18834" });
  assert.equal(test, "TEST 18834 PSV Kaartverkoop - Real Madrid-PSV - DMID26-22619");
  assert.ok(test.length <= 64);
  const template = maakMailnaam({
    label: "PSV Kaartverkoop",
    taaknaam: "TEST KAARTVERKOOP TEMPLATE | ALLEEN DUPLICEREN",
    onderwerp: "🎟️ Jouw tickets voor PSV - Ajax",
    dmid: "DMID26-TEST01",
    test: true,
    uniek: "12345",
  });
  assert.equal(template, "TEST 12345 PSV Kaartverkoop - Jouw tickets voor - DMID26-TEST01");
  assert.ok(template.length <= 64);
  const echt = maakMailnaam({ dueOn: "2026-11-27", label: "PSV Kaartverkoop", taaknaam: "TICKETING | Wachtlijst SCC", dmid: "DMID26-1", test: false });
  assert.equal(echt, "2026.11.27 PSV Kaartverkoop - Wachtlijst SCC - DMID26-1");
});

test("dmidVan: custom field gaat voor de tekst", () => {
  assert.equal(dmidVan({ naam: "", notes: REAL_MADRID.notes }), "DMID26-22619");
  assert.equal(dmidVan({ naam: "", notes: "DMID26-1", velden: { DMID26: "DMID26-22619" } }), "DMID26-22619");
  assert.equal(dmidVan({ naam: "", notes: "niets" }), undefined);
});

/* ---------- Alles samen ---------- */

function soorten(punten: { soort: string; tekst: string }[], soort: string): string[] {
  return punten.filter((p) => p.soort === soort).map((p) => p.tekst);
}

test("briefNaarMail: Real Madrid geeft een opzet, één ding nodig (tussenvoegsel)", () => {
  const u = briefNaarMail(REAL_MADRID, { test: true, vandaag: VANDAAG });
  assert.ok(u.opzet);
  assert.equal(u.opzet.template, "kaartverkoop");
  assert.equal(u.opzet.dmid, "DMID26-22619");
  assert.equal(u.opzet.utmCampaign, "dmid26-22619");
  assert.equal(u.opzet.heroLink, "https://www.psv.nl/ticketinfo/persoonsgegevens-real-madrid");
  assert.equal(u.opzet.preheaderTekst, "Lees deze informatie goed door");
  assert.equal(u.opzet.heroAlt, "Belangrijke ticketinformatie Real Madrid - PSV");
  assert.equal(u.opzet.disclaimerTekst, "Je ontvangt deze e-mail omdat je een ticket hebt gekocht voor Real Madrid - PSV");
  assert.equal(u.opzet.heeftAfsluitRegel, true);
  assert.equal(u.onderwerp, "🎟️ Belangrijke ticketinformatie Real Madrid - PSV");

  const nodig = soorten(u.punten, "nodig");
  assert.equal(nodig.length, 1);
  assert.match(nodig[0], /Tussenvoegsel/);
  const letOp = soorten(u.punten, "let-op").join("\n");
  assert.match(letOp, /Opt-in is leeg/);
  assert.match(letOp, /Ja \/ Nee/);
  assert.match(letOp, /header/);
  assert.match(letOp, /geboortedatum/);
});

test("briefNaarMail: KNVB heeft de kortingscode nodig en waarschuwt voor SharePoint en de lengte", () => {
  const u = briefNaarMail(KNVB_VITESSE, { test: true, vandaag: VANDAAG });
  assert.ok(u.opzet);
  const nodig = soorten(u.punten, "nodig").join("\n");
  assert.match(nodig, /<KORTINGSCODE>, <kortingscode>/);
  const letOp = soorten(u.punten, "let-op").join("\n");
  assert.match(letOp, /SharePoint/);
  assert.match(letOp, /78 tekens/);
});

test("briefNaarMail: Winteritems (Merch) wordt FANstore, maar de lege brief houdt hem tegen", () => {
  const u = briefNaarMail(WINTERITEMS, { test: true, vandaag: VANDAAG });
  assert.equal(u.opzet?.template, "fanstore");
  const nodig = soorten(u.punten, "nodig").join("\n");
  assert.match(nodig, /Onderwerp ontbreekt/);
  assert.match(nodig, /Copy ontbreekt/);
  assert.match(nodig, /NAAM OPT-IN/);
  assert.match(soorten(u.punten, "let-op").join("\n"), /tijdelijk uit/);
});

test("briefNaarMail: zonder herkenbaar template vraagt hij om een regel Template:", () => {
  const u = briefNaarMail({ ...REAL_MADRID, notes: REAL_MADRID.notes.replace("Exploitatie: MKT, TICKETING", "Exploitatie: MKT") }, { test: true });
  assert.equal(u.opzet, null);
  assert.match(soorten(u.punten, "nodig").join("\n"), /Template: …/);
});

test("kiesTemplate: het template als kopje met de naam eronder, of zonder dubbele punt", () => {
  const kies = (notes: string) => kiesTemplate({ naam: "Iets", notes })?.template;
  assert.equal(kiesTemplate(LOSSE_STOELTJES)?.template, "kaartverkoop");
  assert.equal(kies("Dynamic content?\nJa / Nee\nTemplate\nPSV FANstore\nDMID\nDMID26XXX"), "fanstore");
  assert.equal(kies("Template:\n\n------\n\nPhoxy Club"), "phoxy");
  assert.equal(kies("Template PSV 1 Pre-match"), "prematch");
  assert.equal(kies("Template : PSV Business"), "business");
  // Een leeg kopje pakt niet het volgende kopje als naam, en gewone tekst is geen template.
  assert.equal(kies("Template\nDMID\nDMID26XXX"), undefined);
  assert.equal(kies("Template werkt nog niet goed"), undefined);
});

test("briefNaarMail: losse stoeltjes wordt Kaartverkoop, zonder punten onder nodig", () => {
  const u = briefNaarMail(LOSSE_STOELTJES, { test: true, vandaag: VANDAAG });
  assert.equal(u.opzet?.template, "kaartverkoop");
  assert.deepEqual(soorten(u.punten, "nodig"), []);
  const letOp = soorten(u.punten, "let-op").join("\n");
  assert.match(letOp, /staat nog op "Ja \/ Nee"\.$/m);
  assert.doesNotMatch(letOp, /gelezen als ja/);
});

test("briefNaarMail: verzenddatum in het verleden", () => {
  const u = briefNaarMail({ ...REAL_MADRID, dueOn: "2026-11-18" }, { test: true, vandaag: VANDAAG });
  assert.match(soorten(u.punten, "let-op").join("\n"), /in het verleden/);
});

/* ---------- Briefings met opmaak (html_notes) ---------- */

/** Briefings uit het bord hebben (nog) geen regel "Template: …". */
const kaartverkoop = <T extends { notes: string }>(taak: T): T => ({ ...taak, notes: `Template: PSV Kaartverkoop\n${taak.notes}` });
const nodig = (u: { punten: { soort: string; tekst: string }[] }) => u.punten.filter((p) => p.soort === "nodig").map((p) => p.tekst);

test("htmlNaarBrief: tabel, vet, cursief, doorgestreept, links en beelden", () => {
  const { tekst, beeldenInTekst } = htmlNaarBrief(
    '<body><table><tr><td>Dynamic content?</td><td><s>Ja /</s> Nee</td></tr></table><strong>Copy</strong>\n' +
      'Shop met <strong>25% korting</strong> en <em>snel</em>.\n<a href="https://x.nl/a">BESTEL NU</a>\n' +
      '<a href="https://app.asana.com/0/1/2" data-asana-type="project">PRODUCTIE</a> &amp; meer\n' +
      '<img src="https://asanausercontent.com/…" data-asana-gid="77" data-asana-type="attachment" alt="foto.jpg" /></body>'
  );
  const regels = tekst.split("\n");
  assert.ok(regels.includes("Dynamic content?"));
  assert.ok(regels.some((r) => r.trim() === "Nee"));
  assert.ok(regels.includes("\uE000Copy\uE001"), "vet blijft gemarkeerd");
  assert.equal(leesbareTekst(regels.find((r) => r.startsWith("Shop"))!), "Shop met 25% korting en snel.");
  assert.equal(leesbareTekst(regels.find((r) => r.includes("BESTEL"))!), "BESTEL NU");
  assert.equal(zonderOpmaak(regels.find((r) => r.includes("BESTEL"))!), "BESTEL NU https://x.nl/a");
  assert.ok(regels.includes("PRODUCTIE & meer"));
  assert.deepEqual(beeldenInTekst, ["77"]);
});

test("briefNaarMail (opmaak): losse stoeltjes, de knop met de tekst van de link en de slotzin als afsluiting", () => {
  const u = briefNaarMail(kaartverkoop(LOSSE_STOELTJES_BORD), { test: true, vandaag: VANDAAG });
  assert.deepEqual(nodig(u), []);
  assert.equal(u.velden.dynamisch.keuze, "nee");
  assert.equal(u.opzet!.aanhefText, "Hi {VOORNAAM}");
  assert.equal(u.opzet!.blocks.length, 1);
  const [blok] = u.opzet!.blocks;
  assert.match(blok.content, /^<b>Er zijn één of meerdere stoelen/);
  assert.equal(blok.ctaLabel, "SCOOR EEN EXTRA TICKET");
  // De klikteller van Maileon vervangt `vervangKliktellers` (links.ts).
  assert.equal(blok.ctaUrl, "https://newsletter.psv.nl/i/-0d2roVE2QANeB4XYocQbtLeokOFMqXd");
  assert.equal(u.opzet!.afsluitRegel, "Tot ziens in het Philips Stadion!");
  assert.equal(u.opzet!.heeftAfsluitRegel, true);
  // De foto voor B&D (in "Beeld") wordt geen header.
  assert.deepEqual(u.beeldenInBrief, ["1220862313602039"]);
});

test("briefNaarMail (opmaak): FANclub MM, knop tussen punthaken en een voetnoot", () => {
  const u = briefNaarMail(kaartverkoop(FANCLUB_MM), { test: true, vandaag: VANDAAG });
  assert.deepEqual(nodig(u), []);
  const [tekst, voetnoot] = u.opzet!.blocks;
  assert.equal(tekst.ctaLabel, "SCOOR TICKETS MET KORTING");
  assert.equal(tekst.ctaUrl, "https://ticketshop.psv.nl/nl-NL/categories/PSV-1");
  assert.equal(voetnoot.content, "<i>* Zet de tickets op je eigen naam, dan wordt de korting automatisch verrekend in het bestelproces.</i>");
  assert.equal(u.opzet!.afsluitRegel, "Tot ziens bij PSV - Telstar!");
  // De afsluitregel staat ook in de mail.
  assert.match(mailUitOpzet(u.opzet!).html, /Tot ziens bij PSV - Telstar!/);
});

test("briefNaarMail (opmaak): Flash sale, vet blijft vet, [SHOP NU] zonder link is nodig", () => {
  const u = briefNaarMail(kaartverkoop(FLASH_SALE), { test: true, vandaag: VANDAAG });
  assert.equal(u.velden.snippet, "1 dag eerder toegang. Profiteer nu al van 25% korting op geselecteerde trainingsitems.");
  assert.match(u.opzet!.blocks[0].content, /<b>25% korting op geselecteerde items uit de trainingscollectie<\/b>/);
  assert.equal(u.opzet!.blocks[0].ctaLabel, "SHOP NU");
  assert.ok(nodig(u).some((t) => /Knop "SHOP NU" heeft geen link/.test(t)));
  // De CTA uit de Creative Brief (voor B&D) is geen knop in de mail.
  assert.ok(!u.opzet!.blocks.some((b) => /Profiteer als eerste/.test(b.ctaLabel)));
});

test("briefNaarMail (opmaak): Pokémon GO, BRIEFING DIGITAL, aanhef op de eerste regel, knop met Link: eronder", () => {
  const u = briefNaarMail(kaartverkoop(POKEMON_GO), { test: true, vandaag: VANDAAG });
  assert.equal(u.velden.gevonden, true);
  assert.equal(u.velden.ctaLink, "https://psv.nl/pokemongo");
  assert.equal(u.opzet!.aanhefText, "Hoi {VOORNAAM}");
  assert.match(u.opzet!.blocks[0].content, /^Samen met Pokémon GO/);
  assert.equal(u.opzet!.blocks[0].ctaLabel, "GO GO GO");
  assert.equal(u.opzet!.blocks[0].ctaUrl, "https://psv.nl/pokemongo");
  assert.doesNotMatch(u.opzet!.blocks.map((b) => b.content).join(""), /Knop:|Link:/);
  // Nog open in de brief: de datum. De naam in het onderwerp zet PSV Tools niet om: een "let op".
  assert.ok(nodig(u).some((t) => t === "Nog in te vullen: XX."));
  assert.ok(u.punten.some((p) => p.soort === "let-op" && /De voornaam in het onderwerp of de snippet \(\(naam\)\)/.test(p.tekst)));
  // "Briefing B&D" hoort niet bij de mail.
  assert.doesNotMatch(JSON.stringify(u.opzet), /Uniek Matchday Event|Ontdek de voordelen/);
});

test("copyNaarBlokken: alle notaties voor een knop", () => {
  const knop = (regels: string, cta = "") => {
    const c = copyNaarBlokken(`Tekst.\n${regels}`, cta);
    return { label: c.blocks[0].ctaLabel, url: c.blocks[0].ctaUrl, zonder: c.knoppenZonderLink };
  };
  assert.deepEqual(knop("Button: BESTEL NU: https://psv.nl/a"), { label: "BESTEL NU", url: "https://psv.nl/a", zonder: [] });
  assert.deepEqual(knop("<BESTEL NU>: https://psv.nl/a"), { label: "BESTEL NU", url: "https://psv.nl/a", zonder: [] });
  assert.deepEqual(knop("<BESTEL TICKETS!> psv.nl/a"), { label: "BESTEL TICKETS!", url: "https://psv.nl/a", zonder: [] });
  assert.deepEqual(knop("[SHOP NU]", "https://psv.nl/shop"), { label: "SHOP NU", url: "https://psv.nl/shop", zonder: [] });
  assert.deepEqual(knop("[SHOP NU]"), { label: "SHOP NU", url: "", zonder: ["SHOP NU"] });
  assert.deepEqual(knop("(Knop: GO GO GO)\nLink: psv.nl/go"), { label: "GO GO GO", url: "https://psv.nl/go", zonder: [] });
  assert.deepEqual(knop("\uE000\uE004https://psv.nl/b\uE005Scoor je ticket\uE006\uE001"), { label: "SCOOR JE TICKET", url: "https://psv.nl/b", zonder: [] });
  // Zonder dubbele punt: met een uitroepteken, een pijl of in hoofdletters, en een link erachter.
  assert.deepEqual(knop("Scoor tickets Atlético Madrid ! https://psv.nl/a"), { label: "SCOOR TICKETS ATLÉTICO MADRID!", url: "https://psv.nl/a", zonder: [] });
  assert.deepEqual(knop("Naar de shop → psv.nl/shop"), { label: "NAAR DE SHOP", url: "https://psv.nl/shop", zonder: [] });
  assert.deepEqual(knop("SHOP NU https://psv.nl/a"), { label: "SHOP NU", url: "https://psv.nl/a", zonder: [] });
  // "Bestel hier je tickets!:" zonder link: de link achter "Link / URL CTA".
  assert.deepEqual(knop("Bestel hier je tickets!: ", "https://psv.nl/tickets"), { label: "BESTEL HIER JE TICKETS!", url: "https://psv.nl/tickets", zonder: [] });
  // Een plek voor een beeld of een veld tussen haken is geen knop, en een gewone zin met een link ook niet.
  assert.equal(copyNaarBlokken("Tekst.\n[foto]").blocks[0].heeftCta, false);
  assert.equal(copyNaarBlokken("Tekst.\nLees meer op https://psv.nl/a").blocks[0].heeftCta, false);
  assert.equal(copyNaarBlokken("Tekst.\nLet op:").blocks[0].heeftCta, false);
});

test("copyNaarBlokken: knoppen zonder eigen link krijgen de links op volgorde", () => {
  const c = copyNaarBlokken("Kom je?\n\nBUTTON: Ik ben erbij\nBUTTON: Ik kan helaas niet\nBUTTON: Meer info", ["https://psv.nl/ja", "https://psv.nl/nee"]);
  assert.deepEqual(
    c.blocks.filter((b) => b.heeftCta).map((b) => [b.ctaLabel, b.ctaUrl]),
    [
      ["IK BEN ERBIJ", "https://psv.nl/ja"],
      ["IK KAN HELAAS NIET", "https://psv.nl/nee"],
      ["MEER INFO", "https://psv.nl/ja"],
    ]
  );
  assert.deepEqual(c.knoppenOpVolgorde.map((k) => k.n), [1, 2, 1]);
  // Met één link geen melding over de volgorde.
  assert.deepEqual(copyNaarBlokken("Kom je?\n\nBUTTON: Ja\nBUTTON: Nee", "https://psv.nl/a").knoppenOpVolgorde, []);
});

test("briefNaarMail (opmaak): Phoxy Mini Club in het sjabloon Briefing MI", () => {
  const u = briefNaarMail(PHOXY_MINI_CLUB, { test: true, vandaag: VANDAAG });
  assert.equal(u.velden.gevonden, true);
  assert.equal(u.velden.doelgroep, "Phoxy Clubleden met geboortedatum tussen 1 juli 2023 en 30 juni 2024");
  assert.deepEqual(u.velden.ctaLinks, ["https://psv.nl/miniclub", "https://psv.typeform.com/to/GMH1EVf6#firstname=xxxxx&lastname=xxxxx&email=xxxxx&age=xxxxx&relatienummer=xxxxx"]);
  assert.equal(u.velden.onderwerp, "<voornaam>, meld je aan voor de Phoxy Mini Club");
  // "Zie hieronder", "Voor marketeer" en "Briefing Typeform" horen niet bij de copy.
  assert.match(u.velden.copy, /^Hoi <voornaam >,/);
  assert.doesNotMatch(u.velden.copy, /Zie hieronder|marketeer|B&D/);
  assert.deepEqual(nodig(u), []);
  assert.equal(u.opzet!.template, "phoxy");
  assert.equal(u.opzet!.aanhefText, "Hoi {VOORNAAM}");
  assert.equal(u.opzet!.phoxyCtaUrl, "https://psv.nl/miniclub");
  assert.equal(u.opzet!.blocks.find((b) => b.heeftCta)?.ctaLabel, "IK KAN HELAAS NIET");
  const letOp = u.punten.filter((p) => p.soort === "let-op").map((p) => p.tekst).join("\n");
  assert.match(letOp, /De voornaam in het onderwerp of de snippet \(<voornaam>\)/);
  assert.match(letOp, /Knop "IK KAN HELAAS NIET" heeft link 2 uit "Links" gekregen/);
});

test("briefNaarMail (opmaak): You Jump, de zin met het lidnummer gaat uit de footer", () => {
  const u = briefNaarMail({ ...YOU_JUMP, notes: `Template: Phoxy Club\n${YOU_JUMP.notes}` }, { test: true, vandaag: VANDAAG });
  assert.deepEqual(nodig(u), []);
  assert.equal(u.opzet!.disclaimerTekst, "Je ontvangt deze mail omdat je lid bent van de Phoxy Club. Het Phoxy Dagje Uit is onderdeel van je lidmaatschap.");
  assert.ok(u.punten.some((p) => /de zin met het lidnummer is weggelaten/.test(p.tekst)));
  assert.equal(u.opzet!.phoxyCtaUrl, "https://ticketshop.psv.nl/tickets/tours/phoxy-dagje-uit-bij-you-jump-26-27");
});

test("copyNaarBlokken: een link in de tekst blijft een link, met de tekst erbij", () => {
  const c = copyNaarBlokken("Lees \uE004https://psv.nl/info\uE005de voorwaarden\uE006 goed door.");
  assert.equal(c.blocks[0].content, 'Lees <a href="https://psv.nl/info">de voorwaarden</a> goed door.');
});

test("briefNaarMail (opmaak): de slotzin staat in elk template precies één keer in de mail", () => {
  for (const template of ["PSV Kaartverkoop", "PSV FANstore", "PSV Enquête", "PSV Play", "PSV 1 Pre-match"]) {
    const u = briefNaarMail({ ...FANCLUB_MM, notes: `Template: ${template}\n${FANCLUB_MM.notes}` }, { test: true });
    const html = mailUitOpzet(u.opzet!).html;
    assert.equal((html.match(/Tot ziens bij PSV - Telstar!/g) ?? []).length, 1, template);
  }
});
