import { NextRequest, NextResponse } from "next/server";

import { asanaConfig } from "@/lib/asana/client";
import { readContactdrukInstellingen } from "@/lib/contactdruk/instellingen-store";
import { maileonVraag } from "@/lib/maileon/concept";
import { maileonConfig } from "@/lib/maileon/rapport";
import { alleenAdmins } from "@/lib/marnix/toegang";
import { STANDAARD_EXPLOITATIES, exploitatiesUitAsana, footerNaam, optInsUitMaileon, type OptIn } from "@/lib/mail-briefer/opties";

/**
 * De keuzelijsten voor stap 1 van de Mail Briefer (`/marnix/mail-briefer`):
 * exploitaties uit Asana, opt-ins uit Maileon en de doelgroepen uit
 * Contactdruk. Lukt Asana of Maileon niet, dan een reserve en een melding.
 * Leest alleen.
 */

export const dynamic = "force-dynamic";

/** Tien minuten per serverinstantie: de lijsten veranderen zelden. */
const CACHE_MS = 10 * 60 * 1000;
let exploitatieCache: { lijst: string[]; at: number } | null = null;
let optInCache: { lijst: OptIn[]; at: number } | null = null;

async function exploitaties(): Promise<{ lijst: string[]; fout?: string }> {
  if (exploitatieCache && Date.now() - exploitatieCache.at < CACHE_MS) return { lijst: exploitatieCache.lijst };
  try {
    const lijst = await exploitatiesUitAsana(asanaConfig().token);
    exploitatieCache = { lijst, at: Date.now() };
    return { lijst };
  } catch (err) {
    console.error("[mail-briefer/opties] exploitaties:", err instanceof Error ? err.message : err);
    return { lijst: STANDAARD_EXPLOITATIES, fout: "De exploitaties komen niet uit Asana; dit is de lijst van 15 december 2026." };
  }
}

async function optIns(): Promise<{ lijst: OptIn[]; fout?: string }> {
  if (optInCache && Date.now() - optInCache.at < CACHE_MS) return { lijst: optInCache.lijst };
  try {
    const vraag = maileonVraag(maileonConfig());
    const lijst = await optInsUitMaileon((pad) => vraag("GET", pad));
    if (!lijst.length) throw new Error("Maileon gaf geen preferences.");
    optInCache = { lijst, at: Date.now() };
    return { lijst };
  } catch (err) {
    console.error("[mail-briefer/opties] opt-ins:", err instanceof Error ? err.message : err);
    return { lijst: [], fout: "De opt-ins uit Maileon konden niet worden opgehaald. Typ de opt-in zelf." };
  }
}

export async function GET(req: NextRequest) {
  const sessie = await alleenAdmins(req);
  if ("error" in sessie) return sessie.error;

  const [e, o, instellingen] = await Promise.all([exploitaties(), optIns(), readContactdrukInstellingen()]);
  return NextResponse.json(
    {
      exploitaties: e.lijst,
      optIns: o.lijst.map((x) => ({ ...x, footer: footerNaam(x) })),
      doelgroepen: instellingen.doelgroepen,
      meldingen: [e.fout, o.fout].filter(Boolean),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
