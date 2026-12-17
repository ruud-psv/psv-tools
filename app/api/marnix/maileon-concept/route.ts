import { NextRequest, NextResponse } from "next/server";

import { blobTaakStatus } from "@/lib/asana/automaat-opslag";
import type { MailOpzet, Punt } from "@/lib/asana/brief";
import { AsanaConfigError, AsanaFout, TESTPROJECT, asanaApi, asanaConfig, isGid, type AsanaApi, type AsanaBijlage, type AsanaTaak } from "@/lib/asana/client";
import { bunnyConfig, bunnyOpslag } from "@/lib/bunny/opslag";
import { conceptReactie } from "@/lib/asana/reactie";
import { briefHash, taakMetBrief } from "@/lib/asana/taak-brief";
import {
  BewarenFout,
  ConceptFout,
  conceptNaam,
  controleerInvoer,
  maileonBytes,
  maileonConceptApi,
  maileonVraag,
  type MaileonConceptApi,
} from "@/lib/maileon/concept";
import { accountNaam, type MaileonAccountId } from "@/lib/maileon/accounts";
import { accountConfig, conceptAccount } from "@/lib/maileon/concept-account";
import { asanaSleutel, conceptSleutel, getConcept } from "@/lib/maileon/concept-opslag";
import { voorbeeldPad, zetConceptMetVoorbeeld, type GezetConcept } from "@/lib/maileon/concept-zetten";
import { MaileonConfigError, MaileonFout, maileonConfig } from "@/lib/maileon/rapport";
import { templateConcept, type TemplateConcept } from "@/lib/maileon/template-concept";
import { maileonTemplatesApi } from "@/lib/maileon/templates";
import { alleenAdmins } from "@/lib/marnix/toegang";

/**
 * Zet een mail als concept in Maileon en maakt er een voorbeeldlink bij. Hoort
 * bij de testpagina `/marnix/maileon-concept`, buiten het menu. Komt de mail
 * uit een taak in het Asana-testproject (`asanaTaakId`), dan zet de route
 * daarna een reactie met de link op die taak, verplaatst hij hem naar
 * Feedback, en onthoudt hij de versie van de brief voor de automaat. Staat
 * het template uit de brief in Maileon (map "Templates - Mail Builder"), dan
 * is dat template het beginpunt en vult de route het met de brief.
 * Versturen, inplannen en de doelgroep blijven in Maileon; zie
 * `docs/maileon-concept.md`.
 */

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Staat er al een concept voor deze DMID (of naam)? Voor de pagina, vóór het zetten. */
export async function GET(req: NextRequest) {
  const sessie = await alleenAdmins(req);
  if ("error" in sessie) return sessie.error;

  // Mails uit Asana staan per taak; de rest per DMID of naam.
  const asanaTaak = req.nextUrl.searchParams.get("asana")?.trim() ?? "";
  const dmid = req.nextUrl.searchParams.get("dmid")?.trim() ?? "";
  const naam = conceptNaam(req.nextUrl.searchParams.get("naam") ?? "", dmid);
  if (!isGid(asanaTaak) && !dmid && naam.length < 3) return NextResponse.json({ concept: null });

  const sleutel = isGid(asanaTaak) ? asanaSleutel(asanaTaak) : conceptSleutel(dmid || undefined, naam);
  const record = await getConcept(sleutel).catch(() => null);
  if (!record) return NextResponse.json({ concept: null });
  return NextResponse.json({
    concept: {
      mailingId: record.mailingId,
      naam: record.naam,
      bijgewerkt: record.bijgewerkt,
      voorbeeldUrl: voorbeeldPad(record.voorbeeldId),
      account: accountNaam(record.account ?? "psv"),
    },
  });
}

interface AsanaUitkomst {
  reactie: boolean;
  sectie?: string;
  fout?: string;
}

/** Reactie op de taak, naar Feedback, en de versie onthouden. Een fout hier laat het concept staan. */
async function meldInAsana(
  api: AsanaApi,
  taak: AsanaTaak,
  bijlagen: AsanaBijlage[],
  punten: Punt[],
  concept: { mailingId: number; naam: string; nieuw: boolean; voorbeeldUrl: string; template?: string; account?: string }
): Promise<AsanaUitkomst> {
  const uit: AsanaUitkomst = { reactie: false };
  try {
    await api.plaatsReactie(taak.gid, conceptReactie({ ...concept, punten }));
    uit.reactie = true;
    const feedback = (await api.secties(TESTPROJECT)).find((s) => /^feedback$/i.test(s.naam.trim()));
    if (feedback) {
      await api.naarSectie(feedback.gid, taak.gid);
      uit.sectie = feedback.naam;
    }
    // De feedback die de automaat al verwerkte, blijft bewaard (hij zit ook in dit concept).
    const verwerkt = (await blobTaakStatus.get(taak.gid))?.feedback;
    await blobTaakStatus.save({
      gid: taak.gid,
      hash: briefHash(taak, bijlagen),
      status: "concept",
      mailingId: concept.mailingId,
      bijgewerkt: new Date().toISOString(),
      ...(verwerkt && { feedback: verwerkt }),
    });
  } catch (err) {
    uit.fout = err instanceof AsanaFout ? `Asana gaf een fout (${err.status}): ${err.message}` : "Asana is niet bereikbaar.";
    console.error(`[marnix/maileon-concept] Asana-taak ${taak.gid}: ${uit.fout}`);
  }
  return uit;
}

export async function POST(req: NextRequest) {
  const sessie = await alleenAdmins(req);
  if ("error" in sessie) return sessie.error;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Ongeldige invoer." }, { status: 400 });
  }
  const invoer = controleerInvoer(body);
  if ("fout" in invoer) return NextResponse.json({ error: invoer.fout }, { status: 400 });

  // Komt de mail uit Asana? Dan eerst controleren dat de taak in het testproject staat.
  const ruwTaakId = (body as Record<string, unknown>).asanaTaakId;
  let asana: { api: AsanaApi; taak: AsanaTaak; bijlagen: AsanaBijlage[]; punten: Punt[]; opzet: MailOpzet | null } | null = null;
  if (ruwTaakId !== undefined && ruwTaakId !== null && ruwTaakId !== "") {
    if (typeof ruwTaakId !== "string" || !isGid(ruwTaakId)) return NextResponse.json({ error: "Ongeldig Asana-ID." }, { status: 400 });
    try {
      const api = asanaApi(asanaConfig());
      const bunny = bunnyConfig();
      const aanpassingen = (await blobTaakStatus.get(ruwTaakId))?.feedback?.aanpassingen ?? [];
      const { taak, uitkomst, bijlagen } = await taakMetBrief(api, ruwTaakId, bunny ? bunnyOpslag(bunny) : null, aanpassingen);
      asana = { api, taak, bijlagen, punten: uitkomst.punten, opzet: uitkomst.opzet ?? null };
    } catch (err) {
      if (err instanceof AsanaConfigError) return NextResponse.json({ error: err.message }, { status: 500 });
      if (err instanceof AsanaFout) {
        return NextResponse.json(
          { error: err.status === 403 ? err.message : `Asana gaf een fout (${err.status}): ${err.message}` },
          { status: err.status === 403 ? 403 : 502 }
        );
      }
      return NextResponse.json({ error: "Asana is niet bereikbaar." }, { status: 502 });
    }
  }

  // Een mail uit Asana komt in het account van zijn template (PSV Business in PSV Operational); de rest in PSV.
  // Het template zelf staat in het PSV-account.
  const account: MaileonAccountId = conceptAccount(asana?.opzet?.template);
  let api: MaileonConceptApi;
  let cfg: { apiKey: string };
  let bronCfg: { apiKey: string };
  try {
    cfg = accountConfig(account);
    bronCfg = account === "psv" ? cfg : maileonConfig();
    api = maileonConceptApi(cfg);
  } catch (err) {
    const melding = err instanceof MaileonConfigError ? err.message : "Maileon-configuratie ontbreekt.";
    console.error(`[marnix/maileon-concept] ${melding}`);
    return NextResponse.json({ error: melding }, { status: 500 });
  }

  // Een mail uit Asana: één concept per taak.
  const sleutel = asana ? asanaSleutel(asana.taak.gid) : conceptSleutel(invoer.dmid, invoer.naam);
  let concept: GezetConcept;
  let tc: TemplateConcept | null = null;
  try {
    // Een mail uit Asana met een template in Maileon: dat template, gevuld met de brief.
    if (asana?.opzet) {
      const bron = maileonTemplatesApi(maileonVraag(bronCfg), maileonBytes(bronCfg));
      const doel = account === "psv" ? bron : maileonTemplatesApi(maileonVraag(cfg), maileonBytes(cfg));
      tc = await templateConcept(bron, api, asana.opzet, invoer, doel);
    }
    concept = await zetConceptMetVoorbeeld(tc?.api ?? api, tc?.invoer ?? invoer, sessie.email, {
      sleutel,
      account,
      ...(tc && { editor: "cms2" as const }),
    });
  } catch (err) {
    if (err instanceof ConceptFout) {
      const eerder = await getConcept(sleutel).catch(() => null);
      return NextResponse.json({ error: err.message, code: err.code, mailingId: eerder?.mailingId }, { status: err.status });
    }
    if (err instanceof BewarenFout) return NextResponse.json({ error: err.message, mailingId: err.mailingId }, { status: 500 });
    if (err instanceof MaileonFout) {
      console.error(`[marnix/maileon-concept] Maileon ${err.status}: ${err.message}`);
      return NextResponse.json({ error: `Maileon gaf een fout (${err.status}): ${err.message}` }, { status: 502 });
    }
    console.error("[marnix/maileon-concept] Maileon niet bereikbaar:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Maileon is niet bereikbaar. Probeer het zo nog eens." }, { status: 502 });
  }

  const letOp = tc?.letOp ?? [];
  const asanaUitkomst = asana
    ? await meldInAsana(asana.api, asana.taak, asana.bijlagen, [...asana.punten, ...letOp.map((tekst): Punt => ({ soort: "let-op", tekst }))], {
        mailingId: concept.mailingId,
        naam: concept.naam,
        nieuw: concept.nieuw,
        voorbeeldUrl: new URL(concept.voorbeeldPad, req.nextUrl.origin).toString(),
        account: accountNaam(account),
        ...(tc && { template: tc.template.naam }),
      })
    : undefined;

  console.info(
    `[marnix/maileon-concept] mailing ${concept.mailingId} ${concept.nieuw ? "aangemaakt" : "bijgewerkt"}, voorbeeld uit ${concept.voorbeeldBron}` +
      (asana ? `, Asana-taak ${asana.taak.gid}` : "")
  );
  return NextResponse.json({
    mailingId: concept.mailingId,
    naam: concept.naam,
    nieuw: concept.nieuw,
    vervangen: concept.vervangen,
    voorbeeldUrl: concept.voorbeeldPad,
    voorbeeldBron: concept.voorbeeldBron,
    bijgewerkt: concept.bijgewerkt,
    account: accountNaam(account),
    ...(tc && { maileonTemplate: tc.template.naam, letOp }),
    ...(asanaUitkomst && { asana: asanaUitkomst }),
  });
}
