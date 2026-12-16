import {
  Armchair,
  BarChart2,
  BookOpen,
  CalendarDays,
  Building2,
  Camera,
  ClipboardCheck,
  Database,
  Earth,
  FileText,
  Globe,
  Headset,
  IdCard,
  LayoutDashboard,
  LayoutTemplate,
  Link2,
  ListFilter,
  Mail,
  MailPlus,
  Megaphone,
  MonitorPlay,
  MessagesSquare,
  Palette,
  Plug,
  Users,
  ShoppingBag,
  Target,
  Ticket,
  type LucideIcon,
} from "lucide-react";

/**
 * De ingangen van PSV Tools op één plek. Waar ze in de sidebar hangen staat in
 * `lib/navigation.ts`. De sidebar gebruikt `name` (kort, past
 * naast een icoon), het dashboard gebruikt `title` + `description` (de vraag
 * "waar kan Tools je mee helpen?" beantwoord je met een handeling, niet met een
 * productnaam). Zo kan er geen ingang bijkomen die maar op één plek opduikt.
 *
 * Het dashboard toont alleen `makeTools`; de kennisbank en de inzichten zijn
 * via de sidebar bereikbaar.
 */
export interface ToolEntry {
  /** Label in de sidebar. */
  name: string;
  /** Handeling op de dashboardkaart. */
  title: string;
  /** Subtekst op de dashboardkaart — één zin, wat je er doet. */
  description: string;
  href: string;
  icon: LucideIcon;
  badge?: string;
  /**
   * Niet in het menu en niet op het dashboard. De pagina blijft bestaan, met
   * hetzelfde toegangsrecht, voor wie de link heeft.
   */
  uitMenu?: boolean;
}

/** Navigatie-items die geen ingang zijn maar wel in de sidebar staan. */
export const navItems = [
  {
    name: "Overzicht",
    href: "/dashboard",
    icon: LayoutDashboard,
    exact: true,
  },
];

export const makeTools: ToolEntry[] = [
  {
    name: "Mail tekst generator",
    title: "Mail tekst schrijven",
    description:
      "Genereer e-mailcopy of een partnermailing met AI, in de PSV-tone-of-voice.",
    href: "/dashboard/copy-generator",
    icon: FileText,
  },
  {
    name: "UTM Builder",
    title: "UTM link aanmaken",
    description:
      "Bouw een getagde campagnelink volgens de taxonomie en bewaar hem voor later.",
    href: "/dashboard/utm-builder",
    icon: Link2,
  },
  {
    name: "Mail Builder",
    title: "Mail bouwen",
    description:
      "Zet een Maileon-mail in elkaar met kant-en-klare templates en huisstijlblokken.",
    href: "/dashboard/mail-builder",
    icon: MailPlus,
    // Mails komen nu uit Asana via de templates in Maileon (`docs/maileon-concept.md`).
    uitMenu: true,
  },
  {
    name: "Huisstijl Checker",
    title: "Tekst op huisstijl checken",
    description:
      "Laat je tekst controleren en corrigeren op basis van Het Rood-Witte Boekje.",
    href: "/dashboard/huisstijl-checker",
    icon: ClipboardCheck,
  },
  {
    name: "Rapportage generator",
    title: "Rapportage samenstellen",
    description:
      "Combineer inzichten tot één live rapportage en deel een link die zichzelf ververst.",
    href: "/dashboard/rapportage-generator",
    icon: BarChart2,
  },
];

export const knowledgeTools: ToolEntry[] = [
  {
    name: "Kennisbank",
    title: "Kennisbank doorzoeken",
    description:
      "Stel een vraag over de tools, processen en afspraken binnen PSV Marketing.",
    href: "/dashboard/kennisbank",
    icon: BookOpen,
    badge: "Beta",
  },
];

export const insightTools: ToolEntry[] = [
  {
    name: "Database",
    title: "Campagne-opbrengst meten",
    description:
      "Zet een campagne-export naast de SSO-database: wie was een nieuw record en wie kenden we al.",
    href: "/dashboard/database",
    icon: Database,
  },
  {
    name: "Paid Ads",
    title: "Paid ads analyseren",
    description:
      "Meta, TikTok, Google Ads en LinkedIn, opgesplitst naar bereik, verkeer en conversie.",
    href: "/dashboard/paid-ads",
    icon: Megaphone,
  },
  {
    name: "Ticketing Stadion",
    title: "Ticketverkoop Philips Stadion volgen",
    description:
      "Bezetting, verkooptempo en vergelijking met eerdere thuiswedstrijden van PSV.",
    href: "/dashboard/ticketing-stadion",
    icon: Ticket,
  },
  {
    name: "Ticketing Herdgang",
    title: "Bezetting De Herdgang bekijken",
    description:
      "Capaciteit, verkocht en vrij per vak bij thuiswedstrijden van Jong PSV en PSV Vrouwen.",
    href: "/dashboard/ticketing-herdgang",
    icon: Building2,
  },
  {
    name: "Memberships",
    title: "Memberships volgen",
    description:
      "Leden, aanwas, verlenging en uitval van Mijn PSV+, de PSV Fanclub en de andere memberships.",
    href: "/dashboard/memberships",
    icon: IdCard,
  },
  {
    name: "DM Performance",
    title: "DM performance bekijken",
    description:
      "Open rates, click rates en KPI's per mailing uit Maileon.",
    href: "/dashboard/dm-performance",
    icon: Mail,
  },
  {
    name: "Web Verkeer",
    title: "Web verkeer bekijken",
    description:
      "Sessies, gebruikers en verkeersbronnen van de PSV-websites via Google Analytics.",
    href: "/dashboard/web-verkeer",
    icon: Globe,
  },
  {
    name: "Landingspagina's",
    title: "Landingspagina's meten",
    description:
      "Sessies, registraties en conversies per interactieve campagne in Playable.",
    href: "/dashboard/landingspaginas",
    icon: LayoutTemplate,
  },
  {
    name: "PSV Play",
    title: "PSV Play-kijkcijfers bekijken",
    description:
      "Kijktijd, unieke kijkers, top-video's, live-uitzendingen en publiek van PSV Play via JW Player.",
    href: "/dashboard/psv-play",
    icon: MonitorPlay,
  },
  {
    name: "FANstore",
    title: "FANstore omzet bekijken",
    description:
      "Webshopomzet, transacties en best verkochte producten uit de FANstore.",
    href: "/dashboard/fanstore",
    icon: ShoppingBag,
  },
  {
    name: "FANdesk",
    title: "Supportvragen bekijken",
    description:
      "Hoeveel tickets er binnenkomen, waar ze over gaan en op welke momenten.",
    href: "/dashboard/fandesk",
    icon: Headset,
  },
  {
    name: "TLD overzicht",
    title: "Domeinen op psv.<tld> bekijken",
    description:
      "Wat er draait op psv.nl, psv.com, psv.co.uk en alle andere topleveldomeinen, met screenshots, om namaak en phishing te zien.",
    href: "/dashboard/tld-overzicht",
    icon: Earth,
  },
];

/**
 * De beta tools: een apart toegangsniveau (`lib/access.ts`). In de sidebar
 * staan ze onder hun onderdeel, met het label "Beta" (`lib/navigation.ts`).
 */
export const betaTools: Pick<ToolEntry, "name" | "href" | "icon">[] = [
  { name: "Assistent", href: "/dashboard/assistent", icon: MessagesSquare },
  { name: "Kleurplaat Creator", href: "/dashboard/kleurplaat", icon: Palette },
  { name: "Aangrenzende stoelen", href: "/dashboard/aangrenzende-stoelen", icon: Armchair },
  { name: "Groepsfoto", href: "/dashboard/groepsfoto", icon: Users },
  { name: "Fotomoment", href: "/dashboard/fotomoment", icon: Camera },
  { name: "Contact Filter Import", href: "/dashboard/contact-filter-import", icon: ListFilter },
  { name: "Playable loader (test)", href: "/dashboard/playable-loader", icon: Plug },
  { name: "Active & Engaged Fans", href: "/dashboard/fans", icon: Target },
  { name: "Contactdruk", href: "/dashboard/contactdruk", icon: CalendarDays },
];
