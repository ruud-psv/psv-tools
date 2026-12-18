/**
 * Het register van de architectuur: welke diensten PSV Tools gebruikt, wat we
 * waar bewaren en waarom, welke sleutels erbij horen en welke tools ervan
 * afhangen. Beheer > Architectuur toont dit, aangevuld met wat er live
 * gemeten wordt (`./status.ts`, `./meting.ts`, `./controle.ts`).
 *
 * `register.test.ts` houdt dit bestand bij met de code: een environment
 * variable, cron, GitHub-workflow, Blob-map of tool die er niet in staat, laat
 * de test falen. Zie `docs/architectuur.md`.
 *
 * Geen afhankelijkheden, zodat het beheer het ook in de browser kan importeren.
 */

export type DienstSoort = "platform" | "opslag" | "ai" | "bron" | "berichten";

export const SOORT_LABEL: Record<DienstSoort, string> = {
  platform: "Platform",
  opslag: "Opslag",
  ai: "AI-modellen",
  bron: "Databronnen",
  berichten: "Berichten en webhooks",
};

export type Richting = "lezen" | "lezen en schrijven" | "schrijven" | "hosting";

export interface Sleutel {
  /** De naam van de environment variable. Eindigt op `*` voor een groep met dezelfde voorloop. */
  naam: string;
  /** Zonder deze sleutel werkt de dienst niet. */
  verplicht?: boolean;
  /** Waar dezelfde sleutel nog meer staat; bij vervangen daar ook aanpassen. */
  ookIn?: string[];
  uitleg?: string;
}

export interface Dienst {
  id: string;
  naam: string;
  soort: DienstSoort;
  /** Wat we er gebruiken. */
  waarvoor: string;
  /** Waarom deze dienst, en niet iets anders. */
  waarom: string;
  richting: Richting;
  sleutels: Sleutel[];
  /** De pagina's (hrefs uit `lib/tools.ts`) die van deze dienst afhangen. */
  tools: string[];
  /** De MCP-server van PSV Tools die deze dienst ontsluit, als die er is. */
  mcp?: string;
  /** Er gaan persoonsgegevens heen of komen er vandaan. */
  persoonsgegevens?: boolean;
  /** Er is een lichte controle in `./controle.ts`. */
  controle?: boolean;
}

export interface OpslagMap {
  /** De map in Vercel Blob, met `/` aan het eind, of een los bestand. */
  prefix: string;
  wat: string;
  waarom: string;
  /** Pagina's die de map gebruiken; leeg = het platform zelf (Beheer, login). */
  tools: string[];
  persoonsgegevens?: boolean;
}

export interface BunnyZone {
  id: string;
  naam: string;
  zoneSleutel: string;
  keySleutel: string;
  hostSleutel?: string;
  wat: string;
  waarom: string;
  openbaar: boolean;
  tools: string[];
  persoonsgegevens?: boolean;
}

export interface GeplandeTaak {
  id: string;
  naam: string;
  /** De route die wordt aangeroepen. */
  pad: string;
  /** Cron-expressie (UTC), of `handmatig`. */
  schema: string;
  waar: "vercel" | "github";
  /** Bij `github`: het workflow-bestand in `.github/workflows/`. */
  workflow?: string;
  omschrijving: string;
  diensten: string[];
  /** Een bekend probleem, getoond als waarschuwing. De test houdt het eerlijk (zie register.test.ts). */
  bekendProbleem?: string;
}

export interface Webhook {
  id: string;
  naam: string;
  richting: "in" | "uit";
  /** Onze route (in) of de bestemming (uit). */
  adres: string;
  sleutel: string;
  omschrijving: string;
  tools: string[];
}

export interface ReplicateModel {
  id: string;
  waarvoor: string;
  tools: string[];
}

/* ---------- Diensten ---------- */

export const DIENSTEN: Dienst[] = [
  {
    id: "github",
    naam: "GitHub",
    soort: "platform",
    waarvoor: "De code (repo psv-tools) en twee workflows in GitHub Actions.",
    waarom: "Eén bron voor alle code; Vercel bouwt automatisch bij elke push.",
    richting: "hosting",
    sleutels: [],
    tools: ["/dashboard/tld-overzicht", "/dashboard/ticketing-stadion"],
  },
  {
    id: "vercel",
    naam: "Vercel",
    soort: "platform",
    waarvoor: "Hosting van de Next.js-app op tools.psv.nl: pagina's, API-routes, crons en previews per branch.",
    waarom: "Bouwt en host direct vanuit GitHub, zonder eigen servers.",
    richting: "hosting",
    sleutels: [
      { naam: "SESSION_SECRET", verplicht: true, uitleg: "Ondertekent de login-cookie en deellinks." },
      { naam: "CRON_SECRET", verplicht: true, ookIn: ["GitHub Actions"], uitleg: "Crons en workflows sturen dit mee." },
      { naam: "ADMIN_EMAILS", verplicht: true, uitleg: "Wie altijd admin is." },
      { naam: "PSV_TOOLS_URL", uitleg: "Het adres van de app voor links in meldingen." },
      { naam: "VERCEL_ENV", uitleg: "Zet Vercel zelf." },
      { naam: "VERCEL_PROJECT_PRODUCTION_URL", uitleg: "Zet Vercel zelf." },
      { naam: "NODE_ENV", uitleg: "Zet Next.js zelf." },
      { naam: "GEBRUIK_SECRET", uitleg: "Optioneel; anders afgeleid van SESSION_SECRET." },
      { naam: "TLD_UPLOAD_SECRET", ookIn: ["GitHub Actions"], uitleg: "Upload van de TLD-scan; standaard CRON_SECRET." },
      { naam: "SEIZOENKAART_UPLOAD_EMAILS", uitleg: "Wie de seizoenkaarthouders mag uploaden." },
    ],
    tools: [],
  },
  {
    id: "entra",
    naam: "Microsoft Entra ID",
    soort: "platform",
    waarvoor: "Inloggen met het PSV-account (SAML).",
    waarom: "Collega's hebben al een account; PSV Tools bewaart geen wachtwoorden.",
    richting: "lezen",
    sleutels: [
      { naam: "SAML_ENTRY_POINT", verplicht: true },
      { naam: "SAML_ISSUER", verplicht: true },
      { naam: "SAML_CERT", verplicht: true },
      { naam: "SAML_CALLBACK_URL", verplicht: true, ookIn: ["Microsoft Entra"], uitleg: "Staat ook als antwoord-URL in de Enterprise Application." },
    ],
    tools: [],
    persoonsgegevens: true,
  },
  {
    id: "blob",
    naam: "Vercel Blob",
    soort: "opslag",
    waarvoor: "Alle data van de tools als privé bestanden (JSON): gesprekken, instellingen, snapshots en metingen.",
    waarom: "Hoort bij het Vercel-project: geen aparte database, geen schema, één token. Postgres is eruit.",
    richting: "lezen en schrijven",
    sleutels: [{ naam: "BLOB_READ_WRITE_TOKEN", verplicht: true, uitleg: "Zet Vercel zelf als de store aan het project hangt." }],
    tools: [],
    persoonsgegevens: true,
    controle: true,
  },
  {
    id: "bunny",
    naam: "Bunny",
    soort: "opslag",
    waarvoor: "CDN en opslag voor alles wat buiten Tools moet werken: Playable-pagina's, beelden in mails, en de fankant van campagnes (edge scripts).",
    waarom: "Publiek en snel; pieken bij fans komen niet op tools.psv.nl, en privé zones zonder openbare link voor fotos van fans.",
    richting: "lezen en schrijven",
    sleutels: [
      { naam: "BUNNY_STORAGE_ZONE", verplicht: true },
      { naam: "BUNNY_STORAGE_API_KEY", verplicht: true },
      { naam: "BUNNY_STORAGE_HOST" },
      { naam: "BUNNY_CDN_URL", verplicht: true },
      { naam: "BUNNY_API_KEY", uitleg: "Om de cache te legen na publiceren." },
      { naam: "GROEPSFOTO_BUNNY_STORAGE_ZONE", ookIn: ["Bunny edge script groepsfoto"] },
      { naam: "GROEPSFOTO_BUNNY_STORAGE_KEY", ookIn: ["Bunny edge script groepsfoto"] },
      { naam: "GROEPSFOTO_BUNNY_STORAGE_HOST" },
      { naam: "FOTOMOMENT_BUNNY_STORAGE_ZONE", ookIn: ["Bunny edge script fotomoment"] },
      { naam: "FOTOMOMENT_BUNNY_STORAGE_KEY", ookIn: ["Bunny edge script fotomoment"] },
      { naam: "FOTOMOMENT_BUNNY_STORAGE_HOST" },
    ],
    tools: [
      "/dashboard/mail-builder",
      "/dashboard/playable-loader",
      "/dashboard/assistent",
      "/dashboard/groepsfoto",
      "/dashboard/fotomoment",
    ],
    persoonsgegevens: true,
    controle: true,
  },
  {
    id: "anthropic",
    naam: "Anthropic (Claude)",
    soort: "ai",
    waarvoor: "Tekst, analyses en de Assistent. Welk model waar draait, staat in de Model garden.",
    waarom: "Rechtstreeks via de API; per plek een ander model te kiezen.",
    richting: "lezen en schrijven",
    sleutels: [{ naam: "ANTHROPIC_API_KEY", verplicht: true }],
    tools: [
      "/dashboard/assistent",
      "/dashboard/copy-generator",
      "/dashboard/huisstijl-checker",
      "/dashboard/kennisbank",
      "/dashboard/paid-ads",
      "/dashboard/ticketing-stadion",
      "/dashboard/dm-performance",
      "/dashboard/landingspaginas",
      "/dashboard/playable-loader",
      "/dashboard/web-verkeer",
      "/dashboard/fanstore",
      "/dashboard/fandesk",
      "/dashboard/rapportage-generator",
      "/dashboard/contactdruk",
    ],
    controle: true,
  },
  {
    id: "replicate",
    naam: "Replicate",
    soort: "ai",
    waarvoor: "Beeldmodellen (Kleurplaat, Groepsfoto) en spraak in de Assistent.",
    waarom: "Eén sleutel voor modellen van verschillende makers; uitkomsten verlopen na een uur.",
    richting: "lezen en schrijven",
    sleutels: [
      { naam: "REPLICATE_API_TOKEN", verplicht: true, ookIn: ["Bunny edge script groepsfoto"] },
      { naam: "REPLICATE_API_BASE", uitleg: "Alleen voor lokaal testen." },
      { naam: "REPLICATE_TRANSCRIBE_MODEL" },
      { naam: "REPLICATE_TTS_MODEL" },
      { naam: "REPLICATE_TTS_VOICE" },
    ],
    tools: ["/dashboard/kleurplaat", "/dashboard/groepsfoto", "/dashboard/assistent"],
    persoonsgegevens: true,
    controle: true,
  },
  {
    id: "ringside",
    naam: "Ringside (SeatGeek)",
    soort: "bron",
    waarvoor: "Ticketverkoop, stoelstatus, wachtlijst, memberships en instroom.",
    waarom: "Het ticketsysteem van PSV. Bewaart geen historie, dus de crons leggen het verloop vast.",
    richting: "lezen",
    sleutels: [
      { naam: "RINGSIDE_CLIENT_ID", verplicht: true },
      { naam: "RINGSIDE_CLIENT_SECRET", verplicht: true },
      { naam: "RINGSIDE_AUDIENCE" },
      { naam: "RINGSIDE_TOKEN_URL" },
      { naam: "RINGSIDE_BASE_URL" },
    ],
    tools: [
      "/dashboard/ticketing-stadion",
      "/dashboard/ticketing-herdgang",
      "/dashboard/aangrenzende-stoelen",
      "/dashboard/rapportage-generator",
      "/dashboard/memberships",
    ],
    persoonsgegevens: true,
    controle: true,
  },
  {
    id: "maileon",
    naam: "Maileon",
    soort: "bron",
    waarvoor: "Mailings en resultaten, contactfilters, conceptmails en beelden.",
    waarom: "Het e-mailplatform van PSV; per account een eigen sleutel.",
    richting: "lezen en schrijven",
    sleutels: [
      { naam: "MAILEON_API_KEY", verplicht: true },
      { naam: "MAILEON_API_KEY_*", uitleg: "Operational, Business, Campaigns en de enquête." },
      { naam: "MAILEON_BASE_URL" },
      { naam: "MAILEON_FOLDER_ID" },
    ],
    tools: [
      "/dashboard/mail-builder",
      "/dashboard/dm-performance",
      "/dashboard/contact-filter-import",
      "/dashboard/aangrenzende-stoelen",
      "/dashboard/fans",
      "/dashboard/contactdruk",
      "/dashboard/rapportage-generator",
    ],
    mcp: "/api/mcp/maileon",
    persoonsgegevens: true,
    controle: true,
  },
  {
    id: "playable",
    naam: "Playable",
    soort: "bron",
    waarvoor: "Campagnes, deelnames en statistieken van club.psv.nl.",
    waarom: "Het platform van de campagnepagina's. De API kan de code van een pagina niet lezen, daarom de Playable loader via Bunny.",
    richting: "lezen",
    sleutels: [
      { naam: "PLAYABLE_CLIENT_ID", verplicht: true },
      { naam: "PLAYABLE_SECRET", verplicht: true },
    ],
    tools: [
      "/dashboard/landingspaginas",
      "/dashboard/playable-loader",
      "/dashboard/groepsfoto",
      "/dashboard/fotomoment",
      "/dashboard/rapportage-generator",
    ],
    mcp: "/api/mcp/playable",
    controle: true,
  },
  {
    id: "asana",
    naam: "Asana",
    soort: "bron",
    waarvoor: "Content briefs lezen, omzetten naar een conceptmail en een reactie plaatsen; de kalender voor Contactdruk.",
    waarom: "Daar plant het team mails; Tools schrijft alleen reacties terug, nooit in de brief.",
    richting: "lezen en schrijven",
    sleutels: [
      { naam: "ASANA_MVA", verplicht: true },
      { naam: "ASANA_TOKEN", uitleg: "Reserve voor ASANA_MVA." },
      { naam: "ASANA_PRODUCTIEBORD" },
    ],
    tools: ["/dashboard/contactdruk"],
    controle: true,
  },
  {
    id: "meta",
    naam: "Meta Ads",
    soort: "bron",
    waarvoor: "Advertentiecijfers en creatives, en de Meta Ads-assistent via de MCP van Meta.",
    waarom: "Het grootste advertentiekanaal.",
    richting: "lezen",
    sleutels: [
      { naam: "META_ADS_ACCESS_TOKEN", verplicht: true },
      { naam: "META_ADS_ACCOUNT_ID", verplicht: true },
      { naam: "META_ADS_API_VERSION" },
      { naam: "META_ADS_CLICK_METRIC" },
      { naam: "META_MCP_TOKEN", uitleg: "Voor de Meta Ads-assistent." },
    ],
    tools: ["/dashboard/paid-ads"],
    mcp: "/api/mcp/meta-ads",
    controle: true,
  },
  {
    id: "tiktok",
    naam: "TikTok Ads",
    soort: "bron",
    waarvoor: "Advertentiecijfers.",
    waarom: "Advertentiekanaal naast Meta.",
    richting: "lezen",
    sleutels: [
      { naam: "TIKTOK_ADS_ACCESS_TOKEN", verplicht: true },
      { naam: "TIKTOK_ADS_ADVERTISER_ID", verplicht: true },
      { naam: "TIKTOK_ADS_API_VERSION" },
      { naam: "TIKTOK_ADS_APP_ID", uitleg: "Om een nieuw token op te halen." },
      { naam: "TIKTOK_ADS_APP_SECRET", uitleg: "Om een nieuw token op te halen." },
    ],
    tools: ["/dashboard/paid-ads"],
  },
  {
    id: "google-ads",
    naam: "Google Ads",
    soort: "bron",
    waarvoor: "Advertentiecijfers.",
    waarom: "Advertentiekanaal naast Meta.",
    richting: "lezen",
    sleutels: [
      { naam: "GOOGLE_ADS_DEVELOPER_TOKEN", verplicht: true },
      { naam: "GOOGLE_ADS_CLIENT_ID", verplicht: true },
      { naam: "GOOGLE_ADS_CLIENT_SECRET", verplicht: true },
      { naam: "GOOGLE_ADS_REFRESH_TOKEN", verplicht: true },
      { naam: "GOOGLE_ADS_CUSTOMER_ID", verplicht: true },
      { naam: "GOOGLE_ADS_LOGIN_CUSTOMER_ID" },
      { naam: "GOOGLE_ADS_API_VERSION" },
      { naam: "GOOGLE_ADS_CONVERSION_METRIC" },
    ],
    tools: ["/dashboard/paid-ads"],
  },
  {
    id: "linkedin",
    naam: "LinkedIn Ads",
    soort: "bron",
    waarvoor: "Advertentiecijfers.",
    waarom: "Advertentiekanaal voor zakelijke doelgroepen.",
    richting: "lezen",
    sleutels: [
      { naam: "LINKEDIN_ADS_ACCESS_TOKEN", verplicht: true },
      { naam: "LINKEDIN_ADS_ACCOUNT_ID", verplicht: true },
      { naam: "LINKEDIN_ADS_API_VERSION" },
    ],
    tools: ["/dashboard/paid-ads"],
  },
  {
    id: "ga4",
    naam: "Google Analytics 4",
    soort: "bron",
    waarvoor: "Webverkeer van psv.nl, de ticketshop, de fanstore en acties.",
    waarom: "Daar meet PSV het webverkeer; lezen via een serviceaccount.",
    richting: "lezen",
    sleutels: [
      { naam: "GA_SERVICE_ACCOUNT_JSON", verplicht: true },
      { naam: "GA_PROPERTY_*", verplicht: true, uitleg: "PSV, TICKETSHOP, FANSTORE, ACTIES." },
    ],
    tools: ["/dashboard/web-verkeer", "/dashboard/fanstore", "/dashboard/rapportage-generator"],
    mcp: "/api/mcp/google-analytics",
    controle: true,
  },
  {
    id: "jwplayer",
    naam: "JW Player",
    soort: "bron",
    waarvoor: "Kijkcijfers en video's van PSV Play.",
    waarom: "Het videoplatform van PSV Play.",
    richting: "lezen",
    sleutels: [
      { naam: "JWPLAYER_SECRET", verplicht: true },
      { naam: "JWPLAYER_SITE_IDS" },
      { naam: "JWPLAYER_SITE_ID" },
    ],
    tools: ["/dashboard/psv-play"],
    mcp: "/api/mcp/psv-play",
    controle: true,
  },
  {
    id: "blueconic",
    naam: "BlueConic",
    soort: "bron",
    waarvoor: "Profielen in een segment, voor het aantal actieve fans met een MijnPSV-account.",
    waarom: "Het klantdataplatform van PSV.",
    richting: "lezen",
    sleutels: [
      { naam: "BLUECONIC_CLIENT_ID", verplicht: true },
      { naam: "BLUECONIC_CLIENT_SECRET", verplicht: true },
      { naam: "BLUECONIC_HOST" },
      { naam: "BLUECONIC_SEGMENT_ID" },
      { naam: "BLUECONIC_PROP_SSO" },
      { naam: "BLUECONIC_PROP_LOGIN" },
      { naam: "BLUECONIC_SCOPES" },
    ],
    tools: ["/dashboard/fans"],
    persoonsgegevens: true,
    controle: true,
  },
  {
    id: "fileflow",
    naam: "FileFlow",
    soort: "bron",
    waarvoor: "Zoeken in de beeldbank; een gekozen foto gaat als kopie naar Bunny.",
    waarom: "De beeldbank van PSV. Links van FileFlow verlopen, daarom een kopie.",
    richting: "lezen",
    sleutels: [
      { naam: "FILEFLOW_SECRET", verplicht: true },
      { naam: "FILEFLOW_SUBDOMAIN" },
    ],
    tools: ["/dashboard/assistent"],
    controle: true,
  },
  {
    id: "n8n",
    naam: "n8n",
    soort: "berichten",
    waarvoor: "De Mail tekst generator en Huisstijl Checker zolang ze geen vaardigheid hebben (uitgaand), en FANdesk-tickets elk uur (inkomend).",
    waarom: "Workflows die buiten de code worden beheerd.",
    richting: "lezen en schrijven",
    sleutels: [
      { naam: "N8N_WEBHOOK_URL", verplicht: true },
      { naam: "N8N_WEBHOOK_SECRET" },
      { naam: "FANDESK_INGEST_SECRET", ookIn: ["n8n"] },
      { naam: "NOTIFY_INBOUND_SECRET", ookIn: ["n8n"] },
    ],
    tools: ["/dashboard/copy-generator", "/dashboard/huisstijl-checker", "/dashboard/fandesk"],
    persoonsgegevens: true,
  },
  {
    id: "teams",
    naam: "Microsoft Teams",
    soort: "berichten",
    waarvoor: "Meldingen naar Teams-kanalen via Workflows-webhooks.",
    waarom: "Daar werkt het team; de bestemmingen stel je in bij Beheer > Meldingen.",
    richting: "schrijven",
    sleutels: [{ naam: "TEAMS_WEBHOOK_*", uitleg: "Eén per bestemming; de namen staan bij Meldingen." }],
    tools: [],
  },
  {
    id: "mcp-tokens",
    naam: "MCP-servers van PSV Tools",
    soort: "berichten",
    waarvoor: "Vijf MCP-servers (GA4, Maileon, Meta Ads, Playable, PSV Play) voor de Assistent en Claude.",
    waarom: "Zo kan een AI-assistent de bronnen direct bevragen, alleen lezend.",
    richting: "lezen",
    sleutels: [{ naam: "MCP_*", uitleg: "Tokens per server, in te stellen bij Beheer > MCP Servers." }],
    tools: ["/dashboard/assistent"],
  },
  {
    id: "turnstile",
    naam: "Cloudflare Turnstile",
    soort: "platform",
    waarvoor: "Houdt bots tegen bij de Groepsfoto-campagne.",
    waarom: "Geen limiet per IP-adres (fans delen wifi); Turnstile remt wel bots.",
    richting: "lezen",
    sleutels: [],
    tools: ["/dashboard/groepsfoto"],
  },
];

/* ---------- Opslag ---------- */

export const BLOB_MAPPEN: OpslagMap[] = [
  { prefix: "gebruikersbeheer/", wat: "Wie welke tool mag openen, en het register van collega's.", waarom: "Klein bestand dat de login bij elke klik leest.", tools: [], persoonsgegevens: true },
  { prefix: "beheer/", wat: "Model garden, MCP-servers, vaardigheden en gepauzeerde crons.", waarom: "Instellingen die admins in Beheer zetten.", tools: [] },
  { prefix: "notify/", wat: "Meldingsregels, log en de stand per bron.", waarom: "Beheer > Meldingen.", tools: [] },
  { prefix: "gebruik/", wat: "Gebruikstellers per uur en per dag, zonder namen, en het modelgebruik per plek (`gebruik/model/`).", waarom: "Beheer > Gebruik; alleen totalen.", tools: [] },
  { prefix: "architectuur/", wat: "Metingen van de opslag en de laatste controle per dienst.", waarom: "Dit tabblad: groei en storingen volgen.", tools: [] },
  { prefix: "assistent-gesprekken/", wat: "Gesprekken met de Assistent, per collega.", waarom: "Privé, in een map per gehashte e-mail.", tools: ["/dashboard/assistent"], persoonsgegevens: true },
  { prefix: "stukken/", wat: "Stukken die de Assistent maakte, per collega.", waarom: "Privé; gedeelde stukken staan apart.", tools: ["/dashboard/assistent"], persoonsgegevens: true },
  { prefix: "stukken-delen/", wat: "Met wie een stuk gedeeld is.", waarom: "Los van het stuk, zodat delen intrekken kan.", tools: ["/dashboard/assistent"], persoonsgegevens: true },
  { prefix: "kennisbank-gesprekken/", wat: "Gesprekken in de Kennisbank.", waarom: "Om een gesprek later terug te lezen.", tools: ["/dashboard/kennisbank"], persoonsgegevens: true },
  { prefix: "playable-loader/", wat: "De bron van elke Playable-pagina en elke publicatie.", waarom: "De werkversie staat hier; publiceren gaat naar Bunny.", tools: ["/dashboard/playable-loader"] },
  { prefix: "mail-builder-mails/", wat: "Opgeslagen mails uit de Mail Builder.", waarom: "Werkversies om later verder te gaan.", tools: ["/dashboard/mail-builder"] },
  { prefix: "utm-links/", wat: "Gemaakte UTM-links.", waarom: "Een gedeelde lijst voor het team.", tools: ["/dashboard/utm-builder"] },
  { prefix: "utm-taxonomy.json", wat: "De vaste waarden voor UTM-links.", waarom: "Eén taxonomie voor iedereen.", tools: ["/dashboard/utm-builder"] },
  { prefix: "rapportages/", wat: "Gemaakte rapportages.", waarom: "Om te delen met een deellink.", tools: ["/dashboard/rapportage-generator"] },
  { prefix: "rapportage-analyses/", wat: "De analyse van Claude bij een rapportage.", waarom: "Niet elke keer opnieuw laten maken.", tools: ["/dashboard/rapportage-generator"] },
  { prefix: "kleurplaat/", wat: "Referentiebeelden, logo en toegevoegde modellen.", waarom: "Clubbeelden horen niet op een openbare URL.", tools: ["/dashboard/kleurplaat"] },
  { prefix: "groepsfoto/", wat: "Basisfoto's, modellen en campagnes.", waarom: "Privé bron; publiceren gaat naar Bunny.", tools: ["/dashboard/groepsfoto"] },
  { prefix: "fotomoment/", wat: "Events van het fotomoment.", waarom: "Instellingen; de foto's zelf staan op Bunny.", tools: ["/dashboard/fotomoment"] },
  { prefix: "ringside/memberships/", wat: "Geldige membershipperiodes (eigenaar alleen als vingerafdruk) en de cijfers per membership.", waarom: "Ringside bewaart geen historie en kan niet per product filteren.", tools: ["/dashboard/memberships"], persoonsgegevens: true },
  { prefix: "ringside/", wat: "Verkoopverloop, stoelstatus, wachtlijst en instroom.", waarom: "Ringside bewaart geen historie; wij leggen het vast.", tools: ["/dashboard/ticketing-stadion", "/dashboard/ticketing-herdgang"], persoonsgegevens: true },
  { prefix: "ticketing-stadion/", wat: "Stadionoverzicht, aanbod en recette.", waarom: "Snel tonen zonder Ringside te bevragen.", tools: ["/dashboard/ticketing-stadion"] },
  { prefix: "ticket-snapshots/", wat: "Beschikbaar en verkocht per event, elke paar uur.", waarom: "Het verloop van de verkoop.", tools: ["/dashboard/ticketing-stadion"] },
  { prefix: "ticket-history/", wat: "Historische verkoop van eerdere seizoenen.", waarom: "Vergelijken met vorig seizoen.", tools: ["/dashboard/ticketing-stadion"] },
  { prefix: "aangrenzende-stoelen/", wat: "Seizoenkaarthouders en het effect per wedstrijd.", waarom: "Uploads die de tool later weer gebruikt.", tools: ["/dashboard/aangrenzende-stoelen"], persoonsgegevens: true },
  { prefix: "fandesk/", wat: "Klantcontacttickets per maand en samenvattingen per dag.", waarom: "n8n levert elk uur aan, Claude vat samen.", tools: ["/dashboard/fandesk"], persoonsgegevens: true },
  { prefix: "fans/", wat: "Dagelijkse telling van actieve fans.", waarom: "Historie voor de seizoensdoelen.", tools: ["/dashboard/fans"] },
  { prefix: "psv-play/", wat: "Kijkcijfers per dag en de capability probe.", waarom: "Historie die JW Player niet bewaart.", tools: ["/dashboard/psv-play"] },
  { prefix: "paid-ads/", wat: "CPA-doelen per campagne.", waarom: "Doelen die collega's zelf zetten.", tools: ["/dashboard/paid-ads"] },
  { prefix: "yves-paid-ads/", wat: "De dagelijkse analyse en het logboek van paid ads.", waarom: "Werklijst voor elke ochtend.", tools: ["/dashboard/paid-ads"] },
  { prefix: "database/", wat: "Index van SSO-ID's (alleen een hash) en campagnes.", waarom: "Vergelijken zonder persoonsgegevens op te slaan.", tools: ["/dashboard/database"] },
  { prefix: "tld-overzicht/", wat: "Resultaten en screenshots van de TLD-scan.", waarom: "De scan draait in GitHub Actions en levert hier af.", tools: ["/dashboard/tld-overzicht"] },
  { prefix: "contactdruk/", wat: "Adviezen en instellingen van Contactdruk.", waarom: "Uitkomsten die de tool later weer toont.", tools: ["/dashboard/contactdruk"] },
  { prefix: "enquete-moeheid/", wat: "Uitkomsten van de enquête over mailmoeheid.", waarom: "Uitkomsten die de tool later weer toont.", tools: ["/dashboard/contactdruk"] },
  { prefix: "asana-mail/", wat: "Welke Asana-taken al een conceptmail hebben.", waarom: "De automaat maakt geen dubbele mails.", tools: [] },
];

export const BUNNY_ZONES: BunnyZone[] = [
  {
    id: "openbaar",
    naam: "Openbaar (psveindhoven.b-cdn.net)",
    zoneSleutel: "BUNNY_STORAGE_ZONE",
    keySleutel: "BUNNY_STORAGE_API_KEY",
    hostSleutel: "BUNNY_STORAGE_HOST",
    wat: "page.js per Playable-campagne, beelden uit de Mail Builder, foto's in stukken.",
    waarom: "Mails en Playable halen dit rechtstreeks en snel op via de CDN.",
    openbaar: true,
    tools: ["/dashboard/playable-loader", "/dashboard/mail-builder", "/dashboard/assistent"],
  },
  {
    id: "groepsfoto",
    naam: "Groepsfoto (privé)",
    zoneSleutel: "GROEPSFOTO_BUNNY_STORAGE_ZONE",
    keySleutel: "GROEPSFOTO_BUNNY_STORAGE_KEY",
    hostSleutel: "GROEPSFOTO_BUNNY_STORAGE_HOST",
    wat: "Campagne-instellingen en basisfoto's; het edge script leest hier.",
    waarom: "Fans praten met het script, niet met Tools; de sleutel van Replicate blijft verborgen.",
    openbaar: false,
    tools: ["/dashboard/groepsfoto"],
  },
  {
    id: "fotomoment",
    naam: "Fotomoment (privé)",
    zoneSleutel: "FOTOMOMENT_BUNNY_STORAGE_ZONE",
    keySleutel: "FOTOMOMENT_BUNNY_STORAGE_KEY",
    hostSleutel: "FOTOMOMENT_BUNNY_STORAGE_HOST",
    wat: "Foto's van fans, codes (als hash) en het logboek van toestemming.",
    waarom: "Persoonsgegevens: geen openbare link, alleen het script kan erbij.",
    openbaar: false,
    tools: ["/dashboard/fotomoment"],
    persoonsgegevens: true,
  },
];

/* ---------- Automatisering ---------- */

export const GEPLANDE_TAKEN: GeplandeTaak[] = [
  { id: "ringside-verkoop", naam: "Ringside-verkoop", pad: "/api/ringside/ingest", schema: "0 * * * *", waar: "vercel", omschrijving: "Leest de verkoop en de memberships uit Ringside in.", diensten: ["ringside", "blob"] },
  { id: "ringside-stoelen", naam: "Stoelstatus", pad: "/api/ringside/stoelen", schema: "*/15 * * * *", waar: "vercel", omschrijving: "Stoelstatus en stadionoverzicht.", diensten: ["ringside", "blob"] },
  { id: "wachtlijst", naam: "Wachtlijst", pad: "/api/wachtlijst/inlezen", schema: "23 3 * * *", waar: "vercel", omschrijving: "Leest de wachtlijst in uit Ringside.", diensten: ["ringside", "blob"] },
  { id: "psv-play", naam: "PSV Play", pad: "/api/psv-play/snapshot", schema: "0 6 * * *", waar: "vercel", omschrijving: "Legt de cijfers van JW Player van gisteren vast.", diensten: ["jwplayer", "blob"] },
  { id: "asana-automaat", naam: "Asana-automaat", pad: "/api/marnix/asana/automaat", schema: "*/5 * * * *", waar: "vercel", omschrijving: "Zet Asana-briefs om naar conceptmails in Maileon.", diensten: ["asana", "maileon", "anthropic", "blob"] },
  { id: "fans", naam: "Active & Engaged Fans", pad: "/api/fans/snapshot", schema: "30 21 * * *", waar: "vercel", omschrijving: "Telt de actieve fans uit Maileon en BlueConic.", diensten: ["maileon", "blueconic", "blob"] },
  { id: "fans-mails", naam: "Fans per mail", pad: "/api/fans/mails/inlezen", schema: "40 4 * * *", waar: "vercel", omschrijving: "Telt per mail het bereik en de eerste klikken voor Active & Engaged Fans.", diensten: ["maileon", "blob"] },
  { id: "meldingen", naam: "Meldingen", pad: "/api/cron/notify", schema: "*/10 * * * *", waar: "vercel", omschrijving: "Stuurt nieuwe meldingen naar Teams.", diensten: ["teams", "maileon", "blob"] },
  { id: "paid-ads-analyse", naam: "Paid ads-analyse", pad: "/api/yves/paid-ads/dagelijks", schema: "35 5 * * *", waar: "vercel", omschrijving: "Maakt de dagelijkse analyse van paid ads.", diensten: ["meta", "anthropic", "blob"] },
  { id: "paid-ads-planning", naam: "Paid ads-planning", pad: "/api/yves/paid-ads/planning/uitvoeren", schema: "*/5 * * * *", waar: "vercel", omschrijving: "Zet ingeplande advertenties op pauze en zet tijdelijke budgetten aan en terug.", diensten: ["meta", "blob"] },
  { id: "gebruik", naam: "Gebruik optellen", pad: "/api/cron/gebruik", schema: "*/15 * * * *", waar: "vercel", omschrijving: "Telt het gebruik van de tools en het modelgebruik op.", diensten: ["blob"] },
  { id: "architectuur", naam: "Architectuur meten", pad: "/api/cron/architectuur", schema: "47 2 * * *", waar: "vercel", omschrijving: "Meet de opslag en controleert elke koppeling.", diensten: ["blob", "bunny"] },
  { id: "ticket-snapshot", naam: "Ticket-snapshot", pad: "/api/ticket-history/snapshot", schema: "0 */2 * * *", waar: "github", workflow: "ticket-snapshot.yml", omschrijving: "Zou beschikbaar en verkocht per event vastleggen.", diensten: ["github", "ringside", "blob"], bekendProbleem: "De route bestaat niet (meer); de workflow krijgt een 404. Ticket-snapshots worden nu alleen gelezen." },
  { id: "tld-overzicht", naam: "TLD-scan", pad: "/api/tld-overzicht/upload", schema: "handmatig", waar: "github", workflow: "tld-overzicht.yml", omschrijving: "Scant psv.<tld> met Playwright en levert screenshots af.", diensten: ["github", "blob"] },
];

export const WEBHOOKS: Webhook[] = [
  { id: "fandesk-in", naam: "FANdesk-tickets", richting: "in", adres: "/api/fandesk", sleutel: "FANDESK_INGEST_SECRET", omschrijving: "n8n stuurt elk uur de nieuwe tickets.", tools: ["/dashboard/fandesk"] },
  { id: "notify-in", naam: "Meldingen van buiten", richting: "in", adres: "/api/notify", sleutel: "NOTIFY_INBOUND_SECRET", omschrijving: "n8n kan een melding afleveren.", tools: [] },
  { id: "copy-uit", naam: "Mail tekst generator", richting: "uit", adres: "n8n-webhook", sleutel: "N8N_WEBHOOK_URL", omschrijving: "Zonder gekoppelde vaardigheid gaat de vraag naar een n8n-workflow.", tools: ["/dashboard/copy-generator", "/dashboard/huisstijl-checker"] },
  { id: "teams-uit", naam: "Teams-kanalen", richting: "uit", adres: "Teams Workflows", sleutel: "TEAMS_WEBHOOK_*", omschrijving: "Meldingen naar de kanalen uit Beheer > Meldingen.", tools: [] },
];

/* ---------- Replicate ---------- */

export const REPLICATE_MODELLEN: ReplicateModel[] = [
  { id: "google/nano-banana", waarvoor: "Beelden maken en bewerken", tools: ["/dashboard/kleurplaat", "/dashboard/groepsfoto"] },
  { id: "google/nano-banana-pro", waarvoor: "Beelden maken en bewerken", tools: ["/dashboard/kleurplaat", "/dashboard/groepsfoto"] },
  { id: "bytedance/seedream-4", waarvoor: "Beelden maken en bewerken", tools: ["/dashboard/kleurplaat", "/dashboard/groepsfoto"] },
  { id: "black-forest-labs/flux-kontext-max", waarvoor: "Beelden bewerken", tools: ["/dashboard/kleurplaat", "/dashboard/groepsfoto"] },
  { id: "openai/gpt-4o-transcribe", waarvoor: "Spraak naar tekst", tools: ["/dashboard/assistent"] },
  { id: "minimax/speech-02-turbo", waarvoor: "Tekst naar spraak", tools: ["/dashboard/assistent"] },
];

/* ---------- Hulpjes ---------- */

export function dienst(id: string): Dienst | undefined {
  return DIENSTEN.find((d) => d.id === id);
}

/** Of een environment variable onder deze sleutel valt (exact, of een groep met `*`). */
export function sleutelPast(sleutel: string, naam: string): boolean {
  return sleutel.endsWith("*") ? naam.startsWith(sleutel.slice(0, -1)) : sleutel === naam;
}

/** Alle sleutels uit het register, met de dienst erbij. */
export function alleSleutels(): { dienst: Dienst; sleutel: Sleutel }[] {
  return DIENSTEN.flatMap((d) => d.sleutels.map((sleutel) => ({ dienst: d, sleutel })));
}

/** De map uit het register waar dit Blob-pad onder valt (de langste die past), of `null`. */
export function mapVoorPad(pad: string): OpslagMap | null {
  let beste: OpslagMap | null = null;
  for (const m of BLOB_MAPPEN) {
    if (pad.startsWith(m.prefix) && (!beste || m.prefix.length > beste.prefix.length)) beste = m;
  }
  return beste;
}

/* ---------- Pakketten ---------- */

/**
 * Wat elk direct pakket uit `package.json` doet. De test houdt deze lijst gelijk
 * aan `package.json`: een nieuw pakket krijgt hier een regel.
 */
export const PAKKET_UITLEG: Record<string, string> = {
  "@anthropic-ai/sdk": "Praten met Claude",
  "@google-analytics/data": "Cijfers uit Google Analytics",
  "@modelcontextprotocol/sdk": "MCP-servers voor de assistent, en de eigen MCP-routes",
  "@node-saml/node-saml": "Inloggen met Microsoft (SAML)",
  "@psv/branding": "PSV-huisstijl: fonts, kleuren en iconen (in deze repo)",
  "@radix-ui/react-label": "Bouwsteen voor formulieren",
  "@radix-ui/react-progress": "Bouwsteen voor voortgangsbalken",
  "@radix-ui/react-select": "Bouwsteen voor keuzelijsten",
  "@radix-ui/react-separator": "Bouwsteen voor scheidingslijnen",
  "@radix-ui/react-slot": "Bouwsteen voor knoppen",
  "@radix-ui/react-tabs": "Bouwsteen voor tabbladen",
  "@radix-ui/react-tooltip": "Bouwsteen voor tooltips",
  "@tesseract.js-data/eng": "Taaldata voor tekstherkenning in Fotomoment",
  "@vercel/blob": "Lezen en schrijven in Vercel Blob",
  "class-variance-authority": "Varianten van componenten (styling)",
  clsx: "CSS-klassen samenvoegen",
  fflate: "Zip-bestanden maken en lezen (Maileon-templates)",
  jsqr: "QR-codes lezen in Fotomoment",
  "lucide-react": "Iconen",
  next: "Het framework van de hele app",
  qrcode: "QR-codes maken in Fotomoment",
  react: "De bouwstenen van elke pagina",
  "react-dom": "React in de browser",
  "read-excel-file": "Excel-bestanden inlezen",
  recharts: "Grafieken",
  sharp: "Afbeeldingen verkleinen en omzetten",
  "tailwind-merge": "Tailwind-klassen samenvoegen",
  "tesseract.js": "Tekstherkenning (OCR) in Fotomoment",
  zod: "Invoer controleren",
  "@types/node": "Types voor Node (alleen bij het bouwen)",
  "@types/qrcode": "Types voor qrcode (alleen bij het bouwen)",
  "@types/react": "Types voor React (alleen bij het bouwen)",
  "@types/react-dom": "Types voor React DOM (alleen bij het bouwen)",
  autoprefixer: "CSS voor alle browsers (bij het bouwen)",
  esbuild: "De Bunny edge scripts bundelen",
  eslint: "Code nakijken",
  "eslint-config-next": "Regels voor eslint",
  playwright: "Browser voor de domeinscan (GitHub Actions)",
  postcss: "CSS verwerken (bij het bouwen)",
  tailwindcss: "Styling",
  typescript: "Types controleren",
};

export interface ExterneCode {
  id: string;
  naam: string;
  versie: string;
  soort: "edge-import" | "github-action";
  /** Waar het binnenkomt. */
  bron: string;
  waar: string;
  /** De npm-naam, als het een npm-pakket is: dan controleren we het op lekken. */
  npm?: string;
  /** Wat je moet weten, bijvoorbeeld over het risico. */
  let?: string;
}

/**
 * Code van buiten die niet via `npm install` binnenkomt. De test houdt dit
 * gelijk aan de edge scripts en de GitHub-workflows.
 */
export const EXTERNE_CODE: ExterneCode[] = [
  {
    id: "bunny-edgescript-sdk",
    naam: "@bunny.net/edgescript-sdk",
    versie: "0.13.0",
    soort: "edge-import",
    bron: "https://esm.sh/@bunny.net/edgescript-sdk@0.13.0",
    waar: "Edge scripts Groepsfoto en Fotomoment op Bunny",
    npm: "@bunny.net/edgescript-sdk",
    let: "Wordt bij het starten van het edge script van esm.sh geladen; de versie staat vast.",
  },
  {
    id: "actions/checkout",
    naam: "actions/checkout",
    versie: "v4",
    soort: "github-action",
    bron: "GitHub Marketplace",
    waar: "Workflow TLD overzicht",
    let: "Vastgezet op een hoofdversie, niet op een commit: een nieuwe v4-release komt vanzelf mee.",
  },
  {
    id: "actions/setup-node",
    naam: "actions/setup-node",
    versie: "v4",
    soort: "github-action",
    bron: "GitHub Marketplace",
    waar: "Workflow TLD overzicht",
    let: "Vastgezet op een hoofdversie, niet op een commit: een nieuwe v4-release komt vanzelf mee.",
  },
  {
    id: "actions/upload-artifact",
    naam: "actions/upload-artifact",
    versie: "v4",
    soort: "github-action",
    bron: "GitHub Marketplace",
    waar: "Workflow TLD overzicht",
    let: "Vastgezet op een hoofdversie, niet op een commit: een nieuwe v4-release komt vanzelf mee.",
  },
];
