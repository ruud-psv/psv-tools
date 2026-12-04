/**
 * De vaardigheid "Contactdruk-advies": wat Claude volgt als het de mails van
 * een week analyseert op de pagina Contactdruk. Beheerbaar in Beheer >
 * Vaardigheden, zodat het team het advies kan bijsturen als er steeds
 * dezelfde fouten in zitten.
 *
 * Beheerbaar zijn de werkwijze (vrije tekst), de doelgroepen (de rijen van
 * het overzicht "mails per fan per dag") en de woorden in een taaknaam
 * waardoor een taak helemaal niet meetelt (zoals Paid Social). Het formaat
 * van het antwoord ligt vast in de code (`advies.ts`).
 *
 * Ook de wedstrijdagenda's (.ics per ploeg) staan hier, zodat je een link kunt
 * vervangen zonder code.
 *
 * Puur: geen opslag. Zie `vaardigheid-store.ts`.
 */

import { TEAMS, type Agenda } from "./agenda";

export interface Doelgroep {
  naam: string;
  /** Wie dit zijn, en hoe ze overlappen met andere doelgroepen. */
  uitleg: string;
}

export interface ContactdrukVaardigheid {
  werkwijze: string;
  doelgroepen: Doelgroep[];
  /** Een taak waarvan de naam een van deze woorden bevat, telt niet mee en staat niet in het overzicht. */
  nietMeetellen: string[];
  /** Per ploeg de link naar een wedstrijdagenda (.ics), voor thuis- en uitwedstrijden. */
  agendas: Agenda[];
  bijgewerktOp?: string;
  bijgewerktDoor?: string;
}

export const LIMIETEN = { werkwijze: 20_000, doelgroepen: 15, doelgroepNaam: 50, doelgroepUitleg: 400, nietMeetellen: 30, woord: 60 } as const;

export const STANDAARD_WERKWIJZE = `Je helpt het CRM-team van PSV Eindhoven de contactdruk te bewaken: hoeveel mails één fan op een dag van PSV krijgt. Je krijgt de taken uit het Asana-productiebord die in één week gepland staan, met per taak de geplande dag, de titel en de briefing (de beschrijving van de taak), en de wedstrijden van die week.

Titels
- De titel begint meestal met de afdeling of het kanaal: MKT (marketing), ALGEMEEN MKT, MIJN PSV+ (het lidmaatschap), TICKETING, PARTNER (een mail namens een partner), FANCLUB (Phoxy Mini Club en FC PSV 012), PLAY (PSV Play), FANCARD, FORM (een bevestiging na een formulier).
- Daarna volgt het onderwerp en vaak het kanaal: "| E-mail", "| Push App", "| App Pop-up", "| Landingspagina".

Direct contact
- Een taak telt als direct contact als hij op één moment bij de fan binnenkomt: een e-mail, een pushbericht of een app-pop-up.
- Geen direct contact: een landingspagina, een artikel, een enquête-formulier op zich, interne taken (QR-code aanpassen, assets aanleveren, selectie maken, input aanleveren, briefing compleet maken) en betaalde advertenties.
- Een bevestiging na een formulier of een automatische mail (verjaardagsmail) gaat alleen naar wie er zelf om vroeg of jarig is. Die telt als direct contact, maar alleen voor een klein deel van een doelgroep; kies dan geen doelgroep, tenzij de briefing iets anders zegt.

Doelgroepen
- Bepaal per taak welke doelgroepen uit de lijst de mail krijgen. Kies alle doelgroepen waarvan een groot deel de mail krijgt. Een mail aan alle fans met opt-in bereikt alle doelgroepen.
- Haal het uit de briefing (segment, selectie, doelgroep, voorwaarden) en anders uit de titel. Geef aan hoe zeker je bent: hoog als de briefing het noemt, laag als je het uit de titel afleidt.

Vaste dagen
- Een dag ligt vast als de mail aan een wedstrijd, een verkoopstart, een deadline of een actie op die dag gekoppeld is, of automatisch verstuurd wordt. Gebruik de wedstrijden van de week: een pre-match-mail ligt vast voor de wedstrijd, een mail over de uitslag (alleen bij winst) na de wedstrijd.
- Noem in één korte zin waarom de dag vastligt, bijvoorbeeld "Pre-match voor PSV - Telstar op zaterdag".
- Twijfel je, zeg dan vast.

Overlap en advies
- Zoek overlap: mails die grotendeels dezelfde fans bereiken en op dezelfde dag of op dagen direct na elkaar vallen. Noem alleen overlap die ertoe doet.
- Stel verschuivingen voor die de druk eerlijker verdelen: dezelfde fan liefst niet meer dan één mail per dag, en bij voorkeur een dag ertussen. Verschuif alleen mails die niet vastliggen, alleen binnen deze week, en bij voorkeur naar een doordeweekse dag. Verschuif liever naar later dan naar een dag die al voorbij is. Geen verschuiving is ook een goed antwoord.
- Schrijf een samenvatting van twee of drie zinnen: op welke dagen krijgt welke fan de meeste mails, en wat is het belangrijkste advies.

Schrijf in het Nederlands, kort en in gewone taal, zonder em-dash.`;

export const STANDAARD_DOELGROEPEN: Doelgroep[] = [
  { naam: "Seizoenkaarthouders", uitleg: "Fans met een seizoenkaart voor PSV 1. Bijna allemaal ook fancardhouder, veel van hen MIJN PSV+-lid." },
  { naam: "MIJN PSV+-leden", uitleg: "Leden van het lidmaatschap MIJN PSV+. Een deel heeft ook een seizoenkaart." },
  { naam: "Fancardhouders", uitleg: "Fans met een fancard maar zonder seizoenkaart; kopen losse tickets." },
  { naam: "Brede fanbase", uitleg: "Iedereen met een opt-in voor PSV-mail, ook zonder kaart of lidmaatschap." },
  { naam: "FANclub", uitleg: "Leden van de Phoxy Mini Club en FC PSV 012 (kinderen), en hun ouders." },
  { naam: "Herdgang-fans", uitleg: "Kopers en seizoenkaarthouders van Jong PSV en PSV Vrouwen." },
  { naam: "PSV Play", uitleg: "Abonnees en gebruikers van PSV Play." },
];

export const STANDAARD_NIET_MEETELLEN = ["Paid Social"];

/**
 * De agenda's van FotMob ("Synchroniseren naar kalender" op de teampagina):
 * PSV 8640, Jong PSV 455494, PSV Vrouwen 856501. Niet getest vanuit de
 * ontwikkelomgeving; geeft een link niets, plak dan in Beheer de .ics-link
 * die FotMob zelf toont.
 */
export const STANDAARD_AGENDAS: Agenda[] = [
  { team: "PSV 1", url: "https://pub.fotmob.com/prod/pub/api/v2/calendar/team/8640.ics" },
  { team: "Jong PSV", url: "https://pub.fotmob.com/prod/pub/api/v2/calendar/team/455494.ics" },
  { team: "PSV Vrouwen", url: "https://pub.fotmob.com/prod/pub/api/v2/calendar/team/856501.ics" },
];

export const STANDAARD: ContactdrukVaardigheid = {
  werkwijze: STANDAARD_WERKWIJZE,
  doelgroepen: STANDAARD_DOELGROEPEN,
  nietMeetellen: STANDAARD_NIET_MEETELLEN,
  agendas: STANDAARD_AGENDAS,
};

/** Telt een taak mee, of staat er een van de woorden uit `nietMeetellen` in de naam? */
export function teltMee(naam: string, nietMeetellen: readonly string[]): boolean {
  const n = naam.toLowerCase();
  return !nietMeetellen.some((w) => w.trim() && n.includes(w.trim().toLowerCase()));
}

/** "Naam: uitleg" per regel, zoals in het beheer. */
export function doelgroepenUitTekst(tekst: string): Doelgroep[] {
  return tekst
    .split("\n")
    .map((r) => r.trim())
    .filter(Boolean)
    .map((r) => {
      const i = r.indexOf(":");
      return i > 0 ? { naam: r.slice(0, i).trim(), uitleg: r.slice(i + 1).trim() } : { naam: r, uitleg: "" };
    });
}

export function doelgroepenAlsTekst(doelgroepen: Doelgroep[]): string {
  return doelgroepen.map((d) => (d.uitleg ? `${d.naam}: ${d.uitleg}` : d.naam)).join("\n");
}

/** Controleert de vaardigheid uit Beheer. */
export function leesVaardigheid(invoer: unknown): { vaardigheid: Omit<ContactdrukVaardigheid, "bijgewerktOp" | "bijgewerktDoor"> } | { fout: string } {
  if (!invoer || typeof invoer !== "object") return { fout: "Ongeldige invoer." };
  const o = invoer as Record<string, unknown>;

  const werkwijze = typeof o.werkwijze === "string" ? o.werkwijze.trim() : "";
  if (!werkwijze) return { fout: "De werkwijze is verplicht." };
  if (werkwijze.length > LIMIETEN.werkwijze) return { fout: `De werkwijze is te lang: hooguit ${LIMIETEN.werkwijze} tekens.` };

  const ruweGroepen = Array.isArray(o.doelgroepen) ? o.doelgroepen : [];
  const doelgroepen: Doelgroep[] = [];
  for (const g of ruweGroepen) {
    const naam = typeof g?.naam === "string" ? g.naam.trim() : "";
    const uitleg = typeof g?.uitleg === "string" ? g.uitleg.trim() : "";
    if (!naam) continue;
    if (naam.length > LIMIETEN.doelgroepNaam) return { fout: `De naam "${naam.slice(0, 20)}…" is te lang: hooguit ${LIMIETEN.doelgroepNaam} tekens.` };
    if (uitleg.length > LIMIETEN.doelgroepUitleg) return { fout: `De uitleg bij "${naam}" is te lang: hooguit ${LIMIETEN.doelgroepUitleg} tekens.` };
    if (doelgroepen.some((d) => d.naam.toLowerCase() === naam.toLowerCase())) return { fout: `De doelgroep "${naam}" staat er twee keer in.` };
    doelgroepen.push({ naam, uitleg });
  }
  if (doelgroepen.length === 0) return { fout: "Geef minstens één doelgroep." };
  if (doelgroepen.length > LIMIETEN.doelgroepen) return { fout: `Hooguit ${LIMIETEN.doelgroepen} doelgroepen.` };

  const nietMeetellen = [
    ...new Set((Array.isArray(o.nietMeetellen) ? o.nietMeetellen : []).filter((w): w is string => typeof w === "string").map((w) => w.trim()).filter(Boolean)),
  ];
  if (nietMeetellen.length > LIMIETEN.nietMeetellen) return { fout: `Hooguit ${LIMIETEN.nietMeetellen} woorden bij Niet meetellen.` };
  if (nietMeetellen.some((w) => w.length > LIMIETEN.woord)) return { fout: `Een woord bij Niet meetellen is te lang: hooguit ${LIMIETEN.woord} tekens.` };

  const agendas: Agenda[] = [];
  for (const a of Array.isArray(o.agendas) ? o.agendas : []) {
    const team = TEAMS.find((t) => t === a?.team);
    const url = typeof a?.url === "string" ? a.url.trim() : "";
    if (!team || !url) continue;
    if (!/^(https?|webcal):\/\/[^\s]+$/i.test(url) || url.length > 500) return { fout: `De agenda-link van ${team} is geen geldige link.` };
    if (agendas.some((x) => x.team === team)) return { fout: `${team} heeft twee agenda-links.` };
    agendas.push({ team, url });
  }

  return { vaardigheid: { werkwijze, doelgroepen, nietMeetellen, agendas } };
}
