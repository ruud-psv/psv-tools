import { test } from "node:test";
import assert from "node:assert/strict";

import { ANALYSE_SCHEMA } from "./analyse";
import { beslis, leesVoorgesteld, learningsTekst, perExploitatie, voegVoorstellenToe, type Learning } from "./learnings";

const NU = new Date("2026-12-17T09:00:00.000Z");
let teller = 0;
const nieuwId = () => `l${++teller}`;

const ruw = [
  { exploitatie: "Ticketing", onderwerp: "visual", learning: "Video 9:16 haalt een lagere CPA dan statische beelden.", onderbouwing: "CPA € 2,10 tegen € 3,40." },
  { exploitatie: "FANclub", onderwerp: "doelgroep", learning: "Ouders met kind converteren het best.", onderbouwing: "" },
  { exploitatie: "Museum & Tours", onderwerp: "onzin", learning: "Iets anders.", onderbouwing: "" },
  { exploitatie: "", onderwerp: "visual", learning: "Zonder exploitatie.", onderbouwing: "" },
  { exploitatie: "Ticketing", onderwerp: "visual", learning: "", onderbouwing: "Zonder tekst." },
];

test("de analyse vraagt om learnings", () => {
  assert.ok((ANALYSE_SCHEMA.required as readonly string[]).includes("learnings"));
  assert.deepEqual(ANALYSE_SCHEMA.properties.learnings.items.required, ["exploitatie", "onderwerp", "learning", "onderbouwing"]);
});

test("leesVoorgesteld: alleen bruikbare voorstellen, met een geldig onderwerp", () => {
  const lijst = leesVoorgesteld(ruw, { analyseId: "a1", gemaakt: NU.toISOString() }, nieuwId);
  assert.deepEqual(
    lijst.map((l) => [l.exploitatie, l.onderwerp, l.status, l.bron]),
    [
      ["Ticketing", "visual", "voorgesteld", "a1"],
      ["FANclub", "doelgroep", "voorgesteld", "a1"],
      ["Museum & Tours", "overig", "voorgesteld", "a1"],
    ]
  );
  assert.deepEqual(leesVoorgesteld("geen lijst", { analyseId: "a1", gemaakt: NU.toISOString() }, nieuwId), []);
});

test("voegVoorstellenToe: geen dubbele, oude voorstellen en afgewezen verdwijnen, goedgekeurde blijven", () => {
  const oud = "2026-11-01T09:00:00.000Z";
  const bestaand: Learning[] = [
    { id: "g", exploitatie: "Ticketing", onderwerp: "visual", tekst: "Video werkt.", onderbouwing: "", status: "goedgekeurd", bron: "a0", gemaakt: oud, besluitOp: oud },
    { id: "v", exploitatie: "FANclub", onderwerp: "doelgroep", tekst: "Oud voorstel.", onderbouwing: "", status: "voorgesteld", bron: "a0", gemaakt: oud },
    { id: "r", exploitatie: "FANclub", onderwerp: "doelgroep", tekst: "Recent voorstel.", onderbouwing: "", status: "voorgesteld", bron: "a0", gemaakt: "2026-12-16T09:00:00.000Z" },
  ];
  const nieuw = leesVoorgesteld(
    [
      { exploitatie: "Ticketing", onderwerp: "visual", learning: "Video werkt.", onderbouwing: "" },
      { exploitatie: "FANclub", onderwerp: "doelgroep", learning: "recent   voorstel.", onderbouwing: "" },
      { exploitatie: "Merchandise", onderwerp: "visual", learning: "Carrousel met shirts werkt.", onderbouwing: "" },
    ],
    { analyseId: "a2", gemaakt: NU.toISOString() },
    nieuwId
  );
  const uit = voegVoorstellenToe(bestaand, nieuw, NU);
  assert.deepEqual(uit.map((l) => l.tekst), ["Video werkt.", "Recent voorstel.", "Carrousel met shirts werkt."]);
});

test("beslis: goedkeuren (ook aangepast), afwijzen, verwijderen", () => {
  const lijst = leesVoorgesteld(ruw.slice(0, 2), { analyseId: "a1", gemaakt: NU.toISOString() }, nieuwId);
  const [eerste, tweede] = lijst;

  const goed = beslis(lijst, eerste.id, "goedkeuren", "yves@example.test", NU, "  Video 9:16 werkt bij Ticketing beter dan platen. ");
  assert.ok(Array.isArray(goed));
  if (!Array.isArray(goed)) return;
  assert.equal(goed[0].status, "goedgekeurd");
  assert.equal(goed[0].tekst, "Video 9:16 werkt bij Ticketing beter dan platen.");
  assert.equal(goed[0].besluitDoor, "yves@example.test");

  assert.deepEqual(beslis(goed, eerste.id, "afwijzen", "y", NU), { fout: "Over deze learning is al beslist." });
  const af = beslis(goed, tweede.id, "afwijzen", "y", NU);
  assert.ok(Array.isArray(af) && af[1].status === "afgewezen");

  const weg = beslis(goed, eerste.id, "verwijderen", "y", NU);
  assert.ok(Array.isArray(weg) && weg.length === 1);
  assert.deepEqual(beslis(goed, "bestaat-niet", "goedkeuren", "y", NU), { fout: "Deze learning bestaat niet (meer)." });
  assert.deepEqual(beslis(lijst, tweede.id, "goedkeuren", "y", NU, "   "), { fout: "Een learning zonder tekst kan niet." });
});

test("learningsTekst en perExploitatie: alleen goedgekeurde, per exploitatie", () => {
  const lijst = leesVoorgesteld(ruw.slice(0, 2), { analyseId: "a1", gemaakt: NU.toISOString() }, nieuwId);
  assert.equal(learningsTekst(lijst), "");
  const goed = beslis(lijst, lijst[0].id, "goedkeuren", "y", NU) as Learning[];
  const tekst = learningsTekst(goed);
  assert.match(tekst, /^LEARNINGS VAN HET PAID TEAM \(goedgekeurd/);
  assert.match(tekst, /Ticketing:\n- Visual: Video 9:16 haalt een lagere CPA dan statische beelden\./);
  assert.doesNotMatch(tekst, /FANclub/);
  assert.deepEqual(perExploitatie(goed).map(([e]) => e), ["FANclub", "Ticketing"]);
});
