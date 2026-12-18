import { NextRequest, NextResponse } from "next/server";

import { fetchMetaAdSetInstellingen, fetchMetaAdSetPlanning, isMetaConfigured, metaAccountPath } from "@/lib/paid-ads/connectors/meta";
import { alleenAdmins } from "@/lib/marnix/toegang";
import { AD_ACCOUNT_ID } from "@/lib/yves/meta-mcp";
import { nieuwId, wijzigPlanning, type PlanningBestand } from "@/lib/yves/opslag";
import { amsterdamTijdstip, tijdKort, tijdstip, zichtbaar } from "@/lib/yves/planning";
import {
  annuleerBudget,
  controleerBedrag,
  controleerPeriode,
  eigenBudget,
  soortNaam,
  opschonenBudgetten,
  overlapt,
  periodeTekst,
  zichtbareBudgetten,
  type TijdelijkBudget,
} from "@/lib/yves/tijdelijk-budget";

/**
 * Tijdelijk budget op `/yves/paid-ads`: het dag- of looptijdbudget van een
 * advertentieset voor een periode op een ander bedrag, daarna vanzelf terug.
 * - POST `{ advertentieset, euro, van: { datum, tijd }, tot: { datum, tijd } }`:
 *   inplannen. Er verandert nu nog niets bij Meta; de cron
 *   `planning/uitvoeren` zet het budget aan het begin en het eind.
 * - DELETE `{ id }`: annuleren. Liep de periode al, dan gaat het budget bij
 *   de volgende ronde terug.
 */

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const ID = /^\d{5,30}$/;

function fout(error: string, status: number) {
  return NextResponse.json({ error }, { status });
}

function stand(bestand: PlanningBestand, nu: Date) {
  return { ...zichtbaar(bestand.items, nu), budgetten: zichtbareBudgetten(bestand.budgetten, nu) };
}

function moment(v: unknown): string | null {
  const m = (v && typeof v === "object" ? v : {}) as { datum?: unknown; tijd?: unknown };
  return typeof m.datum === "string" && typeof m.tijd === "string" ? amsterdamTijdstip(m.datum, m.tijd) : null;
}

export async function POST(req: NextRequest) {
  const sessie = await alleenAdmins(req);
  if ("error" in sessie) return sessie.error;
  if (!isMetaConfigured() || metaAccountPath() !== AD_ACCOUNT_ID) {
    return fout("Paid Ads leest niet hetzelfde Meta-account als de assistent.", 503);
  }

  const body = (await req.json().catch(() => ({}))) as { advertentieset?: unknown; euro?: unknown; van?: unknown; tot?: unknown };
  const id = body.advertentieset;
  if (typeof id !== "string" || !ID.test(id)) return fout("Ongeldige advertentieset.", 400);
  const euro = typeof body.euro === "number" ? body.euro : typeof body.euro === "string" ? Number(body.euro.replace(",", ".")) : NaN;
  if (!Number.isFinite(euro)) return fout("Vul een budget in.", 400);
  const centen = Math.round(euro * 100);
  const van = moment(body.van);
  const tot = moment(body.tot);
  if (!van || !tot) return fout("Kies een bestaand begin en eind.", 400);
  const nu = new Date();
  const periodeFout = controleerPeriode(van, tot, nu);
  if (periodeFout) return fout(periodeFout, 409);

  // Hoe de advertentieset er nu bij staat, bij Meta zelf.
  let inst;
  let namen: { naam: string; campagneId: string; campagne: string };
  try {
    const [instellingen, sets] = await Promise.all([fetchMetaAdSetInstellingen([id]), fetchMetaAdSetPlanning()]);
    inst = instellingen.get(id);
    const set = sets.find((s) => s.id === id);
    namen = { naam: set?.name ?? inst?.name ?? id, campagneId: set?.campaign?.id ?? "", campagne: set?.campaign?.name ?? "" };
  } catch (err) {
    console.error("[yves/paid-ads/planning/budget]", err instanceof Error ? err.message : err);
    return fout("De advertentieset kon niet bij Meta worden gecontroleerd. Probeer het opnieuw.", 502);
  }
  if (!inst) return fout("Deze advertentieset is niet gevonden in het account.", 404);
  if (inst.effective_status !== "ACTIVE") return fout("Deze advertentieset staat niet aan.", 409);
  const huidig = eigenBudget(inst);
  if ("reden" in huidig) return fout(`${huidig.reden} Een tijdelijk budget kan alleen met een budget op de advertentieset.`, 409);
  const bedragFout = controleerBedrag(centen, huidig.centen, huidig.soort);
  if (bedragFout) return fout(bedragFout, 409);
  // Een looptijdbudget terugzetten na het eind van de advertentieset heeft geen zin.
  const eindSet = tijdstip(inst.end_time);
  if (huidig.soort === "looptijd" && eindSet !== null && (tijdstip(tot) ?? 0) > eindSet) {
    return fout(`De periode moet eindigen voor de advertentieset stopt (${tijdKort(eindSet)}).`, 409);
  }

  const nieuw: TijdelijkBudget = {
    id: nieuwId(),
    advertentiesetId: id,
    advertentieset: namen.naam,
    campagneId: namen.campagneId,
    campagne: namen.campagne,
    soort: huidig.soort,
    budget: centen,
    van,
    tot,
    door: sessie.email,
    gemaakt: nu.toISOString(),
    status: "gepland",
  };
  let dubbel: TijdelijkBudget | null = null;
  try {
    const bestand = await wijzigPlanning((b) => {
      dubbel = overlapt(b.budgetten, id, van, tot);
      return dubbel ? null : { ...b, budgetten: opschonenBudgetten([...b.budgetten, nieuw], nu) };
    });
    if (!bestand) {
      const d = dubbel as TijdelijkBudget | null;
      return fout(`Deze advertentieset heeft al een tijdelijk budget in die periode${d ? ` (${periodeTekst(d)})` : ""}.`, 409);
    }
    console.info("[yves/paid-ads/planning/budget]", sessie.email, "ingepland", soortNaam(huidig.soort), id, centen, van, tot);
    return NextResponse.json({ ingepland: nieuw, huidig: huidig.centen, ...stand(bestand, nu) });
  } catch (err) {
    console.error("[yves/paid-ads/planning/budget] bewaren mislukt:", err instanceof Error ? err.message : err);
    return fout(err instanceof Error && err.message.startsWith("De planning") ? err.message : "Het tijdelijke budget kon niet worden bewaard.", 500);
  }
}

export async function DELETE(req: NextRequest) {
  const sessie = await alleenAdmins(req);
  if ("error" in sessie) return sessie.error;
  const body = (await req.json().catch(() => ({}))) as { id?: unknown };
  if (typeof body.id !== "string" || !body.id) return fout("Ongeldige aanvraag.", 400);
  const id = body.id;
  const nu = new Date();
  try {
    const bestand = await wijzigPlanning((b) => {
      const budgetten = annuleerBudget(b.budgetten, id, sessie.email, nu);
      return budgetten ? { ...b, budgetten } : null;
    });
    if (!bestand) return fout("Dit tijdelijke budget is al klaar of geannuleerd.", 409);
    return NextResponse.json(stand(bestand, nu));
  } catch (err) {
    console.error("[yves/paid-ads/planning/budget] annuleren mislukt:", err instanceof Error ? err.message : err);
    return fout("Annuleren lukte niet. Probeer het opnieuw.", 500);
  }
}
