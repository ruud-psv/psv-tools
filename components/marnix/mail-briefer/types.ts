import type { Punt } from "@/lib/asana/brief";
import type { Doelgroep } from "@/lib/contactdruk/instellingen";
import type { DrukCheck } from "@/lib/mail-briefer/contactdruk";
import type { OptIn } from "@/lib/mail-briefer/opties";
import type { TemplateKeuze } from "@/lib/mail-briefer/templates";
import type { Voorstel } from "@/lib/mail-briefer/voorstel";
import type { Template } from "@/lib/mail-builder/html";

/** Wat `/api/marnix/mail-briefer/opties` geeft. */
export interface Opties {
  exploitaties: string[];
  optIns: (OptIn & { footer: string })[];
  /** De templates uit Maileon (of de reserve, als `templatesUitMaileon` false is). */
  templates: TemplateKeuze[];
  templatesUitMaileon: boolean;
  /** In de map in Maileon, maar niet te vullen door de automaat. */
  templatesOverig: string[];
  doelgroepen: Doelgroep[];
  meldingen: string[];
}

export type { Voorstel };

/** Wat `/api/marnix/mail-briefer/voorbeeld` geeft. */
export interface Voorbeeld {
  template: Template | null;
  templateLabel: string;
  voorbeeld: string;
  onderwerp: string;
  previewTekst: string;
  punten: Punt[];
  /** Pre-match: de blokken met het beeld in het voorbeeld. */
  blokken: { titel: string; src: string }[];
}

export interface DrukAntwoord {
  check: DrukCheck;
  gemaaktOp: string;
}

/** Een veld van de briefing dat je in het voorbeeld kunt aanklikken. */
export type VeldId = "header" | "onderwerp" | "tekst" | "afsluiting" | `knop-${number}` | `blok-${number}`;

export function veldElementId(veld: VeldId): string {
  return `mb-veld-${veld}`;
}

export const SELECT_KLASSEN =
  "flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50";

export async function leesJson<T>(res: Response): Promise<T & { error?: string }> {
  return (await res.json().catch(() => ({ error: `Onverwacht antwoord (${res.status}).` }))) as T & { error?: string };
}
