import { ASANA_API, AsanaFout, TESTPROJECT, asanaApi } from "@/lib/asana/client";

import { amsterdamNaarUtc, briefNotes, taakNaam, type Briefing } from "./brief";

/**
 * Stap 4 van de Mail Briefer: de briefing als taak in Asana, met de content
 * brief in de beschrijving en de header als bijlage `header.jpg`. De
 * automaat (`lib/asana/automaat.ts`) pakt de taak daarna op zoals elke
 * andere aanvraag: concept in Maileon, reactie met de voorbeeldlink.
 *
 * **Alleen het testproject**, net als de automaat: daar zet een nieuwe taak
 * niets in gang. Het productiebord komt pas als de automaat daar live gaat
 * (zie `docs/mail-briefer.md`); dan horen ook de velden, het taaksjabloon en
 * de regels van het productiebord erbij.
 */

export const BRIEFER_PROJECT = TESTPROJECT;
const NIEUWE_AANVRAAG = "nieuwe aanvraag";

export interface HeaderBestand {
  data: Uint8Array;
  soort: "jpg" | "png" | "webp";
}

export interface GemaakteTaak {
  gid: string;
  naam: string;
  url: string;
  /** Lukte het om de header als bijlage te zetten? Zonder header: `null`. */
  header: boolean | null;
}

const CONTENT_TYPE: Record<HeaderBestand["soort"], string> = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" };

function melding(tekst: string): string {
  try {
    const json = JSON.parse(tekst) as { errors?: { message?: string }[] };
    return json.errors?.map((e) => e.message).filter(Boolean).join("; ") ?? "";
  } catch {
    return "";
  }
}

/**
 * Maakt de taak in het testproject. Volgorde: taak maken, header erbij, dan
 * pas naar "Nieuwe aanvraag", zodat de automaat de taak niet zonder header
 * oppakt.
 */
export async function maakBriefTaak(args: {
  token: string;
  briefing: Briefing;
  door?: string;
  header: HeaderBestand | null;
  doeFetch?: typeof fetch;
}): Promise<GemaakteTaak> {
  const doeFetch = args.doeFetch ?? fetch;
  const api = asanaApi({ token: args.token }, doeFetch);
  const auth = { Authorization: `Bearer ${args.token}`, Accept: "application/json" };

  // Eerst de sectie: bestaat die niet, dan maken we ook geen taak.
  const sectie = (await api.secties(BRIEFER_PROJECT)).find((s) => s.naam.trim().toLowerCase() === NIEUWE_AANVRAAG);
  if (!sectie) throw new AsanaFout('Sectie "Nieuwe aanvraag" niet gevonden in het Asana-testproject.', 500);

  const naam = taakNaam(args.briefing, true);
  const dueAt = amsterdamNaarUtc(args.briefing.verzenddatum, args.briefing.verzendtijd);
  const res = await doeFetch(`${ASANA_API}/tasks?opt_fields=permalink_url,name`, {
    method: "POST",
    headers: { ...auth, "Content-Type": "application/json" },
    body: JSON.stringify({
      data: {
        name: naam,
        notes: briefNotes(args.briefing, { door: args.door }),
        projects: [BRIEFER_PROJECT],
        ...(dueAt ? { due_at: dueAt } : { due_on: args.briefing.verzenddatum }),
      },
    }),
    cache: "no-store",
  });
  const tekst = await res.text();
  if (!res.ok) throw new AsanaFout(melding(tekst) || res.statusText, res.status);
  const taak = (JSON.parse(tekst) as { data?: { gid?: string; permalink_url?: string } }).data;
  if (!taak?.gid) throw new AsanaFout("Asana gaf geen ID voor de nieuwe taak.", 502);

  let header: boolean | null = null;
  if (args.header) {
    try {
      const form = new FormData();
      form.set("parent", taak.gid);
      form.set("file", new Blob([new Uint8Array(args.header.data)], { type: CONTENT_TYPE[args.header.soort] }), `header.${args.header.soort}`);
      const upload = await doeFetch(`${ASANA_API}/attachments`, { method: "POST", headers: auth, body: form, cache: "no-store" });
      if (!upload.ok) throw new Error(`${upload.status} ${melding(await upload.text())}`);
      header = true;
    } catch (err) {
      console.error(`[mail-briefer] header bij taak ${taak.gid} mislukt:`, err instanceof Error ? err.message : err);
      header = false;
    }
  }

  await api.naarSectie(sectie.gid, taak.gid);
  return { gid: taak.gid, naam, url: taak.permalink_url ?? `https://app.asana.com/0/${BRIEFER_PROJECT}/${taak.gid}`, header };
}
