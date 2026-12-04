import { test } from "node:test";
import assert from "node:assert/strict";
import type Anthropic from "@anthropic-ai/sdk";

import type { KalenderTaak } from "@/lib/asana/kalender";
import { leesAdvies, vraagAdvies, weekTekst } from "./advies";

const MAANDAG = "2026-11-30";

function taak(gid: string, dag: string, naam: string, notes = ""): KalenderTaak {
  return { gid, dag, naam, afgerond: false, velden: [], tags: [], notes };
}

const TAKEN = [
  taak("1", "2026-12-01", "MIJN PSV+ | Nieuwsbrief december", "Segment: alle MIJN PSV+-leden"),
  taak("2", "2026-12-01", "TICKETING | PSV - Ajax voorverkoop", "Voorverkoop start 1 december 10:00 voor seizoenkaarthouders"),
  taak("3", "2026-12-01", "MKT | Kerstpakket", "Alle fans met opt-in"),
];

test("weekTekst geeft per mail ID, dag, titel en briefing", () => {
  const tekst = weekTekst([{ ...TAKEN[0], tijd: "13:00", velden: [{ naam: "Doelgroep", waarde: "Leden" }] }], MAANDAG, "2026-12-04");
  assert.match(tekst, /WEEK: maandag 2026-11-30 t\/m zondag 2026-12-06/);
  assert.match(tekst, /--- MAIL 1\nDag: dinsdag 2026-12-01 om 13:00/);
  assert.match(tekst, /Doelgroep: Leden/);
  assert.match(tekst, /Briefing:\nSegment: alle MIJN PSV\+-leden/);
});

test("leesAdvies houdt alleen geldige mails, overlap en verschuivingen over", () => {
  const advies = leesAdvies(
    {
      samenvatting: " Dinsdag is druk. ",
      mails: [
        { gid: "1", doelgroep: "MIJN PSV+-leden", zekerheid: "hoog", vast: false },
        { gid: "2", doelgroep: "Seizoenkaarthouders", zekerheid: "hoog", vast: true },
        { gid: "3", doelgroep: "Alle fans", zekerheid: "raar", vast: false },
        { gid: "99", doelgroep: "Verzonnen", zekerheid: "hoog", vast: false },
      ],
      overlap: [
        { gids: ["1", "3", "99"], doelgroep: "Leden", uitleg: "Leden zitten in beide." },
        { gids: ["2"], doelgroep: "Alleen één", uitleg: "" },
      ],
      verschuivingen: [
        { gid: "1", naar: "2026-12-03", reden: "Een dag ertussen." },
        { gid: "2", naar: "2026-12-02", reden: "Ligt vast, dus niet." },
        { gid: "3", naar: "2026-12-09", reden: "Buiten de week." },
        { gid: "3", naar: "2026-12-01", reden: "Zelfde dag." },
      ],
    },
    TAKEN,
    MAANDAG
  );
  assert.equal(advies.samenvatting, "Dinsdag is druk.");
  assert.deepEqual(advies.mails.map((m) => m.gid), ["1", "2", "3"]);
  assert.equal(advies.mails[2].zekerheid, "laag");
  assert.deepEqual(advies.overlap, [{ gids: ["1", "3"], doelgroep: "Leden", uitleg: "Leden zitten in beide." }]);
  assert.deepEqual(advies.verschuivingen, [{ gid: "1", van: "2026-12-01", naar: "2026-12-03", reden: "Een dag ertussen." }]);
});

test("leesAdvies overleeft een leeg of kapot antwoord", () => {
  assert.deepEqual(leesAdvies(null, TAKEN, MAANDAG), { samenvatting: "", mails: [], overlap: [], verschuivingen: [] });
});

test("vraagAdvies vraagt JSON volgens schema en leest het antwoord", async () => {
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
  const advies = await vraagAdvies({ taken: TAKEN, maandag: MAANDAG, vandaag: "2026-12-04", client });
  assert.equal(advies.samenvatting, "Rustig.");
  const params = verzoeken[0] as { output_config: { format: { type: string } }; messages: { content: string }[] };
  assert.equal(params.output_config.format.type, "json_schema");
  assert.match(params.messages[0].content, /MAIL 2/);
});

test("vraagAdvies zonder mails roept Claude niet aan", async () => {
  const advies = await vraagAdvies({ taken: [], maandag: MAANDAG, vandaag: "2026-12-04", client: {} as Anthropic });
  assert.match(advies.samenvatting, /geen mails/);
});
