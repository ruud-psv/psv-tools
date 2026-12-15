import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import type { Mailing } from "./rapport";
import { mapNaam, templateMappen, zoekMap } from "./template-map";
import { MaileonFout } from "./rapport";
import {
  MaileonStapFout,
  STANDAARD_MAP,
  VOORBEELD,
  TemplateOntwikkelFout,
  controleerOntwikkelInvoer,
  kiesReeks,
  leesTemplatePad,
  maakTemplate,
  maileonOntwikkelApi,
  templatePad,
  vergelijk,
  zetTemplateInMaileon,
  zichtbaar,
  zoekReeks,
  type OntwikkelApi,
} from "./template-ontwikkelaar";

const KAARTVERKOOP = readFileSync(new URL("./fixtures/template-kaartverkoop.html", import.meta.url), "utf8");

/* ---------- Hulp: een mail van de nieuwe editor ---------- */

let teller = 0;
function blok(soort: string, content: Record<string, unknown>): string {
  const data = Buffer.from(JSON.stringify({ style: { padding: { paddingTop: 10 } }, content }), "utf8").toString("base64");
  return `<div id="m${++teller}" maileon:block="" maileon:native="${soort}">${data}</div>`;
}

function mail(...blokken: string[]): string {
  return `<html><body><table maileon:section-container="true"><tr><td>${blokken.join("\n")}</td></tr></table></body></html>`;
}

const BLOK = /<div id="[^"]*" maileon:block="" maileon:native="([a-z-]+)"[^>]*>([A-Za-z0-9+/=\s]*)<\/div>/g;
function inhoud(html: string): { soort: string; content: Record<string, unknown> }[] {
  return [...html.matchAll(BLOK)].map((m) => ({
    soort: m[1],
    content: JSON.parse(Buffer.from(m[2], "base64").toString("utf8")).content ?? {},
  }));
}
const tekstenVan = (html: string) => inhoud(html).filter((b) => b.soort === "text").map((b) => String(b.content.text));

/** Een maandelijkse nieuwsbrief zoals PSV Business die maakt. */
function nieuwsbrief(maand: string, i: number): string {
  return mail(
    blok("image", { url: "resources/logo.png", alt: "PSV Business", link: '[[LINK|"https://www.psv.nl/business"]]' }),
    blok("image", { url: `resources/header-${maand}.jpg`, alt: `PSV Business Update ${maand}`, link: null }),
    blok("text", {
      text: `<b>Beste [[% contact 'FIRSTNAME' 'relatie']],</b><br><br>In ${maand} gebeurde er veel ${i}.<br><br>Ook ${i} nieuwe partners.<br><br>Groet,<br><br>Frans Janssen`,
    }),
    blok("image", { url: `resources/veld-${maand}.jpg`, alt: `${maand} op het veld`, link: null }),
    blok("text", {
      text: `<b>${maand} op het veld</b><br><br><b>PSV 1</b><br>PSV won ${i} keer in ${maand}.<br><br><b>PSV Vrouwen</b><br>De Vrouwen speelden ${i} keer gelijk.`,
    }),
    blok("text", {
      text: `Nieuw ${i}: we verwelkomen <a href="[[LINK|&quot;https://www.psv.nl/${i}&quot;]]">partner ${maand}</a> bij PSV Business, en vertellen je er graag meer over op het volgende event.`,
    }),
    blok("button", { layout: "label", label: "LEES MEER", link: `[[LINK|"https://www.psv.nl/nieuws/${i}"]]` }),
    blok("button", { layout: "label", label: `Bekijk de foto's van ${maand}`, link: `[[LINK|"https://www.psv.nl/fotos/${i}"]]` }),
    blok("spacer", {}),
    blok("image", { url: "resources/sponsorbalk.jpg", alt: "Partners", link: null }),
    blok("text", { text: "Je ontvangt deze e-mail omdat je lid bent van PSV Business." })
  );
}

const MAILS = ["november", "oktober", "september"].map(nieuwsbrief);

/* ---------- Zoeken ---------- */

const mailing = (id: number, naam: string, verzonden: string, status = "done", type = "regular"): Mailing => ({ id, naam, verzonden, status, type });

test("reeks: alleen verstuurde campagnes met de zoekterm in de naam, nieuwste eerst", () => {
  const mailings = [
    mailing(1, "2026.09.30 PSV Business - Nieuwsbrief september", "2026-09-30 16:00:00"),
    mailing(2, "2026.11.26 PSV Business - Nieuwsbrief november - DMID26-1", "2026-11-26 14:00:00"),
    mailing(3, "2026.10.29 PSV Business - Nieuwsbrief  oktober", "2026-10-29 14:00:00", "archived"),
    mailing(4, "2026.12.20 PSV Business - Nieuwsbrief december", "2026-12-20 10:00:00", "draft"),
    mailing(5, "2026.11.03 PSV Business - Uitwedstrijd - Real Madrid", "2026-11-05 11:30:00"),
    mailing(6, "PSV Business - Nieuwsbrief welkom", "", "done", "trigger"),
  ];
  assert.deepEqual(
    kiesReeks(mailings, "psv business - NIEUWSBRIEF", 10).map((m) => m.id),
    [2, 3, 1]
  );
  assert.deepEqual(kiesReeks(mailings, "Nieuwsbrief", 2).map((m) => m.id), [2, 3]);
  assert.deepEqual(kiesReeks(mailings, "   ", 10), []);
});

test("reeks: vraagt Maileon om verstuurde campagnes vóór nu, nieuwste eerst", async () => {
  const verzoeken: [string, string][][] = [];
  const xml =
    "<mailings>" +
    [
      [10, "PSV Business - Nieuwsbrief juni", "2026-06-25 16:30:00"],
      [11, "PSV Business - Nieuwsbrief juli", "2026-07-30 15:00:00"],
      [12, "PSV 1 - Pre-match", "2026-07-31 15:00:00"],
    ]
      .map(
        ([id, naam, tijd]) =>
          `<mailing><id>${id}</id><fields><field><name>name</name><value><![CDATA[${naam}]]></value></field><field><name>state</name><value>done</value></field><field><name>type</name><value>regular</value></field><field><name>scheduleTime</name><value>${tijd}</value></field></fields></mailing>`
      )
      .join("") +
    "</mailings>";
  const reeks = await zoekReeks(
    async (pad, params) => {
      assert.equal(pad, "/mailings/filter/scheduletime");
      verzoeken.push(params);
      return xml;
    },
    "nieuwsbrief",
    6,
    new Date("2026-12-14T10:00:00Z")
  );
  assert.deepEqual(reeks, [
    { id: 11, naam: "PSV Business - Nieuwsbrief juli", verzonden: "2026-07-30 15:00:00" },
    { id: 10, naam: "PSV Business - Nieuwsbrief juni", verzonden: "2026-06-25 16:30:00" },
  ]);
  assert.equal(verzoeken.length, 1);
  const params = new URLSearchParams(verzoeken[0]);
  assert.equal(params.get("scheduleTime"), "2026-12-14 10:00:00");
  assert.equal(params.get("beforeSchedulingTime"), "true");
  assert.equal(params.get("types"), "regular");
  assert.equal(params.get("order"), "DESC");
});

/* ---------- Naast elkaar en het template ---------- */

test("naast elkaar: wat in de meeste mails staat, is vast", () => {
  const vast = vergelijk(MAILS);
  assert.equal(vast.drempel, 2);
  for (const regel of ["psv 1", "psv vrouwen", "groet,", "frans janssen", "je ontvangt deze e-mail omdat je lid bent van psv business."]) {
    assert.ok(vast.regels.has(regel), regel);
  }
  assert.ok(vast.regels.has("beste [[% contact 'firstname' 'relatie']],"));
  assert.ok(!vast.regels.has("november op het veld"));
  assert.deepEqual([...vast.beelden].sort(), ["resources/logo.png", "resources/sponsorbalk.jpg"]);
  assert.deepEqual([...vast.knoppen], ["lees meer"]);
});

test("template: vaste delen blijven, de rest wordt voorbeeldtekst", () => {
  const { html, telling } = maakTemplate(MAILS[0], vergelijk(MAILS));
  const teksten = tekstenVan(html);

  // Aanhef en ondertekening blijven; de intro wordt één keer [Tekst].
  assert.equal(teksten[0], `<b>Beste [[% contact 'FIRSTNAME' 'relatie']],</b><br><br>${VOORBEELD.tekst}<br><br>Groet,<br><br>Frans Janssen`);
  // Titels blijven vet, de teams blijven staan.
  assert.equal(
    teksten[1],
    `<b>${VOORBEELD.titel}</b><br><br><b>PSV 1</b><br>${VOORBEELD.tekst}<br><br><b>PSV Vrouwen</b><br>${VOORBEELD.tekst}`
  );
  // Een link in tekst die per mail verschilt, gaat mee weg.
  assert.equal(teksten[2], VOORBEELD.tekst);
  assert.equal(teksten[3], "Je ontvangt deze e-mail omdat je lid bent van PSV Business.");

  const blokken = inhoud(html);
  const beelden = blokken.filter((b) => b.soort === "image").map((b) => b.content);
  assert.deepEqual(beelden[0], { url: "resources/logo.png", alt: "PSV Business", link: '[[LINK|"https://www.psv.nl/business"]]' });
  assert.deepEqual(beelden[1], { url: "resources/header-november.jpg", alt: "", link: null });
  assert.deepEqual(beelden[3], { url: "resources/sponsorbalk.jpg", alt: "Partners", link: null });

  const knoppen = blokken.filter((b) => b.soort === "button").map((b) => b.content);
  assert.deepEqual(knoppen, [
    { layout: "label", label: "LEES MEER" },
    { layout: "label", label: VOORBEELD.knop },
  ]);

  // Stijl en blokken die geen inhoud hebben, blijven.
  assert.equal(blokken.filter((b) => b.soort === "spacer").length, 1);
  assert.equal(telling.blokken, 10);
  assert.equal(telling.vast, 3);
  assert.equal(telling.aangepast, 7);
  assert.ok(!/november|oktober|september/i.test(teksten.join(" ")));
});

test("template: de stijl van een blok blijft zoals in de mail", () => {
  const { html } = maakTemplate(MAILS[0], vergelijk(MAILS));
  for (const m of html.matchAll(BLOK)) {
    assert.deepEqual(JSON.parse(Buffer.from(m[2], "base64").toString("utf8")).style, { padding: { paddingTop: 10 } });
  }
  // Alles buiten de blokken blijft hetzelfde.
  assert.equal(html.replace(BLOK, ""), MAILS[0].replace(BLOK, ""));
});

test("template: meer alinea's die verschillen, worden één [Tekst]", () => {
  const maak = (i: number) =>
    mail(blok("text", { text: `Een ${i}.<br><br>Twee ${i}.<br>Drie ${i}.<br><br><b>Tussenkop ${i}</b><br>Vier ${i}.<br><br>Vast slot.` }));
  const mails = [1, 2, 3].map(maak);
  const [tekst] = tekstenVan(maakTemplate(mails[0], vergelijk(mails)).html);
  assert.equal(tekst, `${VOORBEELD.tekst}<br><br><b>${VOORBEELD.titel}</b><br>${VOORBEELD.tekst}<br><br>Vast slot.`);
});

test("template: een korte tekst alleen in een blok is een titel, een lange tekst niet", () => {
  const maak = (i: number) =>
    mail(blok("text", { text: `Neem je team mee naar PSV ${i}!` }), blok("text", { text: `${"Lange zin ".repeat(15)}${i}.` }));
  const mails = [1, 2].map(maak);
  assert.deepEqual(tekstenVan(maakTemplate(mails[0], vergelijk(mails)).html), [VOORBEELD.titel, VOORBEELD.tekst]);
});

test("template: alinea's in <p> blijven geldige HTML", () => {
  const maak = (i: number) => mail(blok("text", { text: `<p><strong>Kop ${i}</strong></p><p>Tekst ${i} <em>schuin</em>.</p><p>Meer ${i}.</p><p>Vast.</p>` }));
  const mails = [1, 2].map(maak);
  const [tekst] = tekstenVan(maakTemplate(mails[0], vergelijk(mails)).html);
  assert.equal(tekst, `<p><strong>${VOORBEELD.titel}</strong></p><p>${VOORBEELD.tekst}</p><p></p><p>Vast.</p>`);
});

test("template: werkt op een echt template van de nieuwe editor", () => {
  // Twee keer dezelfde opbouw, met andere tekst in de inhoud.
  const ander = KAARTVERKOOP.replace(BLOK, (heel, soort: string, data: string) => {
    const json = JSON.parse(Buffer.from(data, "base64").toString("utf8"));
    if (soort !== "text" || typeof json.content?.text !== "string" || !/Lorem ipsum/i.test(json.content.text)) return heel;
    json.content.text = "Een heel andere tekst van een andere maand.";
    return heel.replace(data, Buffer.from(JSON.stringify(json), "utf8").toString("base64"));
  });
  assert.notEqual(ander, KAARTVERKOOP);
  const vast = vergelijk([KAARTVERKOOP, ander]);
  const { html, telling } = maakTemplate(KAARTVERKOOP, vast);

  assert.equal(inhoud(html).length, inhoud(KAARTVERKOOP).length);
  assert.ok(telling.aangepast > 0 && telling.vast > 0);
  // Aanhef en footer blijven.
  assert.ok(tekstenVan(html).some((t) => /contact 'FIRSTNAME'/.test(t)));
  assert.ok(tekstenVan(html).some((t) => /Je ontvangt deze e-mail omdat/.test(zichtbaar(t))));
  assert.ok(!tekstenVan(html).some((t) => /heel andere tekst/i.test(t)));
  assert.ok(tekstenVan(html).some((t) => t.includes(VOORBEELD.tekst)));
});

test("template: voorbeeldtekst zonder blokhaken (Maileon leest [...] als eigen code)", () => {
  for (const v of Object.values(VOORBEELD)) assert.ok(!/[[\]]/.test(v), v);
  const { html } = maakTemplate(MAILS[0], vergelijk(MAILS));
  // Alleen de codes van Maileon zelf, met dubbele blokhaken.
  for (const t of tekstenVan(html)) assert.ok(!/(^|[^[])\[[^[\]]*\](?!\])/.test(t.replace(/\[\[[\s\S]*?\]\]/g, "")), t);
  for (const b of inhoud(html).filter((b) => b.soort === "button")) assert.ok(!/[[\]]/.test(String(b.content.label)));
});

test("template: zonder blokken van de nieuwe editor een duidelijke fout", () => {
  assert.throws(() => maakTemplate("<html><body><p>Oud</p></body></html>", vergelijk(["<html></html>", "<html></html>"])), TemplateOntwikkelFout);
});

/* ---------- Invoer ---------- */

test("invoer: mails, opbouw, naam en map", () => {
  assert.deepEqual(controleerOntwikkelInvoer({ mailingIds: [3, 2, 1], naam: "  TEMPLATE -  PSV Business - Business-update " }), {
    mailingIds: [3, 2, 1],
    basisId: 3,
    naam: "TEMPLATE - PSV Business - Business-update",
    map: STANDAARD_MAP,
  });
  assert.equal(STANDAARD_MAP, "default folder");
  assert.deepEqual(controleerOntwikkelInvoer({ mailingIds: [3, 2], basisId: 2, naam: "Abc", map: " /Business / Templates/ " }), {
    mailingIds: [3, 2],
    basisId: 2,
    naam: "Abc",
    map: "Business/Templates",
  });
  // "Saved Templates" is het onderdeel in Maileon, geen map (Maileon: "invalid template folder path").
  const mapVan = (map: string) => (controleerOntwikkelInvoer({ mailingIds: [1, 2], naam: "Abc", map }) as { map: string }).map;
  assert.equal(mapVan("Saved Templates"), "default folder");
  assert.equal(mapVan("Saved Templates/Templates - Mail Builder"), "Templates - Mail Builder");
  assert.equal(mapVan("Libraries/Saved Templates/2026-2027"), "2026-2027");
  assert.equal(mapVan("Default Folder"), "default folder");
  const fout = (body: unknown) => (controleerOntwikkelInvoer(body) as { fout?: string }).fout;
  assert.match(fout({ mailingIds: [1], naam: "Abc" })!, /minstens 2/);
  assert.match(fout({ mailingIds: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], naam: "Abc" })!, /hooguit 10/);
  assert.match(fout({ mailingIds: [1, "2"], naam: "Abc" })!, /ongeldig/);
  assert.match(fout({ mailingIds: [1, 2], basisId: 9, naam: "Abc" })!, /opbouw/);
  assert.match(fout({ mailingIds: [1, 2], naam: "Ab" })!, /minstens 3/);
  assert.match(fout({ mailingIds: [1, 2], naam: "A/B" })!, /schuine streep/);
  assert.match(fout({ mailingIds: [1, 2], naam: "Abc", map: "a/b/c/d" })!, /3 mappen/);
  assert.equal(mapVan(" / "), "default folder");
  assert.equal(templatePad({ map: "default folder", naam: "TEMPLATE - X" }), "default folder/TEMPLATE - X");
});

/* ---------- In Maileon ---------- */

function nepApi(opties: { bewaren?: () => string; status?: string; verwijderFout?: boolean; kopieFout?: boolean; kopieId?: number } = {}) {
  const log: string[] = [];
  const api: OntwikkelApi = {
    leesInhoud: async () => new Uint8Array(),
    maakAan: async (naam) => {
      log.push(`maakAan ${naam}`);
      return 501;
    },
    kopieer: async (id) => {
      log.push(`kopieer ${id}`);
      if (opties.kopieFout) throw new MaileonFout("forbidden", 403);
      return opties.kopieId ?? 501;
    },
    hernoem: async (id, naam) => {
      log.push(`hernoem ${id} ${naam}`);
    },
    zetInhoud: async (id, zip) => {
      log.push(`zetInhoud ${id} ${zip.length}`);
    },
    bewaarAlsTemplate: async (id, pad) => {
      log.push(`bewaar ${id} ${pad}`);
      if (!opties.bewaren) return pad;
      return opties.bewaren();
    },
    leesStatus: async () => opties.status ?? "draft",
    verwijder: async (id) => {
      log.push(`verwijder ${id}`);
      if (opties.verwijderFout) throw new Error("nee");
    },
  };
  return { api, log };
}

test("in Maileon: hulpconcept, voorbeeld, template opslaan en het hulpconcept weg", async () => {
  const { api, log } = nepApi({ bewaren: () => "Saved Templates/TEMPLATE - X_2" });
  const voorbeelden: number[] = [];
  const uit = await zetTemplateInMaileon(api, new Uint8Array([1, 2, 3]), "default folder/TEMPLATE - X", 8208, async (id) => {
    voorbeelden.push(id);
  }, new Date("2026-12-14T10:00:00Z"));
  assert.deepEqual(uit, { pad: "Saved Templates/TEMPLATE - X_2" });
  assert.deepEqual(voorbeelden, [501]);
  // Een kopie van de mail voor de opbouw, niet een kale nieuwe mailing.
  assert.deepEqual(log, [
    "kopieer 8208",
    "hernoem 501 PSV Tools - hulp voor template - 2026-12-14 10:00:00",
    "zetInhoud 501 3",
    "bewaar 501 default folder/TEMPLATE - X",
    "verwijder 501",
  ]);
});

test("in Maileon: lukt kopiëren niet, dan een nieuwe mailing als hulpconcept", async () => {
  const { api, log } = nepApi({ kopieFout: true });
  await zetTemplateInMaileon(api, new Uint8Array([1]), "default folder/X", 8208, undefined, new Date("2026-12-14T10:00:00Z"));
  assert.deepEqual(log.slice(0, 2), ["kopieer 8208", "maakAan PSV Tools - hulp voor template - 2026-12-14 10:00:00"]);
});

test("in Maileon: de mail zelf wordt nooit aangepast of weggehaald", async () => {
  const { api, log } = nepApi({ kopieId: 8208 });
  await assert.rejects(zetTemplateInMaileon(api, new Uint8Array([1]), "default folder/X", 8208), TemplateOntwikkelFout);
  assert.ok(!log.some((r) => r.startsWith("zetInhoud") || r.startsWith("verwijder")));
});

test("in Maileon: lukt opslaan niet, dan gaat het hulpconcept toch weg en komt de fout door", async () => {
  const { api, log } = nepApi({
    bewaren: () => {
      throw new Error("map bestaat niet");
    },
  });
  await assert.rejects(zetTemplateInMaileon(api, new Uint8Array([1]), "X/Y", 8208), /map bestaat niet/);
  assert.equal(log.at(-1), "verwijder 501");
});

test("in Maileon: een fout van Maileon zegt bij welke stap", async () => {
  const { api, log } = nepApi({
    bewaren: () => {
      throw new MaileonFout("internal error", 500);
    },
  });
  await assert.rejects(zetTemplateInMaileon(api, new Uint8Array([1]), "default folder/X", 8208), (err: unknown) => {
    assert.ok(err instanceof MaileonStapFout);
    assert.equal(err.stap, "opslaan als template");
    assert.equal(err.status, 500);
    assert.equal(err.message, "internal error");
    return true;
  });
  assert.equal(log.at(-1), "verwijder 501");

  const kapot = nepApi();
  kapot.api.zetInhoud = async () => {
    throw new MaileonFout("bad zip", 400);
  };
  await assert.rejects(zetTemplateInMaileon(kapot.api, new Uint8Array([1]), "default folder/X", 8208), (err: unknown) => err instanceof MaileonStapFout && err.stap === "inhoud zetten");
});

test("in Maileon: lukt weghalen niet, dan staat het hulpconcept in de uitkomst", async () => {
  const { api } = nepApi({ verwijderFout: true });
  assert.deepEqual(await zetTemplateInMaileon(api, new Uint8Array([1]), "X/Y", 8208), { pad: "X/Y", hulpconcept: 501 });
});

test("pad uit het antwoord van Maileon", () => {
  assert.equal(leesTemplatePad("<template_path>default folder/My Example_17</template_path>", "x"), "default folder/My Example_17");
  assert.equal(leesTemplatePad("<?xml version='1.0'?><template_path><![CDATA[A/B]]></template_path>", "x"), "A/B");
  assert.equal(leesTemplatePad("", "Saved Templates/X"), "Saved Templates/X");
  assert.equal(leesTemplatePad("<ok/>", "Saved Templates/X"), "Saved Templates/X");
});

test("client: opslaan als template met het pad, en alleen een concept weghalen", async () => {
  const verzoeken: { methode: string; url: URL; body?: string }[] = [];
  let status = "draft";
  const doeFetch = (async (invoer: string | URL, init?: RequestInit) => {
    const url = new URL(String(invoer));
    const methode = init?.method ?? "GET";
    verzoeken.push({ methode, url, ...(typeof init?.body === "string" && { body: init.body }) });
    if (url.pathname.endsWith("/state")) return new Response(`<state>${status}</state>`);
    if (url.pathname.endsWith("/copy")) return new Response('<?xml version="1.0" encoding="UTF-8"?><id>567</id>', { status: 201 });
    if (methode === "POST" && url.pathname.endsWith("/cms2/contents")) return new Response("<template_path>default folder/T X</template_path>");
    return new Response("", { status: 200 });
  }) as typeof fetch;
  const api = maileonOntwikkelApi({ apiKey: "sleutel" }, doeFetch);

  assert.equal(await api.bewaarAlsTemplate(7, "default folder/T X"), "default folder/T X");
  const bewaar = verzoeken[0];
  assert.equal(bewaar.methode, "POST");
  assert.equal(bewaar.url.pathname, "/1.0/mailings/7/cms2/contents");
  assert.equal(bewaar.url.searchParams.get("templatePath"), "default folder/T X");
  assert.equal(bewaar.url.searchParams.get("removeTemplateLanguageMarkup"), "false");
  // Zoals het voorbeeld van Maileon: spaties als %20, de schuine streep als %2F.
  assert.match(bewaar.url.search, /templatePath=default%20folder%2FT%20X/);

  assert.equal(await api.kopieer(566), 567);
  assert.equal(`${verzoeken[1].methode} ${verzoeken[1].url.pathname}`, "POST /1.0/mailings/566/copy");
  await api.hernoem(567, "PSV Tools - hulp");
  assert.equal(`${verzoeken[2].methode} ${verzoeken[2].url.pathname}`, "POST /1.0/mailings/567/name");
  assert.match(verzoeken[2].body ?? "", /<name><!\[CDATA\[PSV Tools - hulp\]\]><\/name>/);

  await api.verwijder(7);
  assert.deepEqual(verzoeken.slice(3).map((v) => `${v.methode} ${v.url.pathname}`), ["GET /1.0/mailings/7/state", "DELETE /1.0/mailings/7"]);

  status = "done";
  await assert.rejects(api.verwijder(8), /geen concept/);
  assert.ok(!verzoeken.some((v) => v.methode === "DELETE" && v.url.pathname.endsWith("/8")));
});

test("client: verstuurt, plant en kiest geen doelgroep", () => {
  const bron = readFileSync(new URL("./template-ontwikkelaar.ts", import.meta.url), "utf8");
  // Alleen de code, niet het commentaar. Het filter `/mailings/filter/scheduletime` (lezen) mag wel.
  const code = bron.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "").toLowerCase();
  for (const verboden of [/sendnow/, /\/schedule\b/, /targetgroupid/, /checks\/testsendout/]) {
    assert.ok(!verboden.test(code), String(verboden));
  }
});

/* ---------- Mappen onder Saved Templates ---------- */

test("mappen: de mappen van de templates, Default Folder altijd vooraan", () => {
  const mappen = templateMappen([
    { map: "Templates - Mail Builder" },
    { map: "default folder" },
    { map: "Archive" },
    { map: "templates - mail builder" },
    { map: "2026-2027" },
  ]);
  assert.deepEqual(mappen, ["default folder", "2026-2027", "Archive", "Templates - Mail Builder"]);
  assert.deepEqual(templateMappen([]), ["default folder"]);
  assert.equal(mapNaam("default folder"), "Default Folder");
  assert.equal(mapNaam("Archive"), "Archive");
  assert.equal(zoekMap(mappen, "saved templates/TEMPLATES - MAIL BUILDER"), "Templates - Mail Builder");
  assert.equal(zoekMap(mappen, "Default Folder"), "default folder");
  assert.equal(zoekMap(mappen, "Saved Templates"), "default folder");
  assert.equal(zoekMap(mappen, "Bestaat niet"), undefined);
});
