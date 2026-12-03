import { test } from "node:test";
import assert from "node:assert/strict";

import { nieuwTool } from "./nieuw-tool";

test("wat_is_er_nieuw geeft alleen meldingen over pagina's die je mag zien", async () => {
  const zonder = await nieuwTool([]).run({});
  assert.match(zonder, /Een overzichtelijker menu/);
  assert.doesNotMatch(zonder, /PSV Play/);

  const met = await nieuwTool(["/dashboard/psv-play"]).run({});
  assert.match(met, /Kijkcijfers van PSV Play.*\(pagina: \/dashboard\/psv-play\)/);
});

test("de tool linkt naar het overzicht en heeft geen invoer", () => {
  const tool = nieuwTool([]);
  assert.equal(tool.href, "/dashboard/nieuw");
  assert.equal(tool.page, "/dashboard/assistent");
  assert.deepEqual(tool.lees({ iets: 1 }), { invoer: {} });
});
