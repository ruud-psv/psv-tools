import { NextRequest, NextResponse } from "next/server";

import { accountNaam, isAccountId, sleutelNaam, sleutelVoor, type MaileonAccountId } from "@/lib/maileon/accounts";
import { ConceptFout, maileonConceptApi, maileonVraag } from "@/lib/maileon/concept";
import { nieuwVoorbeeldId, saveVoorbeeld } from "@/lib/maileon/concept-opslag";
import { voorbeeldPad } from "@/lib/maileon/concept-zetten";
import { maileonGet, metLimiet } from "@/lib/maileon/dm-performance";
import { MaileonFout } from "@/lib/maileon/rapport";
import { leesZip, maakZip, type ZipInhoud } from "@/lib/maileon/template-concept";
import { mapNaam, templateMappen, zoekMap } from "@/lib/maileon/template-map";
import {
  MAX_MAILS,
  MaileonStapFout,
  STANDAARD_AANTAL,
  TemplateOntwikkelFout,
  controleerOntwikkelInvoer,
  maakTemplate,
  maileonOntwikkelApi,
  templatePad,
  vergelijk,
  zetTemplateInMaileon,
  zoekReeks,
} from "@/lib/maileon/template-ontwikkelaar";
import { maileonTemplatesApi } from "@/lib/maileon/templates";
import { alleenAdmins } from "@/lib/marnix/toegang";

/**
 * De template-ontwikkelaar van `/marnix/maileon-concept`, met de sleutel van
 * het gekozen Maileon-account (`MAILEON_API_KEY_*`).
 *
 * GET `?account=&zoek=&aantal=`: de laatste verstuurde mails van het account
 * waarvan de naam de zoekterm bevat. GET `?account=&mappen=1`: de mappen onder
 * Saved Templates van het account (`lib/maileon/template-map.ts`).
 *
 * POST `{ account, mailingIds, basisId, naam, map, actie }`: de mails naast
 * elkaar zetten en er een template van maken (`lib/maileon/template-ontwikkelaar.ts`).
 * `actie: "maileon"` zet het template onder Saved Templates van dat account,
 * in `map/naam` (de map moet er al staan); `actie: "zip"` geeft de zip om zelf
 * te importeren. Versturen,
 * inplannen en de doelgroep blijven in Maileon; zie `docs/maileon-concept.md`.
 */

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Vercel geeft hooguit zo'n 4,5 MB terug; daarboven alleen opslaan in Maileon. */
const MAX_ZIP = 4_000_000;
const GELIJKTIJDIG = 3;

function sleutel(account: unknown): { account: MaileonAccountId; apiKey: string } | NextResponse {
  if (!isAccountId(account)) return NextResponse.json({ error: "Kies een Maileon-account." }, { status: 400 });
  const apiKey = sleutelVoor(account);
  if (!apiKey) {
    console.error(`[marnix/maileon-template-ontwikkelaar] ${sleutelNaam(account)} niet geconfigureerd.`);
    return NextResponse.json({ error: `PSV Tools heeft geen sleutel voor ${accountNaam(account)}.` }, { status: 500 });
  }
  return { account, apiKey };
}

function maileonFout(err: unknown): NextResponse {
  if (err instanceof MaileonFout) {
    const stap = err instanceof MaileonStapFout ? err.stap : null;
    console.error(`[marnix/maileon-template-ontwikkelaar] Maileon ${err.status}${stap ? ` bij ${stap}` : ""}: ${err.message}`);
    const waar = stap ? ` bij ${stap}` : "";
    const rechten = err.status === 401 || err.status === 403 ? " Mag de sleutel van dit account dit wel (lezen, schrijven en verwijderen)?" : "";
    const map = /folder path/i.test(err.message) ? " Kies een map die onder Saved Templates staat, zoals Default Folder." : "";
    const zip = stap === "opslaan als template" && err.status >= 500 ? " Het hulpconcept is weer weg. Lukt het opnieuw niet, download dan de zip en importeer die in Maileon." : "";
    return NextResponse.json({ error: `Maileon gaf een fout${waar} (${err.status}): ${err.message}.${rechten}${map}${zip}` }, { status: 502 });
  }
  console.error("[marnix/maileon-template-ontwikkelaar] Maileon niet bereikbaar:", err instanceof Error ? err.message : err);
  return NextResponse.json({ error: "Maileon is niet bereikbaar. Probeer het zo nog eens." }, { status: 502 });
}

/** De mappen onder Saved Templates waar templates van de nieuwe editor in staan, plus Default Folder. */
async function mappenVan(apiKey: string): Promise<string[]> {
  return templateMappen(await maileonTemplatesApi(maileonVraag({ apiKey })).lijst("cms2"));
}

export async function GET(req: NextRequest) {
  const sessie = await alleenAdmins(req);
  if ("error" in sessie) return sessie.error;

  const params = req.nextUrl.searchParams;
  const cfg = sleutel(params.get("account"));
  if (cfg instanceof NextResponse) return cfg;

  if (params.get("mappen")) {
    try {
      return NextResponse.json({ mappen: await mappenVan(cfg.apiKey) });
    } catch (err) {
      return maileonFout(err);
    }
  }

  const zoek = (params.get("zoek") ?? "").trim();
  if (zoek.length < 3) return NextResponse.json({ error: "Zoek op minstens 3 tekens van de naam." }, { status: 400 });
  const aantal = Math.min(MAX_MAILS, Math.max(1, Number(params.get("aantal")) || STANDAARD_AANTAL));

  try {
    const mailings = await zoekReeks(maileonGet(cfg.apiKey), zoek, aantal);
    return NextResponse.json({ mailings });
  } catch (err) {
    return maileonFout(err);
  }
}

export async function POST(req: NextRequest) {
  const sessie = await alleenAdmins(req);
  if ("error" in sessie) return sessie.error;

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Ongeldige invoer." }, { status: 400 });
  }
  const invoer = controleerOntwikkelInvoer(body);
  if ("fout" in invoer) return NextResponse.json({ error: invoer.fout }, { status: 400 });
  const actie = body.actie === "zip" ? "zip" : "maileon";
  const cfg = sleutel(body.account);
  if (cfg instanceof NextResponse) return cfg;

  const api = maileonOntwikkelApi({ apiKey: cfg.apiKey });

  // De map moet onder Saved Templates staan; een map die er niet is, weigert Maileon
  // ("invalid template folder path"). Lukt de lijst niet, dan beslist Maileon zelf.
  if (actie === "maileon") {
    const mappen = await mappenVan(cfg.apiKey).catch(() => null);
    if (mappen) {
      const map = zoekMap(mappen, invoer.map);
      if (!map) {
        return NextResponse.json(
          {
            error: `De map ${mapNaam(invoer.map)} staat niet onder Saved Templates van ${accountNaam(cfg.account)}. Kies een van deze mappen: ${mappen.map(mapNaam).join(", ")}.`,
          },
          { status: 400 }
        );
      }
      invoer.map = map;
    }
  }

  // De inhoud van elke mail, met markup. Een mail uit de oude editor heeft die niet: die slaan we over.
  const overgeslagen: { id: number; reden: string }[] = [];
  const inhoud = new Map<number, ZipInhoud>();
  let eersteFout: unknown = null;
  await metLimiet(invoer.mailingIds, GELIJKTIJDIG, async (id) => {
    try {
      inhoud.set(id, leesZip(await api.leesInhoud(id)));
    } catch (err) {
      eersteFout ??= err;
      const reden =
        err instanceof MaileonFout && err.status >= 400 && err.status < 500
          ? "geen inhoud van de nieuwe editor (een mail uit de oude editor?)"
          : err instanceof ConceptFout
            ? "Maileon gaf geen leesbare zip"
            : "niet op te halen";
      overgeslagen.push({ id, reden });
    }
  });
  if (inhoud.size === 0) return maileonFout(eersteFout instanceof MaileonFout ? new MaileonStapFout("mails ophalen", eersteFout) : eersteFout);
  const basis = inhoud.get(invoer.basisId);
  if (!basis) {
    return NextResponse.json({ error: `Van mailing ${invoer.basisId} (voor de opbouw) kon PSV Tools de inhoud niet ophalen. Kies een andere mail voor de opbouw.`, overgeslagen }, { status: 422 });
  }
  if (inhoud.size < 2) {
    return NextResponse.json({ error: "Er zijn te weinig mails uit de nieuwe editor om naast elkaar te zetten.", overgeslagen }, { status: 422 });
  }

  let template: ReturnType<typeof maakTemplate>;
  try {
    // De mails in de volgorde van de pagina, voor een vaste uitkomst.
    const indexen = invoer.mailingIds.flatMap((id) => (inhoud.has(id) ? [inhoud.get(id)!.index] : []));
    template = maakTemplate(basis.index, vergelijk(indexen));
  } catch (err) {
    if (err instanceof TemplateOntwikkelFout) return NextResponse.json({ error: err.message, overgeslagen }, { status: 422 });
    throw err;
  }
  const zip = maakZip(template.html, basis.bestanden);
  const pad = templatePad(invoer);

  if (actie === "zip") {
    if (zip.length > MAX_ZIP) {
      return NextResponse.json(
        { error: `De zip is ${Math.round(zip.length / 100_000) / 10} MB, te groot om te downloaden. Zet het template direct in Maileon.` },
        { status: 413 }
      );
    }
    console.info(`[marnix/maileon-template-ontwikkelaar] zip voor "${pad}" (${cfg.account}) uit ${[...inhoud.keys()].join(", ")}`);
    return new NextResponse(Buffer.from(zip), {
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(`${invoer.naam}.zip`)}`,
        "X-Template-Telling": JSON.stringify(template.telling),
        "X-Template-Overgeslagen": JSON.stringify(overgeslagen),
        "Cache-Control": "no-store",
      },
    });
  }

  let voorbeeldUrl: string | null = null;
  const bijgewerkt = new Date().toISOString();
  const concept = maileonConceptApi({ apiKey: cfg.apiKey });
  try {
    const uitkomst = await zetTemplateInMaileon(api, zip, pad, invoer.basisId, async (mailingId) => {
      // Het voorbeeld van Maileon zelf, met een algemeen contact; zonder voorbeeld geen link.
      try {
        const html = await concept.leesVoorbeeld(mailingId);
        if (!html) return;
        const voorbeeldId = nieuwVoorbeeldId();
        await saveVoorbeeld({ id: voorbeeldId, html, bron: "maileon", mailingId, bijgewerkt });
        voorbeeldUrl = voorbeeldPad(voorbeeldId);
      } catch (err) {
        console.warn(`[marnix/maileon-template-ontwikkelaar] geen voorbeeld voor ${mailingId}:`, err instanceof Error ? err.message : err);
      }
    });
    console.info(
      `[marnix/maileon-template-ontwikkelaar] template "${uitkomst.pad}" in ${cfg.account} uit ${[...inhoud.keys()].join(", ")}` +
        (uitkomst.hulpconcept ? `; hulpconcept ${uitkomst.hulpconcept} staat er nog` : "")
    );
    return NextResponse.json({
      pad: uitkomst.pad,
      account: accountNaam(cfg.account),
      voorbeeldUrl,
      telling: template.telling,
      overgeslagen,
      ...(uitkomst.hulpconcept && { hulpconcept: uitkomst.hulpconcept }),
    });
  } catch (err) {
    return maileonFout(err);
  }
}
