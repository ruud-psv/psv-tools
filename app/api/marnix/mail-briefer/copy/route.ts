import { NextRequest, NextResponse } from "next/server";

import { mailTekstInstructies, schrijfMail } from "@/lib/mail-tekst/generator";
import { alleenAdmins } from "@/lib/marnix/toegang";

/**
 * De copy voor de Mail Briefer, met de Mail tekst generator: dezelfde
 * copywriter-vaardigheid en dezelfde controle op het Rood-Witte Boekje
 * (`lib/mail-tekst/generator.ts`). De basis is wat de collega in stap 1 over
 * de mail vertelde (`doel`); exploitatie, doelgroep, naam en verzenddatum gaan
 * mee, zodat niemand dat opnieuw typt. De knop (`cta`) en extra input zijn
 * aanvullingen. Een vervolgvraag ("korter", "andere knop") stuurt het gesprek
 * mee.
 */

export const dynamic = "force-dynamic";
// Schrijven en nalopen zijn twee aanroepen van Claude na elkaar.
export const maxDuration = 300;

function tekst(waarde: unknown, max = 5000): string {
  return typeof waarde === "string" ? waarde.trim().slice(0, max) : "";
}

function lijst(waarde: unknown): string {
  return Array.isArray(waarde) ? waarde.filter((v): v is string => typeof v === "string").slice(0, 10).join(", ") : "";
}

/** De footer met de afmeldregel staat in elk template; de copy schrijft hem niet nog een keer. */
const FOOTER_STAAT_ER_AL =
  "De footer met de afmeldregel (\"Je ontvangt deze e-mail omdat …\", \"Meld je hier af\", [[AFMELDLINK]]) staat standaard in het template. Schrijf die niet in de tekst of de afsluiting.";

export async function POST(req: NextRequest) {
  const sessie = await alleenAdmins(req);
  if ("error" in sessie) return sessie.error;

  const body = ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  const doel = tekst(body.doel, 4000);
  const cta = tekst(body.cta, 500);
  if (!doel) return NextResponse.json({ error: "Vertel in stap 1 waar de mail over gaat." }, { status: 400 });

  const { schrijven, nalopen } = await mailTekstInstructies();
  if (!schrijven) {
    return NextResponse.json(
      { error: "De copywriter staat niet aan: zet in Beheer > Assistent een vaardigheid met koppeling Mail tekst generator aan." },
      { status: 503 }
    );
  }

  const context = [
    tekst(body.titel, 200) && `Campagne: ${tekst(body.titel, 200)}`,
    tekst(body.verzending, 100) && `Verzending: ${tekst(body.verzending, 100)}`,
    tekst(body.links, 2000) && `Links om te gebruiken: ${tekst(body.links, 2000)}`,
    tekst(body.input, 15_000),
    FOOTER_STAAT_ER_AL,
  ].filter(Boolean);
  const payload: Record<string, unknown> = {
    category: "mail_nl",
    doelgroep: lijst(body.doelgroepen),
    exploitatie: lijst(body.exploitaties),
    doel_van_de_mail: doel,
    cta_omschrijving: cta || "Leid de knop af uit het doel van de mail.",
    overige_input: context.join("\n\n"),
    language: "nl",
    ...(Array.isArray(body.conversation) && { conversation: body.conversation.slice(-20) }),
  };

  try {
    return NextResponse.json(await schrijfMail({ payload, schrijven, nalopen }));
  } catch (error) {
    console.error("[mail-briefer/copy]", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Het schrijven met Claude is mislukt. Probeer het opnieuw." }, { status: 502 });
  }
}
