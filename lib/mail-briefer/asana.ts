import { ASANA_API, AsanaFout, TESTPROJECT, asanaApi } from "@/lib/asana/client";

import { amsterdamNaarUtc, briefNotes, taakNaam, type Briefing } from "./brief";

/**
 * Stap 4 van de Mail Briefer: de briefing als taak in Asana, met de content
 * brief in de beschrijving, de header als bijlage `header.jpg` en bij
 * Pre-match de blokbeelden als `blok-1.jpg`, `blok-2.jpg`, … (die namen kent
 * de automaat, `lib/asana/beelden.ts`). De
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

export interface BeeldBestand {
  data: Uint8Array;
  soort: "jpg" | "png" | "webp";
}

export interface GemaakteTaak {
  gid: string;
  naam: string;
  url: string;
  /** Lukte het om de header als bijlage te zetten? Zonder header: `null`. */
  header: boolean | null;
  /** De blokken (1, 2, …) waarvan het beeld niet als bijlage lukte. */
  blokkenMislukt: number[];
}

const CONTENT_TYPE: Record<BeeldBestand["soort"], string> = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" };

function melding(tekst: string): string {
  try {
    const json = JSON.parse(tekst) as { errors?: { message?: string }[] };
    return json.errors?.map((e) => e.message).filter(Boolean).join("; ") ?? "";
  } catch {
    return "";
  }
}

/**
 * Maakt de taak in het testproject. Volgorde: taak maken, beelden erbij, dan
 * pas naar "Nieuwe aanvraag", zodat de automaat de taak niet zonder beelden
 * oppakt.
 */
export async function maakBriefTaak(args: {
  token: string;
  briefing: Briefing;
  door?: string;
  header: BeeldBestand | null;
  /** Pre-match: het beeld per blok (plek 0 is blok 1); `null` = geen eigen beeld. */
  blokBeelden?: (BeeldBestand | null)[];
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

  const bijlage = async (beeld: BeeldBestand, naam: string): Promise<boolean> => {
    try {
      const form = new FormData();
      form.set("parent", taak.gid!);
      form.set("file", new Blob([new Uint8Array(beeld.data)], { type: CONTENT_TYPE[beeld.soort] }), `${naam}.${beeld.soort}`);
      const upload = await doeFetch(`${ASANA_API}/attachments`, { method: "POST", headers: auth, body: form, cache: "no-store" });
      if (!upload.ok) throw new Error(`${upload.status} ${melding(await upload.text())}`);
      return true;
    } catch (err) {
      console.error(`[mail-briefer] ${naam} bij taak ${taak.gid} mislukt:`, err instanceof Error ? err.message : err);
      return false;
    }
  };

  const header = args.header ? await bijlage(args.header, "header") : null;
  const blokkenMislukt: number[] = [];
  for (const [i, beeld] of (args.blokBeelden ?? []).entries()) {
    if (beeld && !(await bijlage(beeld, `blok-${i + 1}`))) blokkenMislukt.push(i + 1);
  }

  await api.naarSectie(sectie.gid, taak.gid);
  return { gid: taak.gid, naam, url: taak.permalink_url ?? `https://app.asana.com/0/${BRIEFER_PROJECT}/${taak.gid}`, header, blokkenMislukt };
}
