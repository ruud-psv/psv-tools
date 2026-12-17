import { test } from "node:test";
import assert from "node:assert/strict";

import {
  briefNaarMail,
  copyNaarBlokken,
  dmidVan,
  fotosVoorBd,
  kiesTemplate,
  templateUitMaileonNaam,
  leesBrief,
  lijktEngels,
  maakMailnaam,
  onderwerpUitTaaknaam,
} from "./brief";
import {
  BEKER_MORGEN,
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
  // Het ingevoegde beeld onder "Header" is een bijlage, geen tekst: dat zet `zetBeelden` in de mail.
  assert.equal(v.header, "");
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

test("copyNaarBlokken: een slotzin met ondertekening, en een slotzin vóór de groet, horen bij de afsluiting", () => {
  const knop = "Button: KOOP TICKETS: https://www.psv.nl/tickets";
  const metOndertekening = copyNaarBlokken(`Hoi [voornaam],\n\nJong PSV speelt thuis.\n\n${knop}\n\nTot in De Herdgang!\n\nPSV`);
  assert.equal(metOndertekening.blocks.length, 1);
  assert.equal(metOndertekening.blocks[0].ctaLabel, "KOOP TICKETS");
  assert.equal(metOndertekening.afsluiting, "Tot in De Herdgang!<br><br>PSV");

  const inEen = copyNaarBlokken(`Tekst.\n\n${knop}\n\nTot in het Philips Stadion!\nTeam PSV`);
  assert.equal(inEen.afsluiting, "Tot in het Philips Stadion!<br>Team PSV");

  const voorGroet = copyNaarBlokken(`Tekst.\n\n${knop}\n\nTot ziens!\n\nMet sportieve groet,\nPSV`);
  assert.equal(voorGroet.blocks.length, 1);
  assert.equal(voorGroet.afsluiting, "Tot ziens!<br><br>Met sportieve groet,<br>PSV");

  // Een gewone laatste alinea blijft tekst.
  const gewoon = copyNaarBlokken(`Tekst.\n\n${knop}\n\nTot en met zondag kun je tickets kopen.`);
  assert.equal(gewoon.afsluiting, undefined);
  assert.equal(gewoon.blocks.length, 2);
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
  // De footer eindigde zonder punt: die zet PSV Tools erachter.
  assert.equal(u.opzet.disclaimerTekst, "Je ontvangt deze e-mail omdat je een ticket hebt gekocht voor Real Madrid - PSV.");
  assert.equal(u.opzet.heeftAfsluitRegel, true);
  assert.equal(u.onderwerp, "🎟️ Belangrijke ticketinformatie Real Madrid - PSV");

  const nodig = soorten(u.punten, "nodig");
  assert.equal(nodig.length, 1);
  assert.match(nodig[0], /Tussenvoegsel/);
  const letOp = soorten(u.punten, "let-op").join("\n");
  assert.match(letOp, /Opt-in is leeg/);
  assert.match(letOp, /Ja \/ Nee/);
  assert.doesNotMatch(letOp, /link naar een header/);
  assert.match(letOp, /geboortedatum/);
  // Het beeld onder "Header" is geen foto voor B&D: het mag de header worden.
  assert.deepEqual(u.beeldenInBrief, []);

  // Taal: een punt achter de footer en een alinea, een dubbele punt vóór de dynamische velden.
  const verbeterd = soorten(u.punten, "verbeterd");
  assert.deepEqual(verbeterd, [
    'Punt aan het eind (footer, copy): "…Real Madrid - PSV." en "…te vullen waar nodig."',
    'Dubbele punt vóór een lijst (copy): "…geregistreerd als jouw persoonsgegevens:"',
  ]);
  const tekst = u.opzet.blocks.map((b) => b.content).join("\n");
  assert.match(tekst, /als jouw persoonsgegevens:<br><br><b>Relatienummer:<\/b>/);
  assert.match(tekst, /aan te vullen waar nodig\.$/m);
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

test("briefNaarMail: een variant (Kaartverkoop Vrouwen) heeft de regels van Kaartverkoop, met de naam voor Maileon", () => {
  const metTemplate = (regel: string) => ({ ...REAL_MADRID, notes: `${regel}\n${REAL_MADRID.notes}` });
  const vrouwen = briefNaarMail(metTemplate("Template: Kaartverkoop Vrouwen"), { test: true, vandaag: VANDAAG });
  assert.equal(vrouwen.opzet?.template, "kaartverkoop");
  assert.equal(vrouwen.opzet?.templateNaam, "Kaartverkoop Vrouwen");
  assert.equal(briefNaarMail(metTemplate("Template: PSV Kaartverkoop Vrouwen"), { test: true }).opzet?.templateNaam, "PSV Kaartverkoop Vrouwen");
  // Het template zelf is geen variant.
  assert.equal(briefNaarMail(metTemplate("Template: PSV Kaartverkoop"), { test: true }).opzet?.templateNaam, undefined);
  assert.equal(briefNaarMail(REAL_MADRID, { test: true }).opzet?.templateNaam, undefined);
  // De naam voor Maileon komt niet in de staat van de Mail Builder.
  assert.ok(!("templateNaam" in mailUitOpzet(vrouwen.opzet!).state));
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

test("briefNaarMail (opmaak): Flash sale, vet blijft vet, [SHOP NU] zonder link is een knop met een let op", () => {
  const u = briefNaarMail(kaartverkoop(FLASH_SALE), { test: true, vandaag: VANDAAG });
  assert.equal(u.velden.snippet, "1 dag eerder toegang. Profiteer nu al van 25% korting op geselecteerde trainingsitems.");
  assert.match(u.opzet!.blocks[0].content, /<b>25% korting op geselecteerde items uit de trainingscollectie<\/b>/);
  assert.equal(u.opzet!.blocks[0].ctaLabel, "SHOP NU");
  // Een knop zonder link komt er toch in: de link kan later.
  assert.ok(soorten(u.punten, "let-op").some((t) => /Knop "SHOP NU" heeft nog geen link/.test(t)));
  assert.ok(!nodig(u).some((t) => /SHOP NU/.test(t)));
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
  // Na "Button:" met de link direct achter het label: "https" hoort niet bij het label.
  assert.deepEqual(knop("BUTTON: Scoor tickets met korting https://psv.nl/a"), { label: "SCOOR TICKETS MET KORTING", url: "https://psv.nl/a", zonder: [] });
  assert.deepEqual(knop("Knop: Shop nu! → www.psvfanstore.nl/sale"), { label: "SHOP NU!", url: "www.psvfanstore.nl/sale", zonder: [] });
  // "Bestel hier je tickets!:" zonder link: de link achter "Link / URL CTA".
  assert.deepEqual(knop("Bestel hier je tickets!: ", "https://psv.nl/tickets"), { label: "BESTEL HIER JE TICKETS!", url: "https://psv.nl/tickets", zonder: [] });
  assert.deepEqual(knop("BUTTON: Scoor tickets!:", "https://psv.nl/tickets"), { label: "SCOOR TICKETS!", url: "https://psv.nl/tickets", zonder: [] });
  // Een adres zonder http of www achter "Button: LABEL:", of een plek voor de link die nog moet komen.
  assert.deepEqual(knop("Button: SHOP NU: psv.nl/sale"), { label: "SHOP NU", url: "https://psv.nl/sale", zonder: [] });
  assert.deepEqual(knop("BUTTON: Laat je mening horen! : (link enquete)"), { label: "LAAT JE MENING HOREN!", url: "", zonder: ["LAAT JE MENING HOREN!"] });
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

/* ---------- Testrun 8 december: kopieën van het productiebord ---------- */

const img = (gid: string, naam: string) =>
  `<img src="https://asanausercontent.com/x" data-asana-gid="${gid}" data-asana-type="attachment" alt="${naam}" />`;

/** "Zien we je morgen?": knop met dubbele punt en zonder link, "<naam>" in de aanhef, het ontwerp in de copy geplakt. */
function zienWeJeMorgen(copy: string, cta = '<a href="https://ticketshop.psv.nl/nl-NL/categories/PSV-1">https://ticketshop.psv.nl/nl-NL/categories/PSV-1</a>') {
  return {
    naam: "Duplicaat van TEST | TICKETING | PSV - Vitesse | Zien we je morgen? | E-mail",
    notes: "Template: PSV Kaartverkoop\nTEST-METADATA: DMID26-23688 | Exploitatie: MKT, TICKETING",
    dueOn: "2026-12-15",
    htmlNotes:
      "<body>TEST-METADATA: DMID26-23688 | Exploitatie: MKT, TICKETING\n\n<h2>💻 CONTENT BRIEF </h2><hr/><table>" +
      "<tr><td>Doelgroepen</td><td>Ticketing opt-ins zonder ticket</td></tr>" +
      "<tr><td>Opt-in(s)</td><td>PSV Ticketing</td></tr>" +
      `<tr><td>Link / URL CTA</td><td>${cta}</td></tr>` +
      "<tr><td>Dynamic content?</td><td><s>Ja /</s> Nee </td></tr></table>" +
      "<h2><strong>Copy (Briefing) </strong></h2>\n<hr/><strong>Onderwerp</strong>\nDe aftrap van ons bekeravontuur!\n\n" +
      "<strong>Snippet </strong>\n<hr/>Ben jij bij ons eerste duel?\n\n<strong>Copy</strong>\n\n" +
      copy +
      "\n\n<strong>Footer</strong>\n<hr/>Je ontvangt deze e-mail omdat je hebt aangegeven dat je interesse hebt in PSV Kaartverkoop\n<hr/>" +
      `<h2>🖼️ CREATIVE BRIEF</h2><hr/><table><tr><td>Beeld</td><td>Speler in actie\n\n${img("902", "speler-actie.jpg")}</td></tr>` +
      `<tr><td>Copy</td><td>Zien we je morgen?</td></tr></table>\n${img("903", "Beker Ticketing - Figma 02.jpg")}</body>`,
  };
}

test("briefNaarMail (testrun): ingeplakt ontwerp, knop zonder link en <naam> in de aanhef", () => {
  const u = briefNaarMail(
    zienWeJeMorgen(
      "Hi &lt;naam&gt;,\n\nMorgen start ons bekeravontuur! Scoor jouw tickets al vanaf €15.\n\nBUTTON: Scoor tickets!:\n\nTot ziens bij PSV - Vitesse!\n\n" +
        img("901", "Beker Ticketing - Figma 01.jpg")
    ),
    { test: true, vandaag: "2026-12-08" }
  );
  assert.deepEqual(nodig(u), []);
  assert.equal(u.opzet!.aanhefText, "Hi {VOORNAAM}");
  const knop = u.opzet!.blocks.find((b) => b.heeftCta)!;
  assert.equal(knop.ctaLabel, "SCOOR TICKETS!");
  assert.equal(knop.ctaUrl, "https://ticketshop.psv.nl/nl-NL/categories/PSV-1");
  assert.equal(u.opzet!.afsluitRegel, "Tot ziens bij PSV - Vitesse!");
  // Het ingeplakte ontwerp staat niet als link in de mail, en mag de header worden; de foto in "Beeld" niet.
  const html = mailUitOpzet(u.opzet!).html;
  assert.doesNotMatch(html, /app\.asana\.com|get_asset/);
  assert.match(html, /Hi \[\[% contact 'FIRSTNAME' 'PSV-fan'\]\],/);
  assert.deepEqual(u.beeldenInBrief, ["902"]);
  assert.doesNotMatch(u.punten.map((p) => p.tekst).join("\n"), /Geen knop gevonden/);
});

test("briefNaarMail (testrun): een plek voor een zin of een link is nog in te vullen", () => {
  const copy =
    "Hi (voornaam),\n\nLeuk dat je erbij was! PSV <em>(.... zin over uitslag wedstrijd).</em>\n\n" +
    "BUTTON: Laat je mening horen! : (link enquete)\n\nVul de enquête in via (link enquete).";
  const zonderCta = briefNaarMail(zienWeJeMorgen(copy, "Link naar enquete"), { test: true, vandaag: "2026-12-08" });
  const punten = nodig(zonderCta).join("\n");
  assert.match(punten, /Nog in te vullen: \(\.\.\.\. zin over uitslag wedstrijd\), \(link enquete\)\./);
  // De knop zelf houdt niets tegen: een "let op".
  assert.doesNotMatch(punten, /Knop "LAAT JE MENING HOREN!"/);
  assert.match(soorten(zonderCta.punten, "let-op").join("\n"), /Knop "LAAT JE MENING HOREN!" heeft nog geen link/);

  // Met een link achter "Link / URL CTA" krijgt de knop die, met een "let op".
  const metCta = briefNaarMail(zienWeJeMorgen(copy, "https://psv.nl/enquete"), { test: true, vandaag: "2026-12-08" });
  assert.equal(metCta.opzet!.blocks.find((b) => b.heeftCta)!.ctaUrl, "https://psv.nl/enquete");
  assert.match(metCta.punten.map((p) => p.tekst).join("\n"), /Knop "LAAT JE MENING HOREN!" had als link "\(link enquete\)"/);
});

test("briefNaarMail (testrun): PEC Zwolle, (AANTAL) is nog in te vullen en de knop heeft de link achter het label", () => {
  const cta = "https://ticketshop.psv.nl/nl-NL/categories/PSV-1";
  const u = briefNaarMail(
    zienWeJeMorgen(
      "Als trouwe seizoenkaarthouder (SCC) hebben we een speciale actie voor je: scoor (AANTAL) extra tickets met 50% korting!\n\n" +
        `BUTTON: <em>Scoor tickets met korting <a href="${cta}">${cta}</a></em>\n\n` +
        "Tot ziens bij PSV - PEC Zwolle!"
    ),
    { test: true, vandaag: "2026-12-08" }
  );
  assert.ok(nodig(u).includes("Nog in te vullen: (AANTAL)."));
  const knop = u.opzet!.blocks.find((b) => b.heeftCta)!;
  assert.equal(knop.ctaLabel, "SCOOR TICKETS MET KORTING");
  assert.equal(knop.ctaUrl, cta);
  assert.doesNotMatch(u.punten.map((p) => p.tekst).join("\n"), /HTTPS|had als link/);
});

test("briefNaarMail (testrun): hoofdletters tussen haken zijn nog in te vullen, afkortingen niet", () => {
  const punten = (copy: string) => nodig(briefNaarMail(zienWeJeMorgen(copy), { test: true, vandaag: "2026-12-08" })).join("\n");
  assert.match(punten("Je betaalt [BEDRAG] per ticket, de aftrap is om (TIJD AFTRAP) uur."), /Nog in te vullen: \[BEDRAG\], \(TIJD AFTRAP\)\./);
  assert.match(punten("De datum is nog (TBD)."), /Nog in te vullen: \(TBD\)\./);
  assert.doesNotMatch(punten("Seizoenkaarthouders (SCC) van PSV (PSV) spelen in de beker (KNVB) en Europa (UEFA)."), /Nog in te vullen/);
});

test("briefNaarMail (testrun): een andere plek in de aanhef is nog in te vullen en blijft zichtbaar", () => {
  const u = briefNaarMail(zienWeJeMorgen("Hoi &lt;naam kind&gt;,\n\nTot morgen!"), { test: true, vandaag: "2026-12-08" });
  assert.equal(u.opzet!.aanhefText, "Hoi &lt;naam kind&gt;");
  assert.match(nodig(u).join("\n"), /Nog in te vullen: <naam kind>/);
});

test("briefNaarMail (testbord): Button 1: en Button 2 : worden allebei een knop", () => {
  const twente = "https://www.psv.nl/ticketinfo/veelgestelde-vragen/informatie-psv-fc-twente-14022027";
  const plus = "https://acties.psv.nl/psv-plus-launch";
  const u = briefNaarMail(
    zienWeJeMorgen(
      "Hi PSV-supporter,\n\nKlik hieronder om jouw persoonlijke verkoopmoment te lezen.\n\n" +
        `<strong>Button 1:</strong> Bekijk verkoopmomenten: <a href="${twente}">${twente}</a>\n\n` +
        "Word member van Mijn PSV+ en profiteer van voorrang bij de ticketverkoop.\n\n" +
        `<strong>Button 2</strong> : Word member: <a href="${plus}">${plus}</a>\n\n` +
        "Tot ziens in het Philips Stadion!",
      "FAQ FC Twente (linkje volgt)"
    ),
    { test: true, vandaag: "2026-12-08" }
  );
  const knoppen = u.opzet!.blocks.filter((b) => b.heeftCta).map((b) => [b.ctaLabel, b.ctaUrl]);
  assert.deepEqual(knoppen, [
    ["BEKIJK VERKOOPMOMENTEN", twente],
    ["WORD MEMBER", plus],
  ]);
  assert.doesNotMatch(u.opzet!.blocks.map((b) => b.content).join(""), /Button/);
  assert.ok(!u.punten.some((p) => /Geen knop gevonden/.test(p.tekst)));
});

test("briefNaarMail (testbord): Button 1: zonder link krijgt de link van Link / URL CTA; LINK FAQ eronder is geen tekst", () => {
  const faq = "https://www.psv.nl/ticketinfo/veelgestelde-vragen/informatie-psv-fc-twente-14022027";
  const u = briefNaarMail(
    zienWeJeMorgen(
      "Hi PSV-supporter,\n\nKlik hieronder om alle verkoopinformatie te lezen.\n\nButton 1: Bekijk verkoopmomenten\nLINK FAQ &gt;  FC Twente\n\nTot ziens in het Philips Stadion!",
      `FAQ FC Twente\n\n<a href="${faq}">${faq}</a>`
    ),
    { test: true, vandaag: "2026-12-08" }
  );
  const knop = u.opzet!.blocks.find((b) => b.heeftCta)!;
  assert.equal(knop.ctaLabel, "BEKIJK VERKOOPMOMENTEN");
  assert.equal(knop.ctaUrl, faq);
  assert.ok(!u.opzet!.blocks.some((b) => b.titel?.includes("Button")));
  assert.doesNotMatch(u.opzet!.blocks.map((b) => b.content).join(""), /LINK FAQ/);
  assert.match(soorten(u.punten, "let-op").join("\n"), /Knop "BEKIJK VERKOOPMOMENTEN" had als link "LINK FAQ > FC Twente"/);
});

test("briefNaarMail (testbord): een fanmail begint altijd met de voornaam, Business volgt de brief", () => {
  const met = (copy: string, template = "PSV Kaartverkoop") => {
    const taak = zienWeJeMorgen(`${copy}\n\nTot morgen in het Philips Stadion!`);
    return briefNaarMail({ ...taak, notes: taak.notes.replace("Template: PSV Kaartverkoop", `Template: ${template}`) }, { test: true, vandaag: "2026-12-08" });
  };
  assert.equal(met("Hi,\n\nWe zien je graag.").opzet!.aanhefText, "Hi {VOORNAAM}");
  const supporter = met("Hi PSV-supporter,\n\nWe zien je graag.");
  assert.equal(supporter.opzet!.aanhefText, "Hi {VOORNAAM}");
  assert.ok(supporter.punten.some((p) => p.soort === "verbeterd" && /"Hi PSV-supporter" werd "Hi \[voornaam\]"/.test(p.tekst)));
  assert.equal(met("Hoi John,\n\nWe zien je graag.").opzet!.aanhefText, "Hoi {VOORNAAM}");
  assert.equal(met("Hi PSV-supporter,\n\nWe zien je graag.", "PSV Partnerships").opzet!.aanhefText, "Hi {VOORNAAM}");
  const business = met("Beste relatie,\n\nWe zien je graag.", "PSV Business");
  assert.equal(business.opzet!.template, "business");
  assert.equal(business.opzet!.aanhefText, "Beste relatie");
});

test("fotosVoorBd: alleen de beelden in de rij Beeld van de Creative Brief", () => {
  const asset = (id: string) => `https://app.asana.com/app/asana/-/get_asset?asset_id=${id}`;
  const tekst = [
    "Copy",
    "Tekst",
    asset("1"),
    "🖼️ CREATIVE BRIEF",
    "Asset",
    "Mailheader / Banmail",
    "Beeld",
    "Logo psv x vitesse",
    "",
    asset("2"),
    "Copy",
    "Thanks for your support!",
    "",
    asset("3"),
    "BeeldJPG/PNG/WebP. Aspect ratio 2:1.",
    asset("4"),
  ].join("\n");
  assert.deepEqual(fotosVoorBd(tekst), ["2", "4"]);
});

test("lijktEngels: Engelse copy, niet een Nederlandse met een Engels woord", () => {
  assert.equal(
    lijktEngels(
      "We're curious to hear about your visit. Your feedback helps us improve the matchday experience. Please take a moment to complete our survey. As a thank you, enjoy 25% off and see you soon with your friends."
    ),
    true
  );
  assert.equal(lijktEngels("Wij zijn benieuwd hoe jij jouw bezoek hebt ervaren. Thanks voor je support en tot ziens bij de volgende wedstrijd!"), false);
});

test("briefNaarMail (testrun): Engelse copy krijgt een 'let op' over de vaste teksten van het template", () => {
  const u = briefNaarMail(
    zienWeJeMorgen(
      "<strong><u>Share your matchday experience</u></strong>\nWe're curious to hear about your visit to the Philips Stadion. Your feedback helps us improve the matchday experience for supporters. Please take a moment to complete our short survey.\n\nBUTTON: Get your tickets: https://ticketshop.psv.nl/nl-NL/categories/PSV-1\n\nHopefully we'll see you again at PSV soon! Enjoy the match and thanks for your support."
    ),
    { test: true, vandaag: "2026-12-08" }
  );
  assert.match(u.punten.map((p) => p.tekst).join("\n"), /De copy is Engels/);
});

test("maakMailnaam: inkorten op een spatie, zodat PSV-Vitesse heel blijft", () => {
  const naam = maakMailnaam({
    label: "PSV Kaartverkoop",
    taaknaam: "Duplicaat van TEST | TICKETING | KNVB Beker | PSV - Vitesse | E-mail | Opvolging codes gebruikt/nieuwe ticketkopers NL",
    dmid: "DMID26-22104",
    test: true,
    uniek: "07067",
  });
  assert.equal(naam, "TEST 07067 PSV Kaartverkoop - KNVB Beker - DMID26-22104");
  const zienWe = maakMailnaam({ label: "PSV Kaartverkoop", taaknaam: "TICKETING | PSV - Vitesse | Zien we je morgen? | E-mail", dmid: "DMID26-23688", test: true, uniek: "07071" });
  assert.equal(zienWe, "TEST 07071 PSV Kaartverkoop - PSV-Vitesse Zien we - DMID26-23688");
  // Zonder spatie in het stuk: op een streepje, en nooit langer dan het advies.
  const lang = maakMailnaam({ label: "PSV Kaartverkoop", taaknaam: "TICKETING | Supercalifragilistisch-expialidocious-wedstrijd", dmid: "DMID26-1", test: true, uniek: "12345" });
  assert.ok(lang.length <= 64, lang);
});

/* ---------- Taal ---------- */

test("briefNaarMail: taalfouten uit de brief verbeterd in de mail, en gemeld", () => {
  const u = briefNaarMail(BEKER_MORGEN, { test: true, vandaag: VANDAAG });
  assert.ok(u.opzet);
  assert.equal(u.onderwerp, "De aftrap van ons avontuur in de Eurojackpot KNVB Beker! 🏆");
  assert.equal(u.opzet.heroAlt, "De aftrap van ons avontuur in de Eurojackpot KNVB Beker!");
  assert.equal(
    u.opzet.blocks[0].content,
    "Morgen start ons bekeravontuur! 🏆 We nemen het om 21.00 uur in ons eigen stadion op tegen Vitesse voor een plek in de volgende ronde van de Eurojackpot KNVB Beker. De winnaar treft daarin FC Eindhoven.<br><br>Samen op jacht naar de beker. Ben jij erbij? Scoor jouw tickets al vanaf € 15."
  );
  assert.equal(u.opzet.blocks[0].ctaLabel, "SCOOR TICKETS!");
  assert.equal(u.opzet.afsluitRegel, "Tot ziens bij PSV - Vitesse!");
  assert.equal(u.opzet.disclaimerTekst, "Je ontvangt deze e-mail omdat je hebt aangegeven dat je interesse hebt in PSV Kaartverkoop.");

  assert.deepEqual(soorten(u.punten, "verbeterd"), [
    'Aanhef met de voornaam uit Maileon, en "PSV-fan" als die er niet is: "Hi [voornaam]" staat boven de mail',
    'Spatie rond een emoji (onderwerp, copy): "…de Eurojackpot KNVB Beker! 🏆" en "Morgen start ons bekeravontuur! 🏆 We nemen het om…"',
    'Bedrag zoals in het Rood-Witte Boekje (copy): "…jouw tickets al vanaf € 15."',
    'Punt aan het eind (footer): "…hebt in PSV Kaartverkoop."',
  ]);
  // Geen aanhef in de brief: een fanmail krijgt er toch een met de voornaam.
  assert.equal(u.opzet.aanhefText, "Hi {VOORNAAM}");
  // Een verbetering houdt het concept niet tegen.
  assert.deepEqual(soorten(u.punten, "nodig"), []);
});

test("copyNaarBlokken: een punt achter een gewone alinea, niet achter titel, knop of opsomming", () => {
  const copy = [
    "Hoi John,",
    "",
    "Dit wordt een avond om nooit te vergeten",
    "",
    "Wat je krijgt",
    "Een plek op de tribune en een drankje vooraf",
    "",
    "Dit zit er allemaal bij",
    "",
    "- een ticket",
    "- een sjaal",
    "",
    "Bestel je tickets op tijd, want de vorige keer was het stadion snel uitverkocht",
    "Button: BESTEL TICKETS: https://www.psv.nl/tickets",
    "",
    "Tot ziens",
    "",
    "Tot ziens in het Philips Stadion",
  ].join("\n");
  const u = copyNaarBlokken(copy, []);
  assert.deepEqual(
    u.blocks.map((b) => [b.titel ?? "", b.content, b.ctaLabel]),
    [
      ["", "Dit wordt een avond om nooit te vergeten.", ""],
      // De titel blijft zonder punt, de opsomming ook; de alinea vóór de opsomming krijgt een dubbele punt.
      [
        "Wat je krijgt",
        "Een plek op de tribune en een drankje vooraf.<br><br>Dit zit er allemaal bij:<br><br>• een ticket<br>• een sjaal<br><br>Bestel je tickets op tijd, want de vorige keer was het stadion snel uitverkocht.",
        "BESTEL TICKETS",
      ],
      // Twee woorden is te kort voor een punt: dat is eerder een kopje.
      ["", "Tot ziens", ""],
    ]
  );
  assert.equal(u.afsluiting, "Tot ziens in het Philips Stadion");
  assert.equal(u.verbeteringen.length, 4);
});

test("templateUitMaileonNaam: de soort bij een naam uit Maileon, en of het een variant is", () => {
  assert.deepEqual(templateUitMaileonNaam("TEMPLATE - Kaartverkoop"), { template: "kaartverkoop", variant: false });
  assert.deepEqual(templateUitMaileonNaam("TEMPLATE - Kaartverkoop Vrouwen"), { template: "kaartverkoop", variant: true });
  assert.deepEqual(templateUitMaileonNaam("TEMPLATE - Pre-match - PSV 1"), { template: "prematch", variant: false });
  assert.deepEqual(templateUitMaileonNaam("TEMPLATE - Pre-match - PSV Vrouwen"), { template: "prematchvrouwen", variant: false });
  assert.deepEqual(templateUitMaileonNaam("TEMPLATE - PSV Business - Business-update"), { template: "business", variant: true });
  // PSV Play vult PSV Tools niet uit Maileon; een losse naam hoort nergens bij.
  assert.equal(templateUitMaileonNaam("TEMPLATE - PSV Play"), null);
  assert.equal(templateUitMaileonNaam("Nieuwsbrief"), null);
});

test("kiesTemplate: een naam uit Maileon in de regel Template, met de variant als templateNaam", () => {
  assert.equal(kiesTemplate({ naam: "Iets", notes: "MAIL BRIEFER: Exploitatie: PSV1 | Template: TEMPLATE - Pre-match - PSV 1 | Aangevraagd" })?.template, "prematch");
  const variant = kiesTemplate({ naam: "Iets", notes: "Template: TEMPLATE - Business - Business-update" });
  assert.deepEqual([variant?.template, variant?.naam], ["business", "TEMPLATE - Business - Business-update"]);
  // Een andere naam voor de soort zelf blijft gewoon die soort.
  assert.equal(kiesTemplate({ naam: "Iets", notes: "Template: Ticketing" })?.template, "kaartverkoop");
});
