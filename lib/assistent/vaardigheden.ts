import { ToolFout, type ChatTool } from "./toegang";

/**
 * Vaardigheden: instructies die een admin in Beheer > Assistent schrijft,
 * zoals "zo maak je een campagne-evaluatie" of "zo verdeel je de mails over
 * de week". Eén soort vaardigheid voor de hele app, met per vaardigheid:
 *
 * - `assistent`: of de assistent hem gebruikt. "mag": net als skills in
 *   Claude ziet het model alleen de naam en wanneer hij geldt, en leest de
 *   instructies met `vaardigheid_lezen` als een vraag erom vraagt. "moet": de
 *   instructies staan altijd in de systeemprompt. "nee": de assistent ziet
 *   hem niet (bijvoorbeeld een vaardigheid die alleen een tool gebruikt).
 * - `koppeling` (optioneel): de databron waar hij bij hoort. Een tool die
 *   met die databron werkt, volgt de vaardigheid; zo volgt het advies op
 *   Contactdruk de vaardigheden die aan het Asana-productiebord hangen.
 *
 * Puur: geen opslag. Zie `vaardigheden-store.ts`.
 */

export type AssistentGebruik = "nee" | "mag" | "moet";

export const ASSISTENT_GEBRUIK: { waarde: AssistentGebruik; label: string; uitleg: string }[] = [
  { waarde: "mag", label: "Mag", uitleg: "De assistent ziet wanneer hij geldt en leest hem als een vraag erbij past." },
  { waarde: "moet", label: "Moet", uitleg: "De assistent volgt hem bij elke vraag. Gebruik dit spaarzaam." },
  { waarde: "nee", label: "Niet", uitleg: "De assistent ziet hem niet; alleen de gekoppelde databron gebruikt hem." },
];

/**
 * De databronnen waar een vaardigheid aan kan hangen, en welke tool hem dan
 * volgt. Een nieuwe koppeling vraagt code: de tool moet de vaardigheden
 * ophalen (zie `vaardighedenMetKoppeling`).
 */
export const KOPPELINGEN = [
  {
    id: "asana-productiebord",
    naam: "Asana-productiebord",
    uitleg: "Het advies op Contactdruk (doelgroep per mail, overlap, verschuivingen) volgt deze vaardigheid.",
    pagina: "/dashboard/contactdruk",
  },
  {
    id: "mail-concept",
    naam: "Mailconcepten uit Asana",
    uitleg:
      "De automaat van het Asana-testbord laat Claude elk nieuw concept in Maileon naast de brief leggen, volgens deze vaardigheid. Wat niet klopt, komt in de reactie in Asana. Zonder vaardigheid slaat de automaat die controle over.",
    pagina: "/marnix/maileon-concept",
  },
  {
    id: "mail-feedback",
    naam: "Feedback op mailconcepten",
    uitleg:
      'De automaat van het Asana-testbord verwerkt feedback uit de subtaak "Feedback geven" volgens deze vaardigheid. Zonder vaardigheid geldt de standaard uit de code.',
    pagina: "/marnix/maileon-concept",
  },
  {
    id: "huisstijl-checker",
    naam: "Huisstijl Checker",
    uitleg:
      "De Huisstijl Checker controleert en corrigeert teksten volgens deze vaardigheid. De Mail tekst generator laat er ook elke mail mee nalopen. Zonder vaardigheid gaat de Huisstijl Checker nog naar de n8n-workflow.",
    pagina: "/dashboard/huisstijl-checker",
  },
  {
    id: "paid-ads-optimalisatie",
    naam: "Paid Ads-optimalisatie",
    uitleg:
      "De Paid Ads-assistent op /yves/paid-ads (de analyse van elke ochtend en de chat) volgt deze vaardigheid bij het beoordelen en optimaliseren. Doelen en benchmarks per exploitatie geeft PSV Tools zelf mee. Zonder vaardigheid geldt de standaard uit de code.",
    pagina: "/yves/paid-ads",
  },
  {
    id: "mail-tekst-generator",
    naam: "Mail tekst generator",
    uitleg:
      "De Mail tekst generator schrijft mails volgens deze vaardigheid; daarna loopt de vaardigheid met koppeling Huisstijl Checker de tekst na. Zonder vaardigheid gaat de vraag nog naar de n8n-workflow.",
    pagina: "/dashboard/copy-generator",
  },
] as const;

export type KoppelingId = (typeof KOPPELINGEN)[number]["id"];

export function isKoppeling(waarde: unknown): waarde is KoppelingId {
  return KOPPELINGEN.some((k) => k.id === waarde);
}

export interface Vaardigheid {
  /** Kleine letters, cijfers en streepjes; ook de naam voor het model. */
  id: string;
  /** Leesbare naam in Beheer. */
  naam: string;
  /** Wanneer de vaardigheid geldt. Bij "mag" ziet de assistent dit bij elke vraag. */
  wanneer: string;
  /** De instructies zelf. */
  instructies: string;
  /** Uit: niemand gebruikt hem, ook de gekoppelde databron niet. */
  aan: boolean;
  /** Of de assistent hem gebruikt. Oudere vaardigheden zonder dit veld: "mag". */
  assistent: AssistentGebruik;
  /** De databron waar hij bij hoort, als die er is. */
  koppeling?: KoppelingId;
  /** Alleen voor wie een van deze pagina's mag zien; leeg is iedereen met de assistent. */
  paginas: string[];
  bijgewerktOp?: string;
  bijgewerktDoor?: string;
}

export const VAARDIGHEID_LIMIETEN = { naam: 80, wanneer: 400, instructies: 50_000, aantal: 50 } as const;

export const VAARDIGHEID_TOOL_NAAM = "vaardigheid_lezen";

const ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** Een id uit een naam: "Copy beoordelen" wordt "copy-beoordelen". */
export function idVan(naam: string): string {
  return naam
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/, "");
}

function tekst(waarde: unknown, veld: string, max: number): string {
  if (typeof waarde !== "string" || !waarde.trim()) throw new Error(`${veld} is verplicht.`);
  const t = waarde.trim();
  if (t.length > max) throw new Error(`${veld} is te lang: ${t.length} tekens, hooguit ${max}.`);
  return t;
}

/**
 * Controleert een vaardigheid uit Beheer. `bestaand` is de huidige lijst;
 * `bewerkId` het id van de vaardigheid die wordt gewijzigd. Geeft de nieuwe
 * vaardigheid of een melding voor de admin.
 */
export function leesVaardigheid(
  invoer: unknown,
  bestaand: Vaardigheid[],
  geldigePaginas: readonly string[],
  bewerkId?: string
): { vaardigheid: Omit<Vaardigheid, "bijgewerktOp" | "bijgewerktDoor"> } | { fout: string } {
  if (!invoer || typeof invoer !== "object") return { fout: "Ongeldige invoer." };
  const o = invoer as Record<string, unknown>;
  try {
    const naam = tekst(o.naam, "Naam", VAARDIGHEID_LIMIETEN.naam);
    const assistent: AssistentGebruik = o.assistent === "nee" || o.assistent === "moet" ? o.assistent : "mag";
    const koppeling = o.koppeling === undefined || o.koppeling === null || o.koppeling === "" ? undefined : o.koppeling;
    if (koppeling !== undefined && !isKoppeling(koppeling)) return { fout: "Kies een bestaande koppeling, of geen." };
    if (assistent === "nee" && !koppeling) {
      return { fout: "Deze vaardigheid wordt dan nergens gebruikt: laat de assistent hem gebruiken of kies een koppeling." };
    }
    // "Wanneer" is wat de assistent ziet bij "mag"; anders een korte omschrijving en niet verplicht.
    const wanneer =
      assistent === "mag"
        ? tekst(o.wanneer, "Wanneer", VAARDIGHEID_LIMIETEN.wanneer)
        : typeof o.wanneer === "string" && o.wanneer.trim()
          ? tekst(o.wanneer, "Wanneer", VAARDIGHEID_LIMIETEN.wanneer)
          : "";
    const instructies = tekst(o.instructies, "Instructies", VAARDIGHEID_LIMIETEN.instructies);
    const id = bewerkId ?? idVan(naam);
    if (!ID.test(id)) return { fout: "Gebruik letters of cijfers in de naam." };
    if (!bewerkId && bestaand.some((v) => v.id === id)) {
      return { fout: `Er is al een vaardigheid "${id}". Kies een andere naam.` };
    }
    if (bewerkId && !bestaand.some((v) => v.id === bewerkId)) return { fout: "Deze vaardigheid bestaat niet meer." };
    if (!bewerkId && bestaand.length >= VAARDIGHEID_LIMIETEN.aantal) {
      return { fout: `Hooguit ${VAARDIGHEID_LIMIETEN.aantal} vaardigheden.` };
    }
    const paginas = Array.isArray(o.paginas)
      ? [...new Set(o.paginas.filter((p): p is string => typeof p === "string" && geldigePaginas.includes(p)))]
      : [];
    return {
      vaardigheid: { id, naam, wanneer, instructies, aan: o.aan !== false, assistent, ...(koppeling && { koppeling }), paginas },
    };
  } catch (error) {
    return { fout: error instanceof Error ? error.message : "Ongeldige invoer." };
  }
}

/** Een opgeslagen vaardigheid, ook van voor `assistent` en `koppeling`. */
export function normaliseer(v: Vaardigheid): Vaardigheid {
  const assistent: AssistentGebruik = v.assistent === "nee" || v.assistent === "moet" ? v.assistent : "mag";
  const { koppeling, ...rest } = v;
  return { ...rest, assistent, ...(isKoppeling(koppeling) && { koppeling }), paginas: Array.isArray(v.paginas) ? v.paginas : [] };
}

/** De vaardigheden die de assistent voor deze collega gebruikt: aan, niet "nee", en voor een pagina die hij mag zien. */
export function vaardighedenVoor(alle: Vaardigheid[], pages: readonly string[]): Vaardigheid[] {
  return alle
    .map(normaliseer)
    .filter((v) => v.aan && v.assistent !== "nee" && (v.paginas.length === 0 || v.paginas.some((p) => pages.includes(p))));
}

/** De vaardigheden die een tool met deze databron volgt: aan en gekoppeld, los van de assistent. */
export function vaardighedenMetKoppeling(alle: Vaardigheid[], koppeling: KoppelingId): Vaardigheid[] {
  return alle.map(normaliseer).filter((v) => v.aan && v.koppeling === koppeling);
}

/**
 * De instructies van de vaardigheden die een tool volgt, als één tekst: één
 * vaardigheid zoals hij is, meer na elkaar met hun naam als kop. `null` als er
 * geen zijn; de tool kiest dan zelf (een standaard, of de stap overslaan).
 */
export function instructiesVan(vaardigheden: Pick<Vaardigheid, "naam" | "instructies">[]): string | null {
  if (vaardigheden.length === 0) return null;
  if (vaardigheden.length === 1) return vaardigheden[0].instructies;
  return vaardigheden.map((v) => `## ${v.naam}\n${v.instructies}`).join("\n\n");
}

/** Het stuk systeemprompt met de vaardigheden; `null` als er geen zijn. */
export function vaardighedenContext(vaardigheden: Vaardigheid[]): string | null {
  const moet = vaardigheden.filter((v) => v.assistent === "moet");
  const mag = vaardigheden.filter((v) => v.assistent !== "moet" && v.assistent !== "nee");
  if (moet.length === 0 && mag.length === 0) return null;
  const delen: string[] = [];
  if (moet.length > 0) {
    delen.push(
      [
        "Vaste vaardigheden: instructies van het team die je bij elke vraag volgt. Ze gaan voor op je algemene werkwijze, maar niet op de regels over data en bronnen.",
        ...moet.map((v) => `\n## ${v.naam}${v.wanneer ? `\nGeldt: ${v.wanneer}` : ""}\n${v.instructies}`),
      ].join("\n")
    );
  }
  if (mag.length > 0) {
    delen.push(
      [
        `Vaardigheden: instructies van het team voor bepaalde soorten vragen. Past een vraag bij een vaardigheid, lees die dan eerst met ${VAARDIGHEID_TOOL_NAAM} en volg de instructies, ook als je denkt het al te weten. Ze gaan voor op je algemene werkwijze, maar niet op de regels over data en bronnen. Lees alleen wat bij de vraag past.`,
        ...mag.map((v) => `- ${v.id}: ${v.wanneer}`),
      ].join("\n")
    );
  }
  return delen.join("\n\n");
}

/** De tool waarmee het model een vaardigheid leest; alleen voor "mag", want "moet" staat al in de prompt. */
export function vaardigheidTool(alle: Vaardigheid[]): ChatTool | null {
  const vaardigheden = alle.filter((v) => v.assistent !== "moet" && v.assistent !== "nee");
  if (vaardigheden.length === 0) return null;
  const ids = vaardigheden.map((v) => v.id);
  return {
    name: VAARDIGHEID_TOOL_NAAM,
    label: "Vaardigheid lezen",
    page: "/dashboard/assistent",
    geenBron: true,
    soort: "vaardigheid",
    stapTitel: (invoer) => vaardigheden.find((v) => v.id === invoer.naam)?.naam ?? String(invoer.naam ?? ""),
    vatSamen: () => "Gelezen",
    description: "Leest de instructies van een vaardigheid uit de lijst in de systeemprompt. Doe dit voordat je aan zo'n vraag begint.",
    inputSchema: {
      type: "object",
      properties: { naam: { type: "string", enum: ids, description: "Het id van de vaardigheid." } },
      required: ["naam"],
      additionalProperties: false,
    },
    lees(invoer) {
      const naam = (invoer as { naam?: unknown } | null)?.naam;
      if (typeof naam !== "string" || !ids.includes(naam)) return { fout: `Kies een van: ${ids.join(", ")}.` };
      return { invoer: { naam } };
    },
    async run(invoer) {
      const v = vaardigheden.find((x) => x.id === invoer.naam);
      if (!v) throw new ToolFout("Deze vaardigheid bestaat niet.");
      return `Vaardigheid "${v.naam}". Volg deze instructies van het team:\n\n${v.instructies}`;
    },
  };
}
