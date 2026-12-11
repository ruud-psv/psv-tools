import { test } from "node:test";
import assert from "node:assert/strict";

import { isGemetenPagina, normaliseerPad, toolNaam, toolVoorPad } from "./pad";
import { dagEnUur, dagenTussen, dagenVanTot, dagPlus } from "./tijd";

test("normaliseerPad: geen zoekparameters, geen slash aan het eind, id's worden :id", () => {
  assert.equal(normaliseerPad("/dashboard/utm-builder?bron=mail#top"), "/dashboard/utm-builder");
  assert.equal(normaliseerPad("/dashboard/utm-builder/"), "/dashboard/utm-builder");
  assert.equal(normaliseerPad("/dashboard/ticketing-stadion/12345"), "/dashboard/ticketing-stadion/:id");
  assert.equal(normaliseerPad("/stuk/3f2b9c1e-1a2b-4c3d-9e8f-0a1b2c3d4e5f"), "/stuk/:id");
  assert.equal(normaliseerPad("/share/dm/eyJpZCI6MTIzNDV9abc"), "/share/dm/:id");
  assert.equal(normaliseerPad("/dashboard/aangrenzende-stoelen"), "/dashboard/aangrenzende-stoelen");
  assert.equal(normaliseerPad("/dashboard"), "/dashboard");
});

test("normaliseerPad weigert wat geen pad is", () => {
  assert.equal(normaliseerPad("https://evil.example/dashboard"), null);
  assert.equal(normaliseerPad("dashboard"), null);
  assert.equal(normaliseerPad("/dashboard/<script>"), null);
  assert.equal(normaliseerPad("/a/b/c/d/e/f/g/h/i"), null);
  assert.equal(normaliseerPad("/dashboard/%E0%A4%A"), null);
});

test("toolVoorPad: elke tool uit lib/tools.ts wordt vanzelf herkend, ook op subpagina's", () => {
  assert.equal(toolVoorPad("/dashboard/utm-builder"), "/dashboard/utm-builder");
  assert.equal(toolVoorPad("/dashboard/assistent/documenten"), "/dashboard/assistent");
  assert.equal(toolVoorPad("/dashboard/ticketing-stadion/:id"), "/dashboard/ticketing-stadion");
  assert.equal(toolVoorPad("/dashboard/beheer"), "/dashboard/beheer");
  assert.equal(toolVoorPad("/dashboard"), "/dashboard");
  assert.equal(toolVoorPad("/dashboard/nieuw"), "/dashboard/nieuw");
  assert.equal(toolVoorPad("/dashboard/wachtlijst"), "/dashboard/wachtlijst");
  assert.equal(toolVoorPad("/share/dm/:id"), "/share/dm");
});

test("toolNaam: de naam uit de sidebar, of een leesbare naam", () => {
  assert.equal(toolNaam("/dashboard/utm-builder"), "UTM Builder");
  assert.equal(toolNaam("/dashboard"), "Overzicht");
  assert.equal(toolNaam("/dashboard/beheer"), "Beheer");
  assert.equal(toolNaam("/share/dm"), "Deellink DM Performance");
  assert.equal(toolNaam("/share/iets-nieuws"), "Deellink iets-nieuws");
  assert.equal(toolNaam("/dashboard/wachtlijst"), "Wachtlijst");
});

test("de tracker meet alleen het dashboard", () => {
  assert.ok(isGemetenPagina("/dashboard"));
  assert.ok(isGemetenPagina("/dashboard/kennisbank"));
  assert.ok(!isGemetenPagina("/dashboardx"));
  assert.ok(!isGemetenPagina("/share/dm"));
  assert.ok(!isGemetenPagina("/login"));
});

test("dagen en uren in Nederlandse tijd, ook rond de wintertijd", () => {
  assert.deepEqual(dagEnUur(new Date("2026-12-11T23:30:00Z")), { dag: "2026-12-12", uur: "00" });
  assert.deepEqual(dagEnUur(new Date("2026-07-01T21:59:00Z")), { dag: "2026-07-01", uur: "23" });
  assert.deepEqual(dagEnUur(new Date("2026-10-25T00:30:00Z")), { dag: "2026-10-25", uur: "02" });
  assert.deepEqual(dagEnUur(new Date("2026-10-25T01:30:00Z")), { dag: "2026-10-25", uur: "02" });
  assert.equal(dagPlus("2026-12-31", 1), "2027-01-01");
  assert.equal(dagPlus("2026-03-01", -1), "2026-02-28");
  assert.equal(dagenTussen("2026-12-01", "2026-12-11"), 10);
  assert.deepEqual(dagenVanTot("2026-12-30", "2027-01-01"), ["2026-12-30", "2026-12-31", "2027-01-01"]);
});
