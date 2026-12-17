import { NextRequest, NextResponse } from "next/server";

import {
  fetchMetaAdSetInstellingen,
  fetchMetaAdSetTotaal,
  fetchMetaAdsOpId,
  type MetaAdPlanning,
  type MetaAdSetInstellingen,
} from "@/lib/paid-ads/connectors/meta";
import { magCronDraaien } from "@/lib/yves/cron-toegang";
import { invoerTekst, type LogRegel } from "@/lib/yves/logboek";
import { AD_ACCOUNT_ID } from "@/lib/yves/meta-mcp";
import {
  AANZET_TOOL,
  DOORVOER_TOOL,
  MetaMcpConfigFout,
  aanzetSchema,
  doorvoerSchema,
  voerDoor,
  zetLive,
} from "@/lib/yves/meta-mcp-lijst";
import { leesPlanning, nieuwId, schrijfLogboek, wijzigPlanning, type PlanningBestand } from "@/lib/yves/opslag";
import {
  aanzetArgumenten,
  actieVan,
  afgehandeld,
  magLiveZetten,
  pauzeArgumenten,
  teDoen,
  tijdKort,
  tijdstip,
  type GeplandeUitzet,
} from "@/lib/yves/planning";
import {
  beslisTerugzetten,
  budgetAanDeBeurt,
  budgetArgumenten,
  eigenBudget,
  huidigBudget,
  soortNaam,
  soortVan,
  euroUitCenten,
  naTerugzetten,
  naVerhogen,
  type TijdelijkBudget,
} from "@/lib/yves/tijdelijk-budget";

/**
 * Voert de planning van `/yves/paid-ads` uit (cron in `vercel.json`, elke vijf
 * minuten):
 * - advertenties waarvan het moment voorbij is, gaan op pauze of live;
 * - tijdelijke budgetten: aan het begin het dag- of looptijdbudget op het nieuwe bedrag,
 *   aan het eind terug naar wat het was (niet als iemand het intussen zelf
 *   aanpaste).
 * Wijzigen met `ads_update_entity`, langs de harde grens van de knop. Live
 * zetten met `ads_activate_entity`, alleen voor een advertentie die iemand
 * daarvoor inplande, en alleen als hij vlak ervoor nog uit staat, niet is
 * afgekeurd en zijn advertentieset aan staat; zonder die stand niet. Elke
 * wijziging komt in het logboek, op naam van wie hem inplande.
 *
 * Alleen met `CRON_SECRET`, of als ingelogde admin (om hem met de hand te
 * starten). Is er niets te doen, dan leest hij alleen het planningsbestand.
 */

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Zoveel stappen per keer; de rest volgt over vijf minuten. */
const MAX_PER_RONDE = 25;

type Uitkomst = { gelukt: boolean; melding: string };

async function naarMeta(args: Record<string, unknown>, live = false): Promise<Uitkomst> {
  try {
    return await (live ? zetLive(args) : voerDoor(args));
  } catch (err) {
    if (!(err instanceof MetaMcpConfigFout)) console.error("[yves/paid-ads/planning/uitvoeren]", err instanceof Error ? err.message : err);
    return { gelukt: false, melding: err instanceof MetaMcpConfigFout ? err.message : "Meta was niet bereikbaar." };
  }
}

async function logboek(regel: Omit<LogRegel, "id" | "bron" | "tool">, tool: string = DOORVOER_TOOL): Promise<void> {
  await schrijfLogboek([{ id: nieuwId(), bron: "planning", tool, ...regel }]).catch((err) =>
    console.error("[yves/paid-ads/planning/uitvoeren] logboek schrijven mislukt:", err instanceof Error ? err.message : err)
  );
}

async function bewaar(wijzig: (b: PlanningBestand) => PlanningBestand | null): Promise<void> {
  await wijzigPlanning(wijzig).catch((err) =>
    console.error("[yves/paid-ads/planning/uitvoeren] bewaren mislukt:", err instanceof Error ? err.message : err)
  );
}

/** Staat dit nog zo in de planning? Intussen geannuleerd of al door een andere ronde gedaan: dan niet. */
async function nogSteeds(soort: "items" | "budgetten", id: string, status: string): Promise<boolean> {
  const bestand = await leesPlanning().catch(() => null);
  return Boolean(bestand?.[soort].some((x: { id: string; status: string }) => x.id === id && x.status === status));
}

/* ------------------------------------------------- advertenties uitzetten -- */

async function zetUit(g: GeplandeUitzet, stand: Map<string, MetaAdPlanning> | null, schema: Record<string, unknown> | null) {
  const ad = stand?.get(g.advertentieId);
  let uitkomst: { status: "uitgezet" | "mislukt"; melding: string };
  let args: Record<string, unknown> | null = null;
  if (stand && !ad) {
    uitkomst = { status: "mislukt", melding: "De advertentie staat niet (meer) in het account." };
  } else if (ad?.status && ad.status !== "ACTIVE") {
    // Zelf al uit (of gearchiveerd): niets te doen. Staat alleen de set of
    // campagne uit, dan toch pauzeren, zodat hij uit blijft als die weer aangaat.
    uitkomst = { status: "uitgezet", melding: "Stond al uit." };
  } else {
    const a = pauzeArgumenten(g.advertentieId, schema);
    if (!a.ok) {
      uitkomst = { status: "mislukt", melding: `Dit mag niet: ${a.reden}.` };
    } else {
      args = a.argumenten;
      const r = await naarMeta(args);
      uitkomst = { status: r.gelukt ? "uitgezet" : "mislukt", melding: r.melding };
    }
  }
  const klaar = new Date();
  await bewaar((b) => ({ ...b, items: afgehandeld(b.items, g.id, uitkomst, klaar) }));
  if (args) {
    const t = tijdstip(g.op);
    await logboek({
      tijd: klaar.toISOString(),
      door: g.door,
      wat: `Uitzetten, gepland op ${t === null ? g.op : tijdKort(t)}: ${g.advertentie} (${g.advertentieset})`.slice(0, 400),
      invoer: invoerTekst(args),
      gelukt: uitkomst.status === "uitgezet",
      melding: uitkomst.melding,
    });
  }
  return uitkomst.status;
}

/* ---------------------------------------------- advertenties live zetten -- */

async function zetAan(
  g: GeplandeUitzet,
  ads: Map<string, MetaAdPlanning> | null,
  sets: Map<string, MetaAdSetInstellingen> | null,
  schema: Record<string, unknown> | null
) {
  const nu = new Date();
  const vastleggen = (uitkomst: Parameters<typeof afgehandeld>[2], op: Date) =>
    bewaar((b) => ({ ...b, items: afgehandeld(b.items, g.id, uitkomst, op) }));

  // Zonder de stand bij Meta zet PSV Tools niets aan: volgende ronde opnieuw.
  if (!ads || !sets) {
    await vastleggen({ status: "fout", melding: "De stand bij Meta kon niet worden gelezen." }, nu);
    return "opnieuw";
  }
  const ad = ads.get(g.advertentieId);
  if (ad?.status === "ACTIVE") {
    await vastleggen({ status: "aangezet", melding: "Stond al aan." }, nu);
    return "aangezet";
  }
  const reden = magLiveZetten(ad, sets.get(ad?.adset_id ?? g.advertentiesetId), nu);
  if (reden) {
    await vastleggen({ status: "mislukt", melding: `Niet live gezet: ${reden}.` }, nu);
    return "mislukt";
  }
  const a = aanzetArgumenten(g.advertentieId, schema, AD_ACCOUNT_ID);
  if (!a.ok) {
    await vastleggen({ status: "mislukt", melding: `Niet live gezet: ${a.reden}.` }, nu);
    return "mislukt";
  }
  const r = await naarMeta(a.argumenten, true);
  const klaar = new Date();
  await vastleggen(r.gelukt ? { status: "aangezet", melding: r.melding } : { status: "fout", melding: r.melding }, klaar);
  const t = tijdstip(g.op);
  await logboek(
    {
      tijd: klaar.toISOString(),
      door: g.door,
      wat: `Live zetten, gepland op ${t === null ? g.op : tijdKort(t)}: ${g.advertentie} (${g.advertentieset})`.slice(0, 400),
      invoer: invoerTekst(a.argumenten),
      gelukt: r.gelukt,
      melding: r.melding,
    },
    AANZET_TOOL
  );
  return r.gelukt ? "aangezet" : "opnieuw";
}

/* --------------------------------------------------- tijdelijk budget -- */

async function verhoog(b: TijdelijkBudget, inst: MetaAdSetInstellingen | undefined | null, schema: Record<string, unknown> | null) {
  const nu = new Date();
  const vastleggen = (uitkomst: Parameters<typeof naVerhogen>[2], op: Date) =>
    bewaar((p) => {
      const budgetten = naVerhogen(p.budgetten, b.id, uitkomst, op);
      return budgetten ? { ...p, budgetten } : null;
    });

  // De periode is al voorbij (de cron lag stil): niet meer verhogen.
  if ((tijdstip(b.tot) ?? 0) <= nu.getTime()) {
    await vastleggen({ status: "overgeslagen", melding: "De periode was al voorbij; niet verhoogd." }, nu);
    return "overgeslagen";
  }
  // Zonder het huidige budget weten we niet waarnaar terug: dan niet wijzigen.
  if (inst === null) {
    await vastleggen({ status: "fout", melding: "Het huidige budget kon niet worden gelezen." }, nu);
    return "opnieuw";
  }
  if (inst === undefined) {
    await vastleggen({ status: "mislukt", melding: "De advertentieset staat niet (meer) in het account." }, nu);
    return "mislukt";
  }
  const soort = soortVan(b);
  const huidig = eigenBudget(inst);
  if ("reden" in huidig || huidig.soort !== soort) {
    const melding = "reden" in huidig ? huidig.reden : `De advertentieset heeft intussen geen ${soortNaam(soort)} meer.`;
    await vastleggen({ status: "mislukt", melding }, nu);
    return "mislukt";
  }
  const a = budgetArgumenten(b.advertentiesetId, b.budget, schema, soort);
  if (!a.ok) {
    await vastleggen({ status: "mislukt", melding: `Dit mag niet: ${a.reden}.` }, nu);
    return "mislukt";
  }
  const r = await naarMeta(a.argumenten);
  const klaar = new Date();
  await vastleggen(
    r.gelukt ? { status: "verhoogd", melding: r.melding, oorspronkelijk: huidig.centen } : { status: "fout", melding: r.melding },
    klaar
  );
  await logboek({
    tijd: klaar.toISOString(),
    door: b.door,
    wat: `Tijdelijk budget, begin: ${soortNaam(soort)} ${euroUitCenten(huidig.centen)} → ${euroUitCenten(b.budget)} (${b.advertentieset})`.slice(0, 400),
    invoer: invoerTekst(a.argumenten),
    gelukt: r.gelukt,
    melding: r.melding,
  });
  return r.gelukt ? "verhoogd" : "opnieuw";
}

async function zetTerug(
  b: TijdelijkBudget,
  inst: MetaAdSetInstellingen | undefined | null,
  schema: Record<string, unknown> | null,
  besteed: number | null
) {
  const nu = new Date();
  if (inst === undefined) {
    await bewaar((p) => {
      const budgetten = naTerugzetten(p.budgetten, b.id, { status: "overgeslagen", melding: "De advertentieset staat niet (meer) in het account." }, nu);
      return budgetten ? { ...p, budgetten } : null;
    });
    return "overgeslagen";
  }
  // Zonder het huidige budget weten we niet of iemand het zelf aanpaste: volgende ronde opnieuw.
  if (inst === null) {
    await bewaar((p) => {
      const budgetten = naTerugzetten(p.budgetten, b.id, { status: "fout", melding: "Het huidige budget kon niet worden gelezen." }, nu);
      return budgetten ? { ...p, budgetten } : null;
    });
    return "opnieuw";
  }
  const soort = soortVan(b);
  const besluit = beslisTerugzetten(b, huidigBudget(inst, soort), besteed);
  if ("reden" in besluit) {
    await bewaar((p) => {
      const budgetten = naTerugzetten(p.budgetten, b.id, { status: "overgeslagen", melding: besluit.reden }, nu);
      return budgetten ? { ...p, budgetten } : null;
    });
    return "overgeslagen";
  }
  const a = budgetArgumenten(b.advertentiesetId, besluit.naar, schema, soort);
  const r = a.ok ? await naarMeta(a.argumenten) : { gelukt: false, melding: `Dit mag niet: ${a.reden}.` };
  const klaar = new Date();
  await bewaar((p) => {
    const budgetten = naTerugzetten(p.budgetten, b.id, { status: r.gelukt ? "teruggezet" : "fout", melding: r.melding }, klaar);
    return budgetten ? { ...p, budgetten } : null;
  });
  if (a.ok) {
    await logboek({
      tijd: klaar.toISOString(),
      door: b.door,
      wat: `Tijdelijk budget, eind: ${soortNaam(soort)} ${euroUitCenten(b.budget)} → ${euroUitCenten(besluit.naar)} (${b.advertentieset})`.slice(0, 400),
      invoer: invoerTekst(a.argumenten),
      gelukt: r.gelukt,
      melding: r.melding,
    });
  }
  return r.gelukt ? "teruggezet" : "opnieuw";
}

/* ------------------------------------------------------------- route -- */

export async function GET(req: NextRequest) {
  if (!(await magCronDraaien(req))) return NextResponse.json({ error: "Geen toegang." }, { status: 401 });

  const nu = new Date();
  let bestand: PlanningBestand;
  try {
    bestand = await leesPlanning();
  } catch (err) {
    console.error("[yves/paid-ads/planning/uitvoeren] planning lezen mislukt:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "De planning kon niet worden gelezen." }, { status: 500 });
  }
  const advertenties = teDoen(bestand.items, nu).slice(0, MAX_PER_RONDE);
  const live = advertenties.filter((g) => actieVan(g) === "aan");
  const { verhogen, terugzetten } = budgetAanDeBeurt(bestand.budgetten, nu);
  // Terugzetten eerst: een budget dat te lang hoog staat, kost geld.
  const budget = [...terugzetten.map((b) => ({ b, stap: "terug" as const })), ...verhogen.map((b) => ({ b, stap: "op" as const }))].slice(
    0,
    MAX_PER_RONDE
  );
  if (!advertenties.length && !budget.length) return NextResponse.json({ uitgevoerd: 0 });

  const schema = await doorvoerSchema().catch(() => null);
  const liveSchema = live.length ? await aanzetSchema().catch(() => null) : null;
  // Hoe het er nu bij staat. Lukt dat niet (`null`), dan toch pauzeren; een
  // budget aanpassen of iets live zetten alleen als we de stand weten.
  const setIds = [...new Set([...budget.map((x) => x.b.advertentiesetId), ...live.map((g) => g.advertentiesetId)])];
  // Bij een looptijdbudget dat terug moet: wat er al is uitgegeven (in euro's; mag ontbreken).
  const looptijdTerug = budget.filter((x) => x.stap === "terug" && soortVan(x.b) === "looptijd").map((x) => x.b.advertentiesetId);
  const [ads, sets, totalen] = await Promise.all([
    advertenties.length
      ? fetchMetaAdsOpId(advertenties.map((g) => g.advertentieId)).catch((err) => {
          console.warn("[yves/paid-ads/planning/uitvoeren] advertenties niet opgehaald:", err instanceof Error ? err.message : err);
          return null;
        })
      : Promise.resolve(null),
    setIds.length
      ? fetchMetaAdSetInstellingen(setIds).catch((err) => {
          console.warn("[yves/paid-ads/planning/uitvoeren] advertentiesets niet opgehaald:", err instanceof Error ? err.message : err);
          return null;
        })
      : Promise.resolve(null),
    looptijdTerug.length ? fetchMetaAdSetTotaal([...new Set(looptijdTerug)]) : Promise.resolve(new Map<string, number>()),
  ]);

  const uitkomsten: { id: string; status: string }[] = [];
  for (const { b, stap } of budget) {
    const status = stap === "terug" ? "verhoogd" : "gepland";
    if (!(await nogSteeds("budgetten", b.id, status))) continue;
    const inst = sets ? sets.get(b.advertentiesetId) : null;
    const euro = totalen.get(b.advertentiesetId);
    const besteed = euro === undefined ? null : Math.round(euro * 100);
    uitkomsten.push({ id: b.id, status: stap === "terug" ? await zetTerug(b, inst, schema, besteed) : await verhoog(b, inst, schema) });
  }
  for (const g of advertenties) {
    if (!(await nogSteeds("items", g.id, "gepland"))) continue;
    const status = actieVan(g) === "aan" ? await zetAan(g, ads, sets, liveSchema) : await zetUit(g, ads, schema);
    uitkomsten.push({ id: g.id, status });
  }
  console.info("[yves/paid-ads/planning/uitvoeren]", JSON.stringify(uitkomsten));
  return NextResponse.json({ uitgevoerd: uitkomsten.length, uitkomsten });
}
