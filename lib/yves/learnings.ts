/**
 * Learnings van het Paid Team, per exploitatie: wat werkt en wat niet bij
 * doelgroepen en visuals. De analyse van elke ochtend stelt ze voor; het Paid
 * Team keurt ze goed (eventueel aangepast) of wijst ze af op het tabblad
 * Learnings. Goedgekeurde learnings krijgen de analyse en de chat elke keer
 * mee, naast de vaardigheid "Paid Ads optimaliseren". Zo groeit de kennis
 * zonder dat iemand de vaardigheid zelf hoeft te herschrijven.
 *
 * Puur; de opslag staat in `./opslag.ts` (`learnings.json`).
 */

export const LEARNING_ONDERWERPEN = ["doelgroep", "visual", "overig"] as const;
export type LearningOnderwerp = (typeof LEARNING_ONDERWERPEN)[number];

export const LEARNING_LABEL: Record<LearningOnderwerp, string> = {
  doelgroep: "Doelgroep",
  visual: "Visual",
  overig: "Overig",
};

export type LearningStatus = "voorgesteld" | "goedgekeurd" | "afgewezen";

export interface Learning {
  id: string;
  exploitatie: string;
  onderwerp: LearningOnderwerp;
  /** De learning in één zin. */
  tekst: string;
  /** Waarom, met cijfers en periode. */
  onderbouwing: string;
  status: LearningStatus;
  /** De analyse die hem voorstelde, of "handmatig". */
  bron: string;
  gemaakt: string;
  besluitDoor?: string;
  besluitOp?: string;
}

export const MAX_TEKST = 400;
const MAX_ONDERBOUWING = 1_000;
/** Zoveel voorstellen per analyse, en zoveel goedgekeurde in totaal. */
const MAX_PER_ANALYSE = 15;
export const MAX_GOEDGEKEURD = 100;
/** Een voorstel waar niemand over besliste, verdwijnt na zoveel dagen; een afgewezen ook. */
const BEWAARD_MS = 30 * 86_400_000;

/** JSON-schema van de learnings in de analyse (structured outputs). */
export const LEARNINGS_SCHEMA = {
  type: "array",
  items: {
    type: "object",
    additionalProperties: false,
    required: ["exploitatie", "onderwerp", "learning", "onderbouwing"],
    properties: {
      exploitatie: { type: "string", description: "De exploitatie zoals in de tabel, bijvoorbeeld Ticketing of FANclub." },
      onderwerp: { type: "string", enum: [...LEARNING_ONDERWERPEN] },
      learning: { type: "string", description: "De learning in één zin: wat werkt of niet, en wat we de volgende keer doen." },
      onderbouwing: { type: "string", description: "Waarom, met cijfers en periode." },
    },
  },
} as const;

function tekst(v: unknown, max: number): string {
  return typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";
}

/** De voorgestelde learnings uit de JSON van de analyse. */
export function leesVoorgesteld(ruw: unknown, meta: { analyseId: string; gemaakt: string }, nieuwId: () => string): Learning[] {
  return (Array.isArray(ruw) ? ruw : [])
    .map((l): Learning | null => {
      const r = (l && typeof l === "object" ? l : {}) as Record<string, unknown>;
      const t = tekst(r.learning, MAX_TEKST);
      const exploitatie = tekst(r.exploitatie, 80);
      if (!t || !exploitatie) return null;
      return {
        id: nieuwId(),
        exploitatie,
        onderwerp: LEARNING_ONDERWERPEN.includes(r.onderwerp as LearningOnderwerp) ? (r.onderwerp as LearningOnderwerp) : "overig",
        tekst: t,
        onderbouwing: tekst(r.onderbouwing, MAX_ONDERBOUWING),
        status: "voorgesteld",
        bron: meta.analyseId,
        gemaakt: meta.gemaakt,
      };
    })
    .filter((l): l is Learning => l !== null)
    .slice(0, MAX_PER_ANALYSE);
}

/**
 * Voegt de voorstellen van een nieuwe analyse toe. Voorstellen van eerdere
 * analyses waar niemand over besliste, en afgewezen learnings, verdwijnen na
 * 30 dagen; goedgekeurde blijven.
 */
export function voegVoorstellenToe(bestaand: Learning[], nieuw: Learning[], nu: Date): Learning[] {
  const blijft = bestaand.filter(
    (l) => l.status === "goedgekeurd" || nu.getTime() - (Date.parse(l.besluitOp ?? l.gemaakt) || 0) < BEWAARD_MS
  );
  // Hetzelfde voorstel twee keer (zelfde exploitatie en tekst) is één keer genoeg.
  const sleutel = (l: Learning) => `${l.exploitatie}|${l.tekst.toLowerCase()}`;
  const al = new Set(blijft.map(sleutel));
  return [...blijft, ...nieuw.filter((l) => !al.has(sleutel(l)))];
}

export type LearningBesluit = "goedkeuren" | "afwijzen" | "verwijderen";

/**
 * Een besluit over één learning. Goedkeuren kan met een aangepaste tekst;
 * verwijderen haalt een goedgekeurde weg. `null` als het niet kan.
 */
export function beslis(
  learnings: Learning[],
  id: string,
  besluit: LearningBesluit,
  door: string,
  nu: Date,
  nieuweTekst?: string
): Learning[] | { fout: string } {
  const l = learnings.find((x) => x.id === id);
  if (!l) return { fout: "Deze learning bestaat niet (meer)." };
  if (besluit === "verwijderen") return learnings.filter((x) => x.id !== id);
  if (l.status !== "voorgesteld") return { fout: "Over deze learning is al beslist." };
  if (besluit === "goedkeuren" && learnings.filter((x) => x.status === "goedgekeurd").length >= MAX_GOEDGEKEURD) {
    return { fout: `Er zijn al ${MAX_GOEDGEKEURD} goedgekeurde learnings. Verwijder er eerst een.` };
  }
  const t = nieuweTekst === undefined ? l.tekst : tekst(nieuweTekst, MAX_TEKST);
  if (!t) return { fout: "Een learning zonder tekst kan niet." };
  return learnings.map((x) =>
    x.id === id
      ? { ...x, tekst: t, status: besluit === "goedkeuren" ? "goedgekeurd" : "afgewezen", besluitDoor: door, besluitOp: nu.toISOString() }
      : x
  );
}

/** Per exploitatie, op volgorde. */
export function perExploitatie(learnings: Learning[]): [string, Learning[]][] {
  const per = new Map<string, Learning[]>();
  for (const l of [...learnings].sort((a, b) => a.exploitatie.localeCompare(b.exploitatie, "nl"))) {
    per.set(l.exploitatie, [...(per.get(l.exploitatie) ?? []), l]);
  }
  return [...per.entries()];
}

/** De goedgekeurde learnings voor het model; leeg als er geen zijn. */
export function learningsTekst(learnings: Learning[]): string {
  const goed = learnings.filter((l) => l.status === "goedgekeurd");
  if (!goed.length) return "";
  return [
    "LEARNINGS VAN HET PAID TEAM (goedgekeurd; gebruik ze, herhaal ze niet als nieuwe learning, en zeg het als de cijfers er nu tegenin gaan):",
    ...perExploitatie(goed).flatMap(([exploitatie, lijst]) => [
      `${exploitatie}:`,
      ...lijst.map((l) => `- ${LEARNING_LABEL[l.onderwerp]}: ${l.tekst}`),
    ]),
  ].join("\n");
}
