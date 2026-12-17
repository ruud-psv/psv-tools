import { test } from "node:test";
import assert from "node:assert/strict";

import {
  idVan,
  instructiesVan,
  leesVaardigheid,
  normaliseer,
  vaardighedenContext,
  vaardighedenMetKoppeling,
  vaardighedenVoor,
  vaardigheidTool,
  type Vaardigheid,
} from "./vaardigheden";
import { eigenTools, mcpGroepen } from "./catalogus";
import { CONTACTDRUK_ADVIES_ID, MAIL_CONCEPT_ID, MAIL_FEEDBACK_ID,
  PAID_ADS_OPTIMALISATIE_ID, STANDAARD_IDS, metStandaard, standaardVaardigheden } from "./standaard";
import type { McpServer } from "../mcp/config";

const PAGINAS = ["/dashboard/paid-ads", "/dashboard/fandesk"];

function v(id: string, extra: Partial<Vaardigheid> = {}): Vaardigheid {
  return { id, naam: id, wanneer: `Bij ${id}`, instructies: `Doe ${id}`, aan: true, assistent: "mag", paginas: [], ...extra };
}

test("idVan maakt een id uit de naam", () => {
  assert.equal(idVan("Copy beoordelen"), "copy-beoordelen");
  assert.equal(idVan("  Évaluatie: Campagne!! "), "evaluatie-campagne");
});

test("leesVaardigheid: verplichte velden, uniek id, alleen bekende pagina's", () => {
  const goed = leesVaardigheid(
    { naam: "Copy beoordelen", wanneer: "Bij copy", instructies: "Stap 1", paginas: ["/dashboard/paid-ads", "/x"], aan: false },
    [],
    PAGINAS
  );
  assert.ok("vaardigheid" in goed);
  assert.deepEqual(goed.vaardigheid, {
    id: "copy-beoordelen",
    naam: "Copy beoordelen",
    wanneer: "Bij copy",
    instructies: "Stap 1",
    aan: false,
    assistent: "mag",
    paginas: ["/dashboard/paid-ads"],
  });

  assert.ok("fout" in leesVaardigheid({ naam: "X", wanneer: "", instructies: "a" }, [], PAGINAS));
  assert.match(
    (leesVaardigheid({ naam: "Copy beoordelen", wanneer: "a", instructies: "b" }, [v("copy-beoordelen")], PAGINAS) as { fout: string }).fout,
    /al een vaardigheid/
  );
  // Wijzigen houdt het id, ook bij een nieuwe naam.
  const gewijzigd = leesVaardigheid({ naam: "Andere naam", wanneer: "a", instructies: "b" }, [v("copy-beoordelen")], PAGINAS, "copy-beoordelen");
  assert.ok("vaardigheid" in gewijzigd && gewijzigd.vaardigheid.id === "copy-beoordelen");
  assert.ok("fout" in leesVaardigheid({ naam: "!!!", wanneer: "a", instructies: "b" }, [], PAGINAS));
});

test("leesVaardigheid: assistent mag, moet of niet, en een koppeling", () => {
  const basis = { naam: "Advies", wanneer: "", instructies: "Stap 1" };
  // Bij "mag" is Wanneer verplicht, want daarop kiest de assistent.
  assert.match((leesVaardigheid(basis, [], PAGINAS) as { fout: string }).fout, /Wanneer/);
  const moet = leesVaardigheid({ ...basis, assistent: "moet" }, [], PAGINAS);
  assert.ok("vaardigheid" in moet && moet.vaardigheid.assistent === "moet" && moet.vaardigheid.wanneer === "");
  // Niet in de assistent en geen koppeling: nergens gebruikt.
  assert.match((leesVaardigheid({ ...basis, assistent: "nee" }, [], PAGINAS) as { fout: string }).fout, /nergens/);
  const gekoppeld = leesVaardigheid({ ...basis, assistent: "nee", koppeling: "asana-productiebord" }, [], PAGINAS);
  assert.ok("vaardigheid" in gekoppeld && gekoppeld.vaardigheid.koppeling === "asana-productiebord");
  assert.ok("fout" in leesVaardigheid({ ...basis, assistent: "moet", koppeling: "onbekend" }, [], PAGINAS));
  const zonder = leesVaardigheid({ ...basis, assistent: "moet", koppeling: "" }, [], PAGINAS);
  assert.ok("vaardigheid" in zonder && !("koppeling" in zonder.vaardigheid));
  // Een onbekende waarde voor assistent wordt "mag".
  const raar = leesVaardigheid({ ...basis, wanneer: "Bij advies", assistent: "soms" }, [], PAGINAS);
  assert.ok("vaardigheid" in raar && raar.vaardigheid.assistent === "mag");
});

test("normaliseer: oude vaardigheden zonder assistent worden mag; onbekende koppeling valt weg", () => {
  const oud = { id: "a", naam: "a", wanneer: "w", instructies: "i", aan: true, paginas: [] } as unknown as Vaardigheid;
  assert.equal(normaliseer(oud).assistent, "mag");
  assert.ok(!("koppeling" in normaliseer({ ...v("b"), koppeling: "weg" as never })));
});

test("vaardighedenVoor: alleen aan, niet 'nee', en alleen voor wie de pagina mag zien", () => {
  const alle = [
    v("a"),
    v("b", { aan: false }),
    v("c", { paginas: ["/dashboard/paid-ads"] }),
    v("d", { assistent: "nee", koppeling: "asana-productiebord" }),
    v("e", { assistent: "moet" }),
  ];
  assert.deepEqual(vaardighedenVoor(alle, ["/dashboard/fandesk"]).map((x) => x.id), ["a", "e"]);
  assert.deepEqual(vaardighedenVoor(alle, ["/dashboard/paid-ads"]).map((x) => x.id), ["a", "c", "e"]);
});

test("vaardighedenMetKoppeling: aan en gekoppeld, los van de assistent en de pagina's", () => {
  const alle = [
    v("a", { koppeling: "asana-productiebord", assistent: "nee" }),
    v("b", { koppeling: "asana-productiebord", aan: false }),
    v("c", { koppeling: "asana-productiebord", paginas: ["/dashboard/paid-ads"] }),
    v("d"),
  ];
  assert.deepEqual(vaardighedenMetKoppeling(alle, "asana-productiebord").map((x) => x.id), ["a", "c"]);
});

test("instructiesVan: één vaardigheid zoals hij is, meer met hun naam als kop, geen: null", () => {
  assert.equal(instructiesVan([]), null);
  assert.equal(instructiesVan([v("a", { instructies: "Doe a." })]), "Doe a.");
  assert.equal(instructiesVan([v("a", { naam: "A" }), v("b", { naam: "B" })]), "## A\nDoe a\n\n## B\nDoe b");
});

test("context: 'moet' staat er helemaal in, 'mag' alleen als regel, en de tool leest alleen 'mag'", async () => {
  const lijst = [v("vast", { naam: "Vaste toon", assistent: "moet", instructies: "Schrijf kort." }), v("los", { wanneer: "Bij copy" })];
  const context = vaardighedenContext(lijst)!;
  assert.match(context, /Vaste vaardigheden[\s\S]*## Vaste toon[\s\S]*Schrijf kort\./);
  assert.match(context, /- los: Bij copy/);
  assert.doesNotMatch(context, /- vast:/);
  const tool = vaardigheidTool(lijst)!;
  assert.ok("fout" in tool.lees({ naam: "vast" }));
  assert.ok("invoer" in tool.lees({ naam: "los" }));
  assert.equal(vaardigheidTool([v("vast", { assistent: "moet" })]), null);
  assert.equal(vaardighedenContext([v("x", { assistent: "nee" })]), null);
});

test("standaard: Contactdruk-advies, de twee mailvaardigheden en Paid Ads optimaliseren één keer neergezet, gekoppeld en niet in de assistent", () => {
  const [advies, concept, feedback, paidAds] = standaardVaardigheden();
  assert.equal(advies.id, CONTACTDRUK_ADVIES_ID);
  assert.equal(advies.assistent, "nee");
  assert.equal(advies.koppeling, "asana-productiebord");
  assert.deepEqual([concept.id, concept.naam, concept.koppeling], [MAIL_CONCEPT_ID, "Mail concept maken", "mail-concept"]);
  assert.deepEqual([feedback.id, feedback.naam, feedback.koppeling], [MAIL_FEEDBACK_ID, "Mail feedback verwerken", "mail-feedback"]);
  assert.deepEqual(
    [paidAds.id, paidAds.naam, paidAds.koppeling, paidAds.assistent],
    [PAID_ADS_OPTIMALISATIE_ID, "Paid Ads optimaliseren", "paid-ads-optimalisatie", "nee"]
  );
  // Elke standaard komt door dezelfde controle als een vaardigheid uit Beheer, met hetzelfde id.
  for (const s of standaardVaardigheden()) {
    const gelezen = leesVaardigheid(s, [], PAGINAS);
    assert.ok("vaardigheid" in gelezen, s.id);
    assert.equal(gelezen.vaardigheid.id, s.id);
  }
  assert.equal(standaardVaardigheden("  Eigen werkwijze ")[0].instructies, "Eigen werkwijze");
  assert.deepEqual(metStandaard([v("z")], [], standaardVaardigheden()).map((x) => x.id), [
    CONTACTDRUK_ADVIES_ID,
    MAIL_CONCEPT_ID,
    MAIL_FEEDBACK_ID,
    PAID_ADS_OPTIMALISATIE_ID,
    "z",
  ]);
  // Een lijst van vóór de mailvaardigheden: alleen de nieuwere komen erbij.
  assert.deepEqual(metStandaard([v("z")], [CONTACTDRUK_ADVIES_ID], standaardVaardigheden()).map((x) => x.id), [
    MAIL_CONCEPT_ID,
    MAIL_FEEDBACK_ID,
    PAID_ADS_OPTIMALISATIE_ID,
    "z",
  ]);
  // Al eens neergezet (en daarna verwijderd): niet terug.
  assert.deepEqual(metStandaard([v("z")], STANDAARD_IDS, standaardVaardigheden()).map((x) => x.id), ["z"]);
  // Bestaat het id al, dan blijft de eigen versie.
  const eigen = v(CONTACTDRUK_ADVIES_ID, { instructies: "Eigen" });
  const metEigen = metStandaard([eigen], [], standaardVaardigheden());
  assert.deepEqual(metEigen.map((x) => x.id), [CONTACTDRUK_ADVIES_ID, MAIL_CONCEPT_ID, MAIL_FEEDBACK_ID, PAID_ADS_OPTIMALISATIE_ID]);
  assert.equal(metEigen[0], eigen);
});

test("context en tool: lijst in de prompt, instructies op aanvraag", async () => {
  assert.equal(vaardighedenContext([]), null);
  assert.equal(vaardigheidTool([]), null);
  const lijst = [v("copy-beoordelen", { naam: "Copy beoordelen", wanneer: "Als iemand copy wil laten beoordelen" })];
  assert.match(vaardighedenContext(lijst)!, /- copy-beoordelen: Als iemand copy wil laten beoordelen/);
  const tool = vaardigheidTool(lijst)!;
  assert.equal(tool.geenBron, true);
  assert.ok("fout" in tool.lees({ naam: "iets-anders" }));
  const gelezen = tool.lees({ naam: "copy-beoordelen" });
  assert.ok("invoer" in gelezen);
  assert.match(await tool.run(gelezen.invoer), /Copy beoordelen[\s\S]*Doe copy-beoordelen/);
});

test("catalogus: eigen tools en MCP-tools met status", () => {
  const eigen = eigenTools();
  const namen = eigen.flatMap((g) => g.tools.map((t) => t.naam));
  for (const naam of ["kennisbank_pagina", "stuk_maken", "meta_creatives_tonen", "meta_creative_beelden", "vaardigheid_lezen"]) {
    assert.ok(namen.includes(naam), naam);
  }
  assert.equal(new Set(namen).size, namen.length);

  const server: McpServer = {
    id: "metaads",
    name: "Meta Ads",
    url: "https://example.test/mcp",
    auth: { type: "geen" } as McpServer["auth"],
    page: "/dashboard/paid-ads",
    enabled: true,
    tools: [
      { name: "rapport", description: "Cijfers", inputSchema: { type: "object", properties: { niveau: {} }, required: ["niveau"] }, annotations: { readOnlyHint: true }, enabled: true },
      { name: "campagnes", description: "Lijst", inputSchema: { type: "object" }, annotations: { readOnlyHint: true }, enabled: false },
      { name: "wijzig", description: "Schrijft", inputSchema: { type: "object" }, annotations: { readOnlyHint: false, destructiveHint: true }, enabled: false },
    ],
  };
  const [groep] = mcpGroepen([server]);
  assert.deepEqual(groep.tools.map((t) => t.status), ["aan", "uit", "geblokkeerd"]);
  assert.deepEqual(groep.tools[0].velden, ["niveau*"]);
  assert.match(groep.tools[0].naam, /^mcp_metaads_rapport/);
  assert.deepEqual(mcpGroepen([{ ...server, enabled: false }])[0].tools.map((t) => t.status), ["server uit", "server uit", "server uit"]);
});
