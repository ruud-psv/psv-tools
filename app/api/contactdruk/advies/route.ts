import { NextRequest, NextResponse } from "next/server";

import { requireEmail } from "@/lib/api-session";
import { isDag, maandagVan } from "@/lib/asana/kalender";
import { AdviesFout, vraagAdvies } from "@/lib/contactdruk/advies";
import { adviesSleutel, bewaarAdvies, leesBewaardAdvies } from "@/lib/contactdruk/advies-cache";
import { readContactdrukInstellingen } from "@/lib/contactdruk/instellingen-store";
import { asanaFoutAntwoord, takenVanWeek, wedstrijdenVanWeek, werkwijzeVoorAdvies } from "@/lib/contactdruk/week";
import { modelVoor } from "@/lib/modellen/store";
import { trackServer } from "@/lib/gebruik/server";

/**
 * Het advies voor één week: `POST { week: "JJJJ-MM-DD", opnieuw?: true }`.
 * Haalt de taken zelf opnieuw op uit Asana (de pagina stuurt alleen de week),
 * en geeft een bewaard advies terug als de taken, wedstrijden, werkwijze
 * (de gekoppelde vaardigheid), doelgroepen en het model niet veranderd zijn. Met `opnieuw` altijd een nieuw advies.
 * Alleen een voorstel; er gaat niets naar Asana.
 */

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(req: NextRequest) {
  const sessie = requireEmail(req);
  if ("error" in sessie) return sessie.error;
  const headers = { "Cache-Control": "no-store, max-age=0" };

  const body = (await req.json().catch(() => ({}))) as { week?: unknown; opnieuw?: unknown };
  const week = typeof body.week === "string" ? body.week : "";
  if (!isDag(week)) return NextResponse.json({ error: "Kies een week (JJJJ-MM-DD)." }, { status: 400, headers });

  const instellingen = await readContactdrukInstellingen();
  let gegevens: Awaited<ReturnType<typeof takenVanWeek>>;
  try {
    gegevens = await takenVanWeek(week, instellingen.nietMeetellen);
  } catch (err) {
    return asanaFoutAntwoord(err, "contactdruk/advies", headers);
  }

  try {
    const [wedstrijden, werkwijze, { model }] = await Promise.all([
      wedstrijdenVanWeek(maandagVan(week), instellingen.agendas),
      werkwijzeVoorAdvies(),
      modelVoor("contactdruk-advies"),
    ]);
    const invoer = { taken: gegevens.taken, wedstrijden, maandag: gegevens.maandag, werkwijze, doelgroepen: instellingen.doelgroepen };
    const sleutel = adviesSleutel(invoer, model);

    const bewaard = body.opnieuw === true ? null : await leesBewaardAdvies(sleutel);
    if (bewaard) return NextResponse.json({ maandag: gegevens.maandag, ...bewaard, bewaard: true }, { headers });

    const vandaag = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Amsterdam" }).format(new Date());
    const advies = await vraagAdvies({ ...invoer, vandaag, model });
    const nieuw = { advies, gemaaktOp: new Date().toISOString(), model };
    await bewaarAdvies(sleutel, nieuw);
    trackServer(req, "advies_gemaakt", { tool: "/dashboard/contactdruk" });
    return NextResponse.json({ maandag: gegevens.maandag, ...nieuw, bewaard: false }, { headers });
  } catch (err) {
    if (err instanceof AdviesFout) return NextResponse.json({ error: err.message }, { status: 502, headers });
    console.error("[contactdruk/advies]", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Het advies kon niet worden gemaakt. Probeer het later opnieuw." }, { status: 502, headers });
  }
}
