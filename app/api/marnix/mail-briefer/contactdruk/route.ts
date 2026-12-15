import { NextRequest, NextResponse } from "next/server";

import { isDag, maandagVan, plusDagen } from "@/lib/asana/kalender";
import { AdviesFout, vraagAdvies } from "@/lib/contactdruk/advies";
import { adviesSleutel, bewaarAdvies, leesBewaardAdvies } from "@/lib/contactdruk/advies-cache";
import { readContactdrukInstellingen } from "@/lib/contactdruk/instellingen-store";
import { asanaFoutAntwoord, takenVanWeek, wedstrijdenVanWeek, werkwijzeVoorAdvies } from "@/lib/contactdruk/week";
import { checkDruk } from "@/lib/mail-briefer/contactdruk";
import { alleenAdmins } from "@/lib/marnix/toegang";
import { modelVoor } from "@/lib/modellen/store";

/**
 * De check op contactdruk voor de Mail Briefer:
 * `GET ?datum=JJJJ-MM-DD&doelgroep=…&doelgroep=…`. Dezelfde taken en
 * hetzelfde bewaarde advies als de pagina Contactdruk (een week die daar al
 * geopend is, kost geen nieuwe vraag aan Claude); is er nog geen advies voor
 * die week, dan wordt het gemaakt en bewaard. Leest alleen uit Asana.
 */

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(req: NextRequest) {
  const sessie = await alleenAdmins(req);
  if ("error" in sessie) return sessie.error;
  const headers = { "Cache-Control": "no-store, max-age=0" };

  const datum = req.nextUrl.searchParams.get("datum") ?? "";
  const gekozen = req.nextUrl.searchParams.getAll("doelgroep").map((d) => d.trim()).filter(Boolean).slice(0, 10);
  if (!isDag(datum)) return NextResponse.json({ error: "Kies een verzenddatum." }, { status: 400, headers });
  if (!gekozen.length) return NextResponse.json({ error: "Kies een doelgroep." }, { status: 400, headers });

  const instellingen = await readContactdrukInstellingen();
  let week: Awaited<ReturnType<typeof takenVanWeek>>;
  try {
    week = await takenVanWeek(datum, instellingen.nietMeetellen);
  } catch (err) {
    return asanaFoutAntwoord(err, "mail-briefer/contactdruk", headers);
  }

  try {
    const maandag = maandagVan(datum);
    const [wedstrijden, werkwijze, { model }] = await Promise.all([
      wedstrijdenVanWeek(maandag, instellingen.agendas),
      werkwijzeVoorAdvies(),
      modelVoor("contactdruk-advies"),
    ]);
    const invoer = { taken: week.taken, wedstrijden, maandag: week.maandag, werkwijze, doelgroepen: instellingen.doelgroepen };
    const sleutel = adviesSleutel(invoer, model);
    const vandaag = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Amsterdam" }).format(new Date());

    let bewaard = await leesBewaardAdvies(sleutel);
    if (!bewaard) {
      const advies = await vraagAdvies({ ...invoer, vandaag, model });
      bewaard = { advies, gemaaktOp: new Date().toISOString(), model };
      await bewaarAdvies(sleutel, bewaard);
    }

    const dagen = Array.from({ length: 7 }, (_, i) => plusDagen(week.maandag, i));
    const check = checkDruk({
      taken: week.taken,
      advies: bewaard.advies,
      doelgroepen: instellingen.doelgroepen,
      gekozen,
      dag: datum,
      dagen,
      vandaag,
      wedstrijden,
    });
    return NextResponse.json({ check, gemaaktOp: bewaard.gemaaktOp }, { headers });
  } catch (err) {
    if (err instanceof AdviesFout) return NextResponse.json({ error: err.message }, { status: 502, headers });
    console.error("[mail-briefer/contactdruk]", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "De contactdruk kon niet worden gecheckt. Probeer het later opnieuw." }, { status: 502, headers });
  }
}
