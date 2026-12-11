import { test } from "node:test";
import assert from "node:assert/strict";

import { META_MCP_ALLOWED_TOOLS, META_MCP_LEES_TOOLS, META_MCP_SERVER_NAME, metaToolset, resultaatTekst, vergelijkTools } from "./meta-mcp";
import { MetaMcpConfigFout, metaMcpToken } from "./meta-mcp-lijst";

test("metaToolset: alles uit, alleen de allowlist aan", () => {
  assert.deepEqual(metaToolset(["get_insights", "create_campaign"]), {
    type: "mcp_toolset",
    mcp_server_name: META_MCP_SERVER_NAME,
    default_config: { enabled: false },
    configs: { get_insights: { enabled: true }, create_campaign: { enabled: true } },
  });
  // Een lege allowlist zet niets aan.
  assert.deepEqual(metaToolset([]).configs, {});
  assert.deepEqual(metaToolset([]).default_config, { enabled: false });
});

test("allowlist: het model zet niets live, wijzigt, verwijdert of kopieert niets", () => {
  for (const verboden of ["ads_activate_entity", "ads_update_entity", "ads_duplicate_entity", "ads_boost_ig_post"]) {
    assert.ok(!META_MCP_ALLOWED_TOOLS.includes(verboden), verboden);
  }
  for (const naam of META_MCP_ALLOWED_TOOLS) {
    assert.doesNotMatch(naam, /activate|update|delete|duplicate|boost|upload|permission|disconnect/, naam);
    // Schrijven mag alleen via de drie concept-tools.
    if (!naam.startsWith("ads_create_")) continue;
    assert.ok(["ads_create_campaign", "ads_create_ad_set", "ads_create_ad"].includes(naam), naam);
  }
  assert.equal(new Set(META_MCP_ALLOWED_TOOLS).size, META_MCP_ALLOWED_TOOLS.length);
  // De analyse krijgt alleen de leestools.
  for (const naam of META_MCP_LEES_TOOLS) assert.ok(!naam.startsWith("ads_create_"), naam);
});

test("vergelijkTools: toegestane tools eerst, soort uit de annotaties, onbekende namen apart", () => {
  const live = [
    { name: "update_budget", description: "Budget", inputSchema: {}, annotations: { destructiveHint: true } },
    { name: "get_insights", description: "Cijfers", inputSchema: {}, annotations: { readOnlyHint: true } },
    { name: "create_campaign", description: "Nieuw", inputSchema: {} },
  ];
  const { tools, onbekend } = vergelijkTools(live, ["get_insights", "create_campaign", "get_insigths"]);
  assert.deepEqual(
    tools.map((t) => [t.name, t.toegestaan, t.soort]),
    [
      ["create_campaign", true, "onbekend"],
      ["get_insights", true, "leest"],
      ["update_budget", false, "schrijft"],
    ]
  );
  assert.deepEqual(onbekend, ["get_insigths"]);
});

test("resultaatTekst: tekst uit een MCP-resultaat, op één regel en ingekort", () => {
  assert.equal(resultaatTekst("Niet\n  toegestaan"), "Niet toegestaan");
  assert.equal(resultaatTekst([{ type: "text", text: "Budget" }, { type: "text", text: "geblokkeerd" }]), "Budget geblokkeerd");
  const lang = resultaatTekst("x".repeat(1000));
  assert.equal(lang.length, 301);
  assert.ok(lang.endsWith("…"));
});

test("metaMcpToken: verplicht, en zonder spaties", () => {
  assert.throws(() => metaMcpToken({}), MetaMcpConfigFout);
  assert.throws(() => metaMcpToken({ META_MCP_TOKEN: "abc def" }), /spaties/);
  assert.equal(metaMcpToken({ META_MCP_TOKEN: " abc " }), "abc");
});
