import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import {
  EXTERNE_CODE,
  PAKKET_UITLEG,
  BLOB_MAPPEN,
  BUNNY_ZONES,
  DIENSTEN,
  GEPLANDE_TAKEN,
  REPLICATE_MODELLEN,
  WEBHOOKS,
  alleSleutels,
  mapVoorPad,
  sleutelPast,
} from "./register";
import { CONTROLES } from "./controle";

/**
 * Houdt het register bij met de code. Faalt deze test, dan staat er iets in de
 * code dat Beheer > Architectuur niet kent (of andersom): zet het in
 * `register.ts`. Zie `docs/architectuur.md`.
 */

const ROOT = new URL("../../../", import.meta.url).pathname;

function bestanden(map: string, uit: string[] = []): string[] {
  for (const naam of readdirSync(join(ROOT, map))) {
    if (naam === "node_modules" || naam.startsWith(".")) continue;
    const pad = join(map, naam);
    if (statSync(join(ROOT, pad)).isDirectory()) bestanden(pad, uit);
    else if (/\.(ts|tsx|mjs)$/.test(naam) && !/\.test\.tsx?$/.test(naam)) uit.push(pad);
  }
  return uit;
}

// De code van de tools zelf: zonder deze map, anders telt het register (of een controle) als gebruik.
const CODE = [...bestanden("app"), ...bestanden("lib"), ...bestanden("scripts"), "middleware.ts"]
  .filter((pad) => !pad.startsWith("lib/beheer/architectuur/") && !pad.startsWith("app/api/beheer/architectuur/"))
  .map((pad) => ({ pad, tekst: readFileSync(join(ROOT, pad), "utf8") }));
const ALLE_CODE = CODE.map((c) => c.tekst).join("\n");

/** Environment variables die de code leest, op de manieren die in deze repo voorkomen. */
function gelezenEnvVars(): Map<string, string> {
  const patronen = [
    /process\.env\.([A-Z][A-Z0-9_]+)/g,
    /\benv\.([A-Z][A-Z0-9_]{3,})/g,
    /\benv\[\s*["']([A-Z][A-Z0-9_]+)["']\s*\]/g,
    /readEnv\(\s*["']([A-Z][A-Z0-9_]+)["']\s*\)/g,
  ];
  const gevonden = new Map<string, string>();
  for (const { pad, tekst } of CODE) {
    for (const p of patronen) for (const m of tekst.matchAll(p)) if (!gevonden.has(m[1])) gevonden.set(m[1], pad);
  }
  return gevonden;
}

test("elke environment variable die de code leest, staat in het register", () => {
  const sleutels = alleSleutels().map((s) => s.sleutel.naam);
  const missend = [...gelezenEnvVars()].filter(([naam]) => !sleutels.some((s) => sleutelPast(s, naam)));
  assert.deepEqual(
    missend.map(([naam, pad]) => `${naam} (${pad})`),
    [],
    "Zet deze sleutels bij een dienst in lib/beheer/architectuur/register.ts"
  );
});

test("elke sleutel in het register komt in de code voor", () => {
  const dood = alleSleutels()
    .map((s) => s.sleutel.naam)
    .filter((naam) => !ALLE_CODE.includes(naam.replace(/\*$/, "")));
  assert.deepEqual(dood, [], "Deze sleutels gebruikt de code niet meer: haal ze uit het register");
});

test("de crons in het register zijn die van vercel.json", () => {
  const vercel = JSON.parse(readFileSync(join(ROOT, "vercel.json"), "utf8")) as { crons: { path: string; schedule: string }[] };
  const uitVercel = vercel.crons.map((c) => `${c.path} ${c.schedule}`).sort();
  const uitRegister = GEPLANDE_TAKEN.filter((g) => g.waar === "vercel")
    .map((g) => `${g.pad} ${g.schema}`)
    .sort();
  assert.deepEqual(uitRegister, uitVercel);
});

test("de GitHub-workflows in het register zijn die in .github/workflows", () => {
  const bestandenGithub = readdirSync(join(ROOT, ".github/workflows")).filter((n) => /\.ya?ml$/.test(n)).sort();
  const uitRegister = GEPLANDE_TAKEN.filter((g) => g.waar === "github")
    .map((g) => g.workflow)
    .sort();
  assert.deepEqual(uitRegister, bestandenGithub);
  for (const g of GEPLANDE_TAKEN.filter((x) => x.waar === "github")) {
    const yml = readFileSync(join(ROOT, ".github/workflows", g.workflow!), "utf8");
    assert.ok(yml.includes(g.pad), `${g.workflow} roept ${g.pad} niet aan`);
  }
});

test("elke geplande taak heeft een route, behalve een met een bekend probleem", () => {
  for (const g of GEPLANDE_TAKEN) {
    const bestaat = Boolean(statSync(join(ROOT, "app", g.pad, "route.ts"), { throwIfNoEntry: false })?.isFile());
    if (g.bekendProbleem) assert.ok(!bestaat, `${g.pad} bestaat weer: haal bekendProbleem weg bij ${g.id}`);
    else assert.ok(bestaat, `Geen route voor ${g.pad}`);
  }
});

const TOOLS_TEKST = readFileSync(join(ROOT, "lib/tools.ts"), "utf8");
const TOOL_HREFS = [...TOOLS_TEKST.matchAll(/href:\s*"(\/dashboard[^"]*)"/g)].map((m) => m[1]).filter((h) => h !== "/dashboard");

test("elke tool uit lib/tools.ts hangt van minstens één dienst of opslag af", () => {
  const gebruikt = new Set([
    ...DIENSTEN.flatMap((d) => d.tools),
    ...BLOB_MAPPEN.flatMap((m) => m.tools),
    ...BUNNY_ZONES.flatMap((z) => z.tools),
  ]);
  const los = TOOL_HREFS.filter((h) => !gebruikt.has(h));
  assert.deepEqual(los, [], "Zet deze tools bij hun diensten in het register");
});

test("elke tool in het register bestaat in lib/tools.ts", () => {
  const bekend = new Set(TOOL_HREFS);
  const alle = [
    ...DIENSTEN.flatMap((d) => d.tools),
    ...BLOB_MAPPEN.flatMap((m) => m.tools),
    ...BUNNY_ZONES.flatMap((z) => z.tools),
    ...WEBHOOKS.flatMap((w) => w.tools),
    ...REPLICATE_MODELLEN.flatMap((m) => m.tools),
  ];
  assert.deepEqual([...new Set(alle.filter((h) => !bekend.has(h)))], []);
});

test("elke Blob-map en elk Replicate-model uit het register komt in de code voor", () => {
  const code = ALLE_CODE;
  const mappen = BLOB_MAPPEN.map((m) => m.prefix).filter((p) => p !== "architectuur/" && !code.includes(p.replace(/\/$/, "")));
  assert.deepEqual(mappen, [], "Deze mappen gebruikt de code niet meer");
  const modellen = REPLICATE_MODELLEN.map((m) => m.id).filter((id) => !code.includes(id));
  assert.deepEqual(modellen, [], "Deze Replicate-modellen gebruikt de code niet meer");
});

test("ids zijn uniek en verwijzingen kloppen", () => {
  const ids = DIENSTEN.map((d) => d.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const g of GEPLANDE_TAKEN) for (const d of g.diensten) assert.ok(ids.includes(d), `${g.id} noemt onbekende dienst ${d}`);
  const blobMappen = BLOB_MAPPEN.map((m) => m.prefix);
  assert.equal(new Set(blobMappen).size, blobMappen.length);
});

test("diensten met een controle hebben er ook een in controle.ts, en andersom", () => {
  const metVlag = DIENSTEN.filter((d) => d.controle).map((d) => d.id).sort();
  assert.deepEqual(Object.keys(CONTROLES).sort(), metVlag);
});

test("mapVoorPad kiest de langste map", () => {
  assert.equal(mapVoorPad("stukken-delen/abc.json")?.prefix, "stukken-delen/");
  assert.equal(mapVoorPad("stukken/x/y.json")?.prefix, "stukken/");
  assert.equal(mapVoorPad("onbekend/x.json"), null);
});

test("sleutelPast kent groepen met *", () => {
  assert.ok(sleutelPast("GA_PROPERTY_*", "GA_PROPERTY_PSV"));
  assert.ok(!sleutelPast("GA_PROPERTY_*", "GA_SERVICE_ACCOUNT_JSON"));
  assert.ok(sleutelPast("CRON_SECRET", "CRON_SECRET"));
});

test("elk direct pakket uit package.json heeft een uitleg, en andersom", () => {
  const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as Record<string, Record<string, string>>;
  const namen = [...Object.keys(pkg.dependencies ?? {}), ...Object.keys(pkg.devDependencies ?? {})].sort();
  assert.deepEqual(Object.keys(PAKKET_UITLEG).sort(), namen);
});

test("de code van buiten npm in het register is die in de workflows en edge scripts", () => {
  const workflows = readdirSync(join(ROOT, ".github/workflows")).map((f) => readFileSync(join(ROOT, ".github/workflows", f), "utf8"));
  const acties = new Set(workflows.flatMap((y) => [...y.matchAll(/uses:\s*([^\s#]+)/g)].map((m) => m[1])));
  const edge = ["packages/groepsfoto-edge/src/main.ts", "packages/fotomoment-edge/src/main.ts"].map((p) => readFileSync(join(ROOT, p), "utf8"));
  const imports = new Set(edge.flatMap((t) => [...t.matchAll(/from "(https:\/\/[^"]+)"/g)].map((m) => m[1])));

  const inRegister = (soort: string) => EXTERNE_CODE.filter((e) => e.soort === soort);
  assert.deepEqual(
    inRegister("github-action").map((e) => `${e.naam}@${e.versie}`).sort(),
    [...acties].sort(),
    "pas EXTERNE_CODE aan bij een nieuwe of andere GitHub Action"
  );
  assert.deepEqual(
    inRegister("edge-import").map((e) => e.bron).sort(),
    [...imports].sort(),
    "pas EXTERNE_CODE aan bij een nieuwe of andere import in een edge script"
  );
  for (const e of inRegister("edge-import")) assert.ok(e.bron.includes(`@${e.versie}`), `${e.id}: versie klopt niet met de bron`);
});
