import { test } from "node:test";
import assert from "node:assert/strict";

import type Anthropic from "@anthropic-ai/sdk";

import { briefNaarMail } from "./brief";
import { REAL_MADRID } from "./brief.fixtures";
import { CONTROLE_VAST, briefVoorControle, controleBericht, controleerConcept, leesControle, mailVoorControle } from "./controle-claude";
import { FEEDBACK_VAST, feedbackSysteem } from "./feedback-claude";
import { STANDAARD_CONCEPT_CONTROLE, STANDAARD_FEEDBACK_WERKWIJZE } from "./mail-vaardigheden";
import { conceptReactie } from "./reactie";

const ZONDER_TUSSENVOEGSEL = REAL_MADRID.notes.replace("Voornaam, Tussenvoegsel, Achternaam", "Voornaam, Achternaam");
const TAAK = { ...REAL_MADRID, notes: ZONDER_TUSSENVOEGSEL };

function opzetVan() {
  const uitkomst = briefNaarMail(TAAK, { test: true, vandaag: "2026-11-20", uniek: "1" });
  assert.ok(uitkomst.opzet);
  return { opzet: uitkomst.opzet, onderwerp: uitkomst.onderwerp };
}

/** Een nagebootste Claude die de antwoorden in volgorde teruggeeft. */
function fakeClient(antwoorden: { json?: unknown; tekst?: string; stop?: string }[]) {
  const verzoeken: Record<string, unknown>[] = [];
  const client = {
    beta: {
      messages: {
        async create(params: Record<string, unknown>) {
          verzoeken.push(structuredClone(params));
          const volgende = antwoorden.shift();
          if (!volgende) throw new Error("Geen antwoord meer");
          return { stop_reason: volgende.stop ?? "end_turn", content: [{ type: "text", text: volgende.tekst ?? JSON.stringify(volgende.json) }] };
        },
      },
    },
  };
  return { client: client as unknown as Anthropic, verzoeken };
}

test("vaardigheden voor mails: geen em-dash, en de standaard past in Beheer", () => {
  for (const tekst of [STANDAARD_CONCEPT_CONTROLE, STANDAARD_FEEDBACK_WERKWIJZE, CONTROLE_VAST, FEEDBACK_VAST]) {
    assert.doesNotMatch(tekst, /—/);
    assert.ok(tekst.length < 20_000);
  }
});

test("feedbackSysteem: eerst de werkwijze uit de vaardigheid, dan wat vaststaat", () => {
  assert.ok(feedbackSysteem().startsWith(STANDAARD_FEEDBACK_WERKWIJZE));
  const eigen = feedbackSysteem("  Eigen werkwijze.  ");
  assert.ok(eigen.startsWith("Eigen werkwijze.\n\nVAST:"));
  assert.ok(eigen.endsWith(FEEDBACK_VAST));
});

test("mailVoorControle: template, onderwerp, blokken met knoppen en de footer", () => {
  const { opzet, onderwerp } = opzetVan();
  const mail = mailVoorControle(opzet, onderwerp);
  assert.match(mail, /^Template: PSV Kaartverkoop, HTML uit de Mail Builder/);
  assert.match(mail, /DMID: DMID26-22619/);
  assert.match(mail, /Onderwerp: 🎟️ Belangrijke ticketinformatie Real Madrid - PSV/);
  assert.match(mail, /Preview-tekst: Lees deze informatie goed door/);
  assert.match(mail, /Header: het beeld van het template/);
  assert.match(mail, /Blok 1 \((wit|grijs)\)/);
  assert.match(mail, /Knop: GEGEVENS CONTROLEREN EN BEVESTIGEN → https?:\/\//);
  assert.match(mail, /\nFooter: /);
  assert.match(mailVoorControle(opzet, onderwerp, "TEMPLATE - Kaartverkoop"), /gevuld in Maileon: TEMPLATE - Kaartverkoop/);
});

test("briefVoorControle: opmaak en links als HTML, doorgestreepte tekst weg; zonder opmaak de platte tekst", () => {
  const html = '<body><strong>Onderwerp</strong>\nKom naar <a href="https://www.psv.nl/tickets">de ticketshop</a>\nDynamic content? <s>Ja /</s> Nee</body>';
  const brief = briefVoorControle({ naam: "Taak", dueOn: "2026-12-18", notes: "plat", htmlNotes: html });
  assert.match(brief, /^Naam: Taak\nDeadline: 2026-12-18\n/);
  assert.match(brief, /<b>Onderwerp<\/b>/);
  assert.match(brief, /<a href="https:\/\/www\.psv\.nl\/tickets">de ticketshop<\/a>/);
  assert.doesNotMatch(brief, /Ja \//);
  assert.match(briefVoorControle({ naam: "Taak", notes: "Alleen platte tekst" }), /Deadline: geen\n\nAlleen platte tekst$/);
});

test("controleBericht: taak, mail, wat al gemeld is en de verwerkte feedback", () => {
  const { opzet, onderwerp } = opzetVan();
  const zonder = controleBericht({ taak: TAAK, opzet, onderwerp, punten: [], aanpassingen: [] });
  assert.match(zonder, /DE TAAK\n<taak>\nNaam: TEST \| TICKETING[\s\S]*<\/taak>\n\nDE MAIL\n<mail>\nTemplate:[\s\S]*<\/mail>\n\nAL GEMELD\nNiets\.$/);
  const met = controleBericht({
    taak: TAAK,
    opzet,
    onderwerp,
    punten: [
      { soort: "let-op", tekst: "Er is geen header." },
      { soort: "verbeterd", tekst: "Spatie na het uitroepteken." },
    ],
    aanpassingen: [{ veld: "onderwerp", zoek: "Belangrijke ticketinformatie", vervang: "Je tickets voor", uitleg: "Onderwerp korter gemaakt" }],
  });
  assert.match(met, /AL GEMELD\n- let op: Er is geen header\.\n- verbeterd in de mail: Spatie na het uitroepteken\./);
  assert.match(met, /VERWERKTE FEEDBACK\n- Onderwerp korter gemaakt \("Belangrijke ticketinformatie" → "Je tickets voor"\)/);
});

test("leesControle: ingekort en zonder dubbele of lege punten; onbruikbaar is null", () => {
  assert.deepEqual(leesControle(JSON.stringify({ letOp: [" Knop mist. ", "", "Knop mist.", 3] })), ["Knop mist."]);
  assert.equal(leesControle(JSON.stringify({ letOp: Array.from({ length: 12 }, (_, i) => `Punt ${i}`) }))!.length, 8);
  assert.deepEqual(leesControle(JSON.stringify({ letOp: [] })), []);
  assert.equal(leesControle("geen json"), null);
  assert.equal(leesControle(JSON.stringify({ punten: [] })), null);
});

test("controleerConcept: de vaardigheid en het vaste deel als systeemprompt, één vraag met schema", async () => {
  const { opzet, onderwerp } = opzetVan();
  const { client, verzoeken } = fakeClient([{ json: { letOp: ["De footer past niet bij de doelgroep."] } }]);
  const punten = await controleerConcept({ client, instructies: "Kijk alles na.", taak: TAAK, opzet, onderwerp, punten: [], aanpassingen: [] });
  assert.deepEqual(punten, ["De footer past niet bij de doelgroep."]);
  assert.equal(verzoeken.length, 1);
  const v = verzoeken[0] as {
    model: string;
    system: { text: string }[];
    messages: { content: string }[];
    output_config: { effort?: string; format: { type: string } };
  };
  assert.equal(v.model, "claude-sonnet-5-5");
  assert.equal(v.system[0].text, `Kijk alles na.\n\n${CONTROLE_VAST}`);
  assert.match(v.messages[0].content, /^DE TAAK/);
  assert.equal(v.output_config.format.type, "json_schema");
  assert.equal(v.output_config.effort, "low");
});

test("controleerConcept: een weigering of onleesbaar antwoord is een fout", async () => {
  const { opzet, onderwerp } = opzetVan();
  const args = { instructies: "x", taak: TAAK, opzet, onderwerp, punten: [], aanpassingen: [] };
  await assert.rejects(controleerConcept({ ...args, client: fakeClient([{ tekst: "", stop: "refusal" }]).client }), /niet nalopen/);
  await assert.rejects(controleerConcept({ ...args, client: fakeClient([{ tekst: "geen json" }]).client }), /niet kon lezen/);
});

test("conceptReactie: de controle van Claude als eigen kopje, alleen als er is nagelopen", () => {
  const basis = { mailingId: 1, naam: "Naam", nieuw: true, voorbeeldUrl: "https://tools.psv.nl/share/mail/abc", punten: [] };
  assert.doesNotMatch(conceptReactie(basis), /Nagelopen door Claude/);
  assert.match(conceptReactie({ ...basis, controle: [] }), /Nagelopen door Claude<\/strong>: Claude legde de mail naast de brief en zag niets wat afwijkt\./);
  assert.match(conceptReactie({ ...basis, controle: ["Knop <b>mist</b>."] }), /Nagelopen door Claude<\/strong> \([^)]*\)<ul><li>Knop &lt;b&gt;mist&lt;\/b&gt;\.<\/li><\/ul>/);
  assert.match(conceptReactie({ ...basis, controle: "mislukt" }), /Nagelopen door Claude<\/strong>: dat lukte deze keer niet/);
});
