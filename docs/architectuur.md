# Architectuur

Tabblad op `/dashboard/beheer?tab=architectuur` (`components/architectuur-beheer.tsx`), alleen
voor admins. Laat zien waar PSV Tools van afhangt: opslag, koppelingen, AI-modellen,
geplande taken en sleutels, en welke tool wat gebruikt.

## Onderdelen

| Onderdeel | Wat je ziet |
|---|---|
| **Overzicht** | Kerncijfers en het landschap: code & hosting, opslag, koppelingen, AI, met de status van de laatste controle. |
| **Opslag** | Per Blob-map hoeveel bestanden en hoeveel ruimte, de groei sinds ongeveer een week, en de Bunny-zones. Knop **Nu meten**. Mappen die niet in het register staan, komen er apart bij. |
| **Koppelingen** | Elke externe dienst: wat we daar doen, waarom daar, welke sleutels, welke tools, en de laatste controle (laatste succes, laatste fout, storing sinds). Knop **Nu controleren**. |
| **Pakketten** | Alle npm-pakketten (direct en wat ze meenemen) met bekende lekken, per pakket gegroepeerd: hoe ernstig, via welk direct pakket het binnenkomt, of het live draait of alleen bij het bouwen, en naar welke versie je moet. Per direct pakket waarvoor het is, de versie en de nieuwste versie. Plus code van buiten npm (GitHub Actions, de import in de Bunny edge scripts). Knop **Nu controleren**. |
| **AI-modellen** | Per plek in de Model garden het actieve Claude-model, en de Replicate-modellen. |
| **Automatisering** | Vercel-crons, GitHub Actions en webhooks, met een bekend probleem in rood. |
| **Sleutels** | Elke environment variable uit het register: ingesteld of niet. Nooit de waarde. |
| **Per tool** | "Waar hangt een tool van af?" en "Wat raakt een storing?". |

## Hoe het werkt

| Wat | Waar |
|---|---|
| Register (diensten, Blob-mappen, Bunny-zones, taken, webhooks, Replicate-modellen) | `lib/beheer/architectuur/register.ts` |
| Test die het register bij de code houdt | `lib/beheer/architectuur/register.test.ts` |
| Controles per dienst (één lichte leesactie, 15 s time-out) | `lib/beheer/architectuur/controle.ts` |
| Blob meten per map | `lib/beheer/architectuur/meting.ts` |
| Pakketten en lekken | `lib/beheer/architectuur/pakketten.ts` (puur, met tests); `pakketten-bron.ts` neemt `package.json` en `package-lock.json` mee in de server-bundel |
| Opslag van uitkomsten | `architectuur/controle.json`, `architectuur/pakketten.json` en `architectuur/metingen/JJJJ-MM-DD.json` in Blob (`store.ts`) |
| API voor het tabblad | `app/api/beheer/architectuur/route.ts` (GET, POST `{actie: "meten" \| "controleren" \| "pakketten" \| "alles"}`) |
| Nachtelijke run | `/api/cron/architectuur`, elke nacht om 02:47 UTC (`vercel.json`) |
| Melding bij een storing | `lib/notify/sources/architectuur.ts` |

## Het register bijhouden

De test faalt als:

- de code een environment variable leest die niet in het register staat, of andersom;
- de crons niet gelijk zijn aan `vercel.json`, of de workflows aan `.github/workflows`;
- een geplande taak een route aanroept die niet bestaat (tenzij `bekendProbleem` is gezet);
- een tool uit `lib/tools.ts` nergens van afhangt, of een Blob-map of Replicate-model uit het
  register niet in de code voorkomt;
- een dienst `controle: true` heeft zonder controle in `controle.ts`, of andersom.

Nieuwe koppeling? Zet hem in `DIENSTEN` met zijn sleutels en tools. Kan hij met één lichte
leesactie worden gecontroleerd, voeg dan een controle toe en zet `controle: true`.

## Pakketten

- **Wat er live draait:** de lockfile van de build die live staat. Een pakket met `dev: true` in de
  lockfile draait alleen bij het bouwen en testen; de rest heet "live".
- **Lekken:** de npm-adviesdatabase (`POST https://registry.npmjs.org/-/npm/v1/security/advisories/bulk`),
  dezelfde bron als `npm audit`, zonder sleutel. De versie wordt zelf tegen het bereik van het advies
  gehouden. Een bereik dat we niet kunnen lezen, telt als geraakt.
- **Oplossing:** uit het bereik. `<X` wordt "bijwerken naar X of nieuwer"; `<=X` wordt "nieuwer dan X".
- **Nieuwste versie:** `https://registry.npmjs.org/<pakket>/latest` per direct pakket.
- **Lekken dichten:** `npm audit` lokaal laat zien wat `npm audit fix` kan doen; een nieuwe
  hoofdversie (bijvoorbeeld van `@node-saml/node-saml`) doe je met de hand en test je.
- De test houdt `PAKKET_UITLEG` gelijk aan `package.json` en `EXTERNE_CODE` gelijk aan de
  `uses:` in `.github/workflows` en de `https://`-imports in de edge scripts.

## Controles

Diensten met een controle: Blob, Bunny (per zone), Anthropic, Replicate, Ringside, Maileon,
Playable (alleen een token), Asana, Meta, Google Analytics, JW Player, BlueConic en FileFlow.
De rest (TikTok, Google Ads, LinkedIn, n8n, Teams, …) wordt alleen op sleutels gecontroleerd.
Een foutmelding wordt bewaard zonder waarden van sleutels.

## Melding in Teams

- Topic `architectuur.koppeling.storing` (waarschuwing), één melding per storing
  (`dedupeKey` `architectuur:storing:<dienst>:<storing sinds>`).
- Topic `architectuur.pakket.lek` (fout bij een kritiek lek, anders waarschuwing): de lekken die
  kritiek of hoog zijn en live draaien, in één melding. Een nieuwe melding volgt pas als er een
  lek bijkomt of verdwijnt (`dedupeKey` is een hash van de set).
- Een controle ouder dan 26 uur meldt niets. Welk kanaal hem krijgt: een route voor `architectuur.*` in Beheer > Meldingen.

## Bekend probleem

`.github/workflows/ticket-snapshot.yml` roept elke 2 uur `/api/ticket-history/snapshot` aan,
maar die route bestaat niet (meer). Ticket-snapshots worden nu alleen gelezen.
