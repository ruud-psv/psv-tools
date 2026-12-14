import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

import { memoryGebruikStore } from "../gebruik/store";
import { maakModelRapport, maakPrompt, kostenVan, telPromptsOp, voegModelTotalenSamen, type ModelDag } from "./gebruik";
import { leesModelRapport, registreerPrompt, werkModelgebruikBij } from "./gebruik-opslag";
import { meetModelgebruik, telModelgebruik } from "./meten";

const antwoord = (model: string, input: number, output: number, cacheRead = 0, cacheWrite = 0) => ({
  model,
  usage: { input_tokens: input, output_tokens: output, cache_read_input_tokens: cacheRead, cache_creation_input_tokens: cacheWrite },
});

test("maakPrompt telt de antwoorden van één prompt per model op", () => {
  const nu = new Date("2026-12-14T09:00:00Z");
  const prompt = maakPrompt(
    "assistent",
    [antwoord("claude-opus-5-5", 100, 20, 1000, 0), antwoord("claude-opus-5-5", 50, 30, 1100, 10), antwoord("claude-sonnet-5-5", 5, 5)],
    nu
  );
  assert.deepEqual(prompt, {
    plek: "assistent",
    ts: "2026-12-14T09:00:00.000Z",
    modellen: {
      "claude-opus-5-5": { aanroepen: 2, invoer: 150, uitvoer: 50, cacheLezen: 2100, cacheSchrijven: 10 },
      "claude-sonnet-5-5": { aanroepen: 1, invoer: 5, uitvoer: 5, cacheLezen: 0, cacheSchrijven: 0 },
    },
  });
});

test("maakPrompt: onbekende plek, geen antwoord of rare waarden", () => {
  const nu = new Date();
  assert.equal(maakPrompt("bestaat-niet", [antwoord("claude-opus-5-5", 1, 1)], nu), null);
  assert.equal(maakPrompt("kennisbank", [], nu), null);
  assert.equal(maakPrompt("kennisbank", [null, undefined], nu), null);
  // Een fake client in een test heeft geen usage; een rare modelnaam wordt "onbekend".
  const prompt = maakPrompt("kennisbank", [{ model: "<script>", usage: { input_tokens: -5, output_tokens: Number.NaN } }, {}], nu)!;
  assert.deepEqual(prompt.modellen, { onbekend: { aanroepen: 2, invoer: 0, uitvoer: 0, cacheLezen: 0, cacheSchrijven: 0 } });
});

test("telPromptsOp en voegModelTotalenSamen: prompts per plek en per model", () => {
  const nu = new Date("2026-12-14T09:00:00Z");
  const a = telPromptsOp([
    maakPrompt("kennisbank", [antwoord("claude-haiku-5-5", 1000, 100)], nu),
    maakPrompt("kennisbank", [antwoord("claude-haiku-5-5", 2000, 200)], nu),
    maakPrompt("assistent", [antwoord("claude-opus-5-5", 10, 1), antwoord("claude-sonnet-5-5", 10, 1)], nu),
    { plek: "kapot" },
    null,
  ]);
  assert.equal(a.plekken.kennisbank.prompts, 2);
  assert.deepEqual(a.plekken.kennisbank.modellen["claude-haiku-5-5"], { aanroepen: 2, invoer: 3000, uitvoer: 300, cacheLezen: 0, cacheSchrijven: 0, prompts: 2 });
  // Een prompt met een fallback telt één keer voor de plek, en bij beide modellen.
  assert.equal(a.plekken.assistent.prompts, 1);
  assert.equal(a.plekken.assistent.modellen["claude-sonnet-5-5"].prompts, 1);
  assert.equal(a.plekken.kapot, undefined);

  const samen = voegModelTotalenSamen([a, telPromptsOp([maakPrompt("kennisbank", [antwoord("claude-haiku-5-5", 1, 1)], nu)])]);
  assert.equal(samen.plekken.kennisbank.prompts, 3);
  assert.equal(samen.plekken.kennisbank.modellen["claude-haiku-5-5"].invoer, 3001);
});

test("kostenVan rekent cache goedkoper en schrijven iets duurder; onbekend model geen prijs", () => {
  // Opus 5.5: $4 in, $20 uit per miljoen.
  const t = { aanroepen: 1, invoer: 1_000_000, uitvoer: 100_000, cacheLezen: 1_000_000, cacheSchrijven: 1_000_000 };
  assert.equal(kostenVan("claude-opus-5-5", t), 4 + 2 + 0.4 + 5);
  assert.equal(kostenVan("claude-haiku-4-5-20251001", { ...t, cacheLezen: 0, cacheSchrijven: 0, uitvoer: 0 }), 1);
  assert.equal(kostenVan("claude-iets-anders", t), null);
});

test("werkModelgebruikBij telt prompts op tot uren en dagen, zonder dubbeltelling", async () => {
  let nu = new Date("2026-12-14T09:20:00Z");
  const store = memoryGebruikStore(() => nu);
  await registreerPrompt(store, maakPrompt("dm-vraag", [antwoord("claude-sonnet-5-5", 500, 50)], nu)!, nu);
  await registreerPrompt(store, maakPrompt("dm-vraag", [antwoord("claude-sonnet-5-5", 500, 50)], nu)!, nu);

  const eerste = await werkModelgebruikBij(store, { nu, opruimen: false });
  assert.deepEqual(eerste.uren, ["2026-12-14 10:00"]);
  assert.deepEqual(eerste.dagen, ["2026-12-14"]);
  const dag = (await store.lees<ModelDag>("dag/2026-12-14.json"))!;
  assert.equal(dag.dag, "2026-12-14");
  assert.equal(dag.plekken["dm-vraag"].prompts, 2);
  assert.equal(dag.plekken["dm-vraag"].modellen["claude-sonnet-5-5"].invoer, 1000);

  assert.deepEqual((await werkModelgebruikBij(store, { nu, opruimen: false })).uren, []);

  nu = new Date("2026-12-14T09:40:00Z");
  await registreerPrompt(store, maakPrompt("dm-vraag", [antwoord("claude-sonnet-5-5", 1, 1)], nu)!, nu);
  await werkModelgebruikBij(store, { nu, opruimen: false });
  assert.equal((await store.lees<ModelDag>("dag/2026-12-14.json"))!.plekken["dm-vraag"].prompts, 3);
});

test("werkModelgebruikBij ruimt ruwe prompts na 30 dagen op en laat de dagen staan", async () => {
  const oud = new Date("2026-11-10T09:00:00Z");
  const store = memoryGebruikStore(() => oud);
  await registreerPrompt(store, maakPrompt("kennisbank", [antwoord("claude-haiku-5-5", 1, 1)], oud)!, oud);
  await werkModelgebruikBij(store, { nu: oud, opruimen: false });
  const verslag = await werkModelgebruikBij(store, { nu: new Date("2026-12-14T03:30:00Z") });
  assert.deepEqual(verslag.opgeruimd, { ruw: 2, dagen: 0 });
  assert.ok(await store.lees("dag/2026-11-10.json"));
});

test("maakModelRapport: per tool, met de plekken, de modellen en de vorige periode", () => {
  const nu = new Date("2026-12-14T09:00:00Z");
  const dagen = new Map<string, ModelDag>([
    [
      "2026-12-14",
      {
        dag: "2026-12-14",
        ...telPromptsOp([
          maakPrompt("dm-vraag", [antwoord("claude-sonnet-5-5", 1_000_000, 0)], nu),
          maakPrompt("inzichten-dm", [antwoord("claude-haiku-5-5", 1_000_000, 0)], nu),
          maakPrompt("mail-controle", [antwoord("claude-sonnet-5-5", 10, 10)], nu),
          maakPrompt("assistent", [antwoord("claude-nieuw-model", 5, 5)], nu),
        ]),
      },
    ],
    ["2026-12-01", { dag: "2026-12-01", ...telPromptsOp([maakPrompt("dm-vraag", [antwoord("claude-sonnet-5-5", 1, 1)], nu)]) }],
  ]);
  const rapport = maakModelRapport({
    dagen,
    periode: 7,
    vandaag: "2026-12-14",
    metenSinds: "2026-12-01",
    keuzes: { "dm-vraag": { model: "claude-opus-5-5", kenmerken: { effort: true, fallbacks: true }, gewijzigdOp: "", gewijzigdDoor: "admin" } },
  });

  assert.deepEqual(rapport.periode, { van: "2026-12-08", tot: "2026-12-14", dagen: 7 });
  assert.equal(rapport.kpi.prompts.nu, 4);
  assert.equal(rapport.kpi.prompts.vorige, 1);
  assert.equal(rapport.kostenOnvolledig, true);

  // DM Performance: de vraag (Sonnet) en de analyse (Haiku) samen.
  const dm = rapport.tools.find((t) => t.tool === "/dashboard/dm-performance")!;
  assert.equal(dm.naam, "DM Performance");
  assert.equal(dm.prompts, 2);
  assert.equal(dm.promptsVorige, 1);
  assert.equal(dm.invoer, 2_000_000);
  assert.equal(dm.kosten, 2 + 0.1);
  assert.deepEqual(dm.modellen.map((m) => m.model).sort(), ["claude-haiku-5-5", "claude-sonnet-5-5"]);
  assert.deepEqual(dm.plekken.map((p) => p.id), ["dm-vraag", "inzichten-dm"]);
  // Wat de plek nu gebruikt, volgens de Model garden.
  assert.deepEqual(dm.plekken[0].nu, { model: "claude-opus-5-5", naam: "Claude Opus 5.5", gekozen: true });
  assert.deepEqual(dm.plekken[1].nu, { model: "claude-haiku-5-5", naam: "Claude Haiku 5.5", gekozen: false });
  assert.equal(dm.laatst, "2026-12-14");
  assert.equal(rapport.tools[0], dm, "meeste tokens eerst");

  // Een plek zonder eigen tool staat er met zijn eigen naam.
  const controle = rapport.tools.find((t) => t.tool === "plek:mail-controle")!;
  assert.equal(controle.naam, "Controle van mails");
  assert.equal(controle.href, "/marnix/maileon-concept");

  // Een model zonder bekende prijs: kosten onbekend.
  const assistent = rapport.tools.find((t) => t.tool === "/dashboard/assistent")!;
  assert.equal(assistent.kosten, null);
  assert.equal(assistent.kostenOnvolledig, true);

  // Tools met een plek maar zonder prompts staan er ook, met het model van nu.
  const kennisbank = rapport.tools.find((t) => t.tool === "/dashboard/kennisbank")!;
  assert.equal(kennisbank.prompts, 0);
  assert.equal(kennisbank.plekken[0].nu?.model, "claude-haiku-5-5");
});

test("leesModelRapport leest de dagen; zonder cijfers is metenSinds null", async () => {
  const nu = new Date("2026-12-14T09:00:00Z");
  const store = memoryGebruikStore(() => nu);
  const leeg = await leesModelRapport(store, 30, {}, nu);
  assert.equal(leeg.rapport.metenSinds, null);
  assert.equal(leeg.status, null);

  await registreerPrompt(store, maakPrompt("kennisbank", [antwoord("claude-haiku-5-5", 10, 1)], nu)!, nu);
  await werkModelgebruikBij(store, { nu, opruimen: false });
  const { rapport, status } = await leesModelRapport(store, 30, {}, nu);
  assert.equal(rapport.metenSinds, "2026-12-14");
  assert.equal(rapport.kpi.prompts.nu, 1);
  assert.equal(status?.bijgewerktOp, nu.toISOString());
});

test("meten doet zonder Blob niets en gooit nooit een fout", () => {
  const meter = meetModelgebruik("kennisbank");
  meter.tel(antwoord("claude-haiku-5-5", 1, 1));
  meter.tel(null);
  meter.klaar();
  meter.klaar();
  telModelgebruik("dm-vraag", undefined);
});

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

test("elke plek die Claude aanroept met een model uit de Model garden, meet ook het modelgebruik", () => {
  const zonder = ["app", "lib"]
    .flatMap((m) => bestanden(join(ROOT, m)))
    .map((pad) => ({ pad: relative(ROOT, pad), inhoud: readFileSync(pad, "utf8") }))
    .filter((b) => /\bmodelVoor\(/.test(b.inhoud) && /\.messages\s*\.(create|stream)\(/.test(b.inhoud))
    .filter((b) => !/from "@\/lib\/modellen\/meten"/.test(b.inhoud) || !/\b(telModelgebruik|meetModelgebruik)\(/.test(b.inhoud))
    .map((b) => b.pad);
  assert.deepEqual(zonder, [], "Meet het gebruik met telModelgebruik() of meetModelgebruik() uit lib/modellen/meten.ts");
});
