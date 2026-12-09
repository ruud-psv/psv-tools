import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { maileonVraag } from "./concept";
import { MaileonFout } from "./rapport";
import {
  TemplateFout,
  alleTemplates,
  controleerTemplateInvoer,
  inMailBuilderMap,
  leesTemplates,
  mailBuilderTemplates,
  mapVan,
  maileonTemplatesApi,
  zetTemplateConcept,
  type MaileonTemplate,
  type MaileonTemplatesApi,
} from "./templates";

/* ---------- De lijst lezen ---------- */

// Uit de documentatie van Maileon: Get Templates (nieuwe editor).
const CMS2_JSON = JSON.stringify([
  { id: "n1000000103_5", name: "Template Default Folder", path: "/default folder/Template Default Folder", created: "2026-06-12T12:04:04+0000", tags: [] },
  { id: "n1000000103_8", name: "Template 2 Nice Layout", path: "/Subfolder/Template 2 Nice Layout", created: "2026-06-12T12:06:25+0000", tags: ["even_nicer"] },
  { id: "n1000000103_7", name: "Template 1 Nice Layout", path: "/Subfolder/Template 1 Nice Layout", created: "2026-06-12T12:06:06+0000", tags: [] },
]);

// Uit de documentatie van Maileon: Get List of Mailing Templates (oude editor).
const CMS1_XML = `<mailing_templates>
    <mailing_template>
        <name>XQ Blackfriday</name>
        <path>Black Friday/XQ Blackfriday</path>
        <created>2018-11-04T13:12:53+0100</created>
    </mailing_template>
    <mailing_template>
        <name>Rechnungsversand DE</name>
        <path>Mailings XQ/Rechnungsversand DE</path>
        <created>2018-11-29T11:49:19+0100</created>
    </mailing_template>
</mailing_templates>`;

test("lijst: JSON van de nieuwe editor, gesorteerd op map en naam", () => {
  const templates = leesTemplates(CMS2_JSON, "cms2");
  assert.deepEqual(
    templates.map((t) => [t.map, t.naam]),
    [
      ["default folder", "Template Default Folder"],
      ["Subfolder", "Template 1 Nice Layout"],
      ["Subfolder", "Template 2 Nice Layout"],
    ]
  );
  const [eerste] = templates;
  assert.equal(eerste.pad, "/default folder/Template Default Folder");
  assert.equal(eerste.editor, "cms2");
  assert.equal(eerste.aangemaakt, "2026-06-12T12:04:04.000Z");
  assert.equal(eerste.tags, undefined);
  assert.deepEqual(templates[2].tags, ["even_nicer"]);
});

test("lijst: XML van de oude editor, met de tijdzone zonder dubbele punt", () => {
  const templates = leesTemplates(CMS1_XML, "cms1");
  assert.equal(templates.length, 2);
  assert.deepEqual(templates[0], {
    naam: "XQ Blackfriday",
    pad: "Black Friday/XQ Blackfriday",
    map: "Black Friday",
    editor: "cms1",
    aangemaakt: "2018-11-04T12:12:53.000Z",
  });
});

test("lijst: rijen zonder pad vallen weg, een naam ontbreekt dan het einde van het pad", () => {
  const templates = leesTemplates(JSON.stringify([{ name: "Zonder pad" }, { path: "Map/Alleen pad" }, "onzin", null]), "cms1");
  assert.deepEqual(templates, [{ naam: "Alleen pad", pad: "Map/Alleen pad", map: "Map", editor: "cms1" }]);
});

test("lijst: leeg antwoord is een lege lijst, onleesbaar antwoord een fout", () => {
  assert.deepEqual(leesTemplates("", "cms2"), []);
  assert.deepEqual(leesTemplates("<mailing_templates/>", "cms1"), []);
  assert.throws(() => leesTemplates("{kapot", "cms2"), (err: unknown) => err instanceof MaileonFout && err.status === 502);
});

test("map: alles vóór de naam", () => {
  assert.equal(mapVan("/default folder/Naam"), "default folder");
  assert.equal(mapVan("Map/Sub/Naam"), "Map/Sub");
  assert.equal(mapVan("Naam"), "");
});

/* ---------- De map voor PSV Tools ---------- */

function tpl(pad: string): MaileonTemplate {
  return { naam: pad.split("/").filter(Boolean).pop() ?? pad, pad, map: mapVan(pad), editor: "cms2" };
}

test("map: Templates - Mail Builder, ongevoelig voor hoofdletters, spaties en streepjes", () => {
  assert.ok(inMailBuilderMap(tpl("/Templates - Mail Builder/TEMPLATE - Kaartverkoop")));
  assert.ok(inMailBuilderMap(tpl("/templates - mail builder/TEMPLATE - FANstore")));
  assert.ok(inMailBuilderMap(tpl("Templates/Mail Builder/TEMPLATE - Soccer School")));
  assert.ok(!inMailBuilderMap(tpl("/default folder/TEMPLATE - Kaartverkoop")));
  assert.ok(!inMailBuilderMap(tpl("/Templates - Mail Builder oud/Iets")));
  assert.ok(!inMailBuilderMap(tpl("TEMPLATE - Kaartverkoop")));
});

test("map: alleen de templates uit de map; staat daar niets, dan de mappen die er wel zijn", () => {
  const kaart = tpl("/Templates - Mail Builder/TEMPLATE - Kaartverkoop");
  const ander = tpl("/default folder/Oud");
  const los = tpl("Los");
  assert.deepEqual(mailBuilderTemplates([ander, kaart, los]), { templates: [kaart], andereMappen: [] });
  assert.deepEqual(mailBuilderTemplates([los, ander]), { templates: [], andereMappen: ["(zonder map)", "default folder"] });
  assert.deepEqual(mailBuilderTemplates([]), { templates: [], andereMappen: [] });
});

/* ---------- De client ---------- */

interface Verzoek {
  methode: string;
  url: URL;
  headers: Record<string, string>;
  body?: string;
}

function nepFetch(antwoorden: { status?: number; body?: string }[]) {
  const verzoeken: Verzoek[] = [];
  const doeFetch = (async (input: URL | string, init?: RequestInit) => {
    verzoeken.push({
      methode: init?.method ?? "GET",
      url: new URL(String(input)),
      headers: (init?.headers ?? {}) as Record<string, string>,
      body: typeof init?.body === "string" ? init.body : undefined,
    });
    const a = antwoorden.shift() ?? { status: 204 };
    const status = a.status ?? 200;
    return new Response(status === 204 ? null : (a.body ?? ""), { status });
  }) as typeof fetch;
  return { doeFetch, verzoeken };
}

function client(antwoorden: { status?: number; body?: string }[]) {
  const { doeFetch, verzoeken } = nepFetch(antwoorden);
  return { api: maileonTemplatesApi(maileonVraag({ apiKey: "sleutel" }, doeFetch)), verzoeken };
}

test("client: de lijst per editor, als JSON gevraagd", async () => {
  const { api, verzoeken } = client([{ body: CMS2_JSON }, { body: CMS1_XML }]);
  assert.equal((await api.lijst("cms2")).length, 3);
  assert.equal((await api.lijst("cms1")).length, 2);
  assert.equal(verzoeken[0].methode, "GET");
  assert.equal(verzoeken[0].url.pathname, "/1.0/media/templates");
  assert.equal(verzoeken[1].url.pathname, "/1.0/media/templates/mailings");
  assert.match(verzoeken[0].headers.Accept, /json/);
  assert.equal(verzoeken[0].headers.Authorization, `Basic ${Buffer.from("sleutel").toString("base64")}`);
});

test("client: aanmaken voor de editor van het template", async () => {
  const { api, verzoeken } = client([{ status: 201, body: "4317" }, { status: 201, body: "<id>4318</id>" }]);
  assert.equal(await api.maakAan("Naam - DMID26-1", "Onderwerp", "cms2"), 4317);
  assert.equal(await api.maakAan("Naam - DMID26-2", "Onderwerp", "cms1"), 4318);
  const [nieuw, oud] = verzoeken;
  assert.equal(nieuw.methode, "POST");
  assert.equal(nieuw.url.pathname, "/1.0/mailings");
  assert.equal(nieuw.url.searchParams.get("name"), "Naam - DMID26-1");
  assert.equal(nieuw.url.searchParams.get("subject"), "Onderwerp");
  assert.equal(nieuw.url.searchParams.get("type"), "regular");
  assert.equal(nieuw.url.searchParams.get("editorVersion"), "2");
  assert.equal(oud.url.searchParams.get("editorVersion"), "1");
});

test("client: template zetten in de nieuwe editor, met het pad zonder eerste schuine streep", async () => {
  const { api, verzoeken } = client([{ status: 200 }]);
  await api.zetTemplate(241, { pad: "/default folder/My Example", editor: "cms2" });
  const [v] = verzoeken;
  assert.equal(v.methode, "PUT");
  assert.equal(v.url.pathname, "/1.0/mailings/241/cms2/contents");
  assert.equal(v.url.searchParams.get("templatePath"), "default folder/My Example");
});

test("client: template zetten in de oude editor, met het pad in XML", async () => {
  const { api, verzoeken } = client([{ status: 200 }]);
  await api.zetTemplate(435645, { pad: "My Subfolder/Weekly Campaign", editor: "cms1" });
  const [v] = verzoeken;
  assert.equal(v.methode, "PUT");
  assert.equal(v.url.pathname, "/1.0/mailings/435645/template");
  assert.match(v.headers["Content-Type"], /^application\/vnd\.maileon\.api\+xml/);
  assert.match(v.body ?? "", /<templateid><!\[CDATA\[My Subfolder\/Weekly Campaign\]\]><\/templateid>/);
});

/* ---------- Beide editors ---------- */

function nepApi(opties: { cms2?: MaileonTemplate[] | Error; cms1?: MaileonTemplate[] | Error; zetTemplate?: Error } = {}) {
  const log: string[] = [];
  const api: MaileonTemplatesApi = {
    async lijst(editor) {
      const uit = opties[editor] ?? [];
      if (uit instanceof Error) throw uit;
      return uit;
    },
    async maakAan(naam, _onderwerp, editor) { log.push(`maakAan ${naam} ${editor}`); return 77; },
    async zetTemplate(id, t) {
      log.push(`zetTemplate ${id} ${t.pad}`);
      if (opties.zetTemplate) throw opties.zetTemplate;
    },
    async zetOnderwerp(id) { log.push(`zetOnderwerp ${id}`); },
    async zetPreviewTekst(id) { log.push(`zetPreviewTekst ${id}`); },
    async templateZip() { throw new Error("niet in deze test"); },
    async zetInhoud() { throw new Error("niet in deze test"); },
    async leesInhoud() { throw new Error("niet in deze test"); },
  };
  return { api, log };
}

const NIEUW: MaileonTemplate = { naam: "Nieuw", pad: "/default folder/Nieuw", map: "default folder", editor: "cms2" };
const OUD: MaileonTemplate = { naam: "Oud", pad: "Map/Oud", map: "Map", editor: "cms1" };

test("beide editors: de templates van allebei", async () => {
  const { api } = nepApi({ cms2: [NIEUW], cms1: [OUD] });
  assert.deepEqual(await alleTemplates(api), { templates: [NIEUW, OUD], fouten: [] });
});

test("beide editors: lukt één lijst niet, dan de andere met een melding", async () => {
  const { api } = nepApi({ cms2: new MaileonFout("CMS2 not enabled", 400), cms1: [OUD] });
  const uit = await alleTemplates(api);
  assert.deepEqual(uit.templates, [OUD]);
  assert.deepEqual(uit.fouten, ["Templates van de nieuwe editor: Maileon gaf een fout (400): CMS2 not enabled"]);
});

test("beide editors: lukt geen van beide, dan de fout", async () => {
  const { api } = nepApi({ cms2: new MaileonFout("no such api key", 401), cms1: new MaileonFout("no such api key", 401) });
  await assert.rejects(alleTemplates(api), (err: unknown) => err instanceof MaileonFout && err.status === 401);
});

/* ---------- Concept op een template ---------- */

const GOED = {
  template: { pad: "/default folder/Nieuw", editor: "cms2" },
  naam: "PSV Kaartverkoop - Test",
  dmid: "DMID26-1",
  onderwerp: "Onderwerp",
  previewTekst: "Preview",
};

test("invoer: template, naam en onderwerp zijn nodig", () => {
  assert.deepEqual(controleerTemplateInvoer({ ...GOED, template: undefined }), { fout: "Kies eerst een template uit Maileon." });
  assert.deepEqual(controleerTemplateInvoer({ ...GOED, template: { pad: "x", editor: "cms3" } }), { fout: "Onbekende editor voor dit template." });
  assert.deepEqual(controleerTemplateInvoer({ ...GOED, template: { pad: "Map/\nNaam", editor: "cms1" } }), {
    fout: "Dit pad van een template kan PSV Tools niet gebruiken.",
  });
  assert.deepEqual(controleerTemplateInvoer({ ...GOED, onderwerp: " " }), { fout: "Vul het onderwerp in." });
});

test("invoer: schoon, met de naam volgens de conventie", () => {
  const uit = controleerTemplateInvoer(GOED);
  assert.ok(!("fout" in uit));
  assert.deepEqual(uit.template, { pad: "/default folder/Nieuw", editor: "cms2" });
  assert.equal(uit.onderwerp, "Onderwerp");
  assert.equal(uit.previewTekst, "Preview");
  assert.equal(uit.dmid, "DMID26-1");
  assert.match(uit.naam, /DMID26-1/);
});

test("concept: aanmaken, template, en daarna onderwerp en preview-tekst opnieuw", async () => {
  const invoer = controleerTemplateInvoer(GOED);
  assert.ok(!("fout" in invoer));
  const { api, log } = nepApi();
  assert.equal(await zetTemplateConcept(api, invoer), 77);
  assert.deepEqual(log, [`maakAan ${invoer.naam} cms2`, "zetTemplate 77 /default folder/Nieuw", "zetOnderwerp 77", "zetPreviewTekst 77"]);
});

test("concept: lukt het template niet, dan een fout met het mailing-ID", async () => {
  const invoer = controleerTemplateInvoer({ ...GOED, previewTekst: "" });
  assert.ok(!("fout" in invoer));
  const { api, log } = nepApi({ zetTemplate: new MaileonFout("template not found", 404) });
  await assert.rejects(
    zetTemplateConcept(api, invoer),
    (err: unknown) => err instanceof TemplateFout && err.mailingId === 77 && /template not found/.test(err.message)
  );
  assert.deepEqual(log, [`maakAan ${invoer.naam} cms2`, "zetTemplate 77 /default folder/Nieuw"]);
});

test("de templates-client kan niet versturen, inplannen of een doelgroep kiezen", () => {
  for (const bestand of ["./templates.ts", "./template-concept.ts", "./template-vullen.ts"]) {
    const bron = readFileSync(new URL(bestand, import.meta.url), "utf8");
    const code = bron.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    for (const verboden of ["sendnow", "schedule", "targetgroupid", "checks/testsendout"]) {
      assert.ok(!code.toLowerCase().includes(verboden), `${bestand} noemt ${verboden}`);
    }
  }
});
