import { NextResponse } from "next/server";

import { AsanaConfigError, AsanaFout, asanaConfig } from "@/lib/asana/client";
import { kalenderTaken, maandagVan, plusDagen, productiebordConfig, type KalenderTaak } from "@/lib/asana/kalender";
import { readKnownProducts } from "@/lib/ringside/store";
import { agendaUrl, leesAgenda, voegSamen, type Agenda } from "./agenda";
import { readVaardigheden } from "@/lib/assistent/vaardigheden-store";
import { vaardighedenMetKoppeling } from "@/lib/assistent/vaardigheden";
import { werkwijzeUit } from "./advies";
import { teltMee } from "./instellingen";
import { wedstrijdenUit, type Wedstrijd } from "./wedstrijden";

/**
 * De taken van een week uit het productiebord, zonder wat volgens de
 * instellingen niet meetelt (zoals Paid Social). Gedeeld door de pagina en
 * het advies.
 */
export async function takenVanWeek(
  dag: string,
  nietMeetellen: readonly string[]
): Promise<{ maandag: string; zondag: string; taken: KalenderTaak[] }> {
  const maandag = maandagVan(dag);
  const zondag = plusDagen(maandag, 6);
  const alle = await kalenderTaken({ token: asanaConfig().token, project: productiebordConfig(), van: maandag, tot: zondag });
  return { maandag, zondag, taken: alle.filter((t) => teltMee(t.naam, nietMeetellen)) };
}

/**
 * De productenlijst van Ringside is groot (hij zit in het verkoopbestand);
 * een uur per serverinstantie bewaren is ruim genoeg voor een speelschema.
 */
const PRODUCTEN_MS = 60 * 60 * 1000;
let producten: { lijst: { name: string; eventDate: string }[]; at: number } | null = null;

async function ringsideWedstrijden(van: string, tot: string): Promise<Wedstrijd[]> {
  try {
    if (!producten || Date.now() - producten.at > PRODUCTEN_MS) {
      const lijst = process.env.BLOB_READ_WRITE_TOKEN ? await readKnownProducts() : [];
      if (lijst.length || !producten) producten = { lijst, at: Date.now() };
    }
    return wedstrijdenUit(producten.lijst, van, tot);
  } catch (err) {
    console.error("[contactdruk] wedstrijden uit Ringside lezen mislukt:", err instanceof Error ? err.message : err);
    return [];
  }
}

/** Een agenda wordt een uur per serverinstantie bewaard. */
const AGENDA_MS = 60 * 60 * 1000;
const agendaCache = new Map<string, { ics: string; at: number }>();

async function haalAgenda(url: string): Promise<string> {
  const bewaard = agendaCache.get(url);
  if (bewaard && Date.now() - bewaard.at < AGENDA_MS) return bewaard.ics;
  const res = await fetch(agendaUrl(url), {
    headers: { Accept: "text/calendar, */*", "User-Agent": "PSV-Tools-Contactdruk/1.0" },
    signal: AbortSignal.timeout(8000),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
  const ics = await res.text();
  if (!/BEGIN:VCALENDAR/i.test(ics)) throw new Error("geen agenda (.ics) teruggekregen");
  agendaCache.set(url, { ics, at: Date.now() });
  return ics;
}

/**
 * De wedstrijden van PSV 1, Jong PSV en PSV Vrouwen in de week: uit de
 * agenda's in de instellingen (thuis en uit), aangevuld met Ringside. Gooit
 * nooit: een agenda die faalt wordt overgeslagen en gelogd.
 */
export async function wedstrijdenVanWeek(maandag: string, agendas: Agenda[]): Promise<Wedstrijd[]> {
  const van = maandagVan(maandag);
  const tot = plusDagen(van, 6);
  const [uitAgendas, uitRingside] = await Promise.all([
    Promise.all(
      agendas.map(async (a) => {
        try {
          return leesAgenda(await haalAgenda(a.url), a.team, van, tot);
        } catch (err) {
          console.error(`[contactdruk] agenda ${a.team} niet te lezen (${a.url}):`, err instanceof Error ? err.message : err);
          return [];
        }
      })
    ).then((l) => l.flat()),
    ringsideWedstrijden(van, tot),
  ]);
  return voegSamen(uitAgendas, uitRingside);
}

export function asanaFoutAntwoord(err: unknown, bron: string, headers: Record<string, string>): NextResponse {
  if (err instanceof AsanaConfigError) return NextResponse.json({ error: err.message }, { status: 500, headers });
  if (err instanceof AsanaFout) {
    console.error(`[${bron}] Asana ${err.status}: ${err.message}`);
    return NextResponse.json({ error: `Asana gaf een fout (${err.status}): ${err.message}` }, { status: 502, headers });
  }
  console.error(`[${bron}] Asana niet bereikbaar:`, err instanceof Error ? err.message : err);
  return NextResponse.json({ error: "Asana is niet bereikbaar." }, { status: 502, headers });
}

/** De werkwijze voor het advies: de vaardigheden met koppeling "asana-productiebord", of de standaard. */
export async function werkwijzeVoorAdvies(): Promise<string> {
  return werkwijzeUit(vaardighedenMetKoppeling(await readVaardigheden(), "asana-productiebord"));
}
