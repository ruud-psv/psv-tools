import { pageForPath } from "@/lib/access";

/**
 * "Wat is er nieuw": de meldingen over nieuwe tools en nieuwe mogelijkheden,
 * voor de collega's die Tools gebruiken. Ze staan op het dashboard en op
 * `/dashboard/nieuw`, en de assistent kan ze voorlezen.
 *
 * Met de hand bijgehouden, niet uit git: een melding vertelt wat je nu kunt
 * en waarom dat handig is, niet wat er in de code is veranderd. Schrijfregels
 * en werkwijze: `docs/wat-is-er-nieuw.md`. Nieuwste bovenaan.
 */

export type NieuwSoort = "nieuwe-tool" | "nieuw-in" | "verbeterd";

export interface NieuwItem {
  /** Uniek en blijvend: hierop onthoudt de browser wat je al gezien hebt. */
  id: string;
  /** JJJJ-MM-DD: de dag dat het live ging. */
  datum: string;
  soort: NieuwSoort;
  /** Kort, begint met een handeling of resultaat. */
  titel: string;
  /** Eén of twee zinnen: wat kun je nu, en wanneer heb je er wat aan. */
  tekst: string;
  /** De pagina waar je het kunt proberen. */
  href?: string;
  /**
   * De pagina's die je allemaal moet mogen zien om de melding te krijgen.
   * Standaard de pagina van `href`; zonder `href` en `toegang` ziet iedereen hem.
   */
  toegang?: string[];
}

export const SOORT_LABEL: Record<NieuwSoort, string> = {
  "nieuwe-tool": "Nieuwe tool",
  "nieuw-in": "Nieuwe functie",
  verbeterd: "Verbeterd",
};

export const NIEUW_HREF = "/dashboard/nieuw";

export const NIEUW: NieuwItem[] = [
  {
    id: "2026-12-fans-mails",
    datum: "2026-12-18",
    soort: "nieuw-in",
    titel: "Zien welke mails fans lieten meetellen",
    tekst:
      "Bij Active & Engaged Fans zie je nu per mail hoeveel fans erop klikten, en voor hoeveel fans het hun eerste mail van de maand of het seizoen was. Zo zie je welke mails en exploitaties de meeste fans binnenhalen.",
    href: "/dashboard/fans",
  },
  {
    id: "2026-12-paid-ads-ticketing-teams",
    datum: "2026-12-17",
    soort: "nieuw-in",
    titel: "Ticketing per team in Paid Ads",
    tekst:
      "Bij Per exploitatie zie je onder Ticketing nu de conversiecampagnes van PSV 1, PSV Vrouwen en Jong PSV apart, elk met een eigen CPA-doel. Zo zie je in één oogopslag welk team boven of onder zijn doel zit.",
    href: "/dashboard/paid-ads",
  },
  {
    id: "2026-12-assistent-zoekstappen",
    datum: "2026-12-16",
    soort: "verbeterd",
    titel: "Zien waar de assistent heeft gezocht",
    tekst:
      "Onder een antwoord van de assistent zie je nu stap voor stap waar hij heeft gezocht, welke vaardigheden hij gebruikte en wat hij vond. Zo zie je snel of een antwoord op de goede data rust.",
    href: "/dashboard/assistent",
  },
  {
    id: "2026-12-memberships",
    datum: "2026-12-16",
    soort: "nieuwe-tool",
    titel: "Leden van Mijn PSV+ en de Fanclub volgen in Memberships",
    tekst:
      "Je ziet nu hoeveel leden Mijn PSV+, de PSV Fanclub en de Club Card hebben, hoeveel er per maand bijkomen en hoeveel er verlengen of stoppen. Handig als je wilt weten of een campagne leden oplevert en hoeveel leden binnenkort moeten verlengen.",
    href: "/dashboard/memberships",
  },
  {
    id: "2026-12-paid-ads-fanclub",
    datum: "2026-12-15",
    soort: "verbeterd",
    titel: "FANclub als eigen exploitatie in Paid Ads",
    tekst:
      "Je kiest FANclub nu apart bij de filters en ziet hem als eigen regel bij Per exploitatie, in plaats van onder Mijn PSV+. Handig als je wilt zien wat de FANclub-campagnes kosten en opleveren.",
    href: "/dashboard/paid-ads",
  },
  {
    id: "2026-12-paid-ads-tours-bestel-nu",
    datum: "2026-12-15",
    soort: "verbeterd",
    titel: "Paid Ads telt bij Museum & Tours de klik op Bestel nu",
    tekst:
      "Bij de conversiecampagnes van Museum & Tours op Meta telt nu elke klik op de Bestel nu-knop van de stadiontour als resultaat. Zo zie je meteen wat een bezoeker die wil boeken kost.",
    href: "/dashboard/paid-ads",
  },
  {
    id: "2026-12-dm-accounts-triggers",
    datum: "2026-12-04",
    soort: "nieuw-in",
    titel: "Alle Maileon-accounts en triggers in DM Performance",
    tekst:
      "Je kiest nu tussen PSV, PSV Operational, PSV Business en PSV Campaigns, en je ziet ook hoe triggers en automations het doen. Handig als je wilt weten hoe bijvoorbeeld een welkomstflow presteert.",
    href: "/dashboard/dm-performance",
  },
  {
    id: "2026-12-assistent-spraak",
    datum: "2026-12-04",
    soort: "nieuw-in",
    titel: "Praat met de assistent en laat het antwoord voorlezen",
    tekst:
      "Klik op de microfoon naast het invoerveld en stel je vraag hardop; je ziet hem eerst als tekst, zodat je hem kunt nakijken. Onder elk antwoord staat een knop om het te laten voorlezen, handig als je even niet naar je scherm kunt kijken.",
    href: "/dashboard/assistent",
  },
  {
    id: "2026-12-contactdruk",
    datum: "2026-12-04",
    soort: "nieuwe-tool",
    titel: "Zie hoeveel mails één fan per dag krijgt",
    tekst:
      "Contactdruk laat per doelgroep zien hoeveel mails een fan op elke dag van de week krijgt, naast de wedstrijden van PSV 1, Jong PSV en PSV Vrouwen. Claude leest daarvoor de briefings in Asana en stelt voor hoe je de mails beter over de week verdeelt.",
    href: "/dashboard/contactdruk",
  },
  {
    id: "2026-12-fans-prognose",
    datum: "2026-12-02",
    soort: "nieuw-in",
    titel: "Prognose voor het einde van het seizoen",
    tekst:
      "Active & Engaged Fans laat nu zien waar we op 30 juni ongeveer uitkomen, met een gewone en een voorzichtige inschatting. Zo zie je op tijd of een doel buiten bereik raakt.",
    href: "/dashboard/fans",
  },
  {
    id: "2026-11-groepsfoto-drie-fotos",
    datum: "2026-11-30",
    soort: "nieuw-in",
    titel: "Fans kiezen uit drie groepsfoto's",
    tekst:
      "In een groepsfoto-campagne zet je nu drie foto's klaar waar fans er één uit kiezen. Per foto pas je zelf de instructie aan waarmee de selfie erin wordt gezet.",
    href: "/dashboard/groepsfoto",
  },
  {
    id: "2026-11-playable-formulier",
    datum: "2026-11-27",
    soort: "nieuw-in",
    titel: "Een formulier midden op je campagnepagina",
    tekst:
      "In de Playable loader verdeel je een pagina over meerdere blokken, met een Playable-formulier ertussen. Zo kan het aanmeldformulier precies staan waar je het wilt.",
    href: "/dashboard/playable-loader",
  },
  {
    id: "2026-11-paid-ads-creatives",
    datum: "2026-11-27",
    soort: "nieuw-in",
    titel: "Advertenties terugkijken in Paid Ads",
    tekst:
      "Bij Meta-advertenties zie je nu het beeld, speel je de video af en lees je de tekst. Handig als je wilt weten welke creative het best liep.",
    href: "/dashboard/paid-ads",
  },
  {
    id: "2026-11-assistent-advertenties",
    datum: "2026-11-27",
    soort: "nieuw-in",
    titel: "Advertenties bekijken in de assistent",
    tekst:
      "Vraag de assistent naar Meta-advertenties en je krijgt ze als kaart met beeld, video en tekst. De beelden zet hij op verzoek ook in je rapport of presentatie.",
    href: "/dashboard/assistent",
    toegang: ["/dashboard/assistent", "/dashboard/paid-ads"],
  },
  {
    id: "2026-11-fans",
    datum: "2026-11-26",
    soort: "nieuwe-tool",
    titel: "Active & Engaged Fans volgen",
    tekst:
      "Zie per maand hoeveel fans actief zijn via e-mail en MijnPSV, afgezet tegen de doelen van dit seizoen. Tools telt elke nacht zelf, dus bijhouden in Asana is niet meer nodig.",
    href: "/dashboard/fans",
  },
  {
    id: "2026-11-tld-overzicht",
    datum: "2026-11-25",
    soort: "nieuwe-tool",
    titel: "Namaaksites van PSV opsporen",
    tekst:
      "TLD overzicht laat zien wat er draait op psv.com, psv.co.uk en honderden andere domeinen, met een screenshot per site. Nieuwe of veranderde sites krijgen een label, zodat je phishing snel ziet.",
    href: "/dashboard/tld-overzicht",
  },
  {
    id: "2026-11-groepsfoto-campagne",
    datum: "2026-11-25",
    soort: "nieuw-in",
    titel: "Groepsfoto als campagne voor fans",
    tekst:
      "Fans maken op een campagnepagina een selfie en staan daarna tussen de spelers, bijvoorbeeld op een kerstkaart. Je zet de campagne op en publiceert hem vanuit Groepsfoto.",
    href: "/dashboard/groepsfoto",
  },
  {
    id: "2026-11-mijn-documenten",
    datum: "2026-11-24",
    soort: "nieuw-in",
    titel: "Je rapporten en presentaties op één plek",
    tekst:
      "Alles wat je met de assistent maakt, vind je terug onder Mijn documenten. Daar deel je een stuk ook met collega's.",
    href: "/dashboard/assistent/documenten",
  },
  {
    id: "2026-11-recette",
    datum: "2026-11-24",
    soort: "nieuw-in",
    titel: "Opbrengst per wedstrijd",
    tekst:
      "Op de wedstrijdpagina van Ticketing Stadion zie je nu hoeveel de kaartverkoop heeft opgebracht, uit vrije verkoop en resale, afgezet tegen het target.",
    href: "/dashboard/ticketing-stadion",
  },
  {
    id: "2026-11-stadion-vrije-plaatsen",
    datum: "2026-11-24",
    soort: "verbeterd",
    titel: "Vrije plaatsen kloppen beter",
    tekst:
      "Rolstoelvakken tellen niet meer mee in de capaciteit, en bij vak MM zie je of het open of dicht is. Zo sluiten de aantallen beter aan bij wat er echt te koop is.",
    href: "/dashboard/ticketing-stadion",
  },
  {
    id: "2026-11-psv-play",
    datum: "2026-11-23",
    soort: "nieuwe-tool",
    titel: "Kijkcijfers van PSV Play",
    tekst:
      "Zie hoeveel er gekeken wordt, welke video's en live-uitzendingen het populairst zijn en op welke apparaten mensen kijken.",
    href: "/dashboard/psv-play",
  },
  {
    id: "2026-11-assistent-presentaties",
    datum: "2026-11-23",
    soort: "nieuw-in",
    titel: "Presentaties in de PSV-template",
    tekst:
      "Laat de assistent een presentatie maken in de PowerPoint-template van PSV en pas elke slide zelf aan. Foto's zoek je direct in FileFlow, de beeldbank van PSV.",
    href: "/dashboard/assistent",
  },
  {
    id: "2026-11-assistent-rapporten",
    datum: "2026-11-18",
    soort: "nieuw-in",
    titel: "Rapporten maken met de assistent",
    tekst:
      "Vraag om een rapport of one-pager en de assistent zet het naast de chat in PSV-stijl. Je schaaft het bij in de chat of zelf, en deelt het met een link of als PDF.",
    href: "/dashboard/assistent",
  },
  {
    id: "2026-11-paid-ads-overzicht",
    datum: "2026-11-18",
    soort: "verbeterd",
    titel: "Paid Ads in één oogopslag",
    tekst:
      "Paid Ads begint nu met een beknopt overzicht per exploitatie, met de creatives en de koopredenen erbij. Heb je een vraag over de cijfers, dan stel je die direct op de pagina.",
    href: "/dashboard/paid-ads",
  },
  {
    id: "2026-11-nieuw-menu",
    datum: "2026-11-18",
    soort: "verbeterd",
    titel: "Een overzichtelijker menu",
    tekst:
      "Het menu links is opgedeeld in onderdelen, zoals Ticketing en Marketing. Klik een onderdeel aan en je ziet alleen de pagina's die erbij horen.",
  },
  {
    id: "2026-11-wachtlijst",
    datum: "2026-11-16",
    soort: "nieuwe-tool",
    titel: "De wachtlijst in beeld",
    tekst:
      "Zie hoe groot de wachtlijst is, hoe hij verloopt en uit welke leeftijden en regio's de wachtenden komen. Je vindt hem onder Ticketing.",
    href: "/dashboard/wachtlijst",
    toegang: ["/dashboard/ticketing-stadion"],
  },
  {
    id: "2026-11-seizoensoverzicht",
    datum: "2026-11-16",
    soort: "nieuw-in",
    titel: "Seizoensoverzicht van de kaartverkoop",
    tekst:
      "Bekijk de vrije verkoop en de resale van alle thuiswedstrijden van dit seizoen naast elkaar. Je kiest zelf welke wedstrijden meetellen en deelt het overzicht met een link.",
    href: "/dashboard/ticketing-stadion/seizoen",
  },
  {
    id: "2026-11-stadion-export",
    datum: "2026-11-12",
    soort: "nieuw-in",
    titel: "Verkoop per wedstrijd downloaden",
    tekst:
      "Download per wedstrijd een bestand voor Excel met elke stoel en zijn status, ook als het ticket is doorverkocht.",
    href: "/dashboard/ticketing-stadion",
  },
  {
    id: "2026-11-aangrenzende-stoelen-effect",
    datum: "2026-11-12",
    soort: "nieuw-in",
    titel: "Zien wat je mail over losse stoelen opleverde",
    tekst:
      "Na een mail aan seizoenkaarthouders naast een vrije stoel zie je in Aangrenzende stoelen welke van die stoelen daarna verkocht zijn.",
    href: "/dashboard/aangrenzende-stoelen",
  },
  {
    id: "2026-11-assistent",
    datum: "2026-11-12",
    soort: "nieuwe-tool",
    titel: "Eén assistent voor al je vragen",
    tekst:
      "Stel in gewone taal een vraag over de ticketverkoop, de FANdesk of de kennisbank, en de assistent zoekt het antwoord op in de cijfers van Tools. Je begint gewoon op de startpagina.",
    href: "/dashboard/assistent",
  },
];

/** De pagina's waar je recht op moet hebben; leeg betekent iedereen. */
export function toegangVan(item: NieuwItem): string[] {
  if (item.toegang) return item.toegang;
  if (!item.href) return [];
  const page = pageForPath(item.href);
  return page ? [page] : [];
}

/** De meldingen die deze collega mag zien, nieuwste eerst. */
export function nieuwVoor(pages: readonly string[], items: readonly NieuwItem[] = NIEUW): NieuwItem[] {
  return items
    .filter((item) => toegangVan(item).every((p) => pages.includes(p)))
    .sort((a, b) => b.datum.localeCompare(a.datum));
}

/** De meldingen die nog niet gezien zijn. */
export function ongezien(items: readonly NieuwItem[], gezien: readonly string[]): NieuwItem[] {
  const set = new Set(gezien);
  return items.filter((item) => !set.has(item.id));
}

const MAANDEN = [
  "januari", "februari", "maart", "april", "mei", "juni",
  "juli", "augustus", "september", "oktober", "november", "december",
];

/** "2026-11-27" → "27 november 2026". Zonder Date, zodat server en browser hetzelfde tonen. */
export function datumTekst(datum: string): string {
  const [j, m, d] = datum.split("-").map(Number);
  return `${d} ${MAANDEN[m - 1]} ${j}`;
}

/** "2026-11-27" → "November 2026". */
export function maandTekst(datum: string): string {
  const [j, m] = datum.split("-").map(Number);
  const naam = MAANDEN[m - 1];
  return `${naam[0].toUpperCase()}${naam.slice(1)} ${j}`;
}

/** Per maand gegroepeerd, in de volgorde van `items`. */
export function perMaand(items: readonly NieuwItem[]): { maand: string; items: NieuwItem[] }[] {
  const groepen: { maand: string; items: NieuwItem[] }[] = [];
  for (const item of items) {
    const maand = maandTekst(item.datum);
    const laatste = groepen[groepen.length - 1];
    if (laatste?.maand === maand) laatste.items.push(item);
    else groepen.push({ maand, items: [item] });
  }
  return groepen;
}

/** De meldingen als tekst voor de assistent. */
export function nieuwContext(items: readonly NieuwItem[]): string {
  if (items.length === 0) return "Er zijn geen nieuwe tools of functies voor deze collega.";
  return items
    .map(
      (item) =>
        `${item.datum} · ${SOORT_LABEL[item.soort]} · ${item.titel}: ${item.tekst}${item.href ? ` (pagina: ${item.href})` : ""}`
    )
    .join("\n");
}
