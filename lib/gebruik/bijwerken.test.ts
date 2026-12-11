import { test } from "node:test";
import assert from "node:assert/strict";

import { werkBij, werkRegisterBij } from "./bijwerken";
import { voegSamen, telOp } from "./optellen";
import { memoryGebruikStore } from "./store";
import type { DagTotaal, GebruikEvent, GebruikersRegister } from "./types";

function ev(naam: string, tool: string, ts: string, gebruiker: string | null, eig?: Record<string, string>): GebruikEvent {
  return { naam, tool, pad: tool, ts, gebruiker, bron: "browser", ...(eig ? { eig } : {}) };
}

test("telOp en voegSamen: weergaven, events, eigenschappen, unieke gebruikers en uren", () => {
  const a = telOp([
    ev("pagina_bekeken", "/dashboard/utm-builder", "2026-12-11T09:00:00Z", "aaa"),
    ev("pagina_bekeken", "/dashboard/utm-builder", "2026-12-11T09:05:00Z", "aaa"),
    ev("link_gekopieerd", "/dashboard/utm-builder", "2026-12-11T09:06:00Z", "aaa"),
    ev("copy_gegenereerd", "/dashboard/copy-generator", "2026-12-11T13:00:00Z", "bbb", { soort: "mail_nl" }),
  ]);
  assert.deepEqual(a.gebruikers, ["aaa", "bbb"]);
  assert.equal(a.tools["/dashboard/utm-builder"].weergaven, 2);
  assert.equal(a.tools["/dashboard/utm-builder"].events.link_gekopieerd.aantal, 1);
  assert.equal(a.tools["/dashboard/utm-builder"].events.pagina_bekeken, undefined);
  assert.deepEqual(a.tools["/dashboard/copy-generator"].events.copy_gegenereerd.eig, { soort: { mail_nl: 1 } });
  assert.equal(a.uren[10], 3); // 09.00 UTC = 10.00 uur in Eindhoven
  assert.equal(a.uren[14], 1);

  const b = telOp([ev("copy_gegenereerd", "/dashboard/copy-generator", "2026-12-12T13:00:00Z", "aaa", { soort: "engels" })]);
  const samen = voegSamen(a, b);
  assert.deepEqual(samen.tools["/dashboard/copy-generator"].gebruikers, ["aaa", "bbb"]);
  assert.deepEqual(samen.tools["/dashboard/copy-generator"].events.copy_gegenereerd.eig, { soort: { engels: 1, mail_nl: 1 } });
  assert.equal(samen.uren[14], 2);
});

test("werkBij telt uren en dagen op, en doet niets dubbel", async () => {
  let nu = new Date("2026-12-11T10:20:00Z");
  const store = memoryGebruikStore(() => nu);
  await store.schrijf("ruw/2026-12-11/10/1-a.json", { events: [ev("pagina_bekeken", "/dashboard/utm-builder", "2026-12-11T09:10:00Z", "aaa")] });
  await store.schrijf("ruw/2026-12-11/10/2-b.json", { events: [ev("link_gemaakt", "/dashboard/utm-builder", "2026-12-11T09:11:00Z", "bbb")] });
  await store.schrijf("ruw/2026-12-11/11/3-c.json", { events: [ev("pagina_bekeken", "/dashboard/kennisbank", "2026-12-11T10:01:00Z", "aaa")] });

  const eerste = await werkBij(store, { nu, opruimen: false });
  assert.deepEqual(eerste.uren.sort(), ["2026-12-11 10:00", "2026-12-11 11:00"]);
  assert.deepEqual(eerste.dagen, ["2026-12-11"]);
  const dag = (await store.lees<DagTotaal>("dag/2026-12-11.json"))!;
  assert.deepEqual(dag.gebruikers, ["aaa", "bbb"]);
  assert.equal(dag.tools["/dashboard/utm-builder"].weergaven, 1);
  assert.equal(dag.tools["/dashboard/utm-builder"].events.link_gemaakt.aantal, 1);

  // Niets nieuws: niets opnieuw optellen.
  const tweede = await werkBij(store, { nu, opruimen: false });
  assert.deepEqual(tweede.uren, []);

  // Een late batch in een al opgeteld uur: alleen dat uur opnieuw, zonder dubbeltelling.
  nu = new Date("2026-12-11T10:40:00Z");
  await store.schrijf("ruw/2026-12-11/10/4-d.json", { events: [ev("pagina_bekeken", "/dashboard/utm-builder", "2026-12-11T09:50:00Z", "ccc")] });
  const derde = await werkBij(store, { nu, opruimen: false });
  assert.deepEqual(derde.uren, ["2026-12-11 10:00"]);
  const bijgewerkt = (await store.lees<DagTotaal>("dag/2026-12-11.json"))!;
  assert.equal(bijgewerkt.tools["/dashboard/utm-builder"].weergaven, 2);
  assert.deepEqual(bijgewerkt.gebruikers, ["aaa", "bbb", "ccc"]);
  assert.deepEqual((await store.lijst("uur/2026-12-11/")).map((b) => b.pathname), ["uur/2026-12-11/10-3.json", "uur/2026-12-11/11-1.json"]);

  const register = (await store.lees<GebruikersRegister>("gebruikers.json"))!;
  assert.equal(register.aaa.eerste, "2026-12-11");
  assert.equal(register.aaa.tools["/dashboard/kennisbank"], "2026-12-11");
  assert.ok((await store.lees("status.json")) !== null);
});

test("werkRegisterBij houdt de eerste en laatste dag bij, per tool de eerste", () => {
  const dag = (d: string, tool: string, g: string[]): DagTotaal => ({
    dag: d,
    gebruikers: g,
    uren: [],
    tools: { [tool]: { weergaven: 1, gebruikers: g, events: {}, paden: {} } },
  });
  let r = werkRegisterBij({}, dag("2026-12-05", "/dashboard/a", ["x"]));
  r = werkRegisterBij(r, dag("2026-12-10", "/dashboard/b", ["x"]));
  r = werkRegisterBij(r, dag("2026-12-01", "/dashboard/b", ["x"])); // opnieuw opgebouwde, eerdere dag
  r = werkRegisterBij(r, dag("2026-12-10", "/dashboard/b", ["x"])); // nog een keer: niets verandert
  assert.deepEqual(r.x, { eerste: "2026-12-01", laatst: "2026-12-10", tools: { "/dashboard/a": "2026-12-05", "/dashboard/b": "2026-12-01" } });
});

test("opruimen: ruwe events na 30 dagen, dagen en register na 25 maanden", async () => {
  const nu = new Date("2026-12-11T03:20:00Z"); // 04.20 uur: de nachtelijke run ruimt op
  const store = memoryGebruikStore(() => nu);
  await store.schrijf("ruw/2026-11-05/10/1-a.json", { events: [] }); // 36 dagen oud
  await store.schrijf("uur/2026-11-05/10-1.json", {});
  await store.schrijf("ruw/2026-11-20/10/1-a.json", { events: [] }); // 21 dagen: blijft
  await store.schrijf("dag/2024-10-01.json", {}); // ouder dan 25 maanden
  await store.schrijf("dag/2025-12-01.json", {});
  await store.schrijf("gebruikers.json", {
    oud: { eerste: "2024-01-01", laatst: "2024-10-01", tools: {} },
    nieuw: { eerste: "2026-12-01", laatst: "2026-12-10", tools: {} },
  });

  const verslag = await werkBij(store, { nu });
  assert.deepEqual(verslag.opgeruimd, { ruw: 2, dagen: 1, gebruikers: 1 });
  const over = [...store.bestanden.keys()].sort();
  assert.ok(!over.includes("ruw/2026-11-05/10/1-a.json"));
  assert.ok(over.includes("ruw/2026-11-20/10/1-a.json"));
  assert.ok(!over.includes("dag/2024-10-01.json"));
  assert.ok(over.includes("dag/2025-12-01.json"));
  assert.deepEqual(Object.keys((await store.lees<GebruikersRegister>("gebruikers.json"))!), ["nieuw"]);
});
