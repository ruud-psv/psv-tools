import { NextRequest, NextResponse } from "next/server";

import { getAccess } from "@/lib/access-store";
import { verifySession } from "@/lib/auth";
import { publiekeBasis as publiekeUrl } from "@/lib/public-url";
import { draaiRonde } from "@/lib/asana/automaat";
import { blobTaakStatus } from "@/lib/asana/automaat-opslag";
import { controleerConcept } from "@/lib/asana/controle-claude";
import { vraagFeedbackAanpassingen } from "@/lib/asana/feedback-claude";
import { controleInstructies, feedbackWerkwijze } from "@/lib/asana/werkwijze";
import { AsanaConfigError, asanaApi, asanaConfig, type AsanaApi } from "@/lib/asana/client";
import { TEMPLATES } from "@/lib/asana/brief";
import { mailUitOpzet } from "@/lib/asana/mail";
import { afzenderLetOp, afzenderVoor } from "@/lib/maileon/afzender";
import { maileonBytes, maileonConceptApi, maileonVraag, type MaileonConceptApi } from "@/lib/maileon/concept";
import { accountNaam, type MaileonAccountId } from "@/lib/maileon/accounts";
import { accountConfig, conceptAccount } from "@/lib/maileon/concept-account";
import { asanaSleutel } from "@/lib/maileon/concept-opslag";
import { zetConceptMetVoorbeeld } from "@/lib/maileon/concept-zetten";
import { bunnyConfig, bunnyOpslag } from "@/lib/bunny/opslag";
import { MaileonConfigError, maileonConfig } from "@/lib/maileon/rapport";
import { templateConcept } from "@/lib/maileon/template-concept";
import { maileonTemplatesApi, type MaileonTemplatesApi } from "@/lib/maileon/templates";

/**
 * De automaat voor het Asana-testproject: elke 5 minuten via de cron in
 * `vercel.json`, of met de knop "Nu verwerken" op `/marnix/maileon-concept`.
 * Wat hij doet staat in `lib/asana/automaat.ts`.
 */

export const dynamic = "force-dynamic";
// Feedback verwerken vraagt Claude om wijzigingen; dat kost per taak tot een minuut. De controle van een concept tot 40 seconden.
export const maxDuration = 300;

/** De cron met het gedeelde geheim, of een ingelogde admin. */
async function magDraaien(req: NextRequest): Promise<boolean> {
  const geheim = process.env.CRON_SECRET;
  if (geheim) {
    if (req.headers.get("authorization") === `Bearer ${geheim}`) return true;
    if (req.headers.get("x-cron-secret") === geheim) return true;
  }
  const cookie = req.cookies.get("psv_session")?.value;
  const sessie = cookie ? verifySession(cookie) : null;
  return Boolean(sessie && (await getAccess(sessie.email)).isAdmin);
}

/** Het adres voor de voorbeeldlink in Asana; zie `lib/public-url.ts`. */
function publiekeBasis(req: NextRequest): string {
  return publiekeUrl(req.nextUrl.origin);
}

export async function GET(req: NextRequest) {
  if (!(await magDraaien(req))) return NextResponse.json({ error: "Geen toegang." }, { status: 401 });

  let asana: AsanaApi;
  let templates: MaileonTemplatesApi;
  try {
    asana = asanaApi(asanaConfig());
    // De templates staan in het PSV-account; de mailing komt in het account van het template (`concept-account.ts`).
    const cfg = maileonConfig();
    templates = maileonTemplatesApi(maileonVraag(cfg), maileonBytes(cfg));
  } catch (err) {
    const melding = err instanceof AsanaConfigError || err instanceof MaileonConfigError ? err.message : "Configuratie ontbreekt.";
    console.error(`[asana/automaat] ${melding}`);
    return NextResponse.json({ error: melding }, { status: 500 });
  }

  // Per account de clients, pas als een taak ze nodig heeft. Een ontbrekende sleutel is een storing voor die taak.
  const clients = new Map<MaileonAccountId, { maileon: MaileonConceptApi; templates: MaileonTemplatesApi }>();
  const clientsVoor = (account: MaileonAccountId) => {
    let c = clients.get(account);
    if (!c) {
      const cfg = accountConfig(account);
      c = { maileon: maileonConceptApi(cfg), templates: maileonTemplatesApi(maileonVraag(cfg), maileonBytes(cfg)) };
      clients.set(account, c);
    }
    return c;
  };

  const basis = publiekeBasis(req);
  try {
    const bunny = bunnyConfig();
    const verslag = await draaiRonde({
      asana,
      status: blobTaakStatus,
      opslag: bunny ? bunnyOpslag(bunny) : null,
      // Zonder sleutel voor Claude blijft feedback liggen en is er geen controle; de rest werkt gewoon.
      // Beide volgen hun vaardigheid in Beheer > Assistent (`lib/asana/werkwijze.ts`).
      ...(process.env.ANTHROPIC_API_KEY && {
        feedback: async (args) => vraagFeedbackAanpassingen({ ...args, werkwijze: await feedbackWerkwijze() }),
        controle: async (args) => {
          const instructies = await controleInstructies();
          return instructies ? controleerConcept({ ...args, instructies }) : null;
        },
      }),
      maakMail: (opzet) => {
        const mail = mailUitOpzet(opzet);
        return { html: mail.html, problemen: mail.problemen };
      },
      maakConcept: async (invoer, taakGid, opzet) => {
        // Het account waar de mail in hoort, zoals PSV Operational voor PSV Business.
        const account = conceptAccount(opzet.template);
        const doel = clientsVoor(account);
        // Staat er een template voor deze brief in Maileon, dan wordt dat gevuld; anders de HTML van de Mail Builder.
        const tc = await templateConcept(templates, doel.maileon, opzet, invoer, doel.templates);
        // De afzender per template (`lib/maileon/afzender.ts`), alleen bij een nieuw concept.
        const afzender = afzenderVoor(opzet.template);
        const concept = await zetConceptMetVoorbeeld(
          tc?.api ?? doel.maileon,
          { ...(tc?.invoer ?? invoer), ...(afzender && { afzender }) },
          "automaat (Asana)",
          { sleutel: asanaSleutel(taakGid), account, ...(tc && { editor: "cms2" as const }) }
        );
        const letOp = [...(tc?.letOp ?? []), ...afzenderLetOp(TEMPLATES[opzet.template].label, afzender, concept)];
        return {
          mailingId: concept.mailingId,
          nieuw: concept.nieuw,
          naam: concept.naam,
          voorbeeldUrl: new URL(concept.voorbeeldPad, basis).toString(),
          account: accountNaam(account),
          ...(tc && { template: tc.template.naam }),
          ...(letOp.length && { letOp }),
        };
      },
    });
    console.info(
      `[asana/automaat] ${verslag.bekeken} taken bekeken, ${verslag.verwerkt.length} verwerkt` +
        (verslag.verwerkt.length ? `: ${verslag.verwerkt.map((v) => `${v.gid} ${v.actie}`).join(", ")}` : "")
    );
    return NextResponse.json(verslag);
  } catch (err) {
    const melding = err instanceof Error ? err.message : String(err);
    console.error(`[asana/automaat] ronde mislukt: ${melding}`);
    return NextResponse.json({ error: `De ronde mislukte: ${melding}` }, { status: 502 });
  }
}
