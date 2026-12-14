import { test } from "node:test";
import assert from "node:assert/strict";

import { telPerMap } from "./meting";
import { voerUit } from "./run";
import { geheugenArchitectuurStore } from "./store";
import { cronTekst, formatBytes, groeiTekst } from "./weergave";

test("telPerMap telt per map uit het register en meldt onbekende mappen apart", () => {
  const m = telPerMap(
    [
      { pathname: "stukken/a/1.json", size: 100, uploadedAt: "2026-12-01T10:00:00Z" },
      { pathname: "stukken/a/2.json", size: 50, uploadedAt: "2026-12-03T10:00:00Z" },
      { pathname: "stukken-delen/x.json", size: 10, uploadedAt: "2026-12-02T10:00:00Z" },
      { pathname: "nieuwe-tool/data.json", size: 7, uploadedAt: "2026-12-02T10:00:00Z" },
      { pathname: "los.json", size: 3, uploadedAt: "2026-12-02T10:00:00Z" },
    ],
    "2026-12-14T02:47:00.000Z"
  );
  assert.deepEqual(m.totaal, { aantal: 5, bytes: 170 });
  const stukken = m.mappen.find((r) => r.prefix === "stukken/")!;
  assert.equal(stukken.aantal, 2);
  assert.equal(stukken.bytes, 150);
  assert.equal(stukken.laatstGewijzigd, "2026-12-03T10:00:00.000Z");
  assert.equal(m.mappen.find((r) => r.prefix === "stukken-delen/")!.aantal, 1);
  const onbekend = m.mappen.filter((r) => !r.geregistreerd).map((r) => r.prefix).sort();
  assert.deepEqual(onbekend, ["los.json", "nieuwe-tool/"]);
  // Lege mappen uit het register staan er ook, met nul.
  assert.equal(m.mappen.find((r) => r.prefix === "fans/")!.aantal, 0);
});

test("voerUit bewaart meting en controle, en een fout in het een stopt het ander niet", async () => {
  const store = geheugenArchitectuurStore();
  const uit = await voerUit(
    store,
    {},
    { meten: true, controleren: true },
    {
      meet: async () => {
        throw new Error("Blob weg");
      },
      controleer: async () => ({ blob: { status: "ok", gecontroleerd: "2026-12-14T02:47:00Z" } }),
    }
  );
  assert.deepEqual(uit.fouten, ["Meten mislukt: Blob weg"]);
  assert.equal(store.controle.blob.status, "ok");

  await voerUit(store, {}, { meten: true }, { meet: async () => telPerMap([], "2026-12-14T03:00:00.000Z") });
  await voerUit(store, {}, { meten: true }, { meet: async () => telPerMap([], "2026-12-14T04:00:00.000Z") });
  assert.equal(store.metingen.size, 1, "één meting per dag");
  assert.equal((await store.leesMetingen(30))[0].gemeten, "2026-12-14T04:00:00.000Z");
});

test("cronTekst zegt het schema in gewone taal", () => {
  assert.equal(cronTekst("*/15 * * * *"), "Elke 15 minuten");
  assert.equal(cronTekst("0 * * * *"), "Elk uur");
  assert.equal(cronTekst("0 */2 * * *"), "Elke 2 uur");
  assert.equal(cronTekst("23 3 * * *"), "Elke dag om 03.23 uur (UTC)");
  assert.equal(cronTekst("handmatig"), "Met de hand");
  assert.equal(cronTekst("0 9 * * 1"), "0 9 * * 1");
});

test("formatBytes en groeiTekst", () => {
  assert.equal(formatBytes(0), "0 B");
  assert.equal(formatBytes(1536), "1,5 KB");
  assert.equal(formatBytes(5 * 1024 * 1024), "5 MB");
  assert.equal(groeiTekst(2048, 1024), "+1 KB");
  assert.equal(groeiTekst(1024, 2048), "−1 KB");
  assert.equal(groeiTekst(5, 5), "gelijk");
  assert.equal(groeiTekst(5, undefined), null);
});
