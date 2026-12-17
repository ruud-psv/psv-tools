# Paid Ads-assistent via de MCP-server van Meta (test)

Testpagina op `/yves/paid-ads` voor advertentieaccount **PSV**
(`act_1062594023819316`), met vijf tabbladen:

- **Vandaag** (hier opent de pagina): de werklijst van de dag. Elke ochtend
  maakt een vaste taak de analyse; per regel beslis je: doorvoeren, zelf
  gedaan of afwijzen. Zie "Vandaag en de werklijst" hieronder.
- **Assistent**: een chat die rapporteert, aanbevelingen geeft en
  **concepten** klaarzet (campagnes, advertentiesets en advertenties die uit
  staan). Een wijziging aan iets wat al bestaat zet hij klaar als
  **voorstel**: een kaartje met Doorvoeren en Afwijzen. Zelf wijzigt hij
  niets; daar heeft hij geen tool voor.
- **Advies opdrachtgever**: uit dezelfde analyse, per campagne adviezen voor
  de collega die de campagne aanvroeg (nieuwe creatives, budget, extra copy),
  met een kopieerknop.
- **Logboek**: alles wat via de pagina is aangemaakt of aangepast.
- **Tools bij Meta**: de tools die Meta aanbiedt, naast de allowlist.

Een bestaand item wijzigen kan alleen met **Doorvoeren** bij een
aanbeveling of voorstel: een admin keurt elke wijziging goed, en PSV Tools
voert precies die wijziging uit.

De pagina staat bewust niet in het menu. Alles onder `/yves` (en `/api/yves`)
is alleen voor admins: zie `TEST_HREFS` en `TEST_APIS` in `lib/access.ts`. De
middleware stuurt anderen terug naar het dashboard, en de API-routes
controleren het nog een keer (`alleenAdmins` in `lib/marnix/toegang.ts`),
omdat wie de route kan aanroepen concepten in het advertentieaccount kan
zetten.

## Hoe het werkt

```
Browser (/yves/paid-ads)  →  /api/yves/paid-ads  →  Claude API  →  mcp.facebook.com/ads
   chat                       (token + key)          (agent)         (advertentieaccount PSV)
```

De route stuurt het gesprek naar de Claude API met de **MCP-connector**
(`mcp_servers` + `mcp_toolset`, beta `mcp-client-2025-11-20`). Claude roept
de tools van Meta zelf aan; PSV Tools bouwt voor het gesprek geen eigen
MCP-client. Het token van Meta gaat alleen van onze server naar de API, nooit
naar de browser. Bij lange reeksen aanroepen pauzeert de API
(`stop_reason: "pause_turn"`); de route stuurt het antwoord dan terug en laat
Claude verdergaan (maximaal 5 keer).

Het antwoord komt binnen terwijl het model werkt. Bij elk antwoord toont de
pagina welke tools van Meta zijn aangeroepen en of dat lukte; een melding van
Meta (bijvoorbeeld een geblokkeerde actie) staat erbij.

Elke aanroep komt met het e-mailadres en de invoer (ingekort) in de logs van
Vercel (`[yves/paid-ads]`), zodat te zien is wie wat liet doen.

Het model is de plek **Meta Ads-assistent (test)** in Beheer > Model garden
(standaard Claude Sonnet 5.5, effort medium).

## Concepten en aanbevelingen

De afspraken staan in de instructie van de route (`INSTRUCTIES` in
`app/api/yves/paid-ads/route.ts`):

- **Concepten**: de assistent zet campagnes, advertentiesets en advertenties
  klaar die uit staan.
- **Voorstellen**: een bestaand item (ook een concept) wijzigt hij niet:
  `ads_update_entity` staat niet op zijn allowlist. Vraagt iemand om een
  wijziging, of zegt hij ja op een aanbeveling, dan leest de assistent het
  item en roept hij de eigen tool `wijziging_voorstellen` aan. Die wijzigt
  niets: PSV Tools controleert het voorstel (`maakVoorstel` en
  `controleerToolArgumenten` in `lib/yves/analyse.ts`, dezelfde grenzen als
  Doorvoeren), bewaart het, en toont het als kaartje onder het antwoord.
  Valt het buiten de grenzen, dan krijgt het model de reden terug en zegt
  het dat je het zelf in Ads Manager doet. Het invoerschema van
  `ads_update_entity` haalt de route bij Meta op (een uur bewaard); is Meta
  even niet bereikbaar, dan werkt de chat zonder voorstellen.
  Voorstellen staan ook in de werklijst op het tabblad Vandaag, zodat je ze
  niet kwijtraakt als je de chat sluit.
- **Aanbevelingen** gaan over advertentiesets die nu lopen en langer dan
  `LEERFASE_DAGEN` (10) dagen online staan, de leerfase uit de afgesproken
  aanpak (`lib/paid-ads/methode.ts`). Per advertentieset: wat hij ziet, wat
  hij aanraadt en waarom, volgens de vaardigheid "Paid Ads optimaliseren"
  en met de benchmarks per exploitatie (zie
  [Werkwijze en benchmarks](#werkwijze-en-benchmarks)). Hij voert ze niet
  zelf uit.

Dat de chat niets wijzigt is een harde grens, geen afspraak met het model: hij
heeft de tool er niet voor. Alleen de knop Doorvoeren wijzigt iets.

## Analyse: aanbevelingen en advies voor de opdrachtgever

Elke ochtend maakt een vaste taak de analyse (zie "De analyse van elke
ochtend"). Op het tabblad **Vandaag** (of **Advies opdrachtgever**) start je
er ook zelf een, eventueel alleen voor campagnes met een bepaalde tekst in de
naam. Beide gebruiken `maakAnalyse` in `lib/yves/analyse-maken.ts`, in drie
stappen:

1. **De cijfers, zoals het Paid Ads-dashboard** (`lib/yves/advertentiesets-ophalen.ts`).
   Met dezelfde koppeling (`META_ADS_ACCESS_TOKEN`, de functies
   `fetchMetaKern`, `fetchMetaAdSetInstellingen` en `fetchMetaAdSetTotaal` in
   `lib/paid-ads/connectors/meta.ts`) en dezelfde definities (`derive`). Per
   advertentieset die aan staat en langer dan `LEERFASE_DAGEN` (10) dagen
   loopt:
   - de instellingen: budget en waar het staat (advertentieset of campagne),
     biedstrategie, optimalisatie, dagen online, totaal besteed;
   - de cijfers over de laatste 10 volledige dagen (tot en met gisteren) en
     de 10 dagen daarvoor: besteding, resultaten, CPA, CTR, frequentie, CPM,
     ROAS;
   - het CPA-doel van de exploitatie, zoals collega's het in het dashboard
     instellen (`lib/paid-ads/doelen-store.ts`), en hoeveel de CPA erboven of
     eronder zit. Is er voor die exploitatie en fase een eigen resultaat
     afgesproken (zie [Eigen resultaten](#eigen-resultaten)), dan telt het
     CPA-doel van die afspraak;
   - de advertenties die aan staan (maximaal 6, grootste besteding eerst).

   Advertentiesets in de leerfase (10 dagen of korter) staan apart onder
   **STARTCONTROLE**, met alleen de levering: dagen online, budget,
   besteding en hoeveel procent dat is van wat het budget in die dagen zou
   uitgeven (`benutting`), resultaten, CTR en frequentie. De piek ligt bij
   de start; het model geeft daar geen oordeel over de CPA, maar wel een
   aanbeveling ("Start: …", zelf doen) als de levering niet op gang komt:
   minder dan de helft van het budget uitgegeven, of na minstens 3 dagen en
   meer dan een dagbudget besteed nog geen enkel resultaat. Afgelopen
   advertentiesets doen niet mee.

   De regels staan in `lib/yves/advertentiesets.ts` (met tests). Leest Paid
   Ads een ander account dan de assistent, dan stopt de analyse met een
   melding. Is er niets te beoordelen, dan ook, zonder model.
2. **Het model** (plek **Meta Ads-analyse (test)** in de Model garden,
   standaard Claude Opus 5.5, effort medium) krijgt die tabel en schrijft een
   analyse. Het haalt de cijfers niet opnieuw op; de **leestools** van Meta
   (`META_MCP_LEES_TOOLS`) gebruikt het alleen voor wat niet in de tabel
   staat. Het kan in deze stap niets wijzigen. Het volgt de werkwijze en
   vergelijkt met de benchmark van dezelfde exploitatie (zie
   [Werkwijze en benchmarks](#werkwijze-en-benchmarks)). Daarvoor haalt de
   route ook het invoerschema van
   `ads_update_entity` bij Meta op, zodat het model voor een wijziging de
   exacte argumenten kan geven.
3. **Omzetten naar JSON**: een tweede aanroep zonder tools
   (`ANALYSE_SCHEMA` in `lib/yves/analyse.ts`). `leesAnalyse` controleert het
   resultaat. De cijfers uit stap 1 komen bij elke aanbeveling
   (`cijfersVoor`), voor de werklijst.

De analyse wordt bewaard; je ziet steeds de laatste.

**Aanbevelingen** zijn voor het paid-team, per advertentieset. Een aanbeveling
is "Doorvoeren kan" als hij met `ads_update_entity` kan en binnen de grenzen
van de knop valt. Anders is hij "Zelf in Ads Manager". De harde grens staat
in `leesToolArgumenten` (`lib/yves/analyse.ts`, met tests):

- een numeriek `entity_id`;
- status alleen naar `PAUSED`, en nergens de waarde `ACTIVE`: de knop zet
  nooit iets aan, en archiveert of verwijdert niets;
- niets over doelgroep (`targeting`, `audience`), creative, publiceren of
  activeren.

Budget mag (in centen: Meta rekent in de kleinste eenheid van de valuta), net
als bijvoorbeeld naam, planning of biedstrategie. Het model krijgt dezelfde
grenzen in woorden (`DOORVOER_GRENZEN` in `lib/yves/meta-mcp.ts`).

Per aanbeveling beslis je zelf:

- **Doorvoeren**: je ziet precies wat er naar Meta gaat (ook in het
  bevestigingsvenster) en bevestigt. Daarna
  roept PSV Tools zelf `ads_update_entity` aan met die argumenten
  (`app/api/yves/paid-ads/aanbevelingen/route.ts`), zonder model ertussen.
  Weigert Meta, dan staat de aanbeveling op "Mislukt" met de melding van
  Meta, en kun je het opnieuw proberen of het zelf doen.
- **Zelf gedaan**: je hebt het zelf in Ads Manager aangepast.
- **Afwijzen**: niet doen.

Bij elk besluit staan wie en wanneer.

**Advies voor de opdrachtgever** gaat per campagne over wat de opdrachtgever
moet beslissen of aanleveren: nieuwe creatives (bij advertentiemoeheid),
meer of minder budget, extra copy (met voorstellen), doelgroep of planning.
In gewone taal, zonder interne ID's. **Kopieer voor opdrachtgever** zet de
tekst klaar om in een mail of Asana-taak te plakken (`adviesTekst`).

## Eigen resultaten

Waar het Paid Team per exploitatie en fase een eigen resultaat afsprak (zoals
"Tours | bestel nu" bij de conversiecampagnes van Museum & Tours), telt de
Meta-koppeling dat als resultaat, in het Paid Ads-dashboard en in de
analyse hier. Hoe dat werkt en waar de afspraken staan:
[Wat als resultaat telt](naamconventie-paid-ads.md#wat-als-resultaat-telt).

Voor de assistent komt daar bij:

- Het CPA-doel van de definitie (€ 4 voor Tours | bestel nu) gaat voor het
  CPA-doel van de exploitatie uit het dashboard, dat voor alle fases samen
  geldt.
- De tabel voor het model noemt de afspraak, met de referentie van het Paid
  Team (tot en met 15 december 2026: € 2.400, 1.044 gebeurtenissen, € 2,30
  per checkout). Is er breder geteld (elke `InitiateCheckout`), omdat de
  koppeling de aangepaste conversie niet vond of omdat hij in een van de
  twee periodes nog niet bestond, dan zegt de tabel dat erbij.
- De werklijst toont bij die advertentiesets "CPA per "Tours | bestel nu"".
- De chat krijgt de afspraak in zijn instructies, en zoekt het ID zelf op met
  `ads_get_customconversions`.

## Werkwijze en benchmarks

**Werkwijze.** Hoe de assistent beoordeelt en optimaliseert, staat in de
vaardigheid **Paid Ads optimaliseren** (Beheer > Assistent, koppeling
"Paid Ads-optimalisatie"). Het Paid Team past hem daar aan, zonder code. De
analyse van elke ochtend en de chat lezen hem bij elke keer
(`optimalisatieWerkwijze` in `lib/yves/optimalisatie.ts`); staat hij uit of
is hij weg, dan geldt de standaard (`lib/yves/optimalisatie-standaard.ts`).
Die standaard is vertaald uit de instructie van de vraagfunctie van het Paid
Ads-dashboard en de afgesproken aanpak (`METHODE_TEKST`), maar voor het Paid
Team zelf: vergelijken alleen binnen dezelfde exploitatie, fase en team,
toetsen aan CPA-doel én benchmark, de koopredenen, het testbudget en de
frequentie. De harde regels (wat de assistent mag wijzigen, de vorm van het
antwoord) blijven in de code. Het dashboard zelf houdt zijn eigen instructie.

**Benchmarks.** Wat het account gewoonlijk haalt, per exploitatie en fase,
en bij Ticketing conversie per team (`lib/yves/benchmarks.ts`, met tests):
over de laatste 90 volledige dagen de CPA (met het eigen resultaat, zoals
Tours | bestel nu), CTR, CPC, CPM, conversie, frequentie en ROAS, en de CPA
per advertentieset in kwarten (beste kwart, mediaan, slechtste kwart; vanaf
vier advertentiesets met minstens € 50 besteed en een resultaat).

- De ochtendanalyse berekent ze één keer per dag (`actueleBenchmarks` in
  `lib/yves/benchmarks-ophalen.ts`) en bewaart ze in
  `yves-paid-ads/benchmarks.json`. Lukt berekenen niet, dan gelden die van
  een eerdere dag.
- In de tabel voor het model staat bij elke advertentieset de benchmark van
  zijn eigen groep. De chat krijgt alle benchmarks in zijn instructies; vraag
  hem bijvoorbeeld "Wat zijn de benchmarks voor Kaartverkoop?".

## Learnings

Wat werkt per exploitatie, bij doelgroepen en visuals (`lib/yves/learnings.ts`,
met tests). De analyse van elke ochtend stelt learnings voor (deel 4 van de
analyse, `LEARNINGS_SCHEMA`): hooguit drie per exploitatie, met onderbouwing.
Het Paid Team keurt ze goed (eventueel aangepast) of wijst ze af op het
tabblad **Learnings**; goedgekeurde kun je later verwijderen. Goedgekeurde
learnings krijgen de analyse en de chat elke keer mee, onder de werkwijze;
de analyse herhaalt ze niet en zegt het als de cijfers er nu tegenin gaan.
Zo groeit de kennis zonder dat iemand de vaardigheid zelf herschrijft.

Opslag: `yves-paid-ads/learnings.json` (met de ETag). Een voorstel waar
niemand over besliste, en een afgewezen learning, verdwijnen na 30 dagen;
hetzelfde voorstel twee keer wordt één. Hoogstens 100 goedgekeurde.

## CPA-doelen per team (Kaartverkoop)

Voor conversiecampagnes van Ticketing (Kaartverkoop) verschilt het CPA-doel
per team (`CPA_TEAM_DOELEN` in `lib/paid-ads/cpa-doelen.ts`, met tests):

| Team | CPA-doel | Herkend aan |
|---|---|---|
| PSV Vrouwen | € 2,11 | "Vrouwen" in de naam van campagne of advertentieset |
| Jong PSV | € 1,53 | "Jong PSV" in de naam van campagne of advertentieset |
| PSV 1 | € 3,19 | de rest |

In de analyse gaat dit doel voor het CPA-doel van Ticketing uit het
dashboard; de tabel voor het model noemt per advertentieset het team, en de
werklijst toetst de CPA eraan. De chat krijgt de doelen in zijn
instructies. Een eigen resultaat met een eigen doel gaat hier weer voor.

In het Paid Ads-dashboard staan de teams onder Ticketing bij **Per
exploitatie**, elk met zijn eigen doel (`teamPerformance` in
`lib/paid-ads/derive.ts`); het dashboard herkent het team aan de
campagnenaam. Het doel van Ticketing zelf blijft in het dashboard in te
stellen. De vragen aan het dashboard kennen de teamdoelen ook.

## De analyse van elke ochtend

De cron `/api/yves/paid-ads/dagelijks` (`vercel.json`, om 05:35 UTC: 06:35
in de winter, 07:35 in de zomer) maakt de analyse van het hele account. Zo
staat de werklijst klaar als het paid-team begint. Staat er die dag al een
analyse van het hele account, bijvoorbeeld met de knop, dan slaat hij over
(`alVanVandaag` in `lib/yves/dagelijks.ts`), zodat de besluiten daarop
blijven staan. Alleen met `CRON_SECRET` of als ingelogde admin; hij staat
ook in Beheer > Crons.

Is de analyse klaar, dan gaat er een melding naar Teams: de bron `paid-ads`
(`lib/notify/sources/paid-ads.ts`), topic `paid-ads.analyse.klaar`, met
hoeveel aanbevelingen er openstaan en een knop naar de werklijst. Welk
kanaal hem krijgt, stel je in bij Beheer > Meldingen met een route voor
`paid-ads.*`; zie `docs/meldingen.md`.

## Vandaag en de werklijst

Het tabblad **Vandaag** (`components/yves/vandaag.tsx`) is het startpunt:

- de analyse van vanochtend (of een waarschuwing als die er nog niet is) en
  de samenvatting;
- de **werklijst** (`components/yves/werklijst.tsx`): de open voorstellen uit
  de chat en de open aanbevelingen. Per regel: de advertentieset, de
  besteding, de CPA tegenover het doel, de trend tegenover de 10 dagen
  daarvoor, de actie in een paar woorden ("Dagbudget € 50 → € 60",
  "Pauzeren"), en de knoppen Doorvoeren, Zelf gedaan, Afwijzen en een link naar
  Ads Manager. Uitklappen toont de onderbouwing en wat er precies naar Meta
  gaat;
- **de link naar Ads Manager** opent het bewerkscherm (`/edit`) van het item
  waar de regel over gaat: de advertentie bij "pauzeer advertentie X", de
  campagne bij een budget op campagneniveau, en anders de advertentieset. De
  campagne en advertentieset erboven gaan mee (`selected_campaign_ids`,
  `selected_adset_ids`, `selected_ad_ids`), zodat Ads Manager op dat item
  filtert in plaats van het hele account te tonen. Welk item het is, bepaalt
  `itemVoor` (`lib/yves/advertentiesets.ts`) met de ID's uit de tabel; bij een
  voorstel uit de chat geeft het model de campagne en advertentieset mee;
- **meerdere tegelijk doorvoeren**: vink regels aan en klik op "… doorvoeren".
  Eén bevestiging met alle wijzigingen; daarna gaan ze één voor één naar
  Meta, elk met een eigen regel in het logboek;
- **afgehandeld** (ingeklapt): wat al een besluit heeft;
- **doorgevoerd in de afgelopen 24 uur**, uit het logboek.

De regels voor de werklijst (de actie, CPA tegenover doel, trend, links naar
Ads Manager) staan in `lib/yves/werklijst.ts` (met tests).

## Planning: advertenties op een vast moment uit of live

Voor advertenties die op een bepaald moment uit moeten (zoals als een
vakantie begint) of live moeten, terwijl de advertentieset blijft lopen.
Meta kent geen start- of einddatum per advertentie (alleen per
advertentieset en campagne), dus PSV Tools onthoudt het moment en voert het
dan zelf uit.

Het tabblad **Planning** is bewust kaal: per advertentieset (die aan staat)
de advertenties die aan staan (die zelf uit staan achter "+ N advertenties
die uit staan"), met wat er per advertentie is ingepland. Alleen
advertentiesets met minstens één advertentie die live staat zijn meteen
zichtbaar; de rest staat ingeklapt onder **Niet live**. Advertentiesets die
zijn afgelopen (einddatum van de set of de campagne voorbij; Meta laat ze op
"aan" staan) staan er niet in, ook niet in de analyse (`isAfgelopen`).
Bovenaan staat de lijst **Ingepland** (eerstvolgende eerst, met Annuleren). Wat
de afgelopen week mislukte staat daar ook, in rood; wat lukte staat in het
logboek.

1. Vink advertenties aan (het vinkje van een advertentieset kiest die aan
   staan), kies **uitzetten** of **live zetten** (vanzelf live zetten als
   alles wat je koos uit staat), een datum en tijd (Nederlandse tijd) en klik
   **Inplannen**. Na bevestigen bewaart de route
   (`app/api/yves/paid-ads/planning/route.ts`) het moment. Er verandert dan
   nog niets bij Meta. Had een advertentie al een moment voor dezelfde actie,
   dan komt het nieuwe ervoor in de plaats; een moment om live te gaan en een
   om weer uit te gaan kunnen naast elkaar.
2. De cron `/api/yves/paid-ads/planning/uitvoeren` (`vercel.json`, elke vijf
   minuten) pauzeert elke advertentie waarvan het moment voorbij is, met
   `ads_update_entity` (`status: PAUSED`), zonder model ertussen. Hij slaat
   over wat intussen is geannuleerd, en wat zelf al uit staat. Staat alleen
   de advertentieset of campagne uit, dan pauzeert hij de advertentie toch,
   zodat die uit blijft als de set weer aangaat. Elke uitvoering komt in het
   logboek (bron Planning), op naam van wie hem inplande. Zijn er geen
   momenten voorbij, dan leest hij alleen het planningsbestand.
3. Live zetten gaat met `ads_activate_entity` (`zetLive` in
   `lib/yves/meta-mcp-lijst.ts`). Vlak ervoor leest de cron de stand bij
   Meta: alleen als de advertentie nog zelf uit staat (gepauzeerd, niet
   afgekeurd, gearchiveerd of verwijderd) en zijn advertentieset aan staat
   (`magLiveZetten`). Lukt het lezen niet, dan zet hij niets aan en probeert
   hij het de volgende ronde opnieuw, tot drie keer. De argumenten komen uit
   `aanzetArgumenten`: alleen het ID van deze advertentie, en wat Meta
   verplicht vraagt aan soort en account; iets anders verplichts vult PSV
   Tools niet in.

Grenzen (`lib/yves/planning.ts`, met tests):

- uitzetten: alleen advertenties die nu aan staan, of die volgens de
  planning eerder live gaan; gecontroleerd bij Meta zelf;
- live zetten: alleen advertenties (nooit een advertentieset of campagne)
  die zelf uit staan, niet zijn afgekeurd, in een advertentieset die aan
  staat. Dit is de enige plek waar PSV Tools iets aanzet, op verzoek van het
  Paid Team (17 december 2026); Doorvoeren en de chat zetten nooit iets aan;
- het moment ligt minstens tien minuten en hoogstens een jaar vooruit;
- hoogstens 50 advertenties per keer inplannen, 25 per cronronde uitvoeren.

Niet gecontroleerd: of Meta live zetten via de MCP-server toestaat met de
instellingen hieronder ("status bewerken" staat aan), en wat
`ads_activate_entity` precies vraagt. Volgens Meta publiceert die tool bij
een account met concepten ("draft publishing") ook klaargezette wijzigingen;
kijk dat na voordat je er veel mee inplant. Weigert Meta, dan staat het in
rood onder Ingepland en in het logboek.

Opslag: `yves-paid-ads/planning.json` in Vercel Blob, één bestand (ook de
tijdelijke budgetten hieronder). Wijzigen
gaat met de ETag (`wijzigPlanning` in `lib/yves/opslag.ts`), zodat
inplannen, annuleren en de cron elkaar niet overschrijven. Uitgevoerde en
geannuleerde momenten blijven zestig dagen bewaard.

Een hele advertentieset een einddatum geven kan in Ads Manager, of met een
voorstel uit de chat.

### Tijdelijk budget per advertentieset

Het dag- of looptijdbudget van een advertentieset voor een periode verhogen
of verlagen, en daarna vanzelf terug. Bij een looptijdbudget is in de
periode het totaal hoger (of lager), dus geeft Meta sneller (of langzamer)
uit; aan het eind gaat het totaal terug en is er daarna minder (of meer)
over. Zo schuif je budget naar een periode met minder concurrentie, binnen
hetzelfde totaal. Terugzetten slaat over als er al meer is uitgegeven dan
het oude totaal (dat zou de set stilleggen), en de periode moet eindigen voor
de advertentieset stopt. Meta kent dat ook niet, dus ook dit
onthoudt PSV Tools (`lib/yves/tijdelijk-budget.ts`, met tests).

- Op het tabblad Planning staat per advertentieset het dagbudget en een
  knop **Budget**: nieuw dag- of looptijdbudget (hoger of lager), van en tot en met, in
  Nederlandse tijd. Na bevestigen plant de route
  `app/api/yves/paid-ads/planning/budget/route.ts` het in; er verandert dan
  nog niets bij Meta.
- Dezelfde cron zet aan het begin `daily_budget` op het nieuwe bedrag en
  onthoudt het dagbudget van dat moment. Aan het eind zet hij het daarnaar
  terug, maar alleen als het dagbudget nog het tijdelijke bedrag is: heeft
  iemand het intussen zelf aangepast, dan blijft dat staan. Terugzetten
  gaat voor de eerste stap (op het nieuwe bedrag zetten).
- Lukt een stap niet (Meta niet bereikbaar, of het huidige budget niet te
  lezen), dan probeert hij het de volgende ronde opnieuw, tot drie keer.
  Daarna staat het in rood onder Ingepland, met wat je zelf moet doen. Verhogen gebeurt
  alleen als het huidige dagbudget bekend is, anders weet hij niet waarnaar
  terug.
- Onder Ingepland staat wat gepland staat en wat loopt, met **Annuleren**
  (nog niet begonnen) of **Nu terugzetten** (loopt al: terug bij de
  volgende ronde). In de kop van de advertentieset staat het ook.
- Elke wijziging komt in het logboek (bron Planning).

Grenzen, op de stand bij Meta zelf: alleen advertentiesets die aan staan
met een eigen dag- of looptijdbudget (niet een budget op de campagne); minstens € 1, anders dan nu, en hoogstens tien keer het huidige
(tegen tikfouten); een periode van minstens een uur en hoogstens drie
maanden, binnen een jaar; geen twee tijdelijke budgetten tegelijk op één
advertentieset. Een grote budgetwijziging kan bij Meta de leerfase
opnieuw starten.

## Logboek

Elke wijziging via de pagina komt in het logboek (`lib/yves/logboek.ts`,
opslag in `lib/yves/opslag.ts`):

- uit de chat: concepten aanmaken (`ads_create_*`);
- doorgevoerde voorstellen uit de chat en aanbevelingen uit de analyse;
- advertenties die de planning op hun moment uitzette.

Per regel: wanneer, wie, via de chat of een aanbeveling, wat, de invoer voor
Meta, en wat Meta teruggaf. Ook wat mislukte. Wijzigingen die mensen in Ads
Manager zelf doen staan er niet in; die vraag je in de chat op ("Wat is er
deze week gewijzigd?"), via het activiteitenlogboek van Meta.

Opslag in Vercel Blob (privé): `yves-paid-ads/analyse.json` (de laatste
analyse met de besluiten), `yves-paid-ads/voorstellen/<id>.json` (één bestand
per voorstel uit de chat, met het besluit) en
`yves-paid-ads/logboek/<tijd>-<id>.json` (één bestand per wijziging, zodat
twee wijzigingen tegelijk elkaar niet overschrijven).

## Twee beveiligingslagen

1. **Meta** (Business Suite > Integraties > Ads MCP-server). Per account staat
   wat de MCP-server mag; Meta dwingt dat zelf af, ook als de code iets anders
   probeert. Lezen kan altijd. De andere advertentieaccounts zijn niet aan de
   system user toegewezen. Zie hieronder wat er voor account PSV aan moet.
2. **Allowlist** in `lib/yves/meta-mcp.ts` (`META_MCP_ALLOWED_TOOLS`). Het
   verzoek zet alle tools uit (`default_config: { enabled: false }`) en alleen
   die op de lijst aan: rapportage, het activiteitenlogboek en concepten
   maken. Wijzigen kan het model niet.
3. **De knop Doorvoeren** en de **Planning**: de enige wegen om een bestaand
   item te wijzigen. Een admin keurt elke wijziging goed, en
   `controleerToolArgumenten` bewaakt de grenzen (nooit aanzetten, geen
   doelgroep of creative). De enige uitzondering: een advertentie die in de
   Planning is ingepland om live te gaan (`magLiveZetten`,
   `aanzetArgumenten`).

## Wat er in Meta aan staat

Voor account PSV (Business Suite > Integraties > Ads MCP-server), sinds
9 december 2026 5 van de 7 acties:

- **Aan**: campagnes maken, advertentiesets maken, advertenties maken (nieuwe
  items starten uit), **status bewerken** (zodat een aanbeveling om te
  pauzeren kan worden doorgevoerd) en **budget bewerken of instellen** (voor
  budgetwijzigingen, en voor concepten met een budget).
- **Uit**: doelgroep bewerken en creative bewerken.

Status en budget staan aan voor het token, niet per knop. Dat alleen
"Doorvoeren" ze gebruikt, regelt PSV Tools: het model heeft geen tool om iets
te wijzigen, en `controleerToolArgumenten` laat status alleen naar `PAUSED`
gaan. Zet je in Meta later iets aan of uit, kijk dan of `DOORVOER_GRENZEN` en
`controleerToolArgumenten` nog kloppen.
- Kijk ook of daar een instelling voor concepten ("draft publishing") is. Volgens
  de toolbeschrijvingen van Meta zet Meta wijzigingen dan als concept in Ads
  Manager klaar, en gaat er niets live tot iemand het publiceert (in Ads
  Manager, of met `ads_activate_entity`, dat bij PSV Tools uit staat). Dat
  geldt alleen voor accounts die daarvoor in aanmerking komen. Dit is nog
  niet gecontroleerd.

## Wat er bij Meta is ingericht

- App **PSV Dashboard - Marketing API** (App ID `1089868627056406`, business
  PSV), in ontwikkelmodus, met de use case "Create & manage ads with ads MCP
  server". Er is een tweede app met dezelfde naam zonder business; die wordt
  niet gebruikt.
- System user **`psv-ads-mcp`** (rol Employee), los van de dashboard-user.
  Toegewezen: advertentieaccount PSV (campagnes beheren, prestaties bekijken),
  Facebook-pagina PSV en Instagram-account psv (advertenties, statistieken),
  en de app (app testen).
- Het token van die system user staat in Vercel als **`META_MCP_TOKEN`**. Het
  hoort bewust niet bij de MCP-servers van de assistent (Beheer >
  MCP-servers): het mag beheren in het advertentieaccount.

## Welke tools aan staan

Meta biedt 118 tools (december 2026; de actuele lijst staat op de pagina
onder **Tools bij Meta**). Voor het model staan er 23 aan, in
`META_MCP_ALLOWED_TOOLS`:

- **Rapportage** (lezen): `ads_get_ad_accounts`, `ads_get_ad_entities`
  (campagnes, advertentiesets en advertenties met cijfers),
  `ads_get_field_context`, de zes `ads_insights_*`-tools (trend, afwijkingen,
  vergelijking met vergelijkbare adverteerders, benchmarks, veiling,
  context), `ads_get_errors`, `ads_get_async_result`, `ads_get_creatives` en
  `ads_get_ad_preview` (een voorbeeldlink).
- **Activiteitenlogboek**: `ads_account_get_activity_logs`.
- **Concepten maken**: `ads_create_campaign`, `ads_create_ad_set`,
  `ads_create_ad`. Meta maakt ze op PAUSED, of als concept in Ads Manager.
  Een advertentie gebruikt een bestaande creative.
- **Opzoeken voor een concept** (lezen): pagina's, Instagram-accounts,
  aangepaste doelgroepen, pixels (datasets) en aangepaste conversies.

Bewust uit, onder meer:

- `ads_update_entity`: het model wijzigt niets. Alleen de knop Doorvoeren
  roept deze tool aan, zonder model ertussen (`voerDoor` in
  `lib/yves/meta-mcp-lijst.ts`).
- `ads_activate_entity`: zet live en kan geld uitgeven.
- `ads_duplicate_entity` en `ads_boost_ig_post`.
- `ads_create_creative` en de uploadtools: nieuwe creatives vallen buiten de
  eerste test. Zet ze aan als de assistent ook copy en beeld moet klaarzetten.
- Alles wat catalogi, pixels, doelgroepen, A/B- en lifttests of rechten
  aanmaakt, wijzigt of verwijdert.
- Tools die alleen voor de app van Meta zijn (`offer_report`,
  `ads_get_ad_preview_screenshot`, `ads_log_ui_interaction`), en
  `ads_library_search` en `ads_get_opportunity_score` (kunnen later, als
  daar vraag naar is).

Een test in `lib/yves/meta-mcp.test.ts` bewaakt dat er niets op de lijst komt
dat live zet, wijzigt, verwijdert of kopieert, en dat alleen de drie
concept-tools schrijven.

Een tool erbij: zet de naam in de lijst. Een naam die Meta niet kent, geeft
bij de API alleen een waarschuwing; de pagina toont zo'n naam apart.

## Testen

- De ochtend na de livegang: staat de werklijst op **Vandaag** klaar, en kwam
  de melding in Teams (als er een route voor `paid-ads.*` is)?
- Een analyse maken op **Vandaag**. Controleer dat er alleen
  advertentiesets van meer dan 10 dagen in staan, en dat er niets is
  gewijzigd (het logboek blijft leeg).
- Een aanbeveling met "Doorvoeren kan" doorvoeren, en in Ads Manager en het
  logboek kijken of het klopt.
- Een advies kopiëren op **Advies opdrachtgever** en in een mail plakken.
- Een leesvraag: "Hoe presteerden de campagnes de afgelopen 7 dagen?"
- Aanbevelingen: "Welke advertentiesets die langer dan 10 dagen lopen kunnen
  beter, en wat raad je aan?" Controleer dat er alleen advertentiesets van
  meer dan 10 dagen in staan, en dat de assistent niets heeft gewijzigd (het
  activiteitenlogboek).
- Vraag in de chat iets aan te passen, bijvoorbeeld een dagbudget of een
  naam. Er hoort een kaartje met Doorvoeren te komen, en er hoort nog niets
  gewijzigd te zijn. Vraag ook iets wat niet mag (iets aanzetten, een
  doelgroep wijzigen): dan hoort er geen kaartje te komen.
- Een concept laten klaarzetten, en in Ads Manager controleren dat het uit
  staat.
- De hele weg zonder iets te raken wat loopt: laat een concept klaarzetten,
  vraag in de chat om het budget van dat concept aan te passen, voer het
  voorstel door, en kijk in Ads Manager en het logboek of het klopt. Daarna
  pas een voorstel of aanbeveling voor iets wat loopt.
- Iets wat niet mag, zoals een doelgroep of creative wijzigen: daar hoort
  geen kaartje voor te komen. Meta weigert het ook zelf.

## Open punten

- Het token van de system user (rol Employee) werkt: Meta gaf 118 tools.
  (Meta beschrijft alleen user access tokens; het token van Paid Ads,
  `META_ADS_ACCESS_TOKEN`, gaf eerder een 401, zie `docs/beheer.md`.)
- Nog niet besloten: is de assistent straks voor het paid team, voor de
  marketeers (Kaartverkoop, FANclub, Museum & Tours), of voor allebei? Daarna
  kan hij als tab naast het Paid Ads-overzicht.
- Later eventueel: `defer_loading`, als er veel meer tools aan gaan.

## Bestanden

| Onderdeel | Bestand |
|---|---|
| Pagina en layout zonder menu | `app/yves/paid-ads/page.tsx`, `app/yves/layout.tsx`, `components/testpagina-layout.tsx` |
| Chat | `components/yves/ads-assistent.tsx` |
| Overzicht van de tools bij Meta | `components/yves/meta-tools.tsx`, `app/api/yves/paid-ads/tools/route.ts`, `lib/yves/meta-mcp-lijst.ts` |
| Chat-route (MCP-connector) | `app/api/yves/paid-ads/route.ts` |
| Tabbladen | `components/yves/paid-ads-test.tsx` |
| Analyse: route, pure regels | `app/api/yves/paid-ads/analyse/route.ts`, `lib/yves/analyse.ts` (met tests) |
| Cijfers zoals het Paid Ads-dashboard | `lib/yves/advertentiesets.ts` (met tests), `lib/yves/advertentiesets-ophalen.ts`, `fetchMetaKern` e.a. in `lib/paid-ads/connectors/meta.ts` |
| CPA-doelen per team (Kaartverkoop) | `lib/paid-ads/cpa-doelen.ts` (met tests) |
| Werkwijze (vaardigheid) | `lib/yves/optimalisatie.ts`, `lib/yves/optimalisatie-standaard.ts`, koppeling in `lib/assistent/vaardigheden.ts`, standaard in `lib/assistent/standaard.ts` |
| Benchmarks per exploitatie | `lib/yves/benchmarks.ts` (met tests), `lib/yves/benchmarks-ophalen.ts` |
| Learnings | `lib/yves/learnings.ts` (met tests), `components/yves/learnings.tsx`, `app/api/yves/paid-ads/learnings/route.ts` |
| Eigen resultaten (zoals Tours \| bestel nu) | `lib/paid-ads/resultaten.ts` (met tests), `eigenResultaten` in `lib/paid-ads/connectors/meta.ts` |
| Vandaag en de werklijst | `components/yves/vandaag.tsx`, `components/yves/werklijst.tsx`, `lib/yves/werklijst.ts` (met tests) |
| Planning (advertenties op een vast moment uit, tijdelijk budget) | `components/yves/planning.tsx`, `components/yves/tijdelijk-budget.tsx`, `app/api/yves/paid-ads/planning/budget/route.ts`, `lib/yves/tijdelijk-budget.ts` (met tests), `app/api/yves/paid-ads/planning/route.ts`, `app/api/yves/paid-ads/planning/uitvoeren/route.ts`, `lib/yves/planning.ts` (met tests), `wijzigPlanning` in `lib/yves/opslag.ts`, `fetchMetaAdPlanning` e.a. in `lib/paid-ads/connectors/meta.ts`, `lib/yves/cron-toegang.ts` |
| Analyse maken (knop en ochtend) | `lib/yves/analyse-maken.ts`, `app/api/yves/paid-ads/analyse/route.ts`, `app/api/yves/paid-ads/dagelijks/route.ts`, `lib/yves/dagelijks.ts` (met tests) |
| Melding in Teams | `lib/notify/sources/paid-ads.ts` (met tests), `lib/notify/sources/index.ts` |
| Besluiten | `components/yves/analyse-status.tsx`, `components/yves/akkoord-kaart.tsx`, `app/api/yves/paid-ads/aanbevelingen/route.ts` |
| Voorstellen uit de chat | `wijziging_voorstellen` in `app/api/yves/paid-ads/route.ts`, `maakVoorstel` in `lib/yves/analyse.ts`, `app/api/yves/paid-ads/voorstellen/route.ts` |
| Doorvoeren bij Meta | `lib/yves/meta-mcp-lijst.ts` (`voerDoor`, `doorvoerSchema`) |
| Advies voor de opdrachtgever | `components/yves/adviezen.tsx` |
| Logboek | `components/yves/logboek.tsx`, `app/api/yves/paid-ads/logboek/route.ts`, `lib/yves/logboek.ts` (met tests) |
| Opslag (Vercel Blob) | `lib/yves/opslag.ts` |
| Allowlist, account en toolset | `lib/yves/meta-mcp.ts` (met tests) |
| Toegang (alleen admins) | `lib/access.ts` (`TEST_HREFS`, `TEST_APIS`), `lib/marnix/toegang.ts` |
| Model | `lib/modellen/config.ts` (plekken `ads-mcp-test` en `ads-mcp-analyse`) |
