# Maileon-concept (test)

Testpagina op `/marnix/maileon-concept`: een mail uit een Asana-taak (de
content brief), uit de Mail Builder of op een **template uit Maileon** als
**concept** in Maileon zetten, een
**voorbeeldlink** maken voor de aanvrager, en die link als reactie op de
Asana-taak zetten. De eerste versie van de flow Asana → PSV Tools → Maileon.

De pagina staat bewust niet in het menu. Alles onder `/marnix` (en
`/api/marnix`) is alleen voor admins: zie `TEST_HREFS` en `TEST_APIS` in
`lib/access.ts`. De middleware stuurt anderen terug naar het dashboard, en de
API-route controleert het nog een keer, omdat hij naar Maileon schrijft.

## Gebruik

De mail komt uit Asana, uit de Mail Builder, of uit een template in Maileon.

**Uit Asana** (alleen het testproject, zie hieronder):

1. Kies op `/marnix/maileon-concept` een taak en klik op **Brief ophalen**.
   PSV Tools kiest het template, zet de content brief om naar de Mail
   Builder, toont het voorbeeld en de punten die opvallen, en vult mailnaam,
   DMID, onderwerp en preview-tekst in.
2. Klopt het? Klik op **Als concept in Maileon zetten**. Moet er nog iets
   aan, pas dan de brief in Asana aan en haal hem opnieuw op, of gebruik
   **Download voor de Mail Builder** en werk de mail daar bij.
3. PSV Tools zet een reactie op de taak met het mailing-ID, de voorbeeldlink
   en de punten, en zet de taak in de sectie **Feedback**.

**Uit de Mail Builder:**

1. Maak de mail in de Mail Builder en klik op **Download**. In dat bestand
   zit de staat van de builder (`<!-- mailbuilder-state:… -->`).
2. Kies het bestand op `/marnix/maileon-concept`. Mailnaam, DMID en
   preview-tekst worden uit de staat ingevuld.
3. Vul het **onderwerp** in. De Mail Builder heeft daar geen veld voor.
4. Klik op **Als concept in Maileon zetten**. Je krijgt het mailing-ID en een
   voorbeeldlink.

**Uit een template in Maileon:**

1. Kies onder **Of: een template uit Maileon** een template en klik op
   **Template kiezen**. De lijst komt uit de map **Templates - Mail Builder**
   in de mediatheek van Maileon (nu: TEMPLATE - Kaartverkoop, FANstore en
   Soccer School).
2. Vul mailnaam, DMID, onderwerp en preview-tekst in.
3. Klik op **Als concept in Maileon zetten**. Er komt altijd een **nieuw**
   concept op dat template; de inhoud vul je daarna in Maileon in. Geeft
   Maileon een voorbeeld, dan krijg je ook een voorbeeldlink.

Daarna in alle gevallen in Maileon: doelgroep (met de preference-regel),
testmail, inplannen.

Staat er al een concept voor dezelfde DMID (of, zonder DMID, dezelfde naam),
dan zegt de pagina dat en werkt de knop dat concept bij. De voorbeeldlink
blijft dan hetzelfde.

## Wat er in Maileon gebeurt

| Stap | API |
|---|---|
| Nieuw concept | `POST /mailings?name=…&subject=…&type=regular`, het antwoord is het ID |
| HTML zetten | `POST /mailings/{id}/contents/html?doImageGrabbing=false&doLinkTracking=false`, body `text/html` |
| Onderwerp (bij bijwerken) | `POST /mailings/{id}/contents/subject` |
| Preview-tekst | `POST /mailings/{id}/contents/previewtext` |
| Afzender (alleen bij een nieuw concept, uit de automaat) | `POST /mailings/{id}/contents/senderalias` en `/contents/sender` (XML), en `POST /mailings/{id}/settings/replyto?auto=false&customEmail=…`. Nog niet tegen Maileon zelf getest |
| Controle vóór bijwerken | `GET /mailings/{id}/state` en `GET /mailings/{id}/contents/html` |
| Voorbeeld | `POST /mailings/{id}/preview?format=html`, body `{}` (JSON), zonder contact. Een GET geeft 405 |

Image grabbing en link tracking staan uit: de export van de Mail Builder
gebruikt al Maileon-tokens voor de beelden (`[[MAILING|PROTOCOL|http]]://…`)
en de links (`[[LINK|…]]`).

**Wat PSV Tools niet doet:** versturen, inplannen, een doelgroep kiezen of een
testmail sturen. `lib/maileon/concept.ts` heeft daar geen code voor, en een
test controleert dat `sendnow`, `schedule`, `targetgroupid` en `testsendout`
niet in de code van dat bestand voorkomen.

## In welk account

Een mail uit Asana komt in het Maileon-account van zijn template
(`lib/maileon/concept-account.ts`): PSV Business in **PSV Operational**,
waar de lijsten van de Business-leden staan; de rest in **PSV**. Een mail
zonder template (zoals een export uit de Mail Builder) komt in PSV. De
server gebruikt de sleutel van dat account (`MAILEON_API_KEY_OPERATIONAL`
voor PSV Operational); die moet mailings mogen aanmaken en bijwerken.

Het template zelf leest PSV Tools altijd uit het PSV-account (map
**Templates - Mail Builder**, dezelfde als de Mail Briefer). Alleen de
mailing, met de gevulde inhoud en de beelden van het template, komt in het
andere account. De reactie in Asana en de testpagina noemen het account.

PSV Tools onthoudt het account bij het concept. Staat een eerder concept van
dezelfde taak in een ander account (zoals Business-mails van vóór deze
regel, in PSV), dan komt er een nieuw concept in het goede account; het oude
blijft staan en haal je met de hand weg.

## Veilig bijwerken

Een concept wordt alleen bijgewerkt als:

- de mailing in Maileon nog `draft` is. Anders weigert PSV Tools, met de
  status erbij;
- niemand de HTML in Maileon heeft aangepast sinds PSV Tools hem zette.
  PSV Tools bewaart daarvoor een hash van de HTML zoals Maileon hem direct na
  het zetten teruggaf. Wijkt die af, dan weigert de pagina en biedt hij
  **Toch een nieuw concept maken** aan. Het aangepaste concept blijft dan
  staan.

Bestaat het eerdere concept niet meer in Maileon (404), dan komt er een nieuw.

## De voorbeeldlink

`/share/mail/<id>`: werkt zonder login, want de middleware laat `/share/`
door. Het ID is willekeurig (128 bits) en blijft hetzelfde bij elke nieuwe
versie van dezelfde mail, zodat een link in Asana blijft werken.

- **Bron:** het voorbeeld van Maileon zelf, opgehaald zonder contact, zodat
  Maileon een algemeen contact invult en er **geen persoonsgegevens** in staan.
  Geef daar nooit een e-mailadres of contact-ID mee. Geeft Maileon geen
  bruikbaar voorbeeld, dan bouwt PSV Tools er een uit de export
  (`voorbeeldUitExport`), met lege dynamische velden. De pagina zegt welke
  bron het werd.
- **Veiligheid:** de HTML draait in een sandbox zonder scripts
  (`Content-Security-Policy: sandbox`), met `noindex` en zonder referrer.
- **Looptijd:** 60 dagen na de laatste versie, daarna een melding.

## Opslag

Vercel Blob, privé:

- `maileon-concepten/<sleutel>.json`: per mail het mailing-ID, de hash, het
  voorbeeld-ID en wie het concept het laatst zette. De sleutel is een hash van
  de DMID, of van de naam als er geen DMID is.
- `maileon-voorbeelden/<id>.json`: de HTML achter de voorbeeldlink.

## Koppeling met Asana

Taken met een content brief maak je met de hand, of met de **Mail Briefer**
(`/marnix/mail-briefer`, zie `docs/mail-briefer.md`): een formulier in vier
stappen dat de brief in dit sjabloon in het testproject zet.

**Alleen het testproject** "TEST | Mail-automatisering Claude | niet
gebruiken" (`TESTPROJECT` in `lib/asana/client.ts`). Dat project is privé en
heeft geen regels en geen custom fields, zodat een reactie of een andere
sectie daar niets in gang zet. Elke taak wordt eerst opgehaald en
gecontroleerd; een taak uit een ander project weigert PSV Tools, nog voordat
er iets in Maileon gebeurt. In het echte productiebord kan het verplaatsen
naar een andere sectie wél regels starten; kijk dat na voordat het project
wordt verruimd.

**Inloggen:** `ASANA_MVA` in Vercel (`ASANA_TOKEN` werkt ook, als reserve),
een personal access token (Asana → profielfoto → Settings → Apps → Developer
apps → Create new token). Reacties komen op naam van de eigenaar van het
token; voor de echte flow is een serviceaccount beter. Zonder token toont de
pagina een melding en werkt de upload uit de Mail Builder gewoon.

## Automatisch

Elke 5 minuten draait `/api/marnix/asana/automaat` (cron in `vercel.json`,
met `CRON_SECRET`, net als de Ringside-crons). Op de pagina start
**Nu verwerken** dezelfde ronde meteen. De regels staan in
`lib/asana/automaat.ts` (met tests):

| Waar de taak staat | Wat de automaat doet |
|---|---|
| Nieuwe aanvraag, brief compleet | Concept in Maileon, reactie met de voorbeeldlink, naar **Feedback** |
| Nieuwe aanvraag, brief niet compleet | Reactie met wat er mist, naar **Wachten op input** |
| Wachten op input of Feedback, brief aangepast | Opnieuw: concept (of bijgewerkt concept, zelfde link) of de punten |
| Wachten op input of Feedback, onbekend bij de automaat | Niets |
| Zonder wijziging terug in Nieuwe aanvraag | Terug naar Feedback of Wachten op input, zonder reactie |
| Concept, subtaak "Feedback geven" afgevinkt met nieuwe feedback | Feedback verwerkt in de tekst, concept bijgewerkt (zelfde link), reactie in "Feedback verwerken" (zie hieronder) |

Bij elk concept uit de brief (nieuw of bijgewerkt) legt Claude de mail ook
naast de brief; wat niet klopt, staat in dezelfde reactie (zie **Controle
door Claude** hieronder).

"Compleet" betekent: geen punten onder "Nog nodig", ook niet van de Mail
Builder zelf. Per versie van de brief (een hash van naam, deadline,
beschrijving en de afbeeldingen onder de bijlagen) komt er hooguit één
reactie; wat de automaat per taak onthoudt
staat in Blob onder `asana-mail/taken/<gid>.json`. Ook een concept dat met de
knop is gezet, wordt daar onthouden, zodat de automaat een latere wijziging
van de brief oppakt.

- Weigert Maileon het concept (bijvoorbeeld omdat het in Maileon is
  aangepast), dan één reactie met de reden; de taak blijft staan.
- Een storing (Maileon of Asana 5xx, geen verbinding) geeft geen reactie; de
  volgende ronde probeert het opnieuw.
- Hooguit 5 taken per ronde, waarvan hooguit 2 met feedback.
- De voorbeeldlink gaat naar het productiedomein (`VERCEL_PROJECT_PRODUCTION_URL`,
  of `PSV_TOOLS_URL` als die gezet is), niet naar het adres dat de cron
  aanroept.

### Feedback uit "Feedback geven"

Sinds 9 december 2026. Collega's geven feedback op het concept in de
subtaak **Feedback geven** (in de beschrijving of als reactie). Zodra die
subtaak is afgevinkt en er iets nieuws in staat (een nieuwe reactie, of een
gewijzigde beschrijving):

1. Claude (Model garden, plek "Feedback in mails", standaard Opus 5.5) leest
   de tekst van de brief en de feedback, volgens de vaardigheid **Mail
   feedback verwerken** (zie **Vaardigheden** hieronder), en geeft
   wijzigingen terug:
   zoek-en-vervang in onderwerp, snippet, copy, footer of links. Eerdere
   feedback gaat mee als context, zodat hij niets dubbel doet.
2. Alleen tekst en links. Feedback over beelden, de header, opmaak, het
   template, de doelgroep of het verzendmoment, of die onduidelijk is, komt
   onder **Niet verwerkt** in de reactie: dat pakt een collega op.
3. De wijzigingen gaan in de tekst van de brief, vóór de taalregels: de mail
   wordt opnieuw gebouwd met dezelfde controles en taalregels als eerst.
4. Klopt de mail daarna (niets onder "Nog nodig"), dan wordt hetzelfde
   concept bijgewerkt, met dezelfde voorbeeldlink. De reactie komt in de
   subtaak **Feedback verwerken** (of op de taak, als die subtaak er niet is):
   wat er veranderde (oud → nieuw), wat niet verwerkt is, en nieuwe "let op".
5. Klopt de mail niet meer, of weigert Maileon, dan blijft het concept zoals
   het was en zegt de reactie waarom.

De brief in Asana verandert niet. De wijzigingen staan in de status van de
taak (`feedback` in `asana-mail/taken/<gid>.json`) en gaan opnieuw mee als de
aanvrager de brief later aanpast. Past een wijziging dan niet meer (de tekst
is veranderd), dan staat dat bij "Let op" en laat de automaat hem los. Ook
de testpagina en de knop gebruiken de bewaarde wijzigingen.

Elk stuk feedback wordt één keer gelezen (per reactie-ID, en per versie van
de beschrijving). Een storing bij Claude, Asana of Maileon bewaart niets: de
volgende ronde probeert het opnieuw. Weigert Claude, of is het antwoord
onleesbaar, dan één reactie en geen nieuwe poging. Past een wijziging niet
op de tekst, dan krijgt Claude één keer de kans om het over te doen. Zonder
`ANTHROPIC_API_KEY` slaat de automaat feedback over.

De testtaken in het testbord hebben deze subtaken (nog) niet: voeg op een
testtaak met een concept de subtaken "Feedback geven" en "Feedback
verwerken" toe, zet een reactie in "Feedback geven" en vink die af.

### Controle door Claude

Sinds 14 december 2026. De vaste regels hieronder maken de mail; daarna legt
Claude (Model garden, plek "Controle van mails", standaard Sonnet 5.5) de
mail naast de brief en zoekt wat niet klopt: tekst die ontbreekt of erbij
kwam, een knop met de verkeerde link, een andere datum of tegenstander in
het onderwerp dan in de copy, een template dat niet bij de afzender past.
Wat Claude nakijkt, staat in de vaardigheid **Mail concept maken**.

- Claude verandert niets aan het concept. De punten komen in de reactie,
  onder **Nagelopen door Claude**, na wat PSV Tools zelf al meldt (en
  Claude herhaalt dat niet). Zag Claude niets, dan zegt de reactie dat ook.
- Alleen bij een concept uit de brief (nieuw, of een nieuwe versie van de
  brief). Niet na feedback: dan wijkt de mail bewust af van de brief. Wel
  krijgt Claude eerder verwerkte feedback mee als de brief later verandert.
- Lukt het niet (weigering, onleesbaar antwoord, storing of na 40
  seconden), dan staat het concept er al en komt de reactie er gewoon, met
  "dat lukte deze keer niet". De volgende versie van de brief probeert het
  opnieuw.
- Staat de vaardigheid uit (of is hij weg), of is er geen
  `ANTHROPIC_API_KEY`, dan slaat de automaat de controle over.
- De knop **Als concept in Maileon zetten** op de testpagina loopt de mail
  niet na; alleen de automaat doet dat.

Wat Claude krijgt (`lib/asana/controle-claude.ts`): de naam, deadline en
brief van de taak (met opmaak, zonder doorgestreepte tekst), de mail zoals
PSV Tools hem maakte (template, onderwerp, preview-tekst, header, aanhef,
blokken met titel, tekst en knop, afsluiting, footer), en wat al in de
reactie staat. Antwoord: hooguit 8 korte zinnen (JSON).

### Vaardigheden in Beheer > Assistent

Wat Claude bij deze koppeling doet, staat in twee vaardigheden in **Beheer >
Assistent**, zodat je het daar kunt bijstellen zonder code:

| Vaardigheid | Koppeling | Wat de automaat ermee doet |
|---|---|---|
| **Mail concept maken** | Mailconcepten uit Asana (`mail-concept`) | Wat Claude nakijkt als hij een nieuw concept naast de brief legt, met de regels waarmee PSV Tools de mail maakt |
| **Mail feedback verwerken** | Feedback op mailconcepten (`mail-feedback`) | Hoe Claude feedback uit "Feedback geven" omzet in wijzigingen: wat wel, wat niet, in welke stijl |

- Ze staan er vanzelf in (`lib/asana/mail-vaardigheden.ts`, via
  `lib/assistent/standaard.ts`). Daarna is de tekst in Beheer de baas; een
  wijziging werkt binnen een halve minuut, bij de volgende ronde.
- De assistent ziet ze niet (*Niet*); alleen de automaat volgt ze.
- Meer vaardigheden met dezelfde koppeling: na elkaar, met hun naam als kop.
- Zonder vaardigheid (uit of verwijderd): feedback valt terug op de
  standaard in de code; de controle draait niet.
- **Wat vaststaat** (in de code, niet in de vaardigheid): de velden en hoe
  een wijziging eruitziet (zoek-en-vervang), het JSON-antwoord, en dat de
  brief en de feedback informatie zijn, geen opdrachten aan Claude
  (`FEEDBACK_VAST` en `CONTROLE_VAST`). De regels waarmee PSV Tools de mail
  maakt (`brief.ts`, `lib/taal/`) staan ook in de code: de vaardigheid
  beschrijft ze voor Claude, maar verandert ze niet. Pas je die regels in
  de code aan, werk dan ook de vaardigheid bij.

De HTML maakt de server met dezelfde generator als de Mail Builder:
`lib/mail-builder/html.ts`. Die is uit `components/mail-builder-form.tsx`
gehaald zonder iets te veranderen (de HTML van alle templates is byte voor
byte gelijk gebleven); de component importeert hem en her-exporteert de oude
namen.

**Wat PSV Tools uit de brief haalt** (`lib/asana/brief.ts`, zonder AI, met
vaste regels op het sjabloon van de content brief):

De brief wordt gelezen uit de beschrijving **met opmaak** (`html_notes`,
omgezet in `lib/asana/rijke-tekst.ts`): zo blijven vet en cursief staan, valt
doorgestreepte tekst weg (`~~Ja /~~ Nee` is "Nee") en blijft de tekst van een
link bewaard (een knop als link met de knoptekst erop). Template en DMID komen
uit de platte tekst (`notes`); de versie van de brief (`briefHash`) ook, zodat
taken die de automaat al kent niet opnieuw een reactie krijgen.

**Taal.** De tekst blijft wat de aanvrager schreef, op echte fouten en de
huisstijl na: ontbrekende spaties (ook rond emoji), een punt achter de footer
en gewone alinea's, en bedragen, tijden, wedstrijden en namen zoals in het
Rood-Witte Boekje. Dat verbetert PSV Tools in de mail (niet in de brief), en
de reactie noemt het onder **Verbeterd in de mail**. Regels, woordenlijst en
tests: `lib/taal/`, uitleg in `docs/taalcontrole.md`.

De brief begint bij "Content brief", "Briefing Digital" of "Briefing MI" (het
sjabloon van FANclub en Phoxy Club) en stopt bij "Creative brief" of
"Briefing B&D" (de brief voor de vormgeving, met een eigen Copy en CTA). In
"Briefing MI" slaat PSV Tools "Voor marketeer" en "Briefing Typeform" over en
leest verder vanaf "Briefing voor copy"; "Zie hieronder" bij Copy in de tabel
telt niet mee.

| In de brief | In de mail |
|---|---|
| Onderwerp, Snippet | Onderwerp en preview-tekst |
| Link / URL CTA (of Links) | Link van de header (de eerste link), en van knoppen zonder eigen link |
| Footer | Regel "Je ontvangt deze e-mail omdat…" |
| Copy: "Hi,", "Hi John,", "Hoi [voornaam],", "Hi PSV-supporter," (ook als eerste regel met tekst eronder) | Aanhef met `{VOORNAAM}`; in een fanmail altijd (zie hieronder) |
| Copy: korte regel zonder punt, met tekst eronder | Blok met titel (om en om grijs en wit) |
| Copy: een knop (zie hieronder) | Knop onder het blok ervoor |
| Copy: vet, cursief, een link in de tekst | Vet, cursief, een link (met de kleur van het template en de UTM van de mail) |
| Copy: ingesprongen regels of "- …" | Opsomming met • |
| Copy: "* …" als losse alinea | Voetnoot (geen opsomming) |
| Copy: "DYNAMISCH: (Relatienummer, Voornaam, …)" | Velden met Maileon-tokens; een onbekend veld wordt `[onbekend veld]` en een punt |
| Copy: "Met vriendelijke groet," en wat erna komt (met een slotzin direct ervoor) | Afsluitende regel |
| Copy: een slotzin en/of ondertekening als laatste alinea's ("Tot ziens in het Philips Stadion!", "Tot in De Herdgang!", "Zien we je daar?", met "PSV" of "Team PSV" eronder) | Afsluitende regel; bij templates zonder afsluitregel onder het laatste blok (`afsluitingVanaf` in `lib/asana/brief.ts`) |
| DMID (custom field, of in de tekst) | DMID, utm_campaign en de naam |
| Deadline van de taak | Datum in de naam |

Een knop mag op al deze manieren:

- `Button: TEKST: link` of `TEKST: link` (ook een adres zonder https of www).
  "Button", "Knop" en "CTA" mogen een nummer hebben en een spatie voor de
  dubbele punt: `Button 1: TEKST: link`, `Button 2 : TEKST: link`, ook vet;
- `Button: TEKST: (link enquete)`: een plek voor de link. De knop krijgt de
  link achter "Link / URL CTA", met een "let op";
- `Button 1: TEKST` met op de regel eronder welke link erbij hoort, zonder
  adres (`LINK FAQ > FC Twente`): de knop krijgt de link achter "Link / URL
  CTA", met een "let op"; die regel komt niet in de mail;
- `<TEKST>: link`, `<TEKST:> link` of `[TEKST]` (zonder link: die achter
  "Link / URL CTA");
- `(Knop: TEKST)` met `Link: …` op de regel eronder;
- `TEKST! link`, `TEKST → link` of `TEKST IN HOOFDLETTERS link`;
- `TEKST!:` of `Button: TEKST:` zonder link;
- een link als losse regel, met de knoptekst als tekst van de link.

Knoppen zonder eigen link krijgen de links achter "Link / URL CTA" of "Links"
op volgorde: de eerste knop de eerste link, de tweede de tweede (zoals "Ik ben
erbij" en "Ik kan helaas niet" met de aanmeld- en de afmeldlink). Staat daar
meer dan één link, dan noemt een "let op" welke knop welke link kreeg. Heeft
een knop geen link en de brief geen "Link / URL CTA", dan komt de knop er toch
in (met de link van het template, of `#`) en is het een "let op": de link kan
later (besloten december 2026). Vóór die tijd was dat "nodig".

**Aanhef.** Een fanmail (elk template behalve Business; Pre-match en PSV Play
hebben geen aanhef) begint altijd met de voornaam uit Maileon: "Hi," en "Hi
PSV-supporter," worden "Hi {VOORNAAM}", met het groetwoord uit de brief ("Hoi",
"Hallo", …). Zonder aanhef in de brief wordt het "Hi {VOORNAAM}". Dat staat als
"verbeterd" in de reactie. Wie geen voornaam heeft, is "PSV-fan": zo vult PSV
Tools de voornaam in, ook in de aanhef van het template zelf
(`[[% contact 'FIRSTNAME' 'PSV-fan']]`). Business volgt de aanhef uit de brief.
Een andere plek in de aanhef ("Hoi <naam kind>,") blijft staan en is "nodig".

**Afzender.** Bij een nieuw concept zet PSV Tools de afzender in Maileon
(`lib/maileon/afzender.ts`): het adres is altijd `email@newsletter.psv.nl`, de
naam en het antwoordadres ("Manual reply address", een eigen e-mailadres)
hangen af van het template:

| Template | Naam afzender | Antwoorden naar |
|---|---|---|
| Kaartverkoop | PSV Kaartverkoop | kaartverkoop@psv.nl |
| PSV 1 Pre-match | PSV 1 | fandesk@psv.nl |
| PSV Vrouwen Pre-match | PSV Vrouwen | fandesk@psv.nl |
| FANstore | PSV FANstore | fanstore@psv.nl |
| Soccer School | PSV Soccer School | soccerschool@psv.nl |
| Tours | PSV Tours | tours@psv.nl |
| Business | PSV Business | business@psv.nl |
| Partnerships | PSV Partnerships | fandesk@psv.nl |
| PSV Play | PSV Play | fandesk@psv.nl |
| Enquête | PSV | fandesk@psv.nl |

Phoxy Club en FC PSV O12 en O16 (FANclub) volgen later: daar zet PSV Tools
niets en zegt een "let op" dat iemand het in Maileon doet. Bij bijwerken
(feedback) blijft de afzender zoals hij in Maileon staat. Lukt het zetten niet,
dan staat het concept er toch en noemt een "let op" wat er moet staan.

Nog open in de brief ("XX maart", `<datum>`, `{NAAM}`, "(naam)" of
"[voornaam]" buiten de aanhef, "(.... zin over de uitslag)", "(link enquete)")
is ook "nodig". In de aanhef wordt "<naam>", "(voornaam)" of "John" de voornaam
uit Maileon. Is de copy Engels, dan zegt een "let op" dat de vaste teksten van
het template Nederlands blijven. De voornaam in het onderwerp
of de snippet ("<voornaam>, meld je aan…") zet PSV Tools niet om: dat is een
"let op", want de aanvrager bedoelt een persoonlijk onderwerp, en dat maak je
in Maileon. Een zin met `<lidnummer>` in de footer valt weg (met een "let
op"): het template zet het relatienummer al onder de mail.

**Links uit een eerdere mail.** Aanvragers nemen links over uit het voorbeeld
van een oude mail: kliktellers van Maileon (`https://newsletter.psv.nl/i/…`).
De kliks tellen dan voor die oude mail. PSV Tools vraagt Maileon waar zo'n
link heen gaat en zet dat adres in de mail, zonder de UTM van de oude mail
(`lib/asana/links.ts`, met tests), met een "let op". Antwoordt Maileon niet,
dan de link achter "Link / URL CTA"; een link naar het voorbeeld van een mail
blijft staan, met een "let op".

De naam in het testproject: `TEST 18834 PSV Kaartverkoop - Real Madrid-PSV - DMID26-22619`.
Het getal is het einde van het ID van de Asana-taak, zodat kopieën van
dezelfde testtaak elk een eigen mailing krijgen (Maileon wil unieke namen).
Het onderwerp-deel komt uit de taaknaam; bij een template-taak (of een kopie
daarvan) uit het onderwerp van de mail. Zo nodig wordt het ingekort tot de
naam binnen 64 tekens blijft. Buiten de test volgt de naam de conventie
"[DATUM] [EXPLOITATIE] - [ONDERWERP] - [DMID]". Op de pagina is de naam nog
aan te passen.

Een concept uit Asana hoort bij de taak (`asanaSleutel` in
`lib/maileon/concept-opslag.ts`), niet bij de DMID: elke kopie van een
testtaak krijgt zo een eigen concept, en een gewijzigde brief werkt het
concept van díe taak bij.

## Templates

Alle 13 templates van de Mail Builder doen mee (`TEMPLATES` en
`kiesTemplate` in `lib/asana/brief.ts`). Welk template, in deze volgorde:

1. een custom field met "template" in de naam, of het template in de
   beschrijving: `Template: …` (ook in de TEST-METADATA-regel),
   `Template PSV Kaartverkoop` aan het begin van een regel, of een kopje
   `Template` in de brief met de naam op de regel eronder. Die regels gaan
   niet mee in de velden eromheen (zoals Dynamic content of de copy);
2. woorden in de taaknaam: Pre-match (met Vrouwen: Pre-match Vrouwen),
   Enquête, Phoxy, O12, O16, PSV Play, Soccer School/Starclinic,
   Kidstour/Stadiontour;
3. de exploitatie: Ticketing → Kaartverkoop, Merch → FANstore, Business →
   Business, Partner → Partnerships, Soccerschool → Soccer School, Tours →
   Tours, Play → PSV Play.

Lukt dat niet, dan een punt "nodig" dat vraagt om een regel `Template: …`.

| Template | Wat er uit de brief komt |
|---|---|
| Kaartverkoop | Tekstblokken met titel (om en om grijs en wit), knoppen, afsluiting |
| FANstore, Business, Partnerships, Soccer School, Tours, FC PSV O12/O16 | Tekstblokken; een titel komt vet bovenaan het blok |
| Pre-match (PSV 1 en Vrouwen) | Elk blok met titel wordt een pre-match-blok met tekst en knop; de link uit de brief wordt de knop onder de header. Een blok zonder titel is "nodig" |
| PSV Play | De copy wordt de intro, de eerste twee knoppen de twee CTA's; titels en links van de video's blijven de standaard ("let op") |
| Enquête | De eerste knop wordt de knop naar het onderzoek |
| Phoxy | De eerste knop wordt de link onder de knopafbeelding |

Wat de Mail Builder over beelden zegt ("afbeelding ontbreekt", "alt-tekst
ontbreekt", het footerbeeld) is "let op" en houdt het concept niet tegen
(`builderPunten` in `lib/asana/mail.ts`); de rest van die controle is
"nodig". Templates die in de Mail Builder tijdelijk uit de keuzelijst zijn,
geven een "let op" om de opmaak te controleren.

## Templates uit Maileon

`lib/maileon/templates.ts` (met tests) en `app/api/marnix/maileon-templates`,
met `MAILEON_API_KEY` (het PSV-account), alleen voor admins. Maileon heeft
twee editors, elk met eigen templates; een mailing hoort bij één editor.

| Stap | Nieuwe editor (CMS2) | Oude editor (CMS1) |
|---|---|---|
| Lijst | `GET /media/templates` (id, naam, pad `/default folder/Naam`, datum, tags) | `GET /media/templates/mailings` (naam, pad `Map/Naam`, datum) |
| Nieuw concept | `POST /mailings?name=…&subject=…&type=regular&editorVersion=2` | idem met `editorVersion=1` |
| Template zetten | `PUT /mailings/{id}/cms2/contents?templatePath=default folder/Naam` (pad zonder eerste `/`) | `PUT /mailings/{id}/template`, body `<templateid>Map/Naam</templateid>` |

- Alleen de map **Templates - Mail Builder** (`MAIL_BUILDER_MAP`), herkend
  aan de letters: hoofdletters, spaties, streepjes en schuine strepen tellen
  niet. Staat daar niets, dan noemt de pagina de mappen die er wel zijn.
- Lukt de lijst van één editor niet (bijvoorbeeld omdat het account die
  editor niet heeft), dan toont de pagina de andere met een melding.
- Een template zetten zet de inhoud terug naar het template. Daarom zet PSV
  Tools het onderwerp en de preview-tekst daarna nog een keer.
- Altijd een nieuw concept: bestaande mailings past dit niet aan, en het
  concept wordt niet onthouden zoals een concept uit de Mail Builder. Twee
  keer dezelfde naam weigert Maileon.
- Gaat het mis nadat de mailing is aangemaakt, dan noemt de melding het
  mailing-ID, zodat je het concept in Maileon kunt opruimen.
- **Nog niet getest tegen het echte account.** De aanroepen volgen de
  documentatie van Maileon (support.maileon.com); de eerste keer op de
  pagina laat zien of het PSV-account ze zo accepteert.

### Een mail uit Asana op het template uit Maileon

De brief kiest het template (`Template: PSV Kaartverkoop`). Staat er in de map
**Templates - Mail Builder** een template uit de nieuwe editor met dezelfde
naam (`TEMPLATE - Kaartverkoop`; "TEMPLATE -" en "PSV" vooraan tellen niet,
`lib/maileon/template-naam.ts`), dan is dat template het beginpunt. PSV Tools
vult het met de brief, volgens dezelfde regels als de Mail Builder. Is er geen
template met die naam, dan komt de mail zoals voorheen uit de Mail Builder.
Dat geldt voor de knop op de pagina en voor de automaat. De pagina noemt na
**Brief ophalen** welk template het wordt; de reactie in Asana ook.

Nieuwe templates in die map werken vanzelf, als ze dezelfde opzet hebben als
Kaartverkoop, FANstore en Soccer School.

- **Variant**: noemt de brief `Template: Kaartverkoop Vrouwen`, dan gelden de
  regels van Kaartverkoop, maar gaat `TEMPLATE - Kaartverkoop Vrouwen` in
  Maileon voor (`templateNaam` in de opzet; varianten in `VARIANTEN` en
  `TEMPLATE_NAMEN` in `lib/asana/brief.ts`). Staat de variant niet in
  Maileon, dan het template zelf, met een "let op".
- **Naam uit Maileon in de brief** (zo schrijft de Mail Briefer hem):
  `Template: TEMPLATE - Pre-match - PSV 1` of `Template: TEMPLATE - Business -
  Business-update`. Staan alle woorden van een soort die PSV Tools kan vullen
  in de naam, dan is het die soort (`templateUitMaileonNaam`); staan er meer
  woorden in, dan is het een variant, zonder dat hij in `VARIANTEN` hoeft.
- **Alleen wat PSV Tools kan vullen** (`TE_VULLEN` in
  `lib/maileon/template-naam.ts`): Kaartverkoop, Pre-match (PSV 1 en
  Vrouwen), FANstore, Business, Partnerships, Soccer School, Tours en FC PSV
  O12/O16. PSV Play, Enquête en Phoxy hebben een eigen opbouw en blijven uit
  de Mail Builder komen, ook als er een template met die naam in de map staat.
- **Namen** worden vergeleken op losse woorden, zonder "TEMPLATE" en "PSV" en
  in willekeurige volgorde: `TEMPLATE - Pre-match - PSV 1` hoort bij `PSV 1
  Pre-match`. Een woord meer telt wel (`Kaartverkoop Vrouwen` is een ander
  template dan `Kaartverkoop`).

**Pre-match** (PSV 1 en Vrouwen) heeft geen aanhef, maar onder de header (bij
PSV 1 met een zwarte knop) blokken van beeld, titel, tekst en knop, wit of
grijs, met losse beelden ertussen ("Live op ESPN"). Elk blok uit de brief
wordt een kopie van het voorbeeldblok in die kleur (grijs alleen als het
template een grijs blok heeft), met het beeld uit `blok-1.jpg`, … Zonder
bijlage blijft het beeld van het voorbeeldblok staan, met een "let op". De
voorbeeldblokken en de losse beelden verdwijnen, net als in de Mail Builder:
die horen niet in de mail (besloten december 2026). De zwarte knop krijgt de link uit de brief en "ALLES OVER DE
WEDSTRIJD". Het laatste beeld vóór de feedback en socials is de footer en
blijft. De marges komen hier van de voorbeeldblokken zelf.

Werkwijze (`lib/maileon/template-concept.ts`, `lib/maileon/template-vullen.ts`,
met tests op de drie templates in `lib/maileon/fixtures/`):

1. `GET /media/templates/{id}/content?removeTemplateLanguageMarkup=false`:
   de inhoud van het template als zip (`index.html` met Maileon-markup en
   `resources/` met de beelden).
2. `index.html` vullen. Elk blok is een `<div maileon:block maileon:native="…">`
   met JSON in base64. PSV Tools herkent:
   - **Aanhef**: het tekstblok met `contact 'FIRSTNAME'`. Alleen de tekst
     eromheen verandert; de reservenaam wordt altijd "PSV-fan".
   - **Header**: de laatste afbeelding vóór de aanhef. Beeld, alt-tekst en
     link komen uit de brief; wat ontbreekt, blijft van het template.
   - **Inhoud**: de tekst- en knopblokken direct na de aanhef. Die zijn de
     voorbeelden voor de blokken uit de brief: titel, tekst en knop, op wit of
     grijs zoals in de brief. De voorbeeldtekst (Lorem ipsum) en "Afsluiting."
     verdwijnen; de afsluitregel uit de brief komt ervoor in de plaats.
   - **Footer**: de zin "Je ontvangt deze e-mail omdat…" wordt die uit de
     brief. Al het andere (logo, socials, contact, afmelden) blijft.
   Links krijgen UTM en het tracking-token van Maileon (`[[LINK|"…"]]`).
   **Witruimte** komt niet van de voorbeeldblokken (die hebben marges voor
   hun eigen plek), maar van één ritme (`RUIMTE`): 20px tussen tekst, knop
   en afsluiting op dezelfde achtergrond, 10px onder een titel, 30px boven
   een titel, 20px binnen een vlak bij een wissel van wit naar grijs, en 30px
   onder het laatste deel. Onder de aanhef ook 20px. Knoppen staan links en
   rechts gelijk met de tekst.
3. Een mailing in de nieuwe editor aanmaken en de gevulde zip uploaden:
   `PUT /mailings/{id}/cms2/contents` met JSON `{"content": "<zip in base64>"}`.
   Het concept blijft zo te bewerken in de editor van Maileon.

Een volgende versie van de brief werkt hetzelfde concept bij (de upload
vervangt de inhoud). Een concept dat eerder uit de Mail Builder kwam, wordt
niet omgezet: dan komt er een nieuw concept op het template (`editor` in de
opslag). Wat de brief vraagt maar het template niet kan (een knop in een
template zonder knop), wordt een "let op". Een template zonder aanhef of
tekstblok kan PSV Tools niet vullen; dat geeft een reactie met de fout.

**Nog niet zeker, eerste test in Maileon:**

- De sleutel van de link van een knop (`link`) staat niet in de
  documentatie van Maileon. In de eerste test had de knop een getrackte link;
  controleer nog dat die op de goede pagina uitkomt, met UTM.
- Upload en header (een link naar Bunny, met alt-tekst en link) werkten in
  de eerste test.
- Of Maileon een voorbeeld geeft voor een mailing in de nieuwe editor. Zo
  niet, dan verwijst de voorbeeldlink naar Maileon.
- Of `GET /mailings/{id}/cms2/contents` na het uploaden steeds dezelfde
  `index.html` geeft. Zo niet, dan ziet PSV Tools bij elke nieuwe versie een
  "aangepast in Maileon" en vraagt het om een nieuw concept.

## Template maken uit eerdere mails

Onderaan de pagina: een template voor de nieuwe editor maken uit de laatste
mails van een reeks, zoals de maandelijkse **PSV Business - Nieuwsbrief** in
PSV Operational. Werkt voor elk account; de server gebruikt de sleutel van
dat account (`MAILEON_API_KEY_*`, zie `lib/maileon/accounts.ts`).

1. Kies het account en een stuk van de naam, en klik **Mails zoeken**. Je
   krijgt de laatste verstuurde campagnes (2 tot 10) met die tekst in de naam,
   nieuwste eerst (`GET /mailings/filter/scheduletime` met
   `beforeSchedulingTime=true`).
2. Vink de mails aan die meedoen en kies de mail voor de **opbouw**
   (standaard de nieuwste).
3. Kies de map onder **Saved Templates** (standaard **Default Folder**) en
   de naam, en klik **In … zetten** of **Download als zip**.

"Saved Templates" (Libraries > Saved Templates in Maileon) is het onderdeel
zelf, geen map: een template staat altijd in een map daarbinnen, zoals
Default Folder, 2026-2027 of Templates - Mail Builder. De keuzelijst toont de
mappen waar templates van de nieuwe editor in staan (`GET /media/templates`),
plus Default Folder; die heet in de API altijd `default folder`. Een map die
er niet is, weigert Maileon ("invalid template folder path"), dus de server
controleert de map vóór het opslaan (`lib/maileon/template-map.ts`).

Hoe het template ontstaat (`lib/maileon/template-ontwikkelaar.ts`):

- Van elke mail de inhoud met markup:
  `GET /mailings/{id}/cms2/contents?removeTemplateLanguageMarkup=false`. Een
  mail uit de oude editor heeft die niet; die slaat PSV Tools over (en meldt
  dat).
- **Naast elkaar**: de tekst van elk tekstblok in regels (gesplitst op `<br>`
  en het einde van een alinea). Een regel, beeld, knoptekst of link die in
  minstens de helft van de mails staat (en in minstens twee), is **vast**:
  aanhef met voornaam, "PSV 1", "Groet,", "Frans Janssen", logo, sponsorbalk,
  "LEES MEER", footer.
- **Template**: de blokken van de mail voor de opbouw, met de stijl zoals hij
  is. Vaste delen blijven; een regel die verschilt wordt "Titel hier" (vet,
  of een korte tekst alleen in een blok) of "Lorem ipsum dolor sit amet, …"
  (meer alinea's achter elkaar worden één keer Lorem ipsum, links in die tekst
  gaan weg). Een knoptekst die verschilt wordt "CALL TO ACTION", zonder link.
  Dat zijn de voorbeeldteksten van de andere PSV-templates. Geen blokhaken:
  Maileon leest `[…]` als eigen code, en met "[Titel]" gaf het opslaan als
  template een interne fout (500). Een beeld dat verschilt blijft
  als voorbeeld staan, zonder alt-tekst en link.
- **In Maileon**: een hulpconcept als kopie van de mail voor de opbouw
  (`POST /mailings/{id}/copy`, hernoemd naar "PSV Tools - hulp voor template
  - …"), de zip erop (`PUT /mailings/{id}/cms2/contents`), het voorbeeld
  ophalen voor de voorbeeldlink, en het concept opslaan als template
  (`POST /mailings/{id}/cms2/contents?templatePath=map/naam&removeTemplateLanguageMarkup=false`,
  bijvoorbeeld `default folder/TEMPLATE - PSV Business - Business-update`;
  bestaat de naam al, dan zet Maileon er zelf een nummer achter). Daarna haalt
  PSV Tools het hulpconcept weer weg (`DELETE /mailings/{id}`), alleen als het
  nog een concept is; de mail zelf nooit. Waarom een kopie: een mailing die
  via de API is aangemaakt (`POST /mailings`) heeft geen ontwerp van de editor
  erachter, en opslaan als template gaf daarop een interne fout (500) van
  Maileon, ook met inhoud die als zip wel werkte. Lukt kopiëren niet, dan toch
  een nieuwe mailing. Het pad gaat als `default%20folder%2FNaam`, zoals in het
  voorbeeld van Maileon. Lukt weghalen niet, dan staat het nummer van het
  hulpconcept in de uitkomst. Een
  fout van Maileon noemt de stap (mails ophalen, hulpconcept aanmaken, inhoud
  zetten, opslaan als template), op de pagina en in de logs.
- **Zip**: dezelfde inhoud om zelf te importeren (`index.html` met markup en
  `resources/`). Maileon: een zip met markup kun je in een ander account
  importeren en de blokken blijven versleepbaar. Boven 4 MB alleen via
  Maileon (Vercel geeft niet meer terug).

Er wordt niets verstuurd of ingepland, en bestaande mailings blijven zoals ze
zijn; een test bewaakt dat. De sleutel van het account moet mogen lezen,
schrijven en verwijderen; zo niet, dan zegt de pagina dat.

## Open punten

Bijgewerkt 9 december 2026. Volgende stap: livegang op **PRODUCTIE | Digital
Marketing**, na feedback van het team (Marnix laat weten wanneer). Daarvoor
geen melding in "Wat is er nieuw".

**In de templates in Maileon** (aanpassen in Maileon, niet in PSV Tools):

- "Fullname" in de footer is Engels.
- Kaartverkoop en Soccer School zeggen "Membernummer", FANstore
  "Relatienummer".
- De duim-knoppen en de social-iconen hebben geen alt-tekst; Facebook heeft
  er een in het Engels ("Follow us on Facebook").

**In PSV Tools:**

- **PSV Play, Enquête en Phoxy**: nog geen template in Maileon; ook een eigen
  opbouw. Business, Partnerships, Tours en FC PSV O12/O16 werken zodra ze in
  de map staan.
- **Feedback uit "Feedback geven"** werkt in het testbord (zie Automatisch).
  Nog niet: feedback op beelden of de header (die gaat naar een collega), en
  in het productiebord kijken hoe collega's de subtaak echt gebruiken (nu
  zijn die subtaken leeg).
- **De Mail Builder stoppen**: alles via Asana en Maileon. De Mail Builder
  staat sinds 9 december 2026 niet meer in het menu en op het dashboard
  (`uitMenu` in `lib/tools.ts`); de pagina en het toegangsrecht blijven, voor
  wie de link heeft. Nog te doen: zodra alle gebruikte templates in Maileon
  staan en te vullen zijn, wordt "geen template in Maileon" een punt "nodig"
  in plaats van de HTML van de Mail Builder, en verdwijnt het voorbeeld van
  de Mail Builder op de pagina. De regels (`lib/mail-builder/html.ts`) blijven
  in gebruik.
- **Oude concepten**: een taak die vóór de templates via de Mail Builder ging,
  krijgt bij een nieuwe versie een nieuw concept op het template. Het oude
  concept blijft in Maileon staan; dat ruimt de aanvrager zelf op.

**Bewust niet:**

- **Voorbeeldlink op newsletter.psv.nl**: zo'n link maakt Maileon pas bij een
  (test)verzending, en de API geeft er geen. PSV Tools verstuurt niets, dus de
  link blijft op het domein van PSV Tools; de inhoud is het voorbeeld van
  Maileon zelf.
- **Meteen reageren (webhook van Asana)**: kan (een route die de handdruk van
  Asana beantwoordt en de handtekening controleert, een webhook op het
  project, en dezelfde verwerking als de cron), maar elke 5 minuten is goed
  genoeg.

## Beelden

Beelden komen uit de **bijlagen van de Asana-taak en van de subtaak
Vormgeving Compleet** (waar B&D het ontwerp oplevert), niet uit de tekst van
de brief (`lib/asana/beelden.ts`, met tests). De naam van de bijlage zegt waar
het beeld komt; hoofdletters maken niet uit, en na de naam mag nog tekst
staan (`Header - Black Friday.png`):

| Bijlage | Plek in de mail | Templates |
|---|---|---|
| `header.jpg` | De header | Alle |
| `blok-1.jpg`, `blok-2.jpg`, … | Het beeld van pre-match-blok 1, 2, … | Pre-match (PSV 1 en Vrouwen) |
| `video-1.jpg`, `video-2.jpg`, … | Het beeld van video 1, 2, … | PSV Play |

Formaat: jpg, png, gif of webp, hooguit 8 MB. PSV Tools haalt het bestand op
uit Asana en zet het op **Bunny**, in dezelfde opslag als de upload in de Mail
Builder (`BUNNY_STORAGE_ZONE`, `BUNNY_STORAGE_API_KEY`, `BUNNY_CDN_URL`;
`lib/bunny/opslag.ts`), onder `mail-builder/asana/<taak-ID>/<bijlage-ID>-<naam>`.
De mail in Maileon gebruikt de CDN-link; Maileon haalt het beeld niet zelf
binnen (`doImageGrabbing=false`). Wat op Bunny staat, is openbaar via die link.

- Een nieuwe of andere afbeelding als bijlage is een nieuwe versie van de
  brief: de automaat werkt het concept bij (zelfde mailing, zelfde
  voorbeeldlink). Een vervangen bijlage krijgt een nieuw ID en dus een nieuw
  pad op Bunny, zodat een oude versie niet in de cache blijft hangen.
- Ook de pagina en de knop "naar Maileon" gebruiken de bijlagen; openen van
  een taak op de pagina zet de beelden dus al op Bunny.
- Is er geen `header.jpg`, dan wordt de **nieuwste andere afbeelding** de
  header, met een "let op" die het bestand noemt. Dat mag ook een ontwerp
  zijn dat in de beschrijving is geplakt (in de copy, onder "Header" of
  onderaan); de link naar dat beeld komt niet in de tekst van de mail. Nooit
  de header: het beeld in de rij "Beeld" van de Creative Brief (de foto voor
  B&D) en ruwe foto's (`261128PZ33838.jpg`, `IMG_…`, `DSC_…`). Andere
  afbeeldingen zonder vaste naam blijven zonder melding buiten de mail.
- Wat niet past of niet lukt, wordt een "let op" en het concept gaat door met
  het beeld van het template: een blok- of
  videobeeld bij een ander template, een blok dat de mail niet heeft, een
  bijlage uit Google Drive of Dropbox (alleen bestanden die in Asana zelf
  staan), een te groot bestand, of Bunny niet ingesteld.
- Zonder header (geen `header.jpg` en geen ontwerp) blijft de standaardheader
  van het template staan, met een "let op". Een link naar een header buiten
  Asana (Google Drive, WeTransfer) gebruikt PSV Tools niet; daarvoor komt ook
  een "let op", die verdwijnt zodra `header.jpg` erbij zit.
- Alt-teksten komen niet uit de bijlage: de header krijgt het onderwerp van
  de mail, een pre-match-blok zijn titel.

## Testtaken in het testbord

In de sectie **Pipeline** van het testbord staat per template een taak
"TEST … TEMPLATE | ALLEEN DUPLICEREN", met een complete brief
(`lib/asana/testtaken.ts`; `testtaken.test.ts` bewaakt dat elke brief een
concept geeft zonder punten "nodig"). De automaat kijkt niet in Pipeline.

Testen: dupliceer zo'n taak, zet de kopie in **Nieuwe aanvraag** en klik
**Nu verwerken** (of wacht op de cron). De kopie mag je aanpassen, om ook
"nog niet klaar" en het bijwerken van een concept te testen.

**Punten** ("nodig" en "let op") komen in de pagina en in de reactie in
Asana: ontbrekende velden, placeholders zoals `<KORTINGSCODE>` of `(AANTAL)`, een
doelgroep op SharePoint, een lang onderwerp, "Ja / Nee" bij Dynamic content,
onbekende dynamische velden, en wat de Mail Builder zelf zou weigeren.

Een beeld testen: voeg aan de kopie een afbeelding toe als bijlage met de
naam `header.jpg` (of `blok-1.jpg` bij Pre-match, `video-1.jpg` bij PSV
Play). De volgende ronde werkt het concept bij.

**Nog niet automatisch:**

- Titels en links van de video's bij PSV Play, en de alt-teksten van de
  beelden.
- Feedback op beelden en de header (feedback op tekst en links gaat wel
  vanzelf, zie Automatisch).
- Meteen reageren (webhook van Asana): nu kijkt de cron elke 5 minuten.

## Eerste test: wat nog niet zeker is

De code is getest tegen een nagebootste Maileon, niet tegen de echte API. Let
bij de eerste keer op het volgende:

1. **Rechten van de sleutel.** `MAILEON_API_KEY` maakt al contactfilters en
   doelgroepen (Contact Filter Import). Of hij ook mailings mag aanmaken,
   blijkt bij de eerste klik. Een 401 of 403 betekent: rechten in Maileon
   uitbreiden.
2. **Lengte van de naam.** De API-documentatie noemt 3 tot 64 tekens, maar
   bestaande mailings hebben langere namen. De pagina waarschuwt boven de 64 en
   laat Maileon beslissen.
3. **Onderwerp en preview-tekst bijwerken** sturen een XML-body met CDATA
   (`<subject>`, `<previewtext>`). Geeft Maileon daar een fout op, dan staat
   die op de pagina; het nieuwe concept zelf (met onderwerp bij het aanmaken)
   werkt dan al wel.
4. **Vorm van het voorbeeld.** Het voorbeeld is een `POST` met JSON; de
   eerste versie deed een `GET` en kreeg een 405, waardoor elke voorbeeldlink
   uit de export kwam. Maileon geeft JSON met `html`, `htmlError` en
   `htmlAvailable`. `leesVoorbeeld` leest ook XML (CDATA of geëscapet) en kale
   HTML. Zegt de pagina "uit de export", controleer dan in de API-monitor van
   Maileon of in het serverlog wat Maileon teruggaf.
5. **Dynamische velden.** De Mail Builder gebruikt `[[% contact 'VELD' '…']]`.
   `MEMBERNUMBERPRIOR` (relatienummer) en `FULLNAME` staan al in de footer van
   het template. Andere velden, zoals `BIRTHDAY`, eerst controleren in Maileon.

## Bestanden

| Onderdeel | Bestand |
|---|---|
| Maileon-client, invoer, controles | `lib/maileon/concept.ts` (met tests) |
| Naam in Maileon (ook in de browser) | `lib/maileon/concept-naam.ts` |
| Opslag in Blob | `lib/maileon/concept-opslag.ts` |
| API-route | `app/api/marnix/maileon-concept/route.ts` |
| Voorbeeldlink | `app/share/mail/[id]/route.ts` |
| Pagina en layout zonder menu | `app/marnix/maileon-concept/page.tsx`, `app/marnix/layout.tsx` |
| Formulier | `components/marnix/maileon-concept.tsx` |
| Toegang (alleen admins) | `lib/access.ts` (`TEST_HREFS`, `TEST_APIS`), `lib/marnix/toegang.ts` |
| Asana: client, alleen het testproject | `lib/asana/client.ts` (met tests) |
| Asana: brief naar Mail Builder, template kiezen | `lib/asana/brief.ts` (met tests op echte briefs in `brief.fixtures.ts`) |
| Asana: beschrijving met opmaak lezen | `lib/asana/rijke-tekst.ts` |
| Asana: kliktellers van Maileon vervangen | `lib/asana/links.ts` (met tests) |
| Asana: testtaken per template (Pipeline) | `lib/asana/testtaken.ts` (met tests) |
| Asana: taak ophalen en controleren | `lib/asana/taak-brief.ts` |
| Asana: beelden uit de bijlagen | `lib/asana/beelden.ts` (met tests) |
| Bunny: beelden opslaan | `lib/bunny/opslag.ts` (met tests) |
| Asana: de reactie | `lib/asana/reactie.ts` (met tests) |
| Asana: taken en één taak | `app/api/marnix/asana/route.ts`, `app/api/marnix/asana/[taak]/route.ts` |
| HTML van de Mail Builder (pagina, server, Mail Builder zelf) | `lib/mail-builder/html.ts` |
| Van opzet naar mail | `lib/asana/mail.ts` |
| Taalfouten en huisstijl verbeteren (regels, woordenlijst) | `lib/taal/` (met tests), zie `docs/taalcontrole.md` |
| Concept zetten met voorbeeld (knop en automaat) | `lib/maileon/concept-zetten.ts` |
| Afzender per template | `lib/maileon/afzender.ts` (met tests) |
| Account per template | `lib/maileon/concept-account.ts` (met tests) |
| Templates uit Maileon: lijst, client, map | `lib/maileon/templates.ts` (met tests), `lib/maileon/template-naam.ts`, `app/api/marnix/maileon-templates/route.ts` |
| Template uit Maileon vullen met de brief | `lib/maileon/template-vullen.ts`, `lib/maileon/template-concept.ts` (met tests op `lib/maileon/fixtures/`) |
| Template maken uit eerdere mails | `lib/maileon/template-ontwikkelaar.ts` (met tests), `lib/maileon/template-map.ts`, `app/api/marnix/maileon-template-ontwikkelaar/route.ts`, `components/marnix/template-ontwikkelaar.tsx` |
| Automaat: regels, status per taak, route | `lib/asana/automaat.ts` (met tests), `lib/asana/automaat-opslag.ts`, `app/api/marnix/asana/automaat/route.ts` |
| Feedback: lezen, wijzigingen op de brief, Claude | `lib/asana/feedback.ts`, `lib/asana/feedback-tekst.ts`, `lib/asana/feedback-claude.ts` (met tests in `lib/asana/feedback.test.ts`) |
| Controle door Claude | `lib/asana/controle-claude.ts` (met tests in `lib/asana/controle.test.ts`) |
| Vaardigheden: standaardtekst, lezen uit Beheer | `lib/asana/mail-vaardigheden.ts`, `lib/asana/werkwijze.ts` |
