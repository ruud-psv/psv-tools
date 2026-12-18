import { test } from "node:test";
import assert from "node:assert/strict";

import type Anthropic from "@anthropic-ai/sdk";

import { briefNaarMail } from "./brief";
import { REAL_MADRID } from "./brief.fixtures";
import type { AsanaApi } from "./client";
import { FeedbackFout, leesFeedback } from "./feedback";
import { feedbackBericht, feedbackSysteem, leesVoorstel, vraagFeedbackAanpassingen } from "./feedback-claude";
import { kortCitaat, metOpmaak, naarLeesbaar, pasAanpassingenToe, type BronTekst } from "./feedback-tekst";
import { aanpassingRegel, feedbackReactie } from "./reactie";
import { LINK_AAN, LINK_TEKST, LINK_UIT, VET_AAN, VET_UIT } from "./rijke-tekst";

const BRON: BronTekst = {
  onderwerp: "🎟️ Belangrijke ticketinformatie Real Madrid - PSV",
  snippet: "Lees deze informatie goed door",
  copy: `Hi (voornaam),\n\nWe zien je ${VET_AAN}graag${VET_UIT} bij de wedstrijd.\n\nButton: BESTEL TICKETS: https://www.psv.nl/tickets\n\nMeer op ${LINK_AAN}https://www.psv.nl/info?a=1&b=2${LINK_TEKST}de infopagina${LINK_UIT}.`,
  footer: "Je ontvangt deze e-mail omdat je een ticket hebt gekocht.",
  links: "https://www.psv.nl/tickets",
};

/* ---------- Tekst en opmaak ---------- */

test("feedback-tekst: opmaak-tekens heen en terug als HTML", () => {
  const leesbaar = naarLeesbaar(BRON.copy);
  assert.match(leesbaar, /We zien je <b>graag<\/b> bij/);
  assert.match(leesbaar, /<a href="https:\/\/www\.psv\.nl\/info\?a=1&amp;b=2">de infopagina<\/a>/);
  assert.equal(metOpmaak(leesbaar), BRON.copy);
  // Ook <strong>, <em> en enkele aanhalingstekens komen goed terug.
  assert.equal(metOpmaak(`<strong>x</strong> <a href='https://a.nl'>y</a>`), `${VET_AAN}x${VET_UIT} ${LINK_AAN}https://a.nl${LINK_TEKST}y${LINK_UIT}`);
});

test("feedback-tekst: wijzigingen op volgorde; wat niet precies één keer past, gaat niet door", () => {
  const { bron, mislukt } = pasAanpassingenToe(BRON, [
    { veld: "onderwerp", zoek: "Belangrijke ticketinformatie", vervang: "Je tickets voor" },
    { veld: "copy", zoek: "<b>graag</b>", vervang: "<b>heel graag</b>" },
    { veld: "copy", zoek: "Bestaat niet", vervang: "x" },
    { veld: "copy", zoek: "e", vervang: "x" },
    { veld: "snippet", zoek: "", vervang: "Nieuw" },
    { veld: "links", zoek: "https://www.psv.nl/tickets", vervang: "https://www.psv.nl/tickets\nhttps://www.psv.nl/extra" },
  ]);
  assert.equal(bron.onderwerp, "🎟️ Je tickets voor Real Madrid - PSV");
  assert.match(bron.copy, new RegExp(`${VET_AAN}heel graag${VET_UIT}`));
  assert.equal(bron.snippet, BRON.snippet);
  assert.equal(bron.links, "https://www.psv.nl/tickets\nhttps://www.psv.nl/extra");
  assert.deepEqual(
    mislukt.map((m) => m.reden),
    ["de zoektekst staat niet in het veld", `de zoektekst staat ${naarLeesbaar(bron.copy).split("e").length - 1} keer in het veld`, "geen zoektekst, en het veld is niet leeg"]
  );
  // Een leeg veld vullen kan wel.
  assert.equal(pasAanpassingenToe({ ...BRON, snippet: "" }, [{ veld: "snippet", zoek: "", vervang: "Nieuw" }]).bron.snippet, "Nieuw");
});

test("feedback-tekst: een citaat voor in Asana is zonder opmaak, op één regel en kort", () => {
  assert.equal(kortCitaat('Meer op <a href="https://x.nl">de <b>pagina</b></a>\nnu'), "Meer op de pagina nu");
  assert.equal(kortCitaat("a".repeat(200), 10), `${"a".repeat(9)}…`);
});

test("briefNaarMail: feedback gaat vóór de taalregels, en wat niet meer past is een let op", () => {
  const taak = { naam: "TEST", notes: REAL_MADRID.notes.replace("Voornaam, Tussenvoegsel, Achternaam", "Voornaam, Achternaam"), dueOn: REAL_MADRID.dueOn };
  const zonder = briefNaarMail(taak, { test: true });
  assert.match(zonder.bron.onderwerp, /Belangrijke ticketinformatie/);
  assert.equal(zonder.bron.links, "https://www.psv.nl/ticketinfo/persoonsgegevens-real-madrid");

  const met = briefNaarMail(taak, {
    test: true,
    aanpassingen: [
      { veld: "onderwerp", zoek: "Belangrijke ticketinformatie", vervang: "Je  tickets voor" },
      { veld: "links", zoek: "persoonsgegevens-real-madrid", vervang: "gegevens" },
      { veld: "copy", zoek: "Bestaat niet meer", vervang: "x" },
    ],
  });
  // De dubbele spatie haalt de taalregel weg; het onderwerp volgt de feedback.
  assert.equal(met.onderwerp, "🎟️ Je tickets voor Real Madrid - PSV");
  assert.match(met.bron.onderwerp, /Je {2}tickets/);
  assert.equal(met.ctaLink, "https://www.psv.nl/ticketinfo/gegevens");
  assert.equal(met.opzet?.heroLink, "https://www.psv.nl/ticketinfo/gegevens");
  assert.equal(met.feedbackMislukt.length, 1);
  assert.ok(met.punten.some((p) => p.soort === "let-op" && /Feedback van eerder past niet meer op de brief \(Copy: "Bestaat niet meer"/.test(p.tekst)));
  assert.ok(!zonder.punten.some((p) => /Feedback van eerder/.test(p.tekst)));
});

/* ---------- Feedback lezen ---------- */

test("leesFeedback: beschrijving en reacties, zonder lege en zonder die van PSV Tools", async () => {
  const api = {
    async taak(gid: string) {
      return { gid, naam: "Feedback geven", notes: "  Onderwerp korter.\r\n", projecten: [], velden: {} };
    },
    async reacties() {
      return [
        { gid: "r1", tekst: "Knop moet naar de shop.", door: "Collega", op: "2026-11-21T09:00:00.000Z" },
        { gid: "r2", tekst: "   " },
        { gid: "r3", tekst: "🤖 PSV Tools · Feedback verwerkt" },
      ];
    },
  } as unknown as AsanaApi;
  const items = await leesFeedback(api, "fg");
  assert.deepEqual(
    items.map((i) => [i.id.replace(/^notes-.*/, "notes"), i.tekst]),
    [
      ["notes", "Onderwerp korter."],
      ["r1", "Knop moet naar de shop."],
    ]
  );
  assert.equal(items[1].door, "Collega");
});

/* ---------- Claude ---------- */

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
          return {
            stop_reason: volgende.stop ?? "end_turn",
            content: [
              { type: "thinking", thinking: "", signature: "x" },
              { type: "text", text: volgende.tekst ?? JSON.stringify(volgende.json) },
            ],
          };
        },
      },
    },
  };
  return { client: client as unknown as Anthropic, verzoeken };
}

const NIEUW = [{ id: "r1", tekst: "Onderwerp mag korter.", door: "Collega", op: "2026-11-21T09:00:00.000Z" }];

test("feedback-claude: het bericht heeft de tekst als HTML, eerdere en nieuwe feedback", () => {
  const bericht = feedbackBericht({ bron: BRON, nieuw: NIEUW, eerder: [{ id: "r0", tekst: "Eerder." }] });
  assert.match(bericht, /<onderwerp>\n🎟️ Belangrijke ticketinformatie Real Madrid - PSV\n<\/onderwerp>/);
  assert.match(bericht, /<b>graag<\/b>/);
  assert.match(bericht, /EERDERE FEEDBACK[\s\S]*Eerder\.[\s\S]*NIEUWE FEEDBACK[\s\S]*<feedback van="Collega, 2026-11-21">\nOnderwerp mag korter\./);
  assert.doesNotMatch(feedbackBericht({ bron: BRON, nieuw: NIEUW, eerder: [] }), /EERDERE FEEDBACK/);
});

test("feedback-claude: antwoord lezen; onbekende velden en lege wijzigingen vallen weg", () => {
  assert.deepEqual(
    leesVoorstel(
      JSON.stringify({
        aanpassingen: [
          { veld: "onderwerp", zoek: "a", vervang: "b", uitleg: " Korter. " },
          { veld: "header", zoek: "a", vervang: "b", uitleg: "" },
          { veld: "copy", zoek: "x", vervang: "x", uitleg: "" },
        ],
        nietVerwerkt: ["Header vervangen.", " "],
      })
    ),
    { aanpassingen: [{ veld: "onderwerp", zoek: "a", vervang: "b", uitleg: "Korter." }], nietVerwerkt: ["Header vervangen."] }
  );
  assert.equal(leesVoorstel("geen json"), null);
  assert.equal(leesVoorstel(JSON.stringify({ aanpassingen: [] })), null);
});

test("feedback-claude: past alles, dan één vraag met schema, effort en fallback", async () => {
  const { client, verzoeken } = fakeClient([
    {
      json: {
        aanpassingen: [{ veld: "onderwerp", zoek: "Belangrijke ticketinformatie", vervang: "Je tickets voor", uitleg: "Onderwerp korter gemaakt" }],
        nietVerwerkt: [],
      },
    },
  ]);
  const voorstel = await vraagFeedbackAanpassingen({ client, bron: BRON, nieuw: NIEUW, eerder: [], werkwijze: "Eigen werkwijze." });
  assert.equal(voorstel.aanpassingen.length, 1);
  assert.equal(verzoeken.length, 1);
  const v = verzoeken[0] as {
    model: string;
    system: { text: string }[];
    output_config: { effort?: string; format: { type: string } };
    fallbacks?: string;
  };
  // De werkwijze uit de vaardigheid, daarna het vaste deel.
  assert.equal(v.system[0].text, feedbackSysteem("Eigen werkwijze."));
  assert.equal(v.model, "claude-opus-5-5");
  assert.equal(v.output_config.format.type, "json_schema");
  assert.equal(v.output_config.effort, "medium");
  assert.equal(v.fallbacks, "default");
});

test("feedback-claude: past een wijziging niet, dan één keer opnieuw; daarna naar Niet verwerkt", async () => {
  const fout = { veld: "copy", zoek: "Staat er niet", vervang: "x", uitleg: "Zin aangepast" };
  const goed = { veld: "onderwerp", zoek: "Belangrijke ticketinformatie", vervang: "Je tickets voor", uitleg: "Onderwerp korter gemaakt" };

  // Tweede poging goed.
  let { client, verzoeken } = fakeClient([{ json: { aanpassingen: [fout], nietVerwerkt: [] } }, { json: { aanpassingen: [goed], nietVerwerkt: [] } }]);
  let voorstel = await vraagFeedbackAanpassingen({ client, bron: BRON, nieuw: NIEUW, eerder: [] });
  assert.deepEqual(voorstel, { aanpassingen: [goed], nietVerwerkt: [] });
  assert.equal(verzoeken.length, 2);
  const tweede = (verzoeken[1] as { messages: { role: string; content: unknown }[] }).messages;
  assert.equal(tweede.length, 3);
  assert.equal(tweede[1].role, "assistant");
  assert.match(String(tweede[2].content), /copy: "Staat er niet": de zoektekst staat niet in het veld/);

  // Twee keer fout: wat past gaat door, de rest is voor een collega.
  ({ client, verzoeken } = fakeClient([
    { json: { aanpassingen: [goed, fout], nietVerwerkt: [] } },
    { json: { aanpassingen: [goed, fout], nietVerwerkt: ["Header vervangen."] } },
  ]));
  voorstel = await vraagFeedbackAanpassingen({ client, bron: BRON, nieuw: NIEUW, eerder: [] });
  assert.deepEqual(voorstel.aanpassingen, [goed]);
  assert.deepEqual(voorstel.nietVerwerkt, ["Header vervangen.", "Zin aangepast (Copy): PSV Tools vond de plek in de tekst niet. Pas dit zelf aan."]);
});

test("feedback-claude: weigering of onleesbaar antwoord is een FeedbackFout", async () => {
  await assert.rejects(
    vraagFeedbackAanpassingen({ client: fakeClient([{ tekst: "", stop: "refusal" }]).client, bron: BRON, nieuw: NIEUW, eerder: [] }),
    FeedbackFout
  );
  await assert.rejects(
    vraagFeedbackAanpassingen({ client: fakeClient([{ tekst: "geen json" }]).client, bron: BRON, nieuw: NIEUW, eerder: [] }),
    FeedbackFout
  );
});

/* ---------- Reactie ---------- */

test("feedbackReactie: per uitkomst de juiste kop, en de veldnaam niet dubbel", () => {
  assert.equal(
    aanpassingRegel({ veld: "copy", zoek: "<b>oud</b>", vervang: "nieuw", uitleg: "Zin korter." }),
    'Copy: Zin korter ("oud" → "nieuw")'
  );
  assert.equal(aanpassingRegel({ veld: "onderwerp", zoek: "x", vervang: "", uitleg: "Onderwerp ingekort" }), 'Onderwerp ingekort ("x" weggehaald)');
  assert.equal(aanpassingRegel({ veld: "snippet", zoek: "", vervang: "Nieuw" }), 'Snippet: aangepast (nieuw: "Nieuw")');

  const geen = feedbackReactie({ uitkomst: "geen", aanpassingen: [], nietVerwerkt: [], punten: [] });
  assert.match(geen, /Feedback gelezen/);
  assert.doesNotMatch(geen, /Niet verwerkt/);

  const niet = feedbackReactie({
    uitkomst: "niet",
    melding: "Met deze wijzigingen klopt de mail niet meer.",
    aanpassingen: [{ veld: "onderwerp", zoek: "a", vervang: "", uitleg: "Weg" }],
    nietVerwerkt: [],
    punten: [{ soort: "nodig", tekst: "Onderwerp ontbreekt." }],
  });
  assert.match(niet, /Feedback niet verwerkt[\s\S]*Nog nodig[\s\S]*Onderwerp ontbreekt[\s\S]*Wat PSV Tools wilde aanpassen/);
  assert.doesNotMatch(niet, /onthoudt deze feedback/);
});

test("feedbackReactie: bijgewerkt, of een nieuw concept in een ander account", () => {
  const basis = { uitkomst: "bijgewerkt" as const, aanpassingen: [], nietVerwerkt: [], punten: [] };
  const bijgewerkt = feedbackReactie({ ...basis, concept: { mailingId: 12, naam: "x", voorbeeldUrl: "https://x", nieuw: false } });
  assert.match(bijgewerkt, /Het concept in Maileon is bijgewerkt: mailing 12, <code>x<\/code>\./);
  const nieuw = feedbackReactie({
    ...basis,
    concept: { mailingId: 13, naam: "x", voorbeeldUrl: "https://x", nieuw: true, account: "PSV Operational" },
  });
  assert.match(nieuw, /Er staat een nieuw concept in Maileon: mailing 13 in account PSV Operational, <code>x<\/code>\./);
});
