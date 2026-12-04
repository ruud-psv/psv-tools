import { test } from "node:test";
import assert from "node:assert/strict";

import { AsanaConfigError } from "./client";
import { drukVan, kalenderTaken, leesKalenderTaak, maandagVan, productiebordConfig, sorteer } from "./kalender";

const PROJECT = "1200000000000001";

test("productiebordConfig leest ASANA_PRODUCTIEBORD", () => {
  assert.throws(() => productiebordConfig({}), AsanaConfigError);
  assert.throws(() => productiebordConfig({ ASANA_PRODUCTIEBORD: "app.asana.com/0/123" }), AsanaConfigError);
  assert.equal(productiebordConfig({ ASANA_PRODUCTIEBORD: ` ${PROJECT} ` }), PROJECT);
});

test("maandagVan", () => {
  assert.equal(maandagVan("2026-12-04"), "2026-11-30");
  assert.equal(maandagVan("2026-11-30"), "2026-11-30");
  assert.equal(maandagVan("2026-12-06"), "2026-11-30");
});

test("leesKalenderTaak: tijdstip in Amsterdamse tijd, velden met kleur, sectie van het juiste project", () => {
  const taak = leesKalenderTaak(
    {
      gid: "9",
      name: "TICKETING | PSV 1 - Ajax",
      due_on: "2026-12-04",
      due_at: "2026-12-04T23:30:00.000Z",
      completed: true,
      assignee: { name: "Sanne" },
      memberships: [
        { project: { gid: "1" }, section: { name: "Ander bord" } },
        { project: { gid: PROJECT }, section: { name: "Ingepland" } },
      ],
      tags: [{ name: "B2C" }],
      custom_fields: [
        { name: "Kanaal", display_value: "E-mail" },
        { name: "Leeg", display_value: null },
      ],
      notes: "a".repeat(3000),
    },
    PROJECT
  );
  assert.ok(taak);
  assert.equal(taak.dag, "2026-12-05");
  assert.equal(taak.tijd, "00:30");
  assert.equal(taak.afgerond, true);
  assert.equal(taak.sectie, "Ingepland");
  assert.deepEqual(taak.velden, [{ naam: "Kanaal", waarde: "E-mail" }]);
  assert.ok(taak.notes.length <= 2501 && taak.notes.endsWith("…"));
  assert.equal(leesKalenderTaak({ gid: "1", name: "zonder datum" }, PROJECT), null);
  assert.equal(leesKalenderTaak({ gid: "2", name: "Feedback geven", due_on: "2026-12-07", parent: { gid: "1" } }, PROJECT), null);
});

test("drukVan en sorteer", () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 9].map(drukVan), ["geen", "rustig", "rustig", "druk", "druk", "heel-druk", "heel-druk"]);
  const a = leesKalenderTaak({ gid: "1", name: "B", due_on: "2026-12-01" }, PROJECT)!;
  const b = leesKalenderTaak({ gid: "2", name: "A", due_on: "2026-12-01" }, PROJECT)!;
  assert.deepEqual(sorteer([a, b]).map((t) => t.naam), ["A", "B"]);
});

function nepFetch(antwoorden: { status?: number; body: unknown }[]) {
  const urls: URL[] = [];
  const doeFetch = (async (input: URL | string) => {
    urls.push(new URL(String(input)));
    const a = antwoorden.shift() ?? { body: { data: [] } };
    return new Response(JSON.stringify(a.body), { status: a.status ?? 200 });
  }) as typeof fetch;
  return { doeFetch, urls };
}

test("kalenderTaken zoekt in de workspace op vervaldatum en houdt alleen de periode over", async () => {
  const { doeFetch, urls } = nepFetch([
    { body: { data: { workspace: { gid: "77" } } } },
    {
      body: {
        data: [
          { gid: "1", name: "MKT | In", due_on: "2026-12-02", completed: true },
          { gid: "2", name: "MKT | Te vroeg", due_on: "2026-11-28" },
        ],
      },
    },
  ]);
  const taken = await kalenderTaken({ token: "t", project: PROJECT, van: "2026-11-30", tot: "2027-01-03" }, doeFetch);
  assert.deepEqual(taken.map((t) => t.gid), ["1"]);
  assert.equal(urls[1].pathname, "/api/1.0/workspaces/77/tasks/search");
  assert.equal(urls[1].searchParams.get("projects.any"), PROJECT);
  assert.equal(urls[1].searchParams.get("is_subtask"), "false");
  assert.equal(urls[1].searchParams.get("due_on.after"), "2026-11-28");
  assert.equal(urls[1].searchParams.get("due_on.before"), "2027-01-05");
});

test("kalenderTaken bladert verder op aanmaakdatum", async () => {
  const pagina = Array.from({ length: 100 }, (_, i) => ({ gid: String(i + 1), name: "x", due_on: "2026-12-02", created_at: `2026-01-01T00:00:${String(i % 60).padStart(2, "0")}Z` }));
  pagina[99].created_at = "2026-02-01T00:00:00Z";
  const { doeFetch, urls } = nepFetch([
    { body: { data: { workspace: { gid: "77" } } } },
    { body: { data: pagina } },
    { body: { data: [{ gid: "500", name: "y", due_on: "2026-12-03" }] } },
  ]);
  const taken = await kalenderTaken({ token: "t", project: PROJECT, van: "2026-11-30", tot: "2027-01-03" }, doeFetch);
  assert.equal(taken.length, 101);
  assert.equal(urls[2].searchParams.get("created_at.after"), "2026-02-01T00:00:00Z");
});

test("kalenderTaken valt zonder Premium terug op de taken van het project", async () => {
  const { doeFetch, urls } = nepFetch([
    { body: { data: { workspace: { gid: "77" } } } },
    { status: 402, body: { errors: [{ message: "Search is only available to premium users." }] } },
    { body: { data: [{ gid: "1", name: "a", due_on: "2026-12-10" }], next_page: { offset: "abc" } } },
    { body: { data: [{ gid: "2", name: "b", due_on: "2027-02-10" }], next_page: null } },
  ]);
  const taken = await kalenderTaken({ token: "t", project: PROJECT, van: "2026-11-30", tot: "2027-01-03" }, doeFetch);
  assert.deepEqual(taken.map((t) => t.gid), ["1"]);
  assert.equal(urls[2].pathname, `/api/1.0/projects/${PROJECT}/tasks`);
  assert.equal(urls[3].searchParams.get("offset"), "abc");
});
