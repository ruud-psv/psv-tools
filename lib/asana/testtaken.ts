import type { Template } from "@/lib/mail-builder/html";

/**
 * Eén testtaak per template, voor de sectie Pipeline van het Asana-testbord
 * ("TEST … TEMPLATE | ALLEEN DUPLICEREN"). Dupliceer zo'n taak en zet de kopie
 * in Nieuwe aanvraag: de automaat maakt er dan een concept van. De briefs zijn
 * compleet, zodat er geen punten onder "Nog nodig" komen; `testtaken.test.ts`
 * bewaakt dat. Dezelfde tekst staat in de taken in Asana.
 */

export interface Testtaak {
  template: Template;
  naam: string;
  dueOn: string;
  notes: string;
}

const STREEP = "----------------------------------------";

function brief(o: {
  dmid: string;
  exploitatie: string;
  template: string;
  doelgroep: string;
  optIn: string;
  cta: string;
  onderwerp: string;
  snippet: string;
  copy: string;
  footer: string;
}): string {
  return [
    `TEST-METADATA: ${o.dmid} | Exploitatie: ${o.exploitatie} | Template: ${o.template} | Testtaak: dupliceer deze taak en zet de kopie in Nieuwe aanvraag. De tekst mag je in de kopie aanpassen.`,
    "",
    "💻 CONTENT BRIEF ",
    "",
    STREEP,
    "",
    "Datum verzending en tijd (Stel de hoofdtaak in) ",
    "Doelgroepen",
    o.doelgroep,
    "Opt-in(s) ",
    o.optIn,
    "Link / URL CTA",
    o.cta,
    "Dynamic content?",
    "Nee",
    "",
    "Copy (Briefing) ",
    "",
    STREEP,
    "",
    "Onderwerp",
    o.onderwerp,
    "",
    "Snippet ",
    "",
    STREEP,
    "",
    o.snippet,
    "",
    "Copy",
    "",
    o.copy.trim(),
    "",
    "Footer",
    "",
    STREEP,
    "",
    o.footer,
    "",
    STREEP,
    "",
  ].join("\n");
}

const DUE = "2027-06-30";
const naam = (soort: string) => `TEST ${soort} TEMPLATE | ALLEEN DUPLICEREN`;

export const TESTTAKEN: Testtaak[] = [
  {
    template: "kaartverkoop",
    naam: naam("KAARTVERKOOP"),
    dueOn: DUE,
    notes: brief({
      dmid: "DMID26-TEST01",
      exploitatie: "MKT, TICKETING",
      template: "kaartverkoop",
      doelgroep: "PSV Ticketing opt-ins (test)",
      optIn: "PSV Ticketing",
      cta: "https://ticketshop.psv.nl/nl-NL/categories/PSV-1",
      onderwerp: "🎟️ Scoor je tickets voor PSV - Ajax",
      snippet: "De verkoop is gestart!",
      copy: `
Hi (voornaam),

Op zondag 14 februari om 14.30 uur speelt PSV in het Philips Stadion tegen Ajax. De losse kaartverkoop is vandaag gestart.

Button: SCOOR JE TICKETS: https://ticketshop.psv.nl/nl-NL/categories/PSV-1

Praktische informatie
    De toegang verloopt digitaal via de PSV App.
    Kom op tijd: de poorten gaan 1,5 uur voor de aftrap open.
    Reis met het openbaar vervoer of parkeer bij een P+R-terrein.

Met vriendelijke groet,

PSV Kaartverkoop`,
      footer: "Je ontvangt deze e-mail omdat je hebt aangegeven dat je interesse hebt in PSV Ticketing",
    }),
  },
  {
    template: "prematch",
    naam: naam("PRE-MATCH PSV 1"),
    dueOn: DUE,
    notes: brief({
      dmid: "DMID26-TEST02",
      exploitatie: "MKT",
      template: "pre-match psv 1",
      doelgroep: "Kaartkopers PSV - Ajax (test)",
      optIn: "PSV1",
      cta: "https://www.psv.nl/wedstrijden",
      onderwerp: "⚽ Klaar voor PSV - Ajax?",
      snippet: "Alles wat je moet weten voor zondag",
      copy: `
De trainer blikt vooruit
Lees wat de trainer verwacht van de wedstrijd tegen Ajax en hoe de selectie ervoor staat.

Button: VOORBESCHOUWING: https://www.psv.nl/nieuws

Bereikbaarheid
Rond het stadion is het druk. Kom met de trein of de fiets, of parkeer bij een P+R-terrein.

Button: PLAN JE REIS: https://www.psv.nl/bereikbaarheid

Matchcenter
Volg de wedstrijd live met opstellingen, statistieken en de stand.

Button: MATCHCENTER: https://www.psv.nl/matchcenter`,
      footer: "Je ontvangt deze e-mail omdat je een ticket hebt gekocht voor PSV - Ajax",
    }),
  },
  {
    template: "prematchvrouwen",
    naam: naam("PRE-MATCH VROUWEN"),
    dueOn: DUE,
    notes: brief({
      dmid: "DMID26-TEST03",
      exploitatie: "MKT, VROUWEN",
      template: "pre-match vrouwen",
      doelgroep: "Kaartkopers PSV Vrouwen - Ajax (test)",
      optIn: "PSV Vrouwen",
      cta: "https://www.psv.nl/vrouwen",
      onderwerp: "⚽ Klaar voor PSV Vrouwen - Ajax?",
      snippet: "Alles wat je moet weten voor zaterdag",
      copy: `
Vooruitblik
De trainer blikt vooruit op de topper tegen Ajax op De Herdgang.

Button: VOORBESCHOUWING: https://www.psv.nl/vrouwen/nieuws

Matchcenter
Volg de wedstrijd live met opstellingen en statistieken.

Button: MATCHCENTER: https://www.psv.nl/matchcenter`,
      footer: "Je ontvangt deze e-mail omdat je een ticket hebt gekocht voor PSV Vrouwen - Ajax",
    }),
  },
  {
    template: "fanstore",
    naam: naam("FANSTORE"),
    dueOn: DUE,
    notes: brief({
      dmid: "DMID26-TEST04",
      exploitatie: "MKT, MERCH",
      template: "fanstore",
      doelgroep: "Sale-kopers (test)",
      optIn: "Merch",
      cta: "https://www.psvfanstore.nl/sale",
      onderwerp: "🛍️ Wintersale in de PSV FANstore",
      snippet: "Tot 40% korting op geselecteerde items",
      copy: `
Hi (voornaam),

De wintersale is begonnen. Scoor tot 40% korting op trainingskleding, sjaals en meer.

Button: SHOP NU: https://www.psvfanstore.nl/sale

Gratis verzending
Bestel je deze week voor 50 euro of meer, dan betaal je geen verzendkosten.

Sportieve groet,

PSV FANstore`,
      footer: "Je ontvangt deze e-mail omdat je hebt aangegeven dat je interesse hebt in PSV FANstore",
    }),
  },
  {
    template: "business",
    naam: naam("BUSINESS"),
    dueOn: DUE,
    notes: brief({
      dmid: "DMID26-TEST05",
      exploitatie: "BUSINESS",
      template: "business",
      doelgroep: "Business-relaties (test)",
      optIn: "PSV Business",
      cta: "https://www.psv.nl/business/home",
      onderwerp: "Uitnodiging: PSV Business netwerkavond",
      snippet: "Je bent van harte welkom",
      copy: `
Hi (voornaam),

Graag nodigen we je uit voor de PSV Business netwerkavond in het Philips Stadion, met sprekers uit de club en volop tijd om bij te praten.

Button: AANMELDEN: https://www.psv.nl/business/home

Programma
    18.00 uur: ontvangst
    18.30 uur: sprekers
    20.00 uur: netwerkborrel

Met sportieve groet,

PSV Business`,
      footer: "Je ontvangt deze mail omdat je uitgenodigd bent.",
    }),
  },
  {
    template: "partnerships",
    naam: naam("PARTNERSHIPS"),
    dueOn: DUE,
    notes: brief({
      dmid: "DMID26-TEST06",
      exploitatie: "PARTNER",
      template: "partnerships",
      doelgroep: "Partners (test)",
      optIn: "Partners",
      cta: "https://www.psv.nl/partners",
      onderwerp: "Nieuws voor PSV-partners",
      snippet: "De laatste ontwikkelingen op een rij",
      copy: `
Hi (voornaam),

In deze update lees je wat er de komende maanden speelt binnen de club en wat dat betekent voor onze samenwerking.

Button: MEER INFORMATIE: https://www.psv.nl/partners

Groet,

PSV Partnerships`,
      footer: "Je ontvangt deze e-mail omdat je partner bent van PSV.",
    }),
  },
  {
    template: "soccerschool",
    naam: naam("SOCCER SCHOOL"),
    dueOn: DUE,
    notes: brief({
      dmid: "DMID26-TEST07",
      exploitatie: "SOCCERSCHOOL",
      template: "soccer school",
      doelgroep: "Ouders van eerdere deelnemers (test)",
      optIn: "Soccer School",
      cta: "https://www.psv.nl/soccerschool",
      onderwerp: "⚽ Train mee in de voorjaarsvakantie",
      snippet: "Schrijf je kind nu in voor de trainingsdagen",
      copy: `
Hoi (voornaam),

In de voorjaarsvakantie organiseert de PSV Soccer School weer trainingsdagen voor jongens en meisjes van 6 tot en met 13 jaar.

Wat maakt deze trainingen bijzonder?
    Trainingen met thema's van PSV-spelers
    Een compleet dagprogramma van 09.15 tot 16.00 uur
    25% korting op een volgende Starclinic

Button: INSCHRIJVEN: https://www.psv.nl/soccerschool`,
      footer: "Je ontvangt deze e-mail omdat je hebt aangegeven dat je interesse hebt in de PSV Soccer School",
    }),
  },
  {
    template: "tours",
    naam: naam("TOURS"),
    dueOn: DUE,
    notes: brief({
      dmid: "DMID26-TEST08",
      exploitatie: "TOURS",
      template: "tours",
      doelgroep: "Gezinnen met kinderen (test)",
      optIn: "Tours",
      cta: "https://www.psv.nl/tours",
      onderwerp: "Ontdek het Philips Stadion met de PSV Kidstour",
      snippet: "Speciaal in de vakantie",
      copy: `
Hoi (voornaam),

Tijdens de vakantie gaan kinderen met de PSV Kidstour op ontdekkingstocht door het Philips Stadion.

Wat kun je verwachten?
    Speur naar items op je bingokaart
    Ontmoet Phoxy
    Een PSV-moment om nooit te vergeten

Button: RESERVEER JOUW PLEK: https://www.psv.nl/tours`,
      footer: "Je ontvangt deze e-mail omdat je hebt aangegeven dat je interesse hebt in PSV Tours",
    }),
  },
  {
    template: "psvplay",
    naam: naam("PSV PLAY"),
    dueOn: DUE,
    notes: brief({
      dmid: "DMID26-TEST09",
      exploitatie: "PLAY",
      template: "psv play",
      doelgroep: "PSV Play-kijkers (test)",
      optIn: "PSV Play",
      cta: "https://www.psv.nl/psv-play",
      onderwerp: "Nieuw op PSV Play",
      snippet: "De mooiste beelden van deze maand",
      copy: `
Deze maand op PSV Play: de beste goals, een kijkje achter de schermen bij de selectie en een nieuwe aflevering van de docuserie.

Button: BEKIJK OP PSV PLAY: https://www.psv.nl/psv-play

Button: MEER OVER PSV PLAY: https://www.psv.nl/psv-play`,
      footer: "Je ontvangt deze mail omdat je hebt aangegeven interesse te hebben in PSV Play.",
    }),
  },
  {
    template: "enquete",
    naam: naam("ENQUÊTE"),
    dueOn: DUE,
    notes: brief({
      dmid: "DMID26-TEST10",
      exploitatie: "MKT",
      template: "enquête",
      doelgroep: "Panelleden (test)",
      optIn: "Marktonderzoek",
      cta: "https://www.psv.nl/onderzoek",
      onderwerp: "Wat vind jij van de wedstrijdbeleving?",
      snippet: "Het invullen kost een paar minuten",
      copy: `
Hoi (voornaam),

We willen de wedstrijdbeleving in het Philips Stadion nog beter maken. Daarbij helpt jouw mening ons enorm.

Button: NAAR HET ONDERZOEK: https://www.psv.nl/onderzoek

Alvast bedankt voor je hulp!`,
      footer: "Je ontvangt deze e-mail omdat je hebt aangegeven deel te willen nemen aan marktonderzoeken en enquêtes van PSV.",
    }),
  },
  {
    template: "phoxy",
    naam: naam("PHOXY"),
    dueOn: DUE,
    notes: brief({
      dmid: "DMID26-TEST11",
      exploitatie: "FANCLUB",
      template: "phoxy",
      doelgroep: "Deelnemers Phoxy Stadionrondleiding (test)",
      optIn: "Phoxy Club",
      cta: "https://www.psv.nl/phoxy-club",
      onderwerp: "Bedankt voor je bezoek aan de rondleiding",
      snippet: "Vertel ons wat je ervan vond",
      copy: `
Hoi (voornaam),

Wat leuk dat je erbij was tijdens de Phoxy Stadionrondleiding! We horen graag wat je ervan vond.

Button: VRAGENLIJST: https://www.psv.nl/phoxy-club`,
      footer: "Je ontvangt deze mail omdat je lid bent van De Phoxy Club en aanwezig was bij de Phoxy Stadionrondleiding.",
    }),
  },
  {
    template: "fcpsvo12",
    naam: naam("FC PSV O12"),
    dueOn: DUE,
    notes: brief({
      dmid: "DMID26-TEST12",
      exploitatie: "FANCLUB",
      template: "fc psv o12",
      doelgroep: "Leden FC PSV tot 12 jaar (test)",
      optIn: "FC PSV",
      cta: "https://www.psv.nl/fcpsv",
      onderwerp: "Maak kans op een ontmoeting met de spelers",
      snippet: "Alleen voor leden van FC PSV",
      copy: `
Hoi (voornaam),

Als lid van FC PSV maak je kans om de spelers van PSV te ontmoeten na een training.

Button: IK WIL KANS MAKEN!: https://www.psv.nl/fcpsv`,
      footer: "Je ontvangt deze mail omdat je lid bent van FC PSV.",
    }),
  },
  {
    template: "fcpsvo16",
    naam: naam("FC PSV O16"),
    dueOn: DUE,
    notes: brief({
      dmid: "DMID26-TEST13",
      exploitatie: "FANCLUB",
      template: "fc psv o16",
      doelgroep: "Ouders van leden FC PSV tot 16 jaar (test)",
      optIn: "FC PSV",
      cta: "https://www.psv.nl/fcpsv",
      onderwerp: "Uw kind kan de spelers ontmoeten",
      snippet: "Alleen voor leden van FC PSV",
      copy: `
Hoi vader of moeder van (voornaam),

Als lid van FC PSV maakt uw kind kans om de spelers van PSV te ontmoeten na een training.

Button: IK WIL KANS MAKEN!: https://www.psv.nl/fcpsv`,
      footer: "Je ontvangt deze mail omdat je lid bent van FC PSV.",
    }),
  },
];
