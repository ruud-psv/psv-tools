import { test } from "node:test";
import assert from "node:assert/strict";

import { META_MCP_SERVER_NAME, metaToolset, resultaatTekst, vergelijkTools } from "./meta-mcp";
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
