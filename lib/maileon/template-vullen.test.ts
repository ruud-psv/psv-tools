import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import type { BlokOpzet } from "@/lib/asana/brief";

import { RUIMTE, TemplateVorm, blokkenVan, tekstHtml, vulTemplate, type TemplateInhoud } from "./template-vullen";

const fixture = (naam: string) => readFileSync(new URL(`./fixtures/template-${naam}.html`, import.meta.url), "utf8");
const TEMPLATES = ["kaartverkoop", "fanstore", "soccer-school"].map((naam) => ({ naam, html: fixture(naam) }));

const UTM = "dmid26-99";

function blok(b: Partial<BlokOpzet> & { content: string }): BlokOpzet {
  return { blockBg: "wit", heeftCta: false, ctaLabel: "", ctaUrl: "", ...b };
}

const INHOUD: TemplateInhoud = {
  aanhef: "Hoi {VOORNAAM},",
  header: { url: "https://cdn.psv.nl/mail/header.jpg", alt: "Kaarten voor PSV - Ajax", link: "https://www.psv.nl/tickets" },
  blokken: [
    blok({ content: "<p>De kaartverkoop start <b>dinsdag</b>.</p>", heeftCta: true, ctaLabel: "KOOP TICKETS", ctaUrl: "https://www.psv.nl/tickets" }),
    blok({ titel: "Bereikbaarheid", content: "<p>Kom op tijd, lees <a href=\"https://www.psv.nl/route\">de route</a>.</p>", blockBg: "grijs", heeftCta: true, ctaLabel: "ROUTE", ctaUrl: "https://www.psv.nl/route" }),
    blok({ titel: "Parkeren", content: "<p>Parkeer bij het stadion.</p>" }),
  ],
  afsluiting: "Tot dinsdag!",
  footer: "Je ontvangt deze e-mail omdat je seizoenkaarthouder bent.",
  utmCampaign: UTM,
};

function teksten(html: string): string[] {
  return blokkenVan(html)
    .filter((b) => b.soort === "text")
    .map((b) => String(b.content.text ?? ""));
}

for (const { naam, html } of TEMPLATES) {
  test(`vullen (${naam}): de blokken uit de brief, op de plek van de voorbeeldtekst`, () => {
    const { html: uit, letOp } = vulTemplate(html, INHOUD);
    assert.deepEqual(letOp, []);

    const alles = teksten(uit).join("\n");
    assert.doesNotMatch(alles, /lorem ipsum/i, "de voorbeeldtekst is weg");
    assert.doesNotMatch(alles, /^\s*(<p>)?Afsluiting\.?/im, "de voorbeeldafsluiting is weg");
    assert.match(alles, /De kaartverkoop start <b>dinsdag<\/b>\./);
    assert.match(alles, /<b>Bereikbaarheid<\/b>/);
    assert.match(alles, /<b>Parkeren<\/b>/);
    assert.match(alles, /Tot dinsdag!/);

    // De aanhef met het voornaam-token van Maileon; de reservenaam blijft die van het template.
    assert.ok(teksten(uit).some((t) => /Hoi \[\[% contact 'FIRSTNAME' 'PSV-(supporter|fan)'\]\],/.test(t)));

    // De knoppen met een getrackte link met UTM.
    const knoppen = blokkenVan(uit).filter((b) => b.soort === "button");
    const labels = knoppen.map((k) => k.content.label);
    assert.ok(labels.includes("KOOP TICKETS"));
    assert.ok(labels.includes("ROUTE"));
    for (const k of knoppen.filter((k) => k.content.label === "KOOP TICKETS" || k.content.label === "ROUTE")) {
      assert.match(String(k.content.link), /^\[\[LINK\|"https:\/\/www\.psv\.nl\/(tickets|route)\?.*utm_campaign=dmid26-99.*"\]\]$/);
    }

    // De header uit de brief.
    const header = blokkenVan(uit).find((b) => b.soort === "image" && b.content.url === INHOUD.header?.url);
    assert.ok(header, "de header staat erin");
    assert.equal(header.content.alt, "Kaarten voor PSV - Ajax");
    assert.match(String(header.content.link), /^\[\[LINK\|"https:\/\/www\.psv\.nl\/tickets\?/);

    // De footer: de zin uit de brief.
    assert.match(alles, /Je ontvangt deze e-mail omdat je seizoenkaarthouder bent\./);
  });

  test(`vullen (${naam}): het blok uit de brief op grijs komt op grijs`, () => {
    const { html: uit } = vulTemplate(html, INHOUD);
    const b = blokkenVan(uit);
    const titel = b.find((x) => x.soort === "text" && String(x.content.text) === "<b>Bereikbaarheid</b>");
    const intro = b.find((x) => x.soort === "text" && String(x.content.text).includes("De kaartverkoop start"));
    assert.ok(titel?.kleur && intro?.kleur);
    assert.notEqual(titel.kleur, intro.kleur);
  });

  test(`vullen (${naam}): de rest van het template blijft staan`, () => {
    const { html: uit } = vulTemplate(html, { blokken: [blok({ content: "Alleen tekst." })], utmCampaign: UTM });
    const voor = blokkenVan(html);
    const na = blokkenVan(uit);
    // Socials, scheidingslijnen en witruimte van het template blijven.
    for (const soort of ["social-links", "divider", "spacer"]) {
      assert.equal(na.filter((x) => x.soort === soort).length, voor.filter((x) => x.soort === soort).length, soort);
    }
    // Zonder header in de brief blijft de header van het template.
    assert.deepEqual(
      na.filter((x) => x.soort === "image").map((x) => x.content.url),
      voor.filter((x) => x.soort === "image").map((x) => x.content.url)
    );
  });
}

/** De inhoud tussen aanhef en footer: per deel de ruimte erboven en eronder. */
function ritme(html: string) {
  const b = blokkenVan(html);
  const a = b.findIndex((x) => String(x.content.text ?? "").includes("FIRSTNAME"));
  const eind = b.findIndex((x, i) => i > a && x.soort !== "text" && x.soort !== "button");
  return { aanhef: b[a], delen: b.slice(a + 1, eind) };
}

for (const { naam, html } of TEMPLATES) {
  test(`witruimte (${naam}): één ritme, niet de marges van de voorbeeldblokken`, () => {
    const { aanhef, delen } = ritme(vulTemplate(html, INHOUD).html);
    const tekst = (d: (typeof delen)[number]) => String(d.content.text ?? d.content.label ?? "");
    const ruimte = delen.map((d) => [tekst(d).replace(/<[^>]+>/g, "").slice(0, 14), d.boven, d.onder]);
    assert.equal(aanhef.onder, RUIMTE.tussen);
    assert.deepEqual(ruimte, [
      // Wit: tekst, knop (20 erboven), en dan een wissel naar grijs.
      ["De kaartverkoo", 0, 0],
      ["KOOP TICKETS", RUIMTE.tussen, RUIMTE.vlak],
      // Grijs: titel, tekst (10 eronder), knop.
      ["Bereikbaarheid", RUIMTE.vlak, 0],
      ["Kom op tijd, l", RUIMTE.onderTitel, 0],
      ["ROUTE", RUIMTE.tussen, RUIMTE.vlak],
      // Wit: titel, tekst, afsluiting, en de ruimte vóór de footer.
      ["Parkeren", RUIMTE.vlak, 0],
      ["Parkeer bij he", RUIMTE.onderTitel, 0],
      ["Tot dinsdag!", RUIMTE.tussen, RUIMTE.einde],
    ]);
    // De knoppen staan gelijk met de tekst.
    const links = new Set(delen.map((d) => d.links));
    assert.equal(links.size, 1, `links: ${[...links].join(", ")}`);
  });
}

test("witruimte: tekst, knop en afsluiting zonder titels: overal even veel", () => {
  const { delen } = ritme(
    vulTemplate(TEMPLATES[0].html, {
      blokken: [blok({ content: "Eerste.", heeftCta: true, ctaLabel: "KNOP", ctaUrl: "https://www.psv.nl" }), blok({ content: "Tweede." })],
      afsluiting: "Tot snel!",
      utmCampaign: UTM,
    }).html
  );
  assert.deepEqual(
    delen.map((d) => [d.boven, d.onder]),
    [
      [0, 0],
      [RUIMTE.tussen, 0],
      [RUIMTE.tussen, 0],
      [RUIMTE.tussen, RUIMTE.einde],
    ]
  );
});

test("vullen: elk nieuw blok heeft een eigen id", () => {
  const { html: uit } = vulTemplate(TEMPLATES[0].html, INHOUD);
  const ids = [...uit.matchAll(/<div id="(m[^"]+)" maileon:block=""/g)].map((m) => m[1]);
  assert.equal(new Set(ids).size, ids.length);
});

test("vullen: een knop zonder link geeft een let op", () => {
  const { letOp } = vulTemplate(TEMPLATES[0].html, {
    blokken: [blok({ content: "Tekst.", heeftCta: true, ctaLabel: "BESTEL", ctaUrl: "" })],
    utmCampaign: UTM,
  });
  assert.deepEqual(letOp, ['De knop "BESTEL" heeft geen link.']);
});

test("vullen: een template zonder aanhef kan PSV Tools niet vullen", () => {
  const zonder = TEMPLATES[0].html.replace(/<div id="[^"]*" maileon:block="" maileon:native="text"[^>]*>([A-Za-z0-9+/=\s]*)<\/div>/g, (blok, data: string) =>
    Buffer.from(data.replace(/\s/g, ""), "base64").toString("utf8").includes("FIRSTNAME") ? "" : blok
  );
  assert.throws(() => vulTemplate(zonder, INHOUD), TemplateVorm);
});

test("tekst: alinea's als <br>, links getrackt met UTM", () => {
  assert.equal(
    tekstHtml('<p>Eerste.</p><p>Lees <a href="https://www.psv.nl/nieuws?a=1&amp;b=2">meer</a>.</p>', UTM),
    'Eerste.<br>Lees <a href="[[LINK|&quot;https://www.psv.nl/nieuws?a=1&amp;b=2&amp;utm_source=maileon&amp;utm_medium=email&amp;utm_campaign=dmid26-99&quot;]]" rel="noopener noreferrer" target="_blank">meer</a>.'
  );
  assert.equal(tekstHtml('<a href="mailto:fans@psv.nl">mail</a>', UTM), '<a href="mailto:fans@psv.nl">mail</a>');
});
