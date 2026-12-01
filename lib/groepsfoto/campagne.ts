/**
 * Groepsfoto-campagne — de publieke versie van de Groepsfoto Creator op een
 * Playable-pagina (zie `docs/groepsfoto-campagne.md`).
 *
 * PSV Tools is alleen het beheer: hier stel je een campagne in, en bij
 * publiceren rekent PSV Tools alles uit wat het script op Bunny nodig heeft en
 * zet dat met de basisfoto in een privé opslag op Bunny. Het script hoeft zo
 * geen promptlogica of modelschema's te kennen, en praat tijdens de campagne
 * nooit met PSV Tools.
 *
 * Dit bestand is zonder opslag of netwerk, zodat het te testen is.
 */

import { bouwInput, type ModelProfiel } from "@/lib/replicate/schema";
import {
  bouwPrompt,
  KLEDING,
  POSITIES,
  type Basisfoto,
  type Kleding,
  type Positie,
} from "./index";

export type { Kleding, Positie };

/* ------------------------------------------------------------------ */
/* De campagne zoals PSV Tools hem bewaart                             */
/* ------------------------------------------------------------------ */

export interface CampagneLimieten {
  /**
   * Vervallen: fans achter dezelfde provider of wifi delen een IP-adres en
   * blokkeerden elkaar. Oude campagnes kunnen hem nog hebben; niemand leest hem.
   */
  perIpPerUur?: number;
  /** Generaties per dag voor de hele campagne. */
  perDag: number;
  /** Generaties per Mijn PSV-account; alleen bruikbaar met tokencontrole. */
  perAccount: number;
}

export interface Publicatie {
  op: string;
  door: string;
  /** Het pad van de config op Bunny, ter controle. */
  configPad: string;
  /** Alle beelden die bij deze publicatie op Bunny zijn gezet, om ze later weg te kunnen halen. */
  paden: string[];
}

/** Een foto waaruit de fan kan kiezen. */
export interface CampagneFoto {
  /** Id van de basisfoto in de bibliotheek. */
  id: string;
  /** Eigen prompt. Leeg: de standaardprompt uit `bouwPrompt()`, die de hints van de foto volgt. */
  prompt?: string;
}

export const MAX_FOTOS = 3;
export const MAX_PROMPT = 4000;

export interface Campagne {
  /** Vaste sleutel, ook in de adressen op Bunny: `kerst-2026`. */
  slug: string;
  naam: string;
  /** Eén tot drie foto's, in de volgorde waarin de fan ze ziet. */
  fotos: CampagneFoto[];
  /** `owner/name` of `owner/name:versie`. */
  model: string;
  /** Voor de standaardprompt: welke speler en welke kleding. */
  positie: Positie;
  kleding: Kleding;
  limieten: CampagneLimieten;
  /** Pagina's die het script mogen aanroepen. */
  origins: string[];
  /** Uit: het script weigert nieuwe generaties met een nette melding. */
  actief: boolean;
  aangemaaktDoor: string;
  aangemaaktOp: string;
  gewijzigdDoor: string;
  gewijzigdOp: string;
  gepubliceerd?: Publicatie;
}

/** Wat je in het formulier instelt; de rest vult PSV Tools zelf. */
export type CampagneInvoer = Pick<
  Campagne,
  "slug" | "naam" | "fotos" | "model" | "positie" | "kleding" | "limieten" | "origins"
>;

export const STANDAARD_ORIGINS = ["https://club.psv.nl", "https://appv2.leadfamly.com"];

export const STANDAARD_LIMIETEN: CampagneLimieten = {
  perDag: 1500,
  perAccount: 3,
};

/** Grenzen per limiet: een typfout mag niet de hele begroting openzetten. */
export type LimietSleutel = "perDag" | "perAccount";

export const LIMIET_GRENZEN: Record<LimietSleutel, { min: number; max: number; label: string }> = {
  perDag: { min: 1, max: 50_000, label: "Per dag (hele campagne)" },
  perAccount: { min: 1, max: 50, label: "Per Mijn PSV-account" },
};

export const AI_LABEL = "Gemaakt met AI";

/** Een slug zoals hij in een pad op Bunny past. */
export function isGeldigeSlug(slug: unknown): slug is string {
  return typeof slug === "string" && /^[a-z0-9](?:[a-z0-9-]{1,38})[a-z0-9]$/.test(slug);
}

/** Maakt een slug van een naam: "Kerst 2026!" → `kerst-2026`. */
export function slugVan(naam: string): string {
  return naam
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/, "");
}

function isOrigin(waarde: string): boolean {
  try {
    const url = new URL(waarde);
    return url.protocol === "https:" && url.origin === waarde;
  } catch {
    return false;
  }
}

function geheel(waarde: unknown): number | null {
  const getal = typeof waarde === "string" ? Number(waarde) : waarde;
  return typeof getal === "number" && Number.isInteger(getal) ? getal : null;
}

/**
 * Controleert de invoer uit het formulier en geeft hem schoon terug, of een
 * melding die in de UI kan. Alleen keuzes uit de vaste lijsten komen erdoor.
 */
export function valideerCampagne(ruw: unknown): { campagne: CampagneInvoer } | { fout: string } {
  const r = (ruw ?? {}) as Record<string, unknown>;

  if (!isGeldigeSlug(r.slug)) {
    return { fout: "De sleutel mag alleen kleine letters, cijfers en streepjes bevatten (3 tot 40 tekens)." };
  }
  const naam = typeof r.naam === "string" ? r.naam.replace(/\s+/g, " ").trim().slice(0, 80) : "";
  if (!naam) return { fout: "Geef de campagne een naam." };

  const ruweFotos = Array.isArray(r.fotos) ? (r.fotos as unknown[]) : [];
  const fotos: CampagneFoto[] = [];
  for (const ruweFoto of ruweFotos) {
    const f = (ruweFoto ?? {}) as Record<string, unknown>;
    if (typeof f.id !== "string" || !f.id || fotos.some((x) => x.id === f.id)) continue;
    const prompt = typeof f.prompt === "string" ? f.prompt.trim() : "";
    if (prompt.length > MAX_PROMPT) return { fout: `Een prompt mag hooguit ${MAX_PROMPT} tekens zijn.` };
    fotos.push(prompt ? { id: f.id, prompt } : { id: f.id });
  }
  if (fotos.length === 0) return { fout: "Kies minstens één foto." };
  if (fotos.length > MAX_FOTOS) return { fout: `Kies hooguit ${MAX_FOTOS} foto's.` };

  if (typeof r.model !== "string" || !r.model.trim()) return { fout: "Kies een model." };

  const positie = POSITIES.find((p) => p.waarde === r.positie)?.waarde;
  if (!positie) return { fout: "Kies welke speler vervangen wordt." };
  const kleding = KLEDING.find((k) => k.waarde === r.kleding)?.waarde;
  if (!kleding) return { fout: "Kies de kleding." };

  const ruweLimieten = (r.limieten ?? {}) as Record<string, unknown>;
  const limieten = { ...STANDAARD_LIMIETEN };
  for (const sleutel of Object.keys(LIMIET_GRENZEN) as LimietSleutel[]) {
    const { min, max, label } = LIMIET_GRENZEN[sleutel];
    const waarde = geheel(ruweLimieten[sleutel]);
    if (waarde === null || waarde < min || waarde > max) {
      return { fout: `${label}: kies een heel getal van ${min} tot ${max}.` };
    }
    limieten[sleutel] = waarde;
  }

  const origins = Array.isArray(r.origins)
    ? [...new Set(r.origins.filter((o): o is string => typeof o === "string").map((o) => o.trim().replace(/\/+$/, "")))]
        .filter(Boolean)
    : [];
  if (origins.length === 0) return { fout: "Vul minstens één pagina-adres in." };
  const fouteOrigin = origins.find((o) => !isOrigin(o));
  if (fouteOrigin) {
    return { fout: `"${fouteOrigin}" is geen geldig adres. Gebruik de vorm https://club.psv.nl, zonder pad.` };
  }

  return {
    campagne: {
      slug: r.slug,
      naam,
      fotos,
      model: r.model.trim(),
      positie,
      kleding,
      limieten,
      origins: origins.slice(0, 10),
    },
  };
}

/**
 * Zet een bewaarde campagne om naar de huidige vorm. Campagnes van vóór de
 * keuze uit meerdere foto's hadden één `basisfotoId` en lijsten met posities
 * en kleding; de eerste daarvan was wat de fan kreeg.
 */
export function normaliseerCampagne(invoer: Campagne): Campagne {
  const ruw = invoer as unknown as {
    basisfotoId?: string;
    posities?: Positie[];
    kleding?: Kleding | Kleding[];
    gepubliceerd?: Publicatie & { basisfotoPad?: string };
  };
  const c = { ...invoer } as Campagne & Record<string, unknown>;
  if (!Array.isArray(c.fotos)) c.fotos = ruw.basisfotoId ? [{ id: ruw.basisfotoId }] : [];
  if (!c.positie) c.positie = ruw.posities?.[0] ?? "automatisch";
  if (Array.isArray(ruw.kleding)) c.kleding = ruw.kleding[0] ?? "passend";
  if (!c.kleding) c.kleding = "passend";
  if (ruw.gepubliceerd && !Array.isArray(ruw.gepubliceerd.paden)) {
    c.gepubliceerd = {
      op: ruw.gepubliceerd.op,
      door: ruw.gepubliceerd.door,
      configPad: ruw.gepubliceerd.configPad,
      paden: ruw.gepubliceerd.basisfotoPad ? [ruw.gepubliceerd.basisfotoPad] : [],
    };
  }
  delete c.basisfotoId;
  delete c.posities;
  if (c.limieten) {
    const { perIpPerUur: _vervallen, ...limieten } = c.limieten;
    c.limieten = limieten;
  }
  return c;
}

/** De prompt die een foto krijgt zonder eigen prompt. */
export function standaardPrompt(
  instellingen: Pick<Campagne, "positie" | "kleding">,
  basisfoto: Pick<Basisfoto, "plaatsingshint" | "kleding">
): string {
  return bouwPrompt({
    positie: instellingen.positie,
    kleding: instellingen.kleding,
    plaatsingshint: basisfoto.plaatsingshint,
    groepskleding: basisfoto.kleding,
  });
}

/** Heeft de campagne wijzigingen die nog niet op Bunny staan? */
export function heeftOngepubliceerdeWijzigingen(campagne: Campagne): boolean {
  return !campagne.gepubliceerd || campagne.gewijzigdOp > campagne.gepubliceerd.op;
}

/* ------------------------------------------------------------------ */
/* De config voor het script op Bunny                                  */
/* ------------------------------------------------------------------ */

/** Paden in de privé opslag op Bunny. */
export const bunnyPaden = {
  map: (slug: string) => `campagnes/${slug}/`,
  config: (slug: string) => `campagnes/${slug}/config.json`,
  foto: (slug: string, id: string, extensie: string) => `campagnes/${slug}/fotos/${id}.${extensie}`,
  voorbeeld: (slug: string, id: string) => `campagnes/${slug}/fotos/${id}-voorbeeld.jpg`,
};

/**
 * Wat het script op Bunny leest. Bewust zonder e-mailadressen en zonder iets
 * wat het script niet nodig heeft.
 */
export interface CampagneConfig {
  schema: 2;
  campagne: string;
  actief: boolean;
  gepubliceerdOp: string;
  replicate: {
    /** Pad onder `https://api.replicate.com/v1`. */
    pad: string;
    /** Bij een gepind model: de version hash, die mee moet in de body. */
    versie?: string;
    promptVeld: string;
    referentieVeld: string;
    referentieIsLijst: boolean;
  };
  /** De foto's waaruit de fan kiest, in deze volgorde. */
  fotos: ConfigFoto[];
  limieten: CampagneLimieten;
  origins: string[];
  label: string;
}

export interface ConfigFoto {
  id: string;
  /** Alt-tekst in de widget. */
  label: string;
  /** In deze volgorde naar het model: eerst deze foto, dan de selfie. */
  pad: string;
  contentType: string;
  breedte: number;
  hoogte: number;
  /** Klein JPEG-voorbeeld voor de keuze in de widget. */
  voorbeeld: string;
  prompt: string;
  /** Velden die bij elke generatie met deze foto gelijk zijn (verhouding, formaat, aantal). */
  vasteInvoer: Record<string, unknown>;
}

export interface ConfigFotoArgs {
  basisfoto: Basisfoto;
  pad: string;
  contentType: string;
  voorbeeld: string;
  prompt: string;
}

export interface ConfigArgs {
  campagne: Campagne;
  fotos: ConfigFotoArgs[];
  profiel: ModelProfiel;
  nu: string;
}

/**
 * Bouwt de config met dezelfde onderdelen als `POST /api/groepsfoto`: de
 * velden uit `bouwInput()`, met de verhouding van de foto zelf. Bewust niet
 * `match_input_image`: met twee beelden nam het model soms de verhouding van de
 * staande selfie over in plaats van die van de foto. De
 * prompt per foto is de eigen prompt, of anders de standaardprompt. Zo maakt de
 * campagne dezelfde foto als de interne tool, zonder vrij tekstveld voor fans.
 */
export function bouwConfig({ campagne, fotos, profiel, nu }: ConfigArgs): CampagneConfig {
  if (!profiel.referentieVeld || !profiel.referentieIsLijst) {
    throw new Error("Dit model neemt geen twee beelden mee; kies een ander model.");
  }
  if (fotos.length === 0) throw new Error("De campagne heeft geen foto's.");

  const promptVeld = profiel.promptVeld ?? "prompt";
  const referentieVeld = profiel.referentieVeld;

  return {
    schema: 2,
    campagne: campagne.slug,
    actief: campagne.actief,
    gepubliceerdOp: nu,
    replicate: {
      pad: profiel.versie ? "/predictions" : `/models/${profiel.id}/predictions`,
      versie: profiel.versie,
      promptVeld,
      referentieVeld,
      referentieIsLijst: true,
    },
    fotos: fotos.map((f) => {
      const vasteInvoer = bouwInput(profiel, {
        prompt: "",
        referenties: ["basisfoto", "selfie"],
        verhouding: `${f.basisfoto.breedte}:${f.basisfoto.hoogte}`,
      });
      delete vasteInvoer[promptVeld];
      delete vasteInvoer[referentieVeld];
      return {
        id: f.basisfoto.id,
        label: f.basisfoto.label,
        pad: f.pad,
        contentType: f.contentType,
        breedte: f.basisfoto.breedte,
        hoogte: f.basisfoto.hoogte,
        voorbeeld: f.voorbeeld,
        prompt: f.prompt,
        vasteInvoer,
      };
    }),
    limieten: { ...campagne.limieten },
    origins: [...campagne.origins],
    label: AI_LABEL,
  };
}
