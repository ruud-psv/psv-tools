import { test } from "node:test";
import assert from "node:assert/strict";

import { TESTPROJECT } from "@/lib/asana/client";

import { maakBriefTaak } from "./asana";
import { LEGE_BRIEFING, type Briefing } from "./brief";

const BRIEFING: Briefing = {
  ...LEGE_BRIEFING,
  titel: "Kaartverkoop PSV - Ajax",
  exploitaties: ["TICKETING"],
  template: "kaartverkoop",
  verzenddatum: "2027-02-08",
  verzendtijd: "10:00",
  doelgroepen: ["Brede fanbase"],
  optIn: "Ticketing",
  onderwerp: "Scoor je tickets",
  tekst: "Hoi [voornaam],\n\nDe verkoop is gestart.",
  knoppen: [{ tekst: "Scoor tickets", link: "psv.nl/tickets" }],
};

function nepAsana(opties: { secties?: { gid: string; name: string }[]; uploadFaalt?: boolean } = {}) {
  const verzoeken: { methode: string; pad: string; body?: unknown }[] = [];
  const doeFetch = (async (input: string | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const methode = init?.method ?? "GET";
    const pad = url.pathname.replace("/api/1.0", "");
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : init?.body;
    verzoeken.push({ methode, pad, body });
    const json = (data: unknown, status = 200) => new Response(JSON.stringify({ data }), { status });
    if (pad === `/projects/${TESTPROJECT}/sections`) return json(opties.secties ?? [{ gid: "11", name: "Pipeline" }, { gid: "22", name: "Nieuwe aanvraag " }]);
    if (pad === "/tasks" && methode === "POST") return json({ gid: "999", permalink_url: "https://app.asana.com/0/1/999" }, 201);
    if (pad === "/attachments") return opties.uploadFaalt ? new Response('{"errors":[{"message":"te groot"}]}', { status: 400 }) : json({ gid: "5" });
    if (pad === "/sections/22/addTask") return json({});
    return new Response("{}", { status: 404 });
  }) as typeof fetch;
  return { verzoeken, doeFetch };
}

test("maakt de taak in het testproject, zet de header erbij en pas daarna in Nieuwe aanvraag", async () => {
  const { verzoeken, doeFetch } = nepAsana();
  const taak = await maakBriefTaak({ token: "x", briefing: BRIEFING, door: "Test Collega", header: { data: new Uint8Array([1, 2, 3]), soort: "jpg" }, doeFetch });
  assert.deepEqual(taak, { gid: "999", naam: "TEST | TICKETING | Kaartverkoop PSV - Ajax | E-mail", url: "https://app.asana.com/0/1/999", header: true, blokkenMislukt: [] });

  assert.deepEqual(verzoeken.map((v) => `${v.methode} ${v.pad}`), [
    `GET /projects/${TESTPROJECT}/sections`,
    "POST /tasks",
    "POST /attachments",
    "POST /sections/22/addTask",
  ]);
  const maak = verzoeken[1].body as { data: Record<string, unknown> };
  assert.deepEqual(maak.data.projects, [TESTPROJECT]);
  assert.equal(maak.data.due_at, "2027-02-08T09:00:00.000Z");
  assert.match(String(maak.data.notes), /^MAIL BRIEFER: Exploitatie: TICKETING \| Template: PSV Kaartverkoop \| Aangevraagd via de Mail Briefer in PSV Tools door Test Collega/);

  const form = verzoeken[2].body as FormData;
  assert.equal(form.get("parent"), "999");
  assert.equal((form.get("file") as File).name, "header.jpg");
});

test("Pre-match: de blokbeelden als blok-1, blok-2, … (de namen die de automaat kent), vóór Nieuwe aanvraag", async () => {
  const { verzoeken, doeFetch } = nepAsana();
  const beeld = { data: new Uint8Array([1]), soort: "jpg" as const };
  const taak = await maakBriefTaak({ token: "x", briefing: { ...BRIEFING, template: "prematch" }, header: null, blokBeelden: [beeld, null, { ...beeld, soort: "png" }], doeFetch });
  assert.deepEqual(taak.blokkenMislukt, []);
  assert.equal(taak.header, null);
  const namen = verzoeken.filter((v) => v.pad === "/attachments").map((v) => ((v.body as FormData).get("file") as File).name);
  assert.deepEqual(namen, ["blok-1.jpg", "blok-3.png"]);
  assert.equal(verzoeken.at(-1)?.pad, "/sections/22/addTask");
});

test("mislukt de header, dan staat de taak er toch, met header: false", async () => {
  const { doeFetch } = nepAsana({ uploadFaalt: true });
  const taak = await maakBriefTaak({ token: "x", briefing: BRIEFING, header: { data: new Uint8Array([1]), soort: "png" }, doeFetch });
  assert.equal(taak.header, false);
});

test("zonder sectie Nieuwe aanvraag geen taak", async () => {
  const { verzoeken, doeFetch } = nepAsana({ secties: [{ gid: "11", name: "Pipeline" }] });
  await assert.rejects(maakBriefTaak({ token: "x", briefing: BRIEFING, header: null, doeFetch }), /Nieuwe aanvraag/);
  assert.equal(verzoeken.length, 1);
});
