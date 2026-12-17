import { NextRequest, NextResponse } from "next/server";

import { asanaConfig } from "@/lib/asana/client";
import { readContactdrukInstellingen } from "@/lib/contactdruk/instellingen-store";
import { maileonVraag } from "@/lib/maileon/concept";
import { maileonConfig } from "@/lib/maileon/rapport";
import { MAIL_BUILDER_MAP } from "@/lib/maileon/template-naam";
import { maileonTemplatesApi } from "@/lib/maileon/templates";
import { alleenAdmins } from "@/lib/marnix/toegang";
import { STANDAARD_EXPLOITATIES, exploitatiesUitAsana, footerNaam, optInsUitMaileon, type OptIn } from "@/lib/mail-briefer/opties";
import { RESERVE_TEMPLATES, templateKeuzes, type TemplateKeuze } from "@/lib/mail-briefer/templates";

/**
 * De keuzelijsten van de Mail Briefer (`/marnix/mail-briefer`): exploitaties
 * uit Asana, opt-ins en templates uit Maileon (Saved Templates, map
 * "Templates - Mail Builder") en de doelgroepen uit Contactdruk. Lukt Asana
 * of Maileon niet, dan een reserve en een melding. Leest alleen.
 */

export const dynamic = "force-dynamic";

/** Tien minuten per serverinstantie: de lijsten veranderen zelden. */
const CACHE_MS = 10 * 60 * 1000;
let exploitatieCache: { lijst: string[]; at: number } | null = null;
let optInCache: { lijst: OptIn[]; at: number } | null = null;
let templateCache: { lijst: TemplateKeuze[]; overig: string[]; at: number } | null = null;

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

async function templates(): Promise<{ lijst: TemplateKeuze[]; overig: string[]; fout?: string }> {
  if (templateCache && Date.now() - templateCache.at < CACHE_MS) return { lijst: templateCache.lijst, overig: templateCache.overig };
  try {
    const { keuzes, overig } = templateKeuzes(await maileonTemplatesApi(maileonVraag(maileonConfig())).lijst("cms2"));
    if (!keuzes.length) {
      return {
        lijst: RESERVE_TEMPLATES,
        overig,
        fout: `In Maileon staat geen template in de map "${MAIL_BUILDER_MAP}" dat de automaat kan vullen. Je kiest uit de soorten van de automaat.`,
      };
    }
    templateCache = { lijst: keuzes, overig, at: Date.now() };
    return { lijst: keuzes, overig };
  } catch (err) {
    console.error("[mail-briefer/opties] templates:", err instanceof Error ? err.message : err);
    return { lijst: RESERVE_TEMPLATES, overig: [], fout: "De templates uit Maileon konden niet worden opgehaald. Je kiest uit de soorten van de automaat." };
  }
}

export async function GET(req: NextRequest) {
  const sessie = await alleenAdmins(req);
  if ("error" in sessie) return sessie.error;

  const [e, o, t, instellingen] = await Promise.all([exploitaties(), optIns(), templates(), readContactdrukInstellingen()]);
  return NextResponse.json(
    {
      exploitaties: e.lijst,
      optIns: o.lijst.map((x) => ({ ...x, footer: footerNaam(x) })),
      templates: t.lijst,
      templatesUitMaileon: !t.fout,
      templatesOverig: t.overig,
      doelgroepen: instellingen.doelgroepen,
      meldingen: [e.fout, o.fout, t.fout].filter(Boolean),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
