import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

import { EVENTS, KERNACTIES, valideerEvent, type EventDef } from "./events";
import { ALLE_TOOLS } from "./pad";

/**
 * Het meetplan moet kloppen met de code. Deze tests vallen om als er een tool
 * bij komt zonder kernacties, of als een event in het meetplan staat maar
 * nergens wordt verstuurd. Zie `docs/gebruik.md`, "Een nieuwe tool".
 */

const ROOT = new URL("../../", import.meta.url).pathname;

function bestanden(map: string): string[] {
  const uit: string[] = [];
  for (const naam of readdirSync(map)) {
    if (naam === "node_modules" || naam.startsWith(".")) continue;
    const pad = join(map, naam);
    if (statSync(pad).isDirectory()) uit.push(...bestanden(pad));
    else if (/\.tsx?$/.test(naam) && !/\.test\.tsx?$/.test(naam)) uit.push(pad);
  }
  return uit;
}

/** Bronbestanden die meten (`track` of `trackServer` importeren), buiten `lib/gebruik/` zelf. */
const METENDE_BESTANDEN = ["app", "components", "lib", "middleware.ts"]
  .flatMap((m) => (m.endsWith(".ts") ? [join(ROOT, m)] : bestanden(join(ROOT, m))))
  .filter((p) => !relative(ROOT, p).startsWith("lib/gebruik/"))
  .map((p) => ({ pad: relative(ROOT, p), inhoud: readFileSync(p, "utf8") }))
  .filter((b) => /from "@\/lib\/gebruik\/(client|server)"/.test(b.inhoud));

function wordtVerstuurd(naam: string): string[] {
  return METENDE_BESTANDEN.filter((b) => b.inhoud.includes(`"${naam}"`)).map((b) => b.pad);
}

test("elke tool uit lib/tools.ts heeft kernacties in het meetplan", () => {
  for (const tool of ALLE_TOOLS) {
    const acties = KERNACTIES[tool.href] ?? [];
    assert.ok(
      acties.length > 0,
      `${tool.name} (${tool.href}) heeft geen kernacties. Zet ze in KERNACTIES in lib/gebruik/events.ts en verstuur ze met track() of trackServer().`
    );
  }
});

test("het meetplan noemt alleen bestaande tools en events", () => {
  const hrefs = ALLE_TOOLS.map((t) => t.href);
  for (const [tool, acties] of Object.entries(KERNACTIES)) {
    assert.ok(hrefs.includes(tool), `${tool} staat in KERNACTIES maar niet in lib/tools.ts`);
    for (const naam of acties) {
      assert.ok(naam in EVENTS, `${tool}: onbekend event ${naam}`);
      assert.ok(!(EVENTS[naam] as EventDef).automatisch, `${tool}: ${naam} is automatisch en geen kernactie`);
    }
  }
});

test("elk event dat een tool verstuurt, wordt ook echt ergens verstuurd", () => {
  for (const [naam, def] of Object.entries(EVENTS) as [string, EventDef][]) {
    if (def.automatisch && naam === "pagina_bekeken") continue; // de tracker in lib/gebruik zelf
    assert.ok(
      wordtVerstuurd(naam).length > 0,
      `${naam} staat in het meetplan, maar geen bestand verstuurt het met track() of trackServer()`
    );
  }
});

test("eventnamen volgen de afspraak: object + voltooid deelwoord, snake_case", () => {
  for (const naam of Object.keys(EVENTS)) {
    assert.match(naam, /^[a-z]+(_[a-z]+)+$/, naam);
  }
});

test("eigenschappen hebben alleen vaste waarden, geen vrije tekst", () => {
  for (const [naam, def] of Object.entries(EVENTS) as [string, EventDef][]) {
    for (const [sleutel, waarden] of Object.entries(def.eigenschappen ?? {})) {
      assert.ok(waarden.length > 0, `${naam}.${sleutel} heeft geen waarden`);
      for (const w of waarden) assert.match(w, /^[a-z0-9_-]+$/, `${naam}.${sleutel}: ${w}`);
    }
  }
});

test("valideerEvent: onbekende events weg, onbekende eigenschappen en waarden weg", () => {
  assert.equal(valideerEvent("bestaat_niet", {}), null);
  assert.equal(valideerEvent(42, {}), null);
  assert.deepEqual(valideerEvent("link_gekopieerd", { url: "https://..." }), { naam: "link_gekopieerd" });
  assert.deepEqual(valideerEvent("copy_gegenereerd", { soort: "mail_nl" }), { naam: "copy_gegenereerd", eig: { soort: "mail_nl" } });
  assert.deepEqual(valideerEvent("copy_gegenereerd", { soort: "Beste Jan, ..." }), { naam: "copy_gegenereerd" });
  assert.deepEqual(valideerEvent("copy_gegenereerd", { soort: "mail_nl", tekst: "vrij" }), { naam: "copy_gegenereerd", eig: { soort: "mail_nl" } });
  assert.deepEqual(valideerEvent("copy_gegenereerd", ["mail_nl"]), { naam: "copy_gegenereerd" });
});
