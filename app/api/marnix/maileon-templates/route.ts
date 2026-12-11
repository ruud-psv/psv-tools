import { NextRequest, NextResponse } from "next/server";

import { maileonConceptApi, maileonVraag } from "@/lib/maileon/concept";
import { CONCEPT_ACCOUNT, nieuwVoorbeeldId, saveMailingVoorbeeld, saveVoorbeeld } from "@/lib/maileon/concept-opslag";
import { voorbeeldPad } from "@/lib/maileon/concept-zetten";
import { MaileonConfigError, MaileonFout, maileonConfig } from "@/lib/maileon/rapport";
import {
  MAIL_BUILDER_MAP,
  TemplateFout,
  alleTemplates,
  controleerTemplateInvoer,
  mailBuilderTemplates,
  maileonTemplatesApi,
  zetTemplateConcept,
} from "@/lib/maileon/templates";
import { alleenAdmins } from "@/lib/marnix/toegang";

/**
 * Templates uit Maileon voor de testpagina `/marnix/maileon-concept`.
 * GET: de templates uit de map "Templates - Mail Builder", van beide
 * editors (staat daar niets, dan ook de mappen die er wel zijn). POST: een nieuw concept op een
 * template, met naam, onderwerp en preview-tekst, en een voorbeeldlink als
 * Maileon een voorbeeld geeft. Met `MAILEON_API_KEY`, het PSV-account.
 * Versturen, inplannen en de doelgroep blijven in Maileon; zie
 * `docs/maileon-concept.md`.
 */

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function config(): { apiKey: string } | NextResponse {
  try {
    return maileonConfig();
  } catch (err) {
    const melding = err instanceof MaileonConfigError ? err.message : "Maileon-configuratie ontbreekt.";
    console.error(`[marnix/maileon-templates] ${melding}`);
    return NextResponse.json({ error: melding }, { status: 500 });
  }
}

function maileonFout(err: unknown): NextResponse {
  if (err instanceof MaileonFout) {
    console.error(`[marnix/maileon-templates] Maileon ${err.status}: ${err.message}`);
    return NextResponse.json({ error: `Maileon gaf een fout (${err.status}): ${err.message}` }, { status: 502 });
  }
  console.error("[marnix/maileon-templates] Maileon niet bereikbaar:", err instanceof Error ? err.message : err);
  return NextResponse.json({ error: "Maileon is niet bereikbaar. Probeer het zo nog eens." }, { status: 502 });
}

export async function GET(req: NextRequest) {
  const sessie = await alleenAdmins(req);
  if ("error" in sessie) return sessie.error;

  const cfg = config();
  if (cfg instanceof NextResponse) return cfg;
  try {
    const { templates, fouten } = await alleTemplates(maileonTemplatesApi(maileonVraag(cfg)));
    return NextResponse.json({ ...mailBuilderTemplates(templates), map: MAIL_BUILDER_MAP, fouten });
  } catch (err) {
    return maileonFout(err);
  }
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
  const invoer = controleerTemplateInvoer(body);
  if ("fout" in invoer) return NextResponse.json({ error: invoer.fout }, { status: 400 });

  const cfg = config();
  if (cfg instanceof NextResponse) return cfg;

  let mailingId: number;
  try {
    mailingId = await zetTemplateConcept(maileonTemplatesApi(maileonVraag(cfg)), invoer);
  } catch (err) {
    if (err instanceof TemplateFout) {
      console.error(`[marnix/maileon-templates] ${err.message}`);
      return NextResponse.json({ error: err.message, mailingId: err.mailingId }, { status: 502 });
    }
    return maileonFout(err);
  }

  // Het voorbeeld van Maileon zelf, met een algemeen contact. Zonder voorbeeld
  // staat het concept er toch; dan alleen geen link.
  const bijgewerkt = new Date().toISOString();
  let voorbeeldUrl: string | null = null;
  try {
    const html = await maileonConceptApi(cfg).leesVoorbeeld(mailingId);
    if (html) {
      const voorbeeldId = nieuwVoorbeeldId();
      await saveVoorbeeld({ id: voorbeeldId, html, bron: "maileon", mailingId, bijgewerkt });
      await saveMailingVoorbeeld({ account: CONCEPT_ACCOUNT, mailingId, voorbeeldId }).catch(() => undefined);
      voorbeeldUrl = voorbeeldPad(voorbeeldId);
    }
  } catch (err) {
    console.warn(`[marnix/maileon-templates] geen voorbeeld voor ${mailingId}:`, err instanceof Error ? err.message : err);
  }

  console.info(`[marnix/maileon-templates] mailing ${mailingId} aangemaakt op template "${invoer.template.pad}" (${invoer.template.editor})`);
  return NextResponse.json({
    mailingId,
    naam: invoer.naam,
    nieuw: true,
    vervangen: false,
    voorbeeldUrl,
    voorbeeldBron: "maileon",
    bijgewerkt,
    template: invoer.template,
  });
}
