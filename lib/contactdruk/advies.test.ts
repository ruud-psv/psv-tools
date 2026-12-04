import { test } from "node:test";
import assert from "node:assert/strict";
import type Anthropic from "@anthropic-ai/sdk";

import type { KalenderTaak } from "@/lib/asana/kalender";
import { leesAdvies, vraagAdvies, weekTekst, werkwijzeUit } from "./advies";
import { STANDAARD, STANDAARD_WERKWIJZE } from "./instellingen";

const MAANDAG = "2026-11-30";
const GROEPEN = [
  { naam: "Seizoenkaarthouders", uitleg: "" },
  { naam: "MIJN PSV+-leden", uitleg: "" },
];

function taak(gid: string, dag: string, naam: string, notes = ""): KalenderTaak {
  return { gid, dag, naam, afgerond: false, velden: [], tags: [], notes };
}

const TAKEN = [
  taak("1", "2026-12-01", "MIJN PSV+ | Nieuwsbrief december", "Segment: alle MIJN PSV+-leden"),
  taak("2", "2026-12-01", "TICKETING | PSV - Ajax voorverkoop", "Voorverkoop start 1 december 10:00 voor seizoenkaarthouders"),
  taak("3", "2026-12-01", "MKT | Kerstpakket | Landingspagina"),
];

test("weekTekst geeft de wedstrijden en per taak ID, dag, titel en briefing", () => {
  const tekst = weekTekst(
    [{ ...TAKEN[0], tijd: "13:00", velden: [{ naam: "Doelgroep", waarde: "Leden" }] }],
    [{ dag: "2026-12-05", tijd: "16:45", team: "PSV 1", naam: "PSV - Telstar", thuis: true }],
    MAANDAG,
    "2026-12-04"
  );
  assert.match(tekst, /WEEK: maandag 2026-11-30 t\/m zondag 2026-12-06/);
  assert.match(tekst, /- zaterdag 2026-12-05 16:45: PSV - Telstar \(PSV 1, thuis\)/);
  assert.match(tekst, /--- TAAK 1\nDag: dinsdag 2026-12-01 om 13:00/);
  assert.match(tekst, /Doelgroep: Leden/);
  assert.match(tekst, /Briefing:\nSegment: alle MIJN PSV\+-leden/);
  assert.match(weekTekst([], [], MAANDAG, "2026-12-04"), /Geen wedstrijden bekend/);
});

test("leesAdvies houdt alleen geldige taken, doelgroepen, overlap en verschuivingen over", () => {
  const advies = leesAdvies(
    {
      samenvatting: " Dinsdag is druk. ",
      mails: [
        { gid: "1", direct: true, doelgroepen: ["MIJN PSV+-leden", "Verzonnen"], zekerheid: "hoog", vast: false, toelichting: "" },
        { gid: "2", direct: true, doelgroepen: ["Seizoenkaarthouders"], zekerheid: "hoog", vast: true, toelichting: "Verkoopstart" },
        { gid: "3", direct: false, doelgroepen: ["Seizoenkaarthouders"], zekerheid: "raar", vast: false, toelichting: "Landingspagina" },
        { gid: "99", direct: true, doelgroepen: [], zekerheid: "hoog", vast: false, toelichting: "" },
      ],
      overlap: [
        { gids: ["1", "2", "99"], doelgroep: "Leden", uitleg: "Leden zitten in beide." },
        { gids: ["2"], doelgroep: "Alleen één", uitleg: "" },
      ],
      verschuivingen: [
        { gid: "1", naar: "2026-12-03", reden: "Een dag ertussen." },
        { gid: "2", naar: "2026-12-02", reden: "Ligt vast, dus niet." },
        { gid: "3", naar: "2026-12-02", reden: "Geen direct contact, dus niet." },
        { gid: "1", naar: "2026-12-09", reden: "Dubbel." },
      ],
    },
    TAKEN,
    MAANDAG,
    GROEPEN
  );
  assert.equal(advies.samenvatting, "Dinsdag is druk.");
  assert.deepEqual(advies.mails.map((m) => m.gid), ["1", "2", "3"]);
  assert.deepEqual(advies.mails[0].doelgroepen, ["MIJN PSV+-leden"]);
  assert.deepEqual(advies.mails[2], { gid: "3", direct: false, doelgroepen: [], zekerheid: "laag", vast: false, toelichting: "Landingspagina" });
  assert.deepEqual(advies.overlap, [{ gids: ["1", "2"], doelgroep: "Leden", uitleg: "Leden zitten in beide." }]);
  assert.deepEqual(advies.verschuivingen, [{ gid: "1", van: "2026-12-01", naar: "2026-12-03", reden: "Een dag ertussen." }]);
});

test("leesAdvies overleeft een leeg of kapot antwoord", () => {
  assert.deepEqual(leesAdvies(null, TAKEN, MAANDAG, GROEPEN), { samenvatting: "", mails: [], overlap: [], verschuivingen: [] });
});

test("vraagAdvies stuurt de werkwijze en doelgroepen mee, met een schema op die doelgroepen", async () => {
  const verzoeken: unknown[] = [];
  const client = {
    messages: {
      stream(params: unknown) {
        verzoeken.push(params);
        return {
          finalMessage: async () => ({
            stop_reason: "end_turn",
            content: [{ type: "text", text: JSON.stringify({ samenvatting: "Rustig.", mails: [], overlap: [], verschuivingen: [] }) }],
          }),
        };
      },
    },
  } as unknown as Anthropic;
  const advies = await vraagAdvies({
    taken: TAKEN,
    wedstrijden: [],
    maandag: MAANDAG,
    vandaag: "2026-12-04",
    werkwijze: "EIGEN WERKWIJZE",
    doelgroepen: GROEPEN,
    client,
    model: "test-model",
  });
  assert.equal(advies.samenvatting, "Rustig.");
  const params = verzoeken[0] as {
    model: string;
    system: { text: string }[];
    output_config: { format: { type: string; schema: { properties: { mails: { items: { properties: { doelgroepen: { items: { enum: string[] } } } } } } } } };
    messages: { content: string }[];
  };
  assert.equal(params.model, "test-model");
  assert.match(params.system[0].text, /^EIGEN WERKWIJZE/);
  assert.match(params.system[0].text, /- Seizoenkaarthouders/);
  assert.deepEqual(params.output_config.format.schema.properties.mails.items.properties.doelgroepen.items.enum, ["Seizoenkaarthouders", "MIJN PSV+-leden"]);
  assert.match(params.messages[0].content, /TAAK 2/);
});

test("vraagAdvies zonder taken roept Claude niet aan", async () => {
  const advies = await vraagAdvies({ taken: [], wedstrijden: [], maandag: MAANDAG, vandaag: "2026-12-04", werkwijze: STANDAARD_WERKWIJZE, doelgroepen: STANDAARD.doelgroepen, client: {} as Anthropic });
  assert.match(advies.samenvatting, /geen taken/);
});

test("werkwijzeUit: de gekoppelde vaardigheid, meerdere na elkaar, of de standaard", () => {
  assert.equal(werkwijzeUit([]), STANDAARD_WERKWIJZE);
  assert.equal(werkwijzeUit([{ naam: "A", instructies: "Doe A" }]), "Doe A");
  assert.equal(werkwijzeUit([{ naam: "A", instructies: "Doe A" }, { naam: "B", instructies: "Doe B" }]), "## A\nDoe A\n\n## B\nDoe B");
});
