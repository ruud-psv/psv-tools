import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { strToU8, unzipSync, zipSync } from "fflate";

import type { MailOpzet } from "@/lib/asana/brief";

import { ConceptFout, type MaileonConceptApi, type SchoneInvoer } from "./concept";
import { cms2ConceptApi, leesZip, maakZip, templateConcept } from "./template-concept";
import { MAIL_BUILDER_MAP, inMailBuilderMap, kiesMaileonTemplate, templateKern, zoekTemplate } from "./template-naam";
import { blokkenVan } from "./template-vullen";
import type { MaileonTemplate, MaileonTemplatesApi } from "./templates";

const KAARTVERKOOP = readFileSync(new URL("./fixtures/template-kaartverkoop.html", import.meta.url), "utf8");
const BEELD = new Uint8Array([137, 80, 78, 71, 1, 2, 3]);

/* ---------- Namen ---------- */

test("naam: TEMPLATE - … in Maileon hoort bij PSV … in de Mail Builder", () => {
  assert.equal(templateKern("TEMPLATE - Kaartverkoop"), templateKern("PSV Kaartverkoop"));
  assert.equal(templateKern("TEMPLATE - FANstore"), templateKern("PSV FANstore"));
  assert.equal(templateKern("TEMPLATE - Soccer School"), templateKern("PSV Soccer School"));
  assert.notEqual(templateKern("TEMPLATE - Kaartverkoop"), templateKern("PSV 1 Pre-match"));
  assert.equal(templateKern("TEMPLATE - Pre-match - PSV 1"), templateKern("PSV 1 Pre-match"));
  assert.equal(templateKern("TEMPLATE - PSV Vrouwen - Pre-match"), templateKern("PSV Vrouwen Pre-match"));
  assert.notEqual(templateKern("TEMPLATE - Kaartverkoop Vrouwen"), templateKern("PSV Kaartverkoop"));
  assert.notEqual(templateKern("TEMPLATE - PSV Vrouwen - Pre-match"), templateKern("PSV 1 Pre-match"));
});

test("naam: alleen een template uit de nieuwe editor, met id", () => {
  const lijst = [
    { naam: "TEMPLATE - Kaartverkoop", editor: "cms1", id: "1" },
    { naam: "TEMPLATE - Kaartverkoop", editor: "cms2" },
    { naam: "TEMPLATE - Kaartverkoop", editor: "cms2", id: "3" },
  ];
  assert.equal(zoekTemplate(lijst, "PSV Kaartverkoop")?.id, "3");
  assert.equal(zoekTemplate(lijst, "PSV FANstore"), undefined);
  assert.equal(zoekTemplate(lijst, ""), undefined);
});

test("naam: een variant uit de brief gaat voor, anders het template zelf", () => {
  const lijst = [
    { naam: "TEMPLATE - Kaartverkoop", editor: "cms2", id: "1" },
    { naam: "TEMPLATE - Kaartverkoop Vrouwen", editor: "cms2", id: "2" },
  ];
  const kaartverkoop = { template: "kaartverkoop", label: "PSV Kaartverkoop" } as const;
  assert.equal(kiesMaileonTemplate(lijst, kaartverkoop).template?.id, "1");
  assert.equal(kiesMaileonTemplate(lijst, { ...kaartverkoop, templateNaam: "Kaartverkoop Vrouwen" }).template?.id, "2");
  assert.deepEqual(kiesMaileonTemplate(lijst.slice(0, 1), { ...kaartverkoop, templateNaam: "Kaartverkoop Vrouwen" }), {
    template: lijst[0],
    variantOntbreekt: "Kaartverkoop Vrouwen",
  });
});

test("naam: Pre-match met de namen uit Maileon", () => {
  const lijst = [
    { naam: "TEMPLATE - PSV Vrouwen - Pre-match", editor: "cms2", id: "vr" },
    { naam: "TEMPLATE - Pre-match - PSV 1", editor: "cms2", id: "p1" },
  ];
  assert.equal(kiesMaileonTemplate(lijst, { template: "prematch", label: "PSV 1 Pre-match" }).template?.id, "p1");
  assert.equal(kiesMaileonTemplate(lijst, { template: "prematchvrouwen", label: "PSV Vrouwen Pre-match" }).template?.id, "vr");
});

test("naam: een template dat PSV Tools niet kan vullen (PSV Play) nooit, ook niet bij dezelfde naam", () => {
  const lijst = [{ naam: "TEMPLATE - PSV Play", editor: "cms2", id: "1" }];
  assert.equal(zoekTemplate(lijst, "PSV Play")?.id, "1");
  assert.deepEqual(kiesMaileonTemplate(lijst, { template: "psvplay", label: "PSV Play" }), {});
});

test("naam: de map Templates - Mail Builder", () => {
  assert.ok(inMailBuilderMap({ map: MAIL_BUILDER_MAP }));
  assert.ok(inMailBuilderMap({ map: "templates/mail builder" }));
  assert.ok(!inMailBuilderMap({ map: "Templates" }));
});

/* ---------- Zip ---------- */

test("zip: index.html eruit, de beelden ongewijzigd terug", () => {
  const zip = zipSync({ "index.html": strToU8("<p>hoi</p>"), "resources/": new Uint8Array(), "resources/logo.png": BEELD });
  const { index, bestanden } = leesZip(zip);
  assert.equal(index, "<p>hoi</p>");
  assert.deepEqual(Object.keys(bestanden), ["resources/logo.png"]);

  const terug = unzipSync(maakZip("<p>nieuw</p>", bestanden));
  assert.equal(new TextDecoder().decode(terug["index.html"]), "<p>nieuw</p>");
  assert.deepEqual(terug["resources/logo.png"], BEELD);
});

test("zip: zonder index.html of geen zip is een ConceptFout", () => {
  assert.throws(() => leesZip(zipSync({ "anders.html": strToU8("x") })), ConceptFout);
  assert.throws(() => leesZip(strToU8("geen zip")), ConceptFout);
});

/* ---------- Concept ---------- */

const TEMPLATE: MaileonTemplate = {
  id: "abc-123",
  naam: "TEMPLATE - Kaartverkoop",
  pad: "/Templates - Mail Builder/TEMPLATE - Kaartverkoop",
  map: "Templates - Mail Builder",
  editor: "cms2",
};

function nepTemplates(lijst: MaileonTemplate[], index = KAARTVERKOOP) {
  const log: string[] = [];
  let geupload: Uint8Array | null = null;
  const api: MaileonTemplatesApi = {
    async lijst(editor) { log.push(`lijst ${editor}`); return editor === "cms2" ? lijst : []; },
    async maakAan(naam, _onderwerp, editor) { log.push(`maakAan ${naam} ${editor}`); return 501; },
    async zetTemplate() { throw new Error("niet nodig"); },
    async zetOnderwerp() { throw new Error("niet nodig"); },
    async zetPreviewTekst() { throw new Error("niet nodig"); },
    async templateZip(id) { log.push(`templateZip ${id}`); return zipSync({ "index.html": strToU8(index), "resources/beeld.png": BEELD }); },
    async zetInhoud(id, zip) { log.push(`zetInhoud ${id}`); geupload = zip; },
    async leesInhoud(id) { log.push(`leesInhoud ${id}`); return geupload ?? new Uint8Array(); },
  };
  return { api, log, geupload: () => geupload };
}

const basis: MaileonConceptApi = {
  async maakAan() { throw new Error("de oude editor hoort niet"); },
  async zetHtml() { throw new Error("de oude editor hoort niet"); },
  async zetOnderwerp() {},
  async zetPreviewTekst() {},
  async zetAfzender() {},
  async leesHtml() { throw new Error("de oude editor hoort niet"); },
  async leesStatus() { return "draft"; },
  async leesVoorbeeld() { return null; },
};

const OPZET = {
  template: "kaartverkoop",
  mailNaam: "Kaartverkoop PSV - Ajax",
  preheaderTekst: "",
  utmCampaign: "dmid26-99",
  aanhefText: "Hoi {VOORNAAM},",
  blocks: [{ content: "<p>Samengevoegd</p>", blockBg: "wit", heeftCta: false, ctaLabel: "", ctaUrl: "" }],
  copyBlokken: [{ titel: "Bereikbaarheid", content: "<p>Kom op tijd.</p>", blockBg: "grijs", heeftCta: false, ctaLabel: "", ctaUrl: "" }],
  heeftAfsluitRegel: false,
  afsluitRegel: "",
} as unknown as MailOpzet;

const GEGEVENS: SchoneInvoer = { naam: "Kaartverkoop - DMID26-99", onderwerp: "Kaarten!", html: "<html>Mail Builder</html>", nieuw: false };

test("concept: het template uit de map, gevuld met de brief", async () => {
  const { api, log } = nepTemplates([{ ...TEMPLATE, map: "Andere map" }, TEMPLATE]);
  const tc = await templateConcept(api, basis, OPZET, GEGEVENS);
  assert.ok(tc);
  assert.equal(tc.template.id, "abc-123");
  assert.deepEqual(tc.letOp, []);
  assert.deepEqual(log, ["lijst cms2", "templateZip abc-123"]);
  // De blokken met losse titels, niet de samengevoegde van de Mail Builder.
  const teksten = blokkenVan(tc.invoer.html).map((b) => String(b.content.text ?? ""));
  assert.ok(teksten.includes("<b>Bereikbaarheid</b>"));
  assert.ok(!teksten.some((t) => t.includes("Samengevoegd")));
  assert.equal(tc.invoer.naam, GEGEVENS.naam);
  assert.equal(tc.invoer.onderwerp, GEGEVENS.onderwerp);
});

test("concept: geen template voor deze brief in de map: null (dan de Mail Builder)", async () => {
  const { api, log } = nepTemplates([{ ...TEMPLATE, map: "Andere map" }, { ...TEMPLATE, naam: "TEMPLATE - FANstore" }]);
  assert.equal(await templateConcept(api, basis, OPZET, GEGEVENS), null);
  assert.deepEqual(log, ["lijst cms2"]);
});

test("concept: de variant uit de brief, of het template zelf met een let op", async () => {
  const vrouwen = { ...TEMPLATE, id: "vrouwen-1", naam: "TEMPLATE - Kaartverkoop Vrouwen" };
  const opzet = { ...OPZET, templateNaam: "Kaartverkoop Vrouwen" } as MailOpzet;
  const met = await templateConcept(nepTemplates([TEMPLATE, vrouwen]).api, basis, opzet, GEGEVENS);
  assert.equal(met?.template.id, "vrouwen-1");
  assert.deepEqual(met?.letOp, []);
  const zonder = await templateConcept(nepTemplates([TEMPLATE]).api, basis, opzet, GEGEVENS);
  assert.equal(zonder?.template.id, "abc-123");
  assert.match(zonder?.letOp.join("\n") ?? "", /Geen template "Kaartverkoop Vrouwen" in Maileon/);
});

test("concept: PSV Play blijft de Mail Builder, zonder Maileon te vragen", async () => {
  const { api, log } = nepTemplates([{ ...TEMPLATE, naam: "TEMPLATE - PSV Play" }]);
  assert.equal(await templateConcept(api, basis, { ...OPZET, template: "psvplay" } as MailOpzet, GEGEVENS), null);
  assert.deepEqual(log, []);
});

test("concept: een template dat PSV Tools niet kan vullen is een ConceptFout", async () => {
  const { api } = nepTemplates([TEMPLATE], "<html><body>Geen blokken</body></html>");
  await assert.rejects(templateConcept(api, basis, OPZET, GEGEVENS), (err: unknown) => err instanceof ConceptFout && /TEMPLATE - Kaartverkoop/.test(err.message));
});

test("concept: het template uit het ene account, de mailing in het andere", async () => {
  const bron = nepTemplates([TEMPLATE]);
  const doel = nepTemplates([]);
  const tc = await templateConcept(bron.api, basis, OPZET, GEGEVENS, doel.api);
  assert.ok(tc);
  await tc.api.maakAan("Naam", "Onderwerp");
  await tc.api.zetHtml(501, tc.invoer.html);
  // Lijst en zip uit de bron (het PSV-account); aanmaken en uploaden in het doel.
  assert.deepEqual(bron.log, ["lijst cms2", "templateZip abc-123"]);
  assert.deepEqual(doel.log, ["maakAan Naam cms2", "zetInhoud 501"]);
  assert.deepEqual(unzipSync(doel.geupload()!)["resources/beeld.png"], BEELD);
});

test("concept: de client maakt aan in de nieuwe editor en uploadt de zip met de beelden", async () => {
  const nep = nepTemplates([TEMPLATE]);
  const api = cms2ConceptApi(basis, nep.api, { "resources/beeld.png": BEELD });
  assert.equal(await api.maakAan("Naam", "Onderwerp"), 501);
  await api.zetHtml(501, "<p>gevuld</p>");
  const zip = unzipSync(nep.geupload()!);
  assert.equal(new TextDecoder().decode(zip["index.html"]), "<p>gevuld</p>");
  assert.deepEqual(zip["resources/beeld.png"], BEELD);
  assert.equal(await api.leesHtml(501), "<p>gevuld</p>");
  assert.deepEqual(nep.log, ["maakAan Naam cms2", "zetInhoud 501", "leesInhoud 501"]);
});
