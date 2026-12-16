import { test } from "node:test";
import assert from "node:assert/strict";

import { RESERVE_TEMPLATES, keuzeVoorSoort, templateKeuzes } from "./templates";

const MAP = "Templates - Mail Builder";

test("templateKeuzes: alleen de map van de automaat, nieuwe editor, met een soort die hij kan vullen", () => {
  const { keuzes, overig } = templateKeuzes([
    { naam: "TEMPLATE - Kaartverkoop", map: MAP, editor: "cms2", id: "a" },
    { naam: "TEMPLATE - Kaartverkoop Vrouwen", map: MAP, editor: "cms2", id: "b" },
    { naam: "TEMPLATE - Pre-match - PSV 1", map: "Templates/Mail Builder", editor: "cms2", id: "c" },
    { naam: "TEMPLATE - PSV Play", map: MAP, editor: "cms2", id: "d" },
    { naam: "TEMPLATE - FANstore", map: "default folder", editor: "cms2", id: "e" },
    { naam: "TEMPLATE - Soccer School", map: MAP, editor: "cms1", id: "f" },
    { naam: "TEMPLATE - Tours", map: MAP, editor: "cms2" },
  ]);
  assert.deepEqual(keuzes, [
    { naam: "TEMPLATE - Kaartverkoop", template: "kaartverkoop", variant: false },
    { naam: "TEMPLATE - Kaartverkoop Vrouwen", template: "kaartverkoop", variant: true },
    { naam: "TEMPLATE - Pre-match - PSV 1", template: "prematch", variant: false },
  ]);
  // PSV Play staat in de map, maar de automaat vult het niet uit Maileon.
  assert.deepEqual(overig, ["TEMPLATE - PSV Play"]);
});

test("keuzeVoorSoort: het template zelf vóór een variant; de reserve kent alle soorten die te vullen zijn", () => {
  const keuzes = [
    { naam: "TEMPLATE - Kaartverkoop Vrouwen", template: "kaartverkoop" as const, variant: true },
    { naam: "TEMPLATE - Kaartverkoop", template: "kaartverkoop" as const, variant: false },
  ];
  assert.equal(keuzeVoorSoort(keuzes, "kaartverkoop")?.naam, "TEMPLATE - Kaartverkoop");
  assert.equal(keuzeVoorSoort(keuzes, "fanstore"), undefined);
  assert.equal(keuzeVoorSoort(keuzes, null), undefined);
  assert.ok(RESERVE_TEMPLATES.some((t) => t.naam === "PSV 1 Pre-match"));
  assert.ok(!RESERVE_TEMPLATES.some((t) => t.template === "psvplay"));
});
