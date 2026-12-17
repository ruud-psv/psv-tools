import { BewarenFout, ConceptFout, controleerInvoer, type SchoneInvoer } from "@/lib/maileon/concept";
import { MaileonFout } from "@/lib/maileon/rapport";
import type { BeeldOpslag } from "@/lib/bunny/opslag";

import { briefNaarMail, type MailOpzet, type Punt } from "./brief";
import { AsanaFout, TESTPROJECT, vanTestproject, type AsanaApi, type AsanaBijlage, type AsanaSubtaak, type AsanaTaak } from "./client";
import { FEEDBACK_GEVEN, FEEDBACK_VERWERKEN, FeedbackFout, leesFeedback, type FeedbackItem, type FeedbackVerwerker } from "./feedback";
import type { Aanpassing } from "./feedback-tekst";
import { builderPunten, zonderFooterbeeld } from "./mail";
import { conceptReactie, feedbackReactie, foutReactie, wachtReactie } from "./reactie";
import type { TaakStatus, TaakStatusOpslag } from "./automaat-opslag";
import { bijlagenEnSubtaken, briefHash, briefOpties, briefVoorTaak } from "./taak-brief";

/**
 * De automaat voor het Asana-testproject. Elke ronde (cron, elke 5 minuten):
 *
 * - Nieuwe aanvraag: een taak met een complete brief komt als concept in
 *   Maileon, met een reactie met de voorbeeldlink, en gaat naar Feedback. Is
 *   de brief niet compleet, dan een reactie met wat er mist, en de taak gaat
 *   naar Wachten op input.
 * - Wachten op input en Feedback: alleen taken die de automaat al kent, en
 *   alleen als de brief veranderd is. Dan opnieuw: een concept (of een
 *   bijgewerkt concept, met dezelfde voorbeeldlink), of de punten.
 *
 * - Elk nieuw of bijgewerkt concept uit de brief legt Claude naast die brief
 *   (`controle-claude.ts`, als de vaardigheid "Mail concept maken" aan staat);
 *   wat niet klopt, staat in dezelfde reactie. Na feedback niet: dan wijkt
 *   de mail bewust af van de brief.
 *
 * - Feedback: is de subtaak "Feedback geven" afgevinkt en staat er nieuwe
 *   feedback in (een reactie, of een nieuwe beschrijving), dan zet Claude die
 *   om in wijzigingen in de tekst (`feedback.ts`). De mail wordt opnieuw
 *   gebouwd, met dezelfde controles, en het concept bijgewerkt (dezelfde
 *   voorbeeldlink). De reactie komt in de subtaak "Feedback verwerken". De
 *   wijzigingen blijven bewaard en gaan opnieuw mee als de brief verandert.
 *
 * Per versie van de brief (`briefHash`) komt er hooguit één reactie, en per
 * stuk feedback ook. Een taak die zonder wijziging terug in Nieuwe aanvraag
 * wordt gezet, gaat zonder reactie terug naar waar hij hoorde. Een storing
 * bij Maileon, Asana of Claude (5xx, geen verbinding) laat de taak staan voor
 * de volgende ronde.
 */

export interface AutomaatDeps {
  asana: AsanaApi;
  /**
   * Concept zetten (één per taak) en de volledige voorbeeldlink teruggeven. Met
   * de opzet kan het concept op een template uit Maileon komen (`template`),
   * met eventueel punten over wat het template niet kon (`letOp`).
   */
  maakConcept(
    invoer: SchoneInvoer,
    taakGid: string,
    opzet: MailOpzet
  ): Promise<{ mailingId: number; nieuw: boolean; naam: string; voorbeeldUrl: string; template?: string; account?: string; letOp?: string[] }>;
  /** De mail uit de opzet: HTML voor Maileon en wat de Mail Builder zou weigeren. */
  maakMail(opzet: MailOpzet): { html: string; problemen: string[] };
  status: TaakStatusOpslag;
  /** Waar beelden uit de bijlagen heen gaan (Bunny); zonder opslag alleen een "let op". */
  opslag?: BeeldOpslag | null;
  /** Feedback omzetten in wijzigingen in de tekst (Claude). Zonder: de automaat kijkt niet naar feedback. */
  feedback?: FeedbackVerwerker;
  /** Een nieuw concept naast de brief leggen (Claude). Zonder: geen controle. */
  controle?: ConceptControle;
  /** Zoveel taken verwerkt één ronde hooguit. */
  max?: number;
  /** Zoveel feedback verwerkt één ronde hooguit (elk een vraag aan Claude); telt mee in `max`. */
  maxFeedback?: number;
  nu?: () => string;
}

/**
 * Claude legt een nieuw concept naast de brief (`controle-claude.ts`). Geeft
 * de punten voor de reactie (leeg: niets gezien), of `null` als er niet is
 * nagelopen (geen vaardigheid "Mail concept maken").
 */
export type ConceptControle = (args: {
  taak: AsanaTaak;
  opzet: MailOpzet;
  onderwerp: string;
  template?: string;
  punten: Punt[];
  aanpassingen: readonly Aanpassing[];
}) => Promise<string[] | null>;

export type Actie = "concept" | "wachten" | "fout" | "storing" | "teruggezet" | "feedback";

export interface RondeVerslag {
  bekeken: number;
  verwerkt: { gid: string; naam: string; actie: Actie; melding?: string; mailingId?: number }[];
}

const SECTIES = { nieuw: "nieuwe aanvraag", wachten: "wachten op input", feedback: "feedback" } as const;

function isStoring(err: unknown): boolean {
  if (err instanceof ConceptFout || err instanceof BewarenFout || err instanceof FeedbackFout) return false;
  if (err instanceof MaileonFout || err instanceof AsanaFout) return err.status >= 500 || err.status === 429;
  return true;
}

type Concept = Awaited<ReturnType<AutomaatDeps["maakConcept"]>>;

interface Versie {
  punten: Punt[];
  /** Klaar voor Maileon: er is een mail en er mist niets. */
  klaar: { invoer: SchoneInvoer; opzet: MailOpzet } | null;
  /** Feedback van eerder die niet meer op de brief past. */
  mislukt: readonly Aanpassing[];
}

/** De mail uit de brief (met de feedback erin), met de punten en de controle van Maileon, nog zonder concept. */
async function bouwVersie(deps: AutomaatDeps, taak: AsanaTaak, bijlagen: AsanaBijlage[], aanpassingen: readonly Aanpassing[]): Promise<Versie> {
  const uitkomst = await briefVoorTaak(deps.asana, taak, { bijlagen, opslag: deps.opslag ?? null, aanpassingen });
  const punten: Punt[] = [...uitkomst.punten];
  let invoer: SchoneInvoer | null = null;
  const opzet = uitkomst.opzet;

  if (opzet) {
    const mail = deps.maakMail(opzet);
    punten.push(...builderPunten(mail.problemen));
    const gecontroleerd = controleerInvoer({
      html: mail.html,
      naam: opzet.mailNaam,
      dmid: opzet.dmid,
      onderwerp: uitkomst.onderwerp,
      previewTekst: opzet.preheaderTekst,
    });
    if ("fout" in gecontroleerd) punten.push({ soort: "nodig", tekst: gecontroleerd.fout });
    else invoer = gecontroleerd;
  }

  const klaar = invoer && opzet && !punten.some((p) => p.soort === "nodig") ? { invoer, opzet } : null;
  return { punten, klaar, mislukt: uitkomst.feedbackMislukt.map((m) => m.aanpassing) };
}

/** De punten bij een brief zonder netwerk (geen beelden, geen klikteller-check): om te zien wat feedback verandert. */
function puntenZonderNetwerk(deps: AutomaatDeps, taak: AsanaTaak, aanpassingen: readonly Aanpassing[]) {
  const uitkomst = briefNaarMail(taak, briefOpties(taak, aanpassingen));
  const punten = [...uitkomst.punten, ...(uitkomst.opzet ? builderPunten(deps.maakMail(uitkomst.opzet).problemen) : [])];
  return { bron: uitkomst.bron, punten };
}

export async function draaiRonde(deps: AutomaatDeps): Promise<RondeVerslag> {
  const { asana, status } = deps;
  const max = deps.max ?? 5;
  const nu = deps.nu ?? (() => new Date().toISOString());

  const secties = await asana.secties(TESTPROJECT);
  const vind = (naam: string) => secties.find((s) => s.naam.trim().toLowerCase() === naam);
  const nieuw = vind(SECTIES.nieuw);
  const wachten = vind(SECTIES.wachten);
  const feedback = vind(SECTIES.feedback);
  if (!nieuw) throw new Error('Sectie "Nieuwe aanvraag" niet gevonden in het testproject.');

  const kandidaten: { taak: AsanaTaak; sectie: string }[] = [];
  for (const sectie of [nieuw, wachten, feedback]) {
    if (!sectie) continue;
    for (const taak of await asana.takenInSectie(sectie.gid)) kandidaten.push({ taak, sectie: sectie.gid });
  }

  const verslag: RondeVerslag = { bekeken: kandidaten.length, verwerkt: [] };
  let verwerkt = 0;
  let feedbackVerwerkt = 0;
  const maxFeedback = deps.maxFeedback ?? 2;

  for (const { taak, sectie } of kandidaten) {
    if (!vanTestproject(taak)) continue;
    const inNieuw = sectie === nieuw.gid;
    const vorig = await status.get(taak.gid);

    // Buiten Nieuwe aanvraag alleen taken die de automaat al kent.
    if (!vorig && !inNieuw) continue;

    // De bijlagen tellen mee (ook die van de subtaak Vormgeving): een nieuw ontwerp is ook een nieuwe versie.
    let bijlagen: AsanaBijlage[];
    let subtaken: AsanaSubtaak[];
    try {
      ({ bijlagen, subtaken } = await bijlagenEnSubtaken(asana, taak.gid));
    } catch (err) {
      const melding = err instanceof Error ? err.message : String(err);
      console.error(`[asana/automaat] bijlagen van taak ${taak.gid}: ${melding}`);
      verslag.verwerkt.push({ gid: taak.gid, naam: taak.naam, actie: "storing", melding });
      continue;
    }
    const hash = briefHash(taak, bijlagen);

    if (vorig && vorig.hash === hash) {
      // Brief niet veranderd. Teruggezet in Nieuwe aanvraag? Dan terug, zonder reactie.
      // Na een weigering van Maileon blijft de taak staan waar hij stond.
      if (inNieuw) {
        if (vorig.status !== "fout") {
          const doel = vorig.status === "concept" ? feedback : wachten;
          if (doel) {
            await asana.naarSectie(doel.gid, taak.gid);
            verslag.verwerkt.push({ gid: taak.gid, naam: taak.naam, actie: "teruggezet", melding: `Brief niet veranderd; terug naar ${doel.naam}.` });
          }
        }
        continue;
      }

      // Feedback: alleen op een concept, als "Feedback geven" is afgevinkt en er iets nieuws in staat.
      if (!deps.feedback || vorig.status !== "concept" || feedbackVerwerkt >= maxFeedback) continue;
      const geven = subtaken.find((s) => FEEDBACK_GEVEN.test(s.naam));
      if (!geven?.klaar) continue;
      let items: FeedbackItem[];
      try {
        items = await leesFeedback(asana, geven.gid);
      } catch (err) {
        const melding = err instanceof Error ? err.message : String(err);
        console.error(`[asana/automaat] feedback van taak ${taak.gid}: ${melding}`);
        verslag.verwerkt.push({ gid: taak.gid, naam: taak.naam, actie: "storing", melding });
        continue;
      }
      const gelezen = new Set(vorig.feedback?.gelezen ?? []);
      const nieuw = items.filter((i) => !gelezen.has(i.id));
      if (!nieuw.length) continue;

      if (verwerkt >= max) break;
      verwerkt++;
      feedbackVerwerkt++;
      try {
        const verwerkenIn = subtaken.find((s) => FEEDBACK_VERWERKEN.test(s.naam))?.gid ?? taak.gid;
        const melding = await verwerkFeedback(deps, {
          taak,
          bijlagen,
          vorig,
          nieuw,
          eerder: items.filter((i) => gelezen.has(i.id)),
          verwerkenIn,
          nu: nu(),
        });
        verslag.verwerkt.push({ gid: taak.gid, naam: taak.naam, actie: "feedback", melding, ...(vorig.mailingId && { mailingId: vorig.mailingId }) });
      } catch (err) {
        // Storing: niets bewaren, de volgende ronde probeert het opnieuw.
        const melding = err instanceof Error ? err.message : String(err);
        console.error(`[asana/automaat] feedback van taak ${taak.gid}: ${melding}`);
        verslag.verwerkt.push({ gid: taak.gid, naam: taak.naam, actie: "storing", melding });
      }
      continue;
    }

    if (verwerkt >= max) break;
    verwerkt++;

    // Feedback van eerder gaat mee in de nieuwe versie van de brief.
    const eerder = vorig?.feedback;
    const bewaar = (s: Omit<TaakStatus, "gid" | "hash" | "bijgewerkt">) =>
      status.save({ gid: taak.gid, hash, bijgewerkt: nu(), ...(eerder && { feedback: eerder }), ...s });
    const verplaats = async (doel: { gid: string } | undefined) => {
      if (doel && doel.gid !== sectie) await asana.naarSectie(doel.gid, taak.gid);
    };

    try {
      const versie = await bouwVersie(deps, taak, bijlagen, eerder?.aanpassingen ?? []);
      const punten = versie.punten;

      if (!versie.klaar) {
        await asana.plaatsReactie(taak.gid, wachtReactie(punten));
        await verplaats(wachten);
        await bewaar({ status: "wachten" });
        verslag.verwerkt.push({ gid: taak.gid, naam: taak.naam, actie: "wachten" });
        continue;
      }

      let concept: Concept;
      try {
        concept = await deps.maakConcept(versie.klaar.invoer, taak.gid, versie.klaar.opzet);
      } catch (err) {
        if (isStoring(err)) throw err;
        const melding = err instanceof Error ? err.message : String(err);
        await asana.plaatsReactie(taak.gid, foutReactie(melding));
        await bewaar({ status: "fout" });
        verslag.verwerkt.push({ gid: taak.gid, naam: taak.naam, actie: "fout", melding });
        continue;
      }

      for (const tekst of concept.letOp ?? []) punten.push({ soort: "let-op", tekst });
      const gemeld = concept.template ? zonderFooterbeeld(punten) : punten;
      const controle = await controleer(deps, {
        taak,
        opzet: versie.klaar.opzet,
        onderwerp: versie.klaar.invoer.onderwerp,
        ...(concept.template && { template: concept.template }),
        punten: gemeld,
        aanpassingen: eerder?.aanpassingen ?? [],
      });
      await asana.plaatsReactie(taak.gid, conceptReactie({ ...concept, punten: gemeld, ...(controle && { controle }) }));
      await verplaats(feedback);
      // Feedback die niet meer op de brief past, staat in de reactie; daarna laat de automaat hem los.
      await bewaar({
        status: "concept",
        mailingId: concept.mailingId,
        ...(eerder && { feedback: { ...eerder, aanpassingen: eerder.aanpassingen.filter((a) => !versie.mislukt.includes(a)) } }),
      });
      verslag.verwerkt.push({ gid: taak.gid, naam: taak.naam, actie: "concept", mailingId: concept.mailingId });
    } catch (err) {
      // Storing: niets bewaren, de volgende ronde probeert het opnieuw.
      const melding = err instanceof Error ? err.message : String(err);
      console.error(`[asana/automaat] taak ${taak.gid}: ${melding}`);
      verslag.verwerkt.push({ gid: taak.gid, naam: taak.naam, actie: "storing", melding });
    }
  }

  return verslag;
}

/**
 * De controle door Claude. Het concept staat dan al in Maileon, dus een fout
 * of storing houdt de reactie niet tegen: die zegt dan dat het nalopen niet
 * lukte.
 */
async function controleer(deps: AutomaatDeps, args: Parameters<ConceptControle>[0]): Promise<string[] | "mislukt" | null> {
  if (!deps.controle) return null;
  try {
    return await deps.controle(args);
  } catch (err) {
    console.error(`[asana/automaat] controle van taak ${args.taak.gid}: ${err instanceof Error ? err.message : err}`);
    return "mislukt";
  }
}

/**
 * Verwerkt nieuwe feedback op een taak met een concept: Claude maakt de
 * wijzigingen, de mail wordt opnieuw gebouwd en het concept bijgewerkt, en
 * de reactie komt in "Feedback verwerken" (`verwerkenIn`). Geeft een korte
 * melding voor het verslag. Een storing (Asana, Maileon, Claude) gooit door:
 * dan is er niets bewaard en probeert de volgende ronde het opnieuw.
 */
async function verwerkFeedback(
  deps: AutomaatDeps,
  o: {
    taak: AsanaTaak;
    bijlagen: AsanaBijlage[];
    vorig: TaakStatus;
    nieuw: FeedbackItem[];
    eerder: FeedbackItem[];
    verwerkenIn: string;
    nu: string;
  }
): Promise<string> {
  const { asana, status } = deps;
  const eerdereAanpassingen = o.vorig.feedback?.aanpassingen ?? [];
  const gelezen = [...(o.vorig.feedback?.gelezen ?? []), ...o.nieuw.map((i) => i.id)];
  /** De feedback is gelezen; de wijzigingen blijven `aanpassingen`. */
  const bewaar = (aanpassingen: Aanpassing[], extra: Partial<TaakStatus> = {}) =>
    status.save({ ...o.vorig, bijgewerkt: o.nu, feedback: { gelezen, aanpassingen }, ...extra });

  const voor = puntenZonderNetwerk(deps, o.taak, eerdereAanpassingen);
  let voorstel: Awaited<ReturnType<FeedbackVerwerker>>;
  try {
    voorstel = await deps.feedback!({ bron: voor.bron, nieuw: o.nieuw, eerder: o.eerder });
  } catch (err) {
    if (!(err instanceof FeedbackFout)) throw err;
    await asana.plaatsReactie(
      o.verwerkenIn,
      feedbackReactie({ uitkomst: "niet", melding: err.message, aanpassingen: [], nietVerwerkt: ["Verwerk de feedback met de hand in Maileon."], punten: [] })
    );
    await bewaar(eerdereAanpassingen);
    return `Feedback niet verwerkt: ${err.message}`;
  }

  if (!voorstel.aanpassingen.length) {
    await asana.plaatsReactie(o.verwerkenIn, feedbackReactie({ uitkomst: "geen", aanpassingen: [], nietVerwerkt: voorstel.nietVerwerkt, punten: [] }));
    await bewaar(eerdereAanpassingen);
    return "Feedback gelezen; niets aan de tekst veranderd.";
  }

  const alle = [...eerdereAanpassingen, ...voorstel.aanpassingen];
  const versie = await bouwVersie(deps, o.taak, o.bijlagen, alle);
  const nietDoorgevoerd = (melding: string, punten: Punt[]) =>
    asana.plaatsReactie(
      o.verwerkenIn,
      feedbackReactie({ uitkomst: "niet", melding, aanpassingen: voorstel.aanpassingen, nietVerwerkt: voorstel.nietVerwerkt, punten })
    );

  if (!versie.klaar) {
    await nietDoorgevoerd(
      "Met deze wijzigingen klopt de mail niet meer.",
      versie.punten.filter((p) => p.soort === "nodig")
    );
    await bewaar(eerdereAanpassingen);
    return "Feedback niet verwerkt: de mail klopte daarna niet meer.";
  }

  let concept: Concept;
  try {
    concept = await deps.maakConcept(versie.klaar.invoer, o.taak.gid, versie.klaar.opzet);
  } catch (err) {
    if (isStoring(err)) throw err;
    const melding = err instanceof Error ? err.message : String(err);
    await nietDoorgevoerd(`Maileon weigerde het bijgewerkte concept: ${melding}`, []);
    await bewaar(eerdereAanpassingen);
    return `Feedback niet verwerkt: ${melding}`;
  }

  // Alleen wat de feedback veranderde aan de punten; de rest stond al in de eerste reactie.
  const zelfde = (a: Punt, b: Punt) => a.soort === b.soort && a.tekst === b.tekst;
  const nieuwePunten = puntenZonderNetwerk(deps, o.taak, alle).punten.filter((p) => !voor.punten.some((q) => zelfde(p, q)));
  await asana.plaatsReactie(
    o.verwerkenIn,
    feedbackReactie({
      uitkomst: "bijgewerkt",
      concept,
      aanpassingen: voorstel.aanpassingen,
      nietVerwerkt: voorstel.nietVerwerkt,
      punten: concept.template ? zonderFooterbeeld(nieuwePunten) : nieuwePunten,
    })
  );
  await bewaar(alle, { mailingId: concept.mailingId });
  return `Feedback verwerkt: ${voorstel.aanpassingen.length} ${voorstel.aanpassingen.length === 1 ? "wijziging" : "wijzigingen"}.`;
}
