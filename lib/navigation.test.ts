import { test } from "node:test";
import assert from "node:assert/strict";
import { activeHref, ALL_LINKS, NAV_SECTIONS, sectionForPath, sectionsFor, UIT_MENU } from "@/lib/navigation";

test("elke pagina hangt precies één keer in de navigatie, behalve wat uit het menu is", () => {
  const placed = NAV_SECTIONS.flatMap((s) => s.groups.flatMap((g) => g.links.map((l) => l.href)));
  assert.equal(new Set(placed).size, placed.length, "een pagina staat dubbel");
  for (const href of ALL_LINKS.keys()) {
    if (UIT_MENU.has(href)) assert.ok(!placed.includes(href), `${href} staat toch in de navigatie`);
    else assert.ok(placed.includes(href), `${href} staat niet in de navigatie`);
  }
});

test("de Mail Builder staat niet meer in het menu, maar heeft nog wel een toegangsrecht", () => {
  assert.ok(UIT_MENU.has("/dashboard/mail-builder"));
  assert.ok(ALL_LINKS.has("/dashboard/mail-builder"));
  assert.ok(!sectionsFor([...ALL_LINKS.keys()]).some((s) => s.groups.some((g) => g.links.some((l) => l.href === "/dashboard/mail-builder"))));
});

test("beta tools krijgen het label Beta", () => {
  assert.equal(ALL_LINKS.get("/dashboard/assistent")?.beta, true);
  assert.equal(ALL_LINKS.get("/dashboard/kennisbank")?.beta, true);
  assert.equal(ALL_LINKS.get("/dashboard/utm-builder")?.beta, false);
});

test("Active & Engaged Fans staat als beta onder Marketing > Inzichten", () => {
  assert.equal(ALL_LINKS.get("/dashboard/fans")?.beta, true);
  const marketing = NAV_SECTIONS.find((s) => s.id === "marketing");
  const inzichten = marketing?.groups.find((g) => g.title === "Inzichten");
  assert.ok(inzichten?.links.some((l) => l.href === "/dashboard/fans"));
});

test("onderdelen zonder toegestane pagina's vallen weg", () => {
  const sections = sectionsFor(["/dashboard/fanstore"]);
  assert.deepEqual(sections.map((s) => s.id), ["merchandise"]);
});

test("het onderdeel volgt het pad, ook op subpagina's", () => {
  const sections = sectionsFor([...ALL_LINKS.keys()]);
  assert.equal(sectionForPath(sections, "/dashboard/ticketing-stadion/123")?.id, "ticketing");
  assert.equal(sectionForPath(sections, "/dashboard/kennisbank/documentatie")?.id, "assistent");
  assert.equal(sectionForPath(sections, "/dashboard"), null);
});

test("instroom en wachtlijst staan onder Ticketing, met het recht van Ticketing Stadion", () => {
  const sections = sectionsFor(["/dashboard/ticketing-stadion"]);
  const hrefs = sections[0].groups.flatMap((g) => g.links.map((l) => l.href));
  assert.ok(hrefs.includes("/dashboard/ticketing-stadion/instroom"));
  assert.ok(hrefs.includes("/dashboard/wachtlijst"));
  assert.equal(sectionsFor(["/dashboard/fanstore"]).some((s) => s.id === "ticketing"), false);
  assert.equal(sectionForPath(sections, "/dashboard/wachtlijst")?.id, "ticketing");
});

test("alleen de meest specifieke link licht op", () => {
  const sections = sectionsFor([...ALL_LINKS.keys()]);
  assert.equal(activeHref(sections, "/dashboard/ticketing-stadion/instroom"), "/dashboard/ticketing-stadion/instroom");
  assert.equal(activeHref(sections, "/dashboard/ticketing-stadion/123"), "/dashboard/ticketing-stadion");
});

test("mijn documenten staat onder Assistent, met het recht van de assistent", () => {
  const sections = sectionsFor(["/dashboard/assistent"]);
  const hrefs = sections[0].groups.flatMap((g) => g.links.map((l) => l.href));
  assert.deepEqual(hrefs, ["/dashboard/assistent", "/dashboard/assistent/documenten"]);
  assert.equal(activeHref(sections, "/dashboard/assistent/documenten"), "/dashboard/assistent/documenten");
  assert.equal(activeHref(sections, "/dashboard/assistent"), "/dashboard/assistent");
  assert.equal(sectionsFor(["/dashboard/fanstore"]).some((s) => s.id === "assistent"), false);
});
