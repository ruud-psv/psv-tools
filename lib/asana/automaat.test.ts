import { test } from "node:test";
import assert from "node:assert/strict";

import { ConceptFout, type SchoneInvoer } from "@/lib/maileon/concept";
import { MaileonFout } from "@/lib/maileon/rapport";

import { draaiRonde, type AutomaatDeps, type ConceptControle } from "./automaat";
import type { TaakStatus } from "./automaat-opslag";
import { KNVB_VITESSE, REAL_MADRID } from "./brief.fixtures";
import { TESTPROJECT, type AsanaApi, type AsanaBijlage, type AsanaReactie, type AsanaSubtaak, type AsanaTaak } from "./client";
import { FeedbackFout, type FeedbackVerwerker } from "./feedback";
import { mailUitOpzet } from "./mail";

const SECTIES = [
  { gid: "s-nieuw", naam: "Nieuwe aanvraag" },
  { gid: "s-wachten", naam: "Wachten op input" },
  { gid: "s-productie", naam: "Productie" },
  { gid: "s-feedback", naam: "Feedback" },
];

function taak(gid: string, bron: { naam: string; notes: string; dueOn: string }): AsanaTaak {
  return { gid, naam: bron.naam, notes: bron.notes, dueOn: bron.dueOn, projecten: [TESTPROJECT], velden: {} };
}

/** Een nagebootst testproject: taken per sectie, reacties en verplaatsingen. */
function opzet(begin: { taak: AsanaTaak; sectie: string }[]) {
  const taken = new Map(begin.map((t) => [t.taak.gid, { ...t }]));
  const reacties: { gid: string; html: string }[] = [];
  const bijlagen = new Map<string, AsanaBijlage[]>();
  const subtaken = new Map<string, AsanaSubtaak[]>();
  const subNotes = new Map<string, string>();
  const reactiesOp = new Map<string, AsanaReactie[]>();
  const uploads: string[] = [];
  const asana: AsanaApi = {
    async takenInProject() {
      return [];
    },
    async takenInSectie(sectie) {
      return [...taken.values()].filter((t) => t.sectie === sectie).map((t) => t.taak);
    },
    async taak(gid) {
      return taken.get(gid)?.taak ?? { gid, naam: "subtaak", notes: subNotes.get(gid) ?? "", projecten: [], velden: {} };
    },
    async bijlagen(gid) {
      return bijlagen.get(gid) ?? [];
    },
    async subtaken(gid) {
      return subtaken.get(gid) ?? [];
    },
    async reacties(gid) {
      return reactiesOp.get(gid) ?? [];
    },
    async downloadBijlage() {
      return { data: new ArrayBuffer(8), contentType: "image/jpeg" };
    },
    async plaatsReactie(gid, html) {
      reacties.push({ gid, html });
    },
    async secties() {
      return SECTIES;
    },
    async naarSectie(sectie, gid) {
      taken.get(gid)!.sectie = sectie;
    },
  };
  const opgeslagen = new Map<string, TaakStatus>();
  const concepten: SchoneInvoer[] = [];
  let conceptFout: unknown = null;
  const deps: AutomaatDeps = {
    asana,
    status: {
      async get(gid) {
        return opgeslagen.get(gid) ?? null;
      },
      async save(s) {
        opgeslagen.set(s.gid, s);
      },
    },
    opslag: {
      async upload(pad) {
        uploads.push(pad);
        return `https://cdn.test/${pad}`;
      },
    },
    maakMail: (o) => {
      const mail = mailUitOpzet(o);
      return { html: mail.html, problemen: mail.problemen };
    },
    async maakConcept(invoer) {
      if (conceptFout) throw conceptFout;
      concepten.push(invoer);
      return { mailingId: 4300 + concepten.length, nieuw: concepten.length === 1, naam: invoer.naam, voorbeeldUrl: "https://tools.psv.nl/share/mail/abc" };
    },
    nu: () => "2026-11-20T12:00:00.000Z",
  };
  return {
    deps,
    taken,
    reacties,
    opgeslagen,
    concepten,
    sectieVan: (gid: string) => taken.get(gid)!.sectie,
    zetConceptFout: (err: unknown) => {
      conceptFout = err;
    },
    wijzigBrief: (gid: string, notes: string) => {
      const t = taken.get(gid)!;
      t.taak = { ...t.taak, notes };
    },
    zetIn: (gid: string, sectie: string) => {
      taken.get(gid)!.sectie = sectie;
    },
    uploads,
    voegBijlageToe: (gid: string, bijlage: AsanaBijlage) => {
      bijlagen.set(gid, [...(bijlagen.get(gid) ?? []), bijlage]);
    },
    voegSubtaakToe: (gid: string, subtaak: AsanaSubtaak) => {
      subtaken.set(gid, [...(subtaken.get(gid) ?? []), subtaak]);
    },
    vinkAf: (gid: string, subGid: string, klaar = true) => {
      subtaken.set(gid, (subtaken.get(gid) ?? []).map((s) => (s.gid === subGid ? { ...s, klaar } : s)));
    },
    reageer: (gid: string, reactie: AsanaReactie) => {
      reactiesOp.set(gid, [...(reactiesOp.get(gid) ?? []), reactie]);
    },
    zetNotes: (gid: string, notes: string) => {
      subNotes.set(gid, notes);
    },
  };
}

const ZONDER_TUSSENVOEGSEL = REAL_MADRID.notes.replace("Voornaam, Tussenvoegsel, Achternaam", "Voornaam, Achternaam");

test("automaat: Real Madrid van Nieuwe aanvraag via Wachten op input naar een concept in Feedback", async () => {
  const t = opzet([{ taak: taak("1", REAL_MADRID), sectie: "s-nieuw" }]);

  // Ronde 1: het dynamische veld Tussenvoegsel kent Maileon niet → wachten.
  let verslag = await draaiRonde(t.deps);
  assert.deepEqual(verslag.verwerkt.map((v) => v.actie), ["wachten"]);
  assert.equal(t.sectieVan("1"), "s-wachten");
  assert.equal(t.reacties.length, 1);
  assert.match(t.reacties[0].html, /Nog niet klaar voor Maileon/);
  assert.match(t.reacties[0].html, /Tussenvoegsel/);
  assert.equal(t.concepten.length, 0);

  // Ronde 2: niets veranderd → geen nieuwe reactie.
  verslag = await draaiRonde(t.deps);
  assert.equal(verslag.verwerkt.length, 0);
  assert.equal(t.reacties.length, 1);

  // De aanvrager haalt Tussenvoegsel weg → concept, reactie met link, naar Feedback.
  t.wijzigBrief("1", ZONDER_TUSSENVOEGSEL);
  verslag = await draaiRonde(t.deps);
  assert.deepEqual(verslag.verwerkt.map((v) => v.actie), ["concept"]);
  assert.equal(t.sectieVan("1"), "s-feedback");
  assert.equal(t.concepten.length, 1);
  const invoer = t.concepten[0];
  assert.equal(invoer.naam, "TEST 1 PSV Kaartverkoop - Real Madrid-PSV - DMID26-22619");
  assert.equal(invoer.dmid, "DMID26-22619");
  assert.equal(invoer.onderwerp, "🎟️ Belangrijke ticketinformatie Real Madrid - PSV");
  assert.equal(invoer.previewTekst, "Lees deze informatie goed door");
  assert.match(invoer.html, /GEGEVENS CONTROLEREN EN BEVESTIGEN/);
  assert.doesNotMatch(invoer.html, /Tussenvoegsel/);
  assert.equal(t.reacties.length, 2);
  assert.match(t.reacties[1].html, /Concept in Maileon gezet/);
  assert.match(t.reacties[1].html, /https:\/\/tools\.psv\.nl\/share\/mail\/abc/);
  assert.equal(t.opgeslagen.get("1")?.status, "concept");
  assert.equal(t.opgeslagen.get("1")?.mailingId, 4301);
});

test("automaat: brief aangepast in Feedback → hetzelfde concept bijwerken", async () => {
  const t = opzet([{ taak: taak("1", { ...REAL_MADRID, notes: ZONDER_TUSSENVOEGSEL }), sectie: "s-nieuw" }]);
  await draaiRonde(t.deps);
  assert.equal(t.sectieVan("1"), "s-feedback");

  t.wijzigBrief("1", ZONDER_TUSSENVOEGSEL.replace("vanuit PSV-medewerkers", "vanuit PSV medewerkers"));
  const verslag = await draaiRonde(t.deps);
  assert.deepEqual(verslag.verwerkt.map((v) => v.actie), ["concept"]);
  assert.equal(t.concepten.length, 2);
  assert.match(t.concepten[1].html, /vanuit PSV medewerkers/);
  assert.equal(t.sectieVan("1"), "s-feedback");
});

test("automaat: taken buiten Nieuwe aanvraag die hij niet kent, blijven onaangeroerd", async () => {
  const t = opzet([
    { taak: taak("1", REAL_MADRID), sectie: "s-feedback" },
    { taak: taak("2", KNVB_VITESSE), sectie: "s-wachten" },
  ]);
  const verslag = await draaiRonde(t.deps);
  assert.equal(verslag.bekeken, 2);
  assert.equal(verslag.verwerkt.length, 0);
  assert.equal(t.reacties.length, 0);
});

test("automaat: zonder wijziging teruggezet in Nieuwe aanvraag → terug, zonder reactie", async () => {
  const t = opzet([{ taak: taak("1", { ...REAL_MADRID, notes: ZONDER_TUSSENVOEGSEL }), sectie: "s-nieuw" }]);
  await draaiRonde(t.deps);
  t.zetIn("1", "s-nieuw");
  const verslag = await draaiRonde(t.deps);
  assert.deepEqual(verslag.verwerkt.map((v) => v.actie), ["teruggezet"]);
  assert.equal(t.sectieVan("1"), "s-feedback");
  assert.equal(t.reacties.length, 1);
  assert.equal(t.concepten.length, 1);
});

test("automaat: KNVB wacht op de kortingscode", async () => {
  const t = opzet([{ taak: taak("2", KNVB_VITESSE), sectie: "s-nieuw" }]);
  await draaiRonde(t.deps);
  assert.equal(t.sectieVan("2"), "s-wachten");
  assert.match(t.reacties[0].html, /&lt;KORTINGSCODE&gt;/);
});

test("automaat: Maileon weigert → één reactie met de reden, niet opnieuw zonder wijziging", async () => {
  const t = opzet([{ taak: taak("1", { ...REAL_MADRID, notes: ZONDER_TUSSENVOEGSEL }), sectie: "s-nieuw" }]);
  t.zetConceptFout(new ConceptFout("Mailing 12 is in Maileon aangepast.", 409, "aangepast"));
  let verslag = await draaiRonde(t.deps);
  assert.deepEqual(verslag.verwerkt.map((v) => v.actie), ["fout"]);
  assert.match(t.reacties[0].html, /Concept niet gezet/);
  assert.equal(t.opgeslagen.get("1")?.status, "fout");
  verslag = await draaiRonde(t.deps);
  assert.equal(verslag.verwerkt.length, 0);
  assert.equal(t.reacties.length, 1);
});

test("automaat: storing bij Maileon → geen reactie, volgende ronde opnieuw", async () => {
  const t = opzet([{ taak: taak("1", { ...REAL_MADRID, notes: ZONDER_TUSSENVOEGSEL }), sectie: "s-nieuw" }]);
  t.zetConceptFout(new MaileonFout("Service Unavailable", 503));
  let verslag = await draaiRonde(t.deps);
  assert.deepEqual(verslag.verwerkt.map((v) => v.actie), ["storing"]);
  assert.equal(t.reacties.length, 0);
  assert.equal(t.opgeslagen.size, 0);
  t.zetConceptFout(null);
  verslag = await draaiRonde(t.deps);
  assert.deepEqual(verslag.verwerkt.map((v) => v.actie), ["concept"]);
});

test("automaat: hooguit `max` taken per ronde", async () => {
  const t = opzet([
    { taak: taak("1", KNVB_VITESSE), sectie: "s-nieuw" },
    { taak: taak("2", KNVB_VITESSE), sectie: "s-nieuw" },
    { taak: taak("3", KNVB_VITESSE), sectie: "s-nieuw" },
  ]);
  const verslag = await draaiRonde({ ...t.deps, max: 2 });
  assert.equal(verslag.verwerkt.length, 2);
  assert.equal(t.sectieVan("3"), "s-nieuw");
});

test("automaat: een header als bijlage geeft een nieuwe versie, met het beeld van Bunny in de mail", async () => {
  const t = opzet([{ taak: taak("1", { ...REAL_MADRID, notes: ZONDER_TUSSENVOEGSEL }), sectie: "s-nieuw" }]);
  await draaiRonde(t.deps);
  assert.equal(t.concepten.length, 1);
  assert.doesNotMatch(t.concepten[0].html, /cdn\.test/);

  // Zonder wijziging niets; met een header als bijlage wordt het concept bijgewerkt.
  assert.equal((await draaiRonde(t.deps)).verwerkt.length, 0);
  t.voegBijlageToe("1", { gid: "77", naam: "Header.jpg", isAfbeelding: true, host: "asana" });
  const verslag = await draaiRonde(t.deps);
  assert.deepEqual(verslag.verwerkt.map((v) => v.actie), ["concept"]);
  assert.deepEqual(t.uploads, ["mail-builder/asana/1/77-Header.jpg"]);
  assert.match(t.concepten[1].html, /https:\/\/cdn\.test\/mail-builder\/asana\/1\/77-Header\.jpg/);
  assert.doesNotMatch(t.reacties.at(-1)!.html, /link naar een header/);
});

test("automaat: het ontwerp bij de subtaak Vormgeving Compleet wordt de header", async () => {
  const t = opzet([{ taak: taak("1", { ...REAL_MADRID, notes: ZONDER_TUSSENVOEGSEL }), sectie: "s-nieuw" }]);
  t.voegSubtaakToe("1", { gid: "s1", naam: "Teksten" });
  t.voegSubtaakToe("1", { gid: "s2", naam: "Vormgeving Compleet" });
  t.voegBijlageToe("s1", { gid: "80", naam: "concept.jpg", isAfbeelding: true, host: "asana", aangemaakt: "2026-11-21T09:00:00.000Z" });
  await draaiRonde(t.deps);
  assert.equal(t.concepten.length, 1);
  assert.deepEqual(t.uploads, []);

  // B&D levert het ontwerp op: een nieuwe versie, met dat beeld als header.
  t.voegBijlageToe("s2", { gid: "81", naam: "5312 MAILING 01.jpg", isAfbeelding: true, host: "asana", aangemaakt: "2026-11-21T10:00:00.000Z" });
  const verslag = await draaiRonde(t.deps);
  assert.deepEqual(verslag.verwerkt.map((v) => v.actie), ["concept"]);
  assert.deepEqual(t.uploads, ["mail-builder/asana/1/81-5312 MAILING 01.jpg"]);
  assert.match(t.reacties.at(-1)!.html, /5312 MAILING 01\.jpg/);
});

test("automaat: op een template uit Maileon: de naam en wat het template niet kon in de reactie", async () => {
  const t = opzet([{ taak: taak("1", { ...REAL_MADRID, notes: ZONDER_TUSSENVOEGSEL }), sectie: "s-nieuw" }]);
  let meegegeven: string | undefined;
  t.deps.maakConcept = async (invoer, _gid, o) => {
    meegegeven = o.template;
    return {
      mailingId: 4400,
      nieuw: true,
      naam: invoer.naam,
      voorbeeldUrl: "https://tools.psv.nl/share/mail/abc",
      template: "TEMPLATE - Kaartverkoop",
      letOp: ["Het template heeft geen knop."],
    };
  };
  const verslag = await draaiRonde(t.deps);
  assert.deepEqual(verslag.verwerkt.map((v) => v.actie), ["concept"]);
  assert.equal(meegegeven, "kaartverkoop");
  const html = t.reacties.at(-1)!.html;
  assert.match(html, /Template in Maileon: <code>TEMPLATE - Kaartverkoop<\/code>/);
  assert.match(html, /Let op[\s\S]*Het template heeft geen knop\./);
});

/* ---------- Controle door Claude ---------- */

test("automaat: Claude legt het concept naast de brief; zonder vaardigheid geen kopje, een fout houdt de reactie niet tegen", async () => {
  const t = opzet([{ taak: taak("1", { ...REAL_MADRID, notes: ZONDER_TUSSENVOEGSEL }), sectie: "s-nieuw" }]);
  const controles: Parameters<ConceptControle>[0][] = [];
  t.deps.controle = async (args) => {
    controles.push(args);
    return ["De knop gaat naar een andere wedstrijd."];
  };
  await draaiRonde(t.deps);
  assert.equal(controles.length, 1);
  assert.equal(controles[0].taak.gid, "1");
  assert.equal(controles[0].onderwerp, "🎟️ Belangrijke ticketinformatie Real Madrid - PSV");
  assert.equal(controles[0].opzet.dmid, "DMID26-22619");
  assert.deepEqual(controles[0].aanpassingen, []);
  assert.match(t.reacties[0].html, /Concept in Maileon gezet[\s\S]*Nagelopen door Claude[\s\S]*<li>De knop gaat naar een andere wedstrijd\.<\/li>/);

  // Geen vaardigheid "Mail concept maken": niet nagelopen, dus geen kopje.
  t.deps.controle = async () => null;
  t.wijzigBrief("1", ZONDER_TUSSENVOEGSEL.replace("vanuit PSV-medewerkers", "vanuit PSV medewerkers"));
  await draaiRonde(t.deps);
  assert.equal(t.reacties.length, 2);
  assert.doesNotMatch(t.reacties[1].html, /Nagelopen door Claude/);

  // Een fout of storing bij Claude: het concept staat er al, dus de reactie komt er gewoon.
  t.deps.controle = async () => {
    throw new Error("time-out");
  };
  t.wijzigBrief("1", ZONDER_TUSSENVOEGSEL.replace("Lees deze informatie goed door", "Lees deze informatie rustig door"));
  const verslag = await draaiRonde(t.deps);
  assert.deepEqual(verslag.verwerkt.map((v) => v.actie), ["concept"]);
  assert.match(t.reacties[2].html, /Concept in Maileon bijgewerkt[\s\S]*Nagelopen door Claude<\/strong>: dat lukte deze keer niet/);
  assert.equal(t.opgeslagen.get("1")?.status, "concept");
});

test("automaat: geen controle bij een brief die nog niet klaar is, en niet na feedback", async () => {
  const t = opzet([{ taak: taak("1", REAL_MADRID), sectie: "s-nieuw" }]);
  let aantal = 0;
  t.deps.controle = async () => {
    aantal++;
    return [];
  };
  await draaiRonde(t.deps);
  assert.equal(t.sectieVan("1"), "s-wachten");
  assert.equal(aantal, 0);

  const { t: metFeedback } = await metConcept(KORTER);
  metFeedback.deps.controle = async () => {
    aantal++;
    return [];
  };
  metFeedback.reageer("fg", { gid: "r1", tekst: "Onderwerp mag korter." });
  metFeedback.vinkAf("1", "fg");
  assert.deepEqual((await draaiRonde(metFeedback.deps)).verwerkt.map((v) => v.actie), ["feedback"]);
  assert.equal(aantal, 0);
  assert.doesNotMatch(metFeedback.reacties.at(-1)!.html, /Nagelopen door Claude/);
});

/* ---------- Feedback ---------- */

/** Een taak met een concept in Feedback, met de subtaken "Feedback geven" en "Feedback verwerken". */
async function metConcept(verwerker: FeedbackVerwerker, metVerwerken = true) {
  const t = opzet([{ taak: taak("1", { ...REAL_MADRID, notes: ZONDER_TUSSENVOEGSEL }), sectie: "s-nieuw" }]);
  const vragen: Parameters<FeedbackVerwerker>[0][] = [];
  t.deps.feedback = async (args) => {
    vragen.push(args);
    return verwerker(args);
  };
  t.voegSubtaakToe("1", { gid: "fg", naam: "Feedback geven", klaar: false });
  if (metVerwerken) t.voegSubtaakToe("1", { gid: "fv", naam: "Feedback verwerken", klaar: false });
  await draaiRonde(t.deps);
  assert.equal(t.concepten.length, 1);
  return { t, vragen };
}

const KORTER: FeedbackVerwerker = async () => ({
  aanpassingen: [{ veld: "onderwerp", zoek: "Belangrijke ticketinformatie", vervang: "Je tickets voor", uitleg: "Onderwerp korter gemaakt" }],
  nietVerwerkt: ["Een andere header: vraag B&D om een nieuw ontwerp."],
});

test("automaat: feedback pas als Feedback geven is afgevinkt, dan het concept bijgewerkt en een reactie in Feedback verwerken", async () => {
  const { t, vragen } = await metConcept(KORTER);
  t.reageer("fg", { gid: "r1", tekst: "Onderwerp mag korter. En een andere header graag.", door: "Collega", op: "2026-11-21T09:00:00.000Z" });

  // Nog niet afgevinkt: niets.
  assert.equal((await draaiRonde(t.deps)).verwerkt.length, 0);
  assert.equal(vragen.length, 0);

  t.vinkAf("1", "fg");
  const verslag = await draaiRonde(t.deps);
  assert.deepEqual(verslag.verwerkt.map((v) => v.actie), ["feedback"]);
  assert.equal(vragen.length, 1);
  assert.deepEqual(vragen[0].nieuw.map((i) => i.id), ["r1"]);
  assert.deepEqual(vragen[0].eerder, []);
  assert.match(vragen[0].bron.onderwerp, /Belangrijke ticketinformatie/);

  // Hetzelfde concept, met het nieuwe onderwerp.
  assert.equal(t.concepten.length, 2);
  assert.equal(t.concepten[1].onderwerp, "🎟️ Je tickets voor Real Madrid - PSV");
  const reactie = t.reacties.at(-1)!;
  assert.equal(reactie.gid, "fv");
  assert.match(reactie.html, /Feedback verwerkt/);
  assert.match(reactie.html, /<li>Onderwerp korter gemaakt \(&quot;Belangrijke ticketinformatie&quot; → &quot;Je tickets voor&quot;\)<\/li>/);
  assert.match(reactie.html, /Niet verwerkt[\s\S]*andere header/);
  assert.match(reactie.html, /https:\/\/tools\.psv\.nl\/share\/mail\/abc/);

  const status = t.opgeslagen.get("1")!;
  assert.equal(status.status, "concept");
  assert.deepEqual(status.feedback?.gelezen, ["r1"]);
  assert.equal(status.feedback?.aanpassingen.length, 1);

  // Niets nieuws: geen nieuwe vraag aan Claude.
  assert.equal((await draaiRonde(t.deps)).verwerkt.length, 0);
  assert.equal(vragen.length, 1);
});

test("automaat: nieuwe feedback later, en de feedback gaat mee als de brief verandert", async () => {
  const { t, vragen } = await metConcept(KORTER);
  t.reageer("fg", { gid: "r1", tekst: "Onderwerp mag korter." });
  t.vinkAf("1", "fg");
  await draaiRonde(t.deps);
  assert.equal(t.concepten.length, 2);

  // Een tweede reactie: alleen die is nieuw, de eerste gaat als eerdere feedback mee.
  t.deps.feedback = async (args) => {
    vragen.push(args);
    return { aanpassingen: [{ veld: "snippet", zoek: "goed door", vervang: "rustig door", uitleg: "Snippet aangepast" }], nietVerwerkt: [] };
  };
  t.reageer("fg", { gid: "r2", tekst: "Snippet: rustig in plaats van goed." });
  await draaiRonde(t.deps);
  assert.equal(vragen.length, 2);
  assert.deepEqual(vragen[1].nieuw.map((i) => i.id), ["r2"]);
  assert.deepEqual(vragen[1].eerder.map((i) => i.id), ["r1"]);
  assert.match(vragen[1].bron.onderwerp, /Je tickets voor/);
  assert.equal(t.concepten[2].previewTekst, "Lees deze informatie rustig door");
  assert.equal(t.concepten[2].onderwerp, "🎟️ Je tickets voor Real Madrid - PSV");

  // De aanvrager past de brief aan: een nieuwe versie, met beide wijzigingen erin.
  t.wijzigBrief("1", ZONDER_TUSSENVOEGSEL.replace("vanuit PSV-medewerkers", "vanuit PSV medewerkers"));
  const verslag = await draaiRonde(t.deps);
  assert.deepEqual(verslag.verwerkt.map((v) => v.actie), ["concept"]);
  assert.equal(t.concepten[3].onderwerp, "🎟️ Je tickets voor Real Madrid - PSV");
  assert.equal(t.concepten[3].previewTekst, "Lees deze informatie rustig door");
  assert.match(t.concepten[3].html, /vanuit PSV medewerkers/);
  assert.equal(t.opgeslagen.get("1")?.feedback?.aanpassingen.length, 2);
});

test("automaat: feedback die niet meer op de brief past, staat bij Let op en wordt losgelaten", async () => {
  const { t } = await metConcept(KORTER);
  t.reageer("fg", { gid: "r1", tekst: "Onderwerp mag korter." });
  t.vinkAf("1", "fg");
  await draaiRonde(t.deps);

  t.wijzigBrief("1", ZONDER_TUSSENVOEGSEL.replace("Belangrijke ticketinformatie", "Ticketinformatie"));
  await draaiRonde(t.deps);
  assert.equal(t.concepten.at(-1)!.onderwerp, "🎟️ Ticketinformatie Real Madrid - PSV");
  assert.match(t.reacties.at(-1)!.html, /Let op[\s\S]*Feedback van eerder past niet meer op de brief \(Onderwerp: &quot;Belangrijke ticketinformatie&quot;/);
  assert.deepEqual(t.opgeslagen.get("1")?.feedback?.aanpassingen, []);
  assert.deepEqual(t.opgeslagen.get("1")?.feedback?.gelezen, ["r1"]);
});

test("automaat: feedback zonder wijzigingen → reactie, geen nieuw concept", async () => {
  const { t } = await metConcept(async () => ({ aanpassingen: [], nietVerwerkt: [] }));
  t.reageer("fg", { gid: "r1", tekst: "Akkoord, ziet er goed uit!" });
  t.vinkAf("1", "fg");
  const verslag = await draaiRonde(t.deps);
  assert.deepEqual(verslag.verwerkt.map((v) => v.actie), ["feedback"]);
  assert.equal(t.concepten.length, 1);
  assert.match(t.reacties.at(-1)!.html, /Feedback gelezen/);
  assert.equal(t.reacties.at(-1)!.gid, "fv");
  assert.deepEqual(t.opgeslagen.get("1")?.feedback, { gelezen: ["r1"], aanpassingen: [] });
});

test("automaat: feedback die de mail onvolledig maakt → niet doorgevoerd, het concept blijft", async () => {
  const { t } = await metConcept(async (args) => ({
    aanpassingen: [{ veld: "onderwerp", zoek: args.bron.onderwerp, vervang: "", uitleg: "Onderwerp weggehaald" }],
    nietVerwerkt: [],
  }));
  t.reageer("fg", { gid: "r1", tekst: "Geen onderwerp." });
  t.vinkAf("1", "fg");
  await draaiRonde(t.deps);
  assert.equal(t.concepten.length, 1);
  const html = t.reacties.at(-1)!.html;
  assert.match(html, /Feedback niet verwerkt/);
  assert.match(html, /Onderwerp ontbreekt/);
  assert.match(html, /Wat PSV Tools wilde aanpassen/);
  assert.deepEqual(t.opgeslagen.get("1")?.feedback, { gelezen: ["r1"], aanpassingen: [] });
});

test("automaat: Claude kan de feedback niet verwerken → reactie; een storing → volgende ronde opnieuw", async () => {
  let fout: Error = new Error("Service Unavailable");
  const { t, vragen } = await metConcept(async () => {
    throw fout;
  });
  t.reageer("fg", { gid: "r1", tekst: "Onderwerp korter." });
  t.vinkAf("1", "fg");

  let verslag = await draaiRonde(t.deps);
  assert.deepEqual(verslag.verwerkt.map((v) => v.actie), ["storing"]);
  assert.equal(t.reacties.length, 1);
  assert.equal(t.opgeslagen.get("1")?.feedback, undefined);

  fout = new FeedbackFout("Claude wilde deze feedback niet verwerken.");
  verslag = await draaiRonde(t.deps);
  assert.deepEqual(verslag.verwerkt.map((v) => v.actie), ["feedback"]);
  assert.equal(vragen.length, 2);
  assert.match(t.reacties.at(-1)!.html, /Feedback niet verwerkt[\s\S]*Claude wilde deze feedback niet verwerken/);
  assert.deepEqual(t.opgeslagen.get("1")?.feedback?.gelezen, ["r1"]);
});

test("automaat: de beschrijving van Feedback geven telt ook, en zonder Feedback verwerken komt de reactie op de taak", async () => {
  const { t, vragen } = await metConcept(KORTER, false);
  t.zetNotes("fg", "Onderwerp mag korter.");
  t.vinkAf("1", "fg");
  await draaiRonde(t.deps);
  assert.equal(vragen.length, 1);
  assert.match(vragen[0].nieuw[0].id, /^notes-/);
  assert.equal(t.reacties.at(-1)!.gid, "1");

  // Een gewijzigde beschrijving is nieuwe feedback.
  t.zetNotes("fg", "Onderwerp mag korter. Snippet ook.");
  await draaiRonde(t.deps);
  assert.equal(vragen.length, 2);
});

test("automaat: zonder verwerker of zonder concept geen feedback", async () => {
  const { t, vragen } = await metConcept(KORTER);
  t.reageer("fg", { gid: "r1", tekst: "Onderwerp mag korter." });
  t.vinkAf("1", "fg");
  assert.equal((await draaiRonde({ ...t.deps, feedback: undefined })).verwerkt.length, 0);
  t.opgeslagen.set("1", { ...t.opgeslagen.get("1")!, status: "wachten" });
  assert.equal((await draaiRonde(t.deps)).verwerkt.length, 0);
  assert.equal(vragen.length, 0);
});

test("automaat: reacties van PSV Tools zelf zijn geen feedback", async () => {
  const { t, vragen } = await metConcept(KORTER);
  t.reageer("fg", { gid: "r1", tekst: "🤖 PSV Tools · Concept in Maileon gezet" });
  t.vinkAf("1", "fg");
  assert.equal((await draaiRonde(t.deps)).verwerkt.length, 0);
  assert.equal(vragen.length, 0);
});
