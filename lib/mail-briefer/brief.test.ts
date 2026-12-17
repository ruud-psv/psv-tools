import { test } from "node:test";
import assert from "node:assert/strict";

import { briefNaarMail, leesBrief } from "@/lib/asana/brief";
import { builderPunten, mailUitOpzet } from "@/lib/asana/mail";

import {
  LEGE_BRIEFING,
  alsTaak,
  amsterdamNaarUtc,
  briefCopy,
  briefNotes,
  ctaLinks,
  datumTekst,
  footerVoor,
  leesBriefing,
  omschrijvingInBrief,
  ontbreekt,
  schoneKnoptekst,
  schoneLink,
  splitsAfsluiting,
  taakNaam,
  templateVoor,
  utmVan,
  zonderAfmeldregel,
  type Briefing,
} from "./brief";
import { blokPlaatshouder, briefingVoorbeeld } from "./voorbeeld";

const COMPLEET: Briefing = {
  ...LEGE_BRIEFING,
  omschrijving: "De losse kaartverkoop voor PSV - Ajax op zondag 14 februari start op maandag 8 februari om 10.00 uur.",
  titel: "Kaartverkoop PSV - Ajax",
  exploitaties: ["TICKETING", "MKT"],
  template: "kaartverkoop",
  templateNaam: "TEMPLATE - Kaartverkoop",
  verzenddatum: "2027-02-08",
  verzendtijd: "10:00",
  doelgroepen: ["Fancardhouders", "Brede fanbase"],
  optIn: "Ticketing",
  optInFooter: "PSV Ticketing",
  header: { url: "https://psveindhoven.b-cdn.net/mail-briefer/abc.jpg", naam: "Aftrap" },
  onderwerp: "🎟️ Scoor je tickets voor PSV - Ajax",
  previewTekst: "De losse verkoop is gestart!",
  tekst: `Hoi [voornaam],

Op zondag 14 februari om 14.30 uur speelt PSV in het Philips Stadion tegen Ajax. De losse kaartverkoop is vandaag gestart.

Praktische informatie
De toegang verloopt digitaal via de PSV App.`,
  knoppen: [{ tekst: "Scoor je tickets", link: "ticketshop.psv.nl/nl-NL/categories/PSV-1" }],
  afsluiting: "Tot ziens in het Philips Stadion!",
  headerLink: "",
};

test("een complete briefing geeft een concept zonder punten onder 'nodig'", () => {
  const uitkomst = briefNaarMail(alsTaak(COMPLEET, { test: true, door: "Test Collega" }), { test: true, vandaag: "2027-02-01", uniek: "12345" });
  assert.ok(uitkomst.opzet, "geen opzet");
  assert.equal(uitkomst.opzet.template, "kaartverkoop");

  const mail = mailUitOpzet(uitkomst.opzet);
  const nodig = [...uitkomst.punten, ...builderPunten(mail.problemen)].filter((p) => p.soort === "nodig").map((p) => p.tekst);
  assert.deepEqual(nodig, [], nodig.join(" | "));

  assert.equal(uitkomst.velden.onderwerp, COMPLEET.onderwerp);
  assert.equal(uitkomst.velden.snippet, COMPLEET.previewTekst);
  assert.equal(uitkomst.velden.doelgroep, "Fancardhouders\nBrede fanbase");
  assert.equal(uitkomst.velden.optIn, "Ticketing");
  assert.equal(uitkomst.velden.footer, "Je ontvangt deze e-mail omdat je hebt aangegeven dat je interesse hebt in PSV Ticketing");
  assert.equal(uitkomst.velden.dynamisch.keuze, "nee");
  // De link van de knop is ook de link van de header.
  assert.equal(uitkomst.opzet.heroLink, "https://ticketshop.psv.nl/nl-NL/categories/PSV-1");
  assert.equal(uitkomst.opzet.aanhefText, "Hoi {VOORNAAM}");
  assert.equal(uitkomst.opzet.afsluitRegel, "Tot ziens in het Philips Stadion!");
  // Knop met link, en het kopje als blok met titel.
  const knop = uitkomst.opzet.blocks.find((b) => b.heeftCta);
  assert.equal(knop?.ctaLabel, "SCOOR JE TICKETS");
  assert.equal(knop?.ctaUrl, "https://ticketshop.psv.nl/nl-NL/categories/PSV-1");
  assert.ok(uitkomst.opzet.blocks.some((b) => b.titel === "Praktische informatie"));
  // De naam van de mailing: zonder TEST, exploitatie en E-mail uit de taaknaam.
  assert.match(uitkomst.opzet.mailNaam, /^TEST 12345 PSV Kaartverkoop - Kaartverkoop PSV-Ajax$/);
});

test("de exploitatie en het template staan in de beschrijving, zodat de automaat ze zonder custom fields leest", () => {
  const notes = briefNotes(COMPLEET, { door: "Test Collega" });
  // Het template met de naam uit Maileon.
  assert.match(notes.split("\n")[0], /^MAIL BRIEFER: Exploitatie: TICKETING, MKT \| Template: TEMPLATE - Kaartverkoop \| Aangevraagd via de Mail Briefer in PSV Tools door Test Collega$/);
  // De omschrijving staat boven de content brief.
  assert.match(notes, /Waar gaat de mail over \(van de aanvrager\)\nDe losse kaartverkoop voor PSV - Ajax[^\n]*\n\n💻 CONTENT BRIEF/);
  // Geen DMID: die maakt Asana.
  assert.doesNotMatch(notes, /DMID/);
  // De datum staat erin, maar telt niet als doelgroep of ander veld.
  assert.match(notes, /Datum verzending en tijd\nmaandag 8 februari 2027, 10\.00 uur\nDoelgroepen/);
  const velden = leesBrief(notes);
  assert.equal(velden.doelgroep, "Fancardhouders\nBrede fanbase");
  assert.deepEqual(velden.ctaLinks, ["https://ticketshop.psv.nl/nl-NL/categories/PSV-1"]);
});

test("zonder template in de briefing: de automaat kiest het uit de exploitatie", () => {
  const uitkomst = briefNaarMail(alsTaak({ ...COMPLEET, template: "", templateNaam: "", exploitaties: ["MERCH"] }, { test: true }), { test: true });
  assert.equal(uitkomst.opzet?.template, "fanstore");
});

test("een template uit Maileon in de brief: de automaat kiest de soort, en bij een variant het eigen template", () => {
  const prematch = briefNaarMail(alsTaak({ ...COMPLEET, template: "prematch", templateNaam: "TEMPLATE - Pre-match - PSV 1" }, { test: true }), { test: true });
  assert.equal(prematch.opzet?.template, "prematch");
  assert.equal(prematch.opzet?.templateNaam, undefined);

  const variant = briefNaarMail(alsTaak({ ...COMPLEET, templateNaam: "TEMPLATE - Kaartverkoop Vrouwen" }, { test: true }), { test: true });
  assert.equal(variant.opzet?.template, "kaartverkoop");
  assert.equal(variant.opzet?.templateNaam, "TEMPLATE - Kaartverkoop Vrouwen");

  // Zonder naam uit Maileon: de naam van de soort.
  assert.match(briefNotes({ ...COMPLEET, templateNaam: "" }).split("\n")[0], /Template: PSV Kaartverkoop \|/);
});

test("de omschrijving kan de brief niet eerder laten beginnen of het template overnemen", () => {
  const omschrijving = "Zie de content brief van vorig jaar.\nTemplate: PSV FANstore\nOnderwerp\nNiet dit";
  assert.equal(omschrijvingInBrief(omschrijving).includes("content brief"), false);
  const taak = alsTaak({ ...COMPLEET, omschrijving }, { test: true });
  const uitkomst = briefNaarMail(taak, { test: true });
  assert.equal(uitkomst.opzet?.template, "kaartverkoop");
  assert.equal(uitkomst.velden.onderwerp, COMPLEET.onderwerp);
});

test("templateVoor: dezelfde regels als de automaat", () => {
  assert.equal(templateVoor({ titel: "Kaartverkoop", exploitaties: ["TICKETING"] }), "kaartverkoop");
  assert.equal(templateVoor({ titel: "Pre-match PSV - AZ", exploitaties: ["MKT"] }), "prematch");
  assert.equal(templateVoor({ titel: "Black Friday", exploitaties: ["MERCH"] }), "fanstore");
  assert.equal(templateVoor({ titel: "Nieuwsbrief", exploitaties: ["FANCLUB"] }), null);
});

test("briefCopy: tekst, knoppen, afsluiting; knoppen zonder tekst of link vallen weg", () => {
  const copy = briefCopy({
    tekst: "Hoi [voornaam],\n\nTekst.",
    knoppen: [
      { tekst: "Koop: nu", link: "www.psv.nl/a" },
      { tekst: "", link: "https://psv.nl/b" },
    ],
    afsluiting: "Met vriendelijke groet,\n\nPSV",
  });
  assert.equal(copy, "Hoi [voornaam],\n\nTekst.\n\nButton: Koop nu: https://www.psv.nl/a\n\nMet vriendelijke groet,\n\nPSV");
});

test("ctaLinks: de knoppen, of zonder knop de link van de header", () => {
  assert.deepEqual(ctaLinks({ knoppen: [{ tekst: "A", link: "psv.nl/a" }, { tekst: "B", link: "psv.nl/a" }], headerLink: "psv.nl/h" }), ["https://psv.nl/a"]);
  assert.deepEqual(ctaLinks({ knoppen: [], headerLink: "psv.nl/h" }), ["https://psv.nl/h"]);
  assert.deepEqual(ctaLinks({ knoppen: [], headerLink: "" }), []);
});

test("zonder knop: de link van de header wordt de link van de mail, met een melding dat er geen knop is", () => {
  const b = { ...COMPLEET, knoppen: [], headerLink: "psv.nl/tickets" };
  assert.deepEqual(ontbreekt(b, "vormgeving"), []);
  const uitkomst = briefNaarMail(alsTaak(b, { test: true }), { test: true });
  assert.equal(uitkomst.opzet?.heroLink, "https://psv.nl/tickets");
  assert.ok(uitkomst.punten.some((p) => /Geen knop gevonden/.test(p.tekst)));
});

test("schoneLink en schoneKnoptekst", () => {
  assert.equal(schoneLink("psv.nl/tickets"), "https://psv.nl/tickets");
  assert.equal(schoneLink("www.psv.nl"), "https://www.psv.nl");
  assert.equal(schoneLink(" https://psv.nl/x?a=1 "), "https://psv.nl/x?a=1");
  assert.equal(schoneLink("https://"), "");
  assert.equal(schoneLink("geen link"), "");
  assert.equal(schoneLink("javascript:alert(1)"), "");
  assert.equal(schoneKnoptekst("  Scoor:  tickets  "), "Scoor tickets");
});

test("de afmeldregel staat al in de footer: die gaat uit de tekst en de afsluiting", () => {
  const met = "Hoi [voornaam],\n\nDe verkoop is gestart.\n\nMet sportieve groet,\nPSV\n\nJe ontvangt deze e-mail omdat je bent aangemeld voor communicatie van PSV. Geen e-mails meer ontvangen? Meld je hier af: [[AFMELDLINK]]";
  assert.deepEqual(splitsAfsluiting(met), { tekst: "Hoi [voornaam],\n\nDe verkoop is gestart.", afsluiting: "Met sportieve groet,\nPSV" });
  assert.equal(zonderAfmeldregel("Tot ziens!\nGeen e-mails meer ontvangen? Meld je hier af: [[AFMELDLINK]]"), "Tot ziens!");
  // "Meld je aan" en een afmelding voor een evenement blijven.
  assert.equal(zonderAfmeldregel("Meld je aan via psv.nl.\n\nKun je niet? Meld je dan af bij de fandesk."), "Meld je aan via psv.nl.\n\nKun je niet? Meld je dan af bij de fandesk.");
  const copy = briefCopy({ tekst: "Tekst.", knoppen: [], afsluiting: "Groet,\nPSV\nJe ontvangt deze e-mail omdat je bent aangemeld." });
  assert.equal(copy, "Tekst.\n\nGroet,\nPSV");
});

test("utmVan: wat de automaat vervangt en wat blijft", () => {
  assert.deepEqual(utmVan("psv.nl/tickets"), { link: "https://psv.nl/tickets", eigen: [], overschreven: [] });
  assert.deepEqual(utmVan("https://psv.nl/a?utm_content=knop1&utm_source=x"), { link: "https://psv.nl/a?utm_content=knop1&utm_source=x", eigen: ["utm_content=knop1"], overschreven: ["utm_source"] });
  assert.equal(utmVan("geen link"), null);
});

test("splitsAfsluiting: groet tot het eind, of een slotzin als laatste alinea", () => {
  assert.deepEqual(splitsAfsluiting("Hoi,\n\nTekst.\n\nMet sportieve groet,\nPSV"), { tekst: "Hoi,\n\nTekst.", afsluiting: "Met sportieve groet,\nPSV" });
  assert.deepEqual(splitsAfsluiting("Tekst.\n\nTot ziens bij PSV - Vitesse!"), { tekst: "Tekst.", afsluiting: "Tot ziens bij PSV - Vitesse!" });
  assert.deepEqual(splitsAfsluiting("Alleen tekst."), { tekst: "Alleen tekst.", afsluiting: "" });
  // Een slotzin met een ondertekening eronder, los of in één alinea.
  assert.deepEqual(splitsAfsluiting("Tekst.\n\nTot in De Herdgang!\n\nPSV"), { tekst: "Tekst.", afsluiting: "Tot in De Herdgang!\n\nPSV" });
  assert.deepEqual(splitsAfsluiting("Tekst.\n\nTot in De Herdgang!\nTeam PSV"), { tekst: "Tekst.", afsluiting: "Tot in De Herdgang!\nTeam PSV" });
  assert.deepEqual(splitsAfsluiting("Tekst.\n\nZien we je zaterdag?"), { tekst: "Tekst.", afsluiting: "Zien we je zaterdag?" });
  // Een gewone laatste alinea blijft tekst.
  assert.deepEqual(splitsAfsluiting("Tekst.\n\nTot en met zondag kun je tickets kopen."), { tekst: "Tekst.\n\nTot en met zondag kun je tickets kopen.", afsluiting: "" });
  assert.deepEqual(splitsAfsluiting("Tekst.\n\nKoop je tickets bij PSV."), { tekst: "Tekst.\n\nKoop je tickets bij PSV.", afsluiting: "" });
});

test("de knop staat altijd boven de afsluiting, ook als die nog in de tekst staat", () => {
  const knoppen = [{ tekst: "Koop tickets", link: "https://www.psv.nl/tickets" }];
  const tekst = "Hoi [voornaam],\n\nJong PSV speelt thuis.\n\nKlik op de knop en koop nu je tickets.\n\nTot in De Herdgang!\n\nPSV";
  assert.equal(
    briefCopy({ tekst, knoppen, afsluiting: "" }),
    "Hoi [voornaam],\n\nJong PSV speelt thuis.\n\nKlik op de knop en koop nu je tickets.\n\nButton: Koop tickets: https://www.psv.nl/tickets\n\nTot in De Herdgang!\n\nPSV"
  );

  // In de mail: de knop in het laatste blok, de slotzin en de ondertekening als afsluiting.
  const b: Briefing = { ...COMPLEET, tekst, knoppen, afsluiting: "" };
  const opzet = briefNaarMail(alsTaak(b, { test: true }), { test: true, vandaag: "2027-02-01", uniek: "12345" }).opzet!;
  const laatste = opzet.blocks[opzet.blocks.length - 1];
  assert.equal(laatste.ctaLabel, "KOOP TICKETS");
  assert.doesNotMatch(laatste.content, /Herdgang|PSV$/);
  assert.equal(opzet.afsluitRegel, "Tot in De Herdgang!<br><br>PSV");
  const html = mailUitOpzet(opzet).html;
  assert.ok(html.indexOf("KOOP TICKETS") < html.indexOf("Tot in De Herdgang!"), "de knop staat onder de afsluiting");
});

test("taakNaam: exploitatie in hoofdletters vooraan, TEST in het testbord", () => {
  assert.equal(taakNaam({ titel: "Kaartverkoop | PSV - Ajax", exploitaties: ["Ticketing", "MKT"] }, true), "TEST | TICKETING, MKT | Kaartverkoop - PSV - Ajax | E-mail");
  assert.equal(taakNaam({ titel: "Black Friday", exploitaties: ["MERCH"] }, false), "MERCH | Black Friday | E-mail");
});

test("ontbreekt: per stap wat er nog mist", () => {
  assert.deepEqual(ontbreekt(COMPLEET, "campagne", "2027-02-01"), []);
  assert.deepEqual(ontbreekt(COMPLEET, "vormgeving"), []);
  assert.deepEqual(ontbreekt({ ...COMPLEET, verzenddatum: "2027-01-01" }, "campagne", "2027-02-01"), ["De verzenddatum ligt in het verleden."]);
  assert.deepEqual(ontbreekt(LEGE_BRIEFING, "campagne"), [
    "Vertel waar de mail over gaat.",
    "Geef de mail een korte naam.",
    "Kies een exploitatie.",
    "Kies een verzenddatum.",
    "Kies een doelgroep.",
    "Kies een opt-in.",
  ]);
  assert.deepEqual(ontbreekt({ ...COMPLEET, knoppen: [{ tekst: "", link: "x" }] }, "vormgeving"), ["Knop heeft geen tekst.", "Knop heeft geen geldige link."]);
});

test("datum, tijd en de deadline in Asana", () => {
  assert.equal(datumTekst("2027-02-14"), "zondag 14 februari 2027");
  // Wintertijd (UTC+1) en zomertijd (UTC+2).
  assert.equal(amsterdamNaarUtc("2027-02-14", "10:00"), "2027-02-14T09:00:00.000Z");
  assert.equal(amsterdamNaarUtc("2027-07-01", "10:00"), "2027-07-01T08:00:00.000Z");
  assert.equal(amsterdamNaarUtc("2027-13-01", "10:00"), null);
  assert.equal(footerVoor(""), "");
});

test("leesBriefing: alleen bekende velden, onbekend template wordt leeg, header alleen met https", () => {
  const b = leesBriefing({ ...COMPLEET, template: "bestaatniet", header: { url: "http://x" }, extra: "weg", knoppen: [{ tekst: "A", link: "b" }, {}, {}] });
  assert.equal(b.template, "");
  assert.equal(b.templateNaam, "");
  assert.equal(b.header, null);
  assert.equal(b.knoppen.length, 2);
  assert.equal("extra" in b, false);
  assert.deepEqual(leesBriefing(null), { ...LEGE_BRIEFING, verzendtijd: "" });
  // Blokbeelden alleen bij Pre-match.
  const beeld = { url: "https://psveindhoven.b-cdn.net/mail-briefer/b1.jpg" };
  assert.deepEqual(leesBriefing({ ...COMPLEET, blokBeelden: [beeld] }).blokBeelden, []);
  assert.deepEqual(leesBriefing({ ...COMPLEET, template: "prematch", blokBeelden: [null, beeld, { url: "http://x" }] }).blokBeelden, [null, beeld, null]);
});

test("het voorbeeld: de gekozen header, zonder de melding over de DMID", () => {
  const voorbeeld = briefingVoorbeeld(COMPLEET, { vandaag: "2027-02-01" });
  assert.equal(voorbeeld.template, "kaartverkoop");
  assert.ok(voorbeeld.voorbeeld.includes(COMPLEET.header!.url));
  assert.ok(!voorbeeld.punten.some((p) => /DMID/.test(p.tekst)), voorbeeld.punten.map((p) => p.tekst).join(" | "));
  assert.ok(!voorbeeld.punten.some((p) => p.soort === "nodig"));

  const zonderHeader = briefingVoorbeeld({ ...COMPLEET, header: null }, { vandaag: "2027-02-01" });
  assert.ok(zonderHeader.punten.some((p) => /Geen header gekozen/.test(p.tekst)));
});

test("Pre-match: blokken uit de tekst, met eigen beeld of een grijs vlak, en een melding per blok zonder beeld", () => {
  const prematch: Briefing = {
    ...COMPLEET,
    exploitaties: ["PSV1"],
    template: "prematch",
    templateNaam: "TEMPLATE - Pre-match - PSV 1",
    tekst: "Wedstrijdinformatie\nPSV speelt zondag om 14.30 uur tegen Ajax.\n\nBereikbaarheid\nKom op tijd: de wegen rond het stadion zijn druk.",
    blokBeelden: [{ url: "https://psveindhoven.b-cdn.net/mail-briefer/b1.jpg" }],
  };
  const voorbeeld = briefingVoorbeeld(prematch, { vandaag: "2027-02-01" });
  assert.deepEqual(voorbeeld.blokken.map((b) => b.titel), ["Wedstrijdinformatie", "Bereikbaarheid"]);
  assert.equal(voorbeeld.blokken[0].src, "https://psveindhoven.b-cdn.net/mail-briefer/b1.jpg");
  assert.equal(voorbeeld.blokken[1].src, blokPlaatshouder(2));
  assert.ok(voorbeeld.voorbeeld.includes("mail-briefer/b1.jpg"));
  const teksten = voorbeeld.punten.map((p) => p.tekst);
  assert.ok(teksten.some((t) => /^Blok 2 heeft nog geen eigen beeld/.test(t)), teksten.join(" | "));
  assert.ok(!teksten.some((t) => /afbeelding ontbreekt/.test(t)), teksten.join(" | "));
});
