import { test } from "node:test";
import assert from "node:assert/strict";

import { briefNaarMail, copyNaarBlokken, dmidVan, kiesTemplate, leesBrief, maakMailnaam, onderwerpUitTaaknaam } from "./brief";
import { KNVB_VITESSE, LOSSE_STOELTJES, REAL_MADRID, WINTERITEMS } from "./brief.fixtures";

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

test("copyNaarBlokken: KNVB, knop zonder 'Button:' en placeholders geëscapet", () => {
  const c = copyNaarBlokken(leesBrief(KNVB_VITESSE.notes).copy);
  assert.equal(c.aanhef, "Hi");
  assert.equal(c.blocks.length, 3);
  const [een, twee, drie] = c.blocks;
  assert.equal(een.ctaLabel, "BESTEL TICKETS!");
  assert.equal(een.ctaUrl, "www.psv.nl/groepsactie-vitesse");
  assert.match(een.content, /&lt;KORTINGSCODE&gt;/);
  assert.equal((een.content.match(/<br><br>/g) ?? []).length, 2);
  assert.equal(twee.ctaLabel, "ALLE INFORMATIE");
  assert.match(twee.content, /^Belangrijk!/);
  assert.match(twee.content, /&lt;kortingscode&gt;/);
  assert.equal(drie.content, "Hopelijk tot ziens bij PSV - Vitesse!");
  assert.equal(drie.heeftCta, false);
  assert.equal(c.afsluiting, undefined);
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
