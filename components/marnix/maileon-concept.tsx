"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertCircle, Check, Copy, Download, ExternalLink, FileUp, Loader2, RefreshCw } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { TEMPLATES, type MailOpzet, type Punt } from "@/lib/asana/brief";
import { builderPunten, mailUitOpzet, zonderFooterbeeld } from "@/lib/asana/mail";
import { MAX_NAAM, NAAM_ADVIES, conceptNaam } from "@/lib/maileon/concept-naam";
import { TE_VULLEN, kiesMaileonTemplate } from "@/lib/maileon/template-naam";
import type { Template } from "@/lib/mail-builder/html";
import type { Editor, MaileonTemplate } from "@/lib/maileon/templates";
import { generateEmailHTML, type MailBuilderState } from "@/lib/mail-builder/html";

/**
 * Testpagina: een mail als concept in Maileon zetten en de voorbeeldlink
 * delen. De mail komt uit een taak in het Asana-testproject (de content brief
 * wordt omgezet met de generator van de Mail Builder), uit een Download van
 * de Mail Builder, of uit een template in Maileon zelf (dan een nieuw concept
 * op dat template, de inhoud vul je in Maileon). Staat het template uit de
 * brief in Maileon, dan is dat het beginpunt en vult de server het met de
 * brief. Bij een Asana-taak zet de server daarna een reactie met de link op
 * de taak. Server: `app/api/marnix/*`.
 */

/** De staat die de Mail Builder achter de HTML zet bij Download. */
const STAAT = /\s*<!--\s*mailbuilder-state:([\s\S]*?)\s*-->\s*$/;

interface Bestand {
  naam: string;
  html: string;
  kb: number;
  template?: string;
  /** Gezet als de mail uit een Asana-taak komt. */
  asanaTaakId?: string;
  /** Het template uit de brief: de Mail Builder ("PSV Kaartverkoop") en eventueel de variant ("Kaartverkoop Vrouwen"). */
  briefTemplate?: { template: Template; label: string; templateNaam?: string };
}

interface Uitkomst {
  mailingId: number;
  naam: string;
  nieuw: boolean;
  vervangen: boolean;
  /** Leeg bij een concept op een template als Maileon geen voorbeeld gaf. */
  voorbeeldUrl: string | null;
  voorbeeldBron: "maileon" | "export";
  bijgewerkt: string;
  /** Het Maileon-account van de mailing, zoals "PSV Operational". */
  account?: string;
  asana?: { reactie: boolean; sectie?: string; fout?: string };
  /** Gezet bij een concept op een template uit Maileon. */
  template?: { pad: string; editor: Editor };
  /** Gezet als een mail uit Asana op het template uit Maileon staat, gevuld met de brief. */
  maileonTemplate?: string;
  /** Wat de brief vroeg maar het template niet kon. */
  letOp?: string[];
}

interface Bestaand {
  mailingId: number;
  naam: string;
  bijgewerkt: string;
  voorbeeldUrl: string;
  account?: string;
}

interface Fout {
  melding: string;
  code?: string;
}

interface TaakKort {
  gid: string;
  naam: string;
  sectie?: string;
}

interface AsanaBrief {
  taak: { gid: string; naam: string; url?: string; sectie?: string };
  punten: Punt[];
}

interface Ronde {
  bekeken: number;
  verwerkt: { gid: string; naam: string; actie: string; melding?: string; mailingId?: number }[];
}

const ACTIE_TEKST: Record<string, string> = {
  concept: "concept in Maileon, reactie met de link, naar Feedback",
  wachten: "brief niet compleet: reactie met wat er mist, naar Wachten op input",
  fout: "Maileon weigerde; de reden staat in de reactie",
  storing: "storing, de volgende ronde probeert het opnieuw",
  teruggezet: "brief niet veranderd, teruggezet",
};

const EDITOR: Record<Editor, string> = { cms2: "nieuwe editor", cms1: "oude editor" };

function templateSleutel(t: Pick<MaileonTemplate, "editor" | "pad">): string {
  return `${t.editor}:${t.pad}`;
}

function datum(iso: string): string {
  return new Date(iso).toLocaleDateString("nl-NL", { day: "numeric", month: "short", year: "numeric" });
}

function tijdstip(iso: string): string {
  return new Date(iso).toLocaleString("nl-NL", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

const SELECT_KLASSEN =
  "flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50";

function PuntenLijst({ punten }: { punten: Punt[] }) {
  const nodig = punten.filter((p) => p.soort === "nodig");
  const letOp = punten.filter((p) => p.soort === "let-op");
  const verbeterd = punten.filter((p) => p.soort === "verbeterd");
  return (
    <>
      {nodig.length > 0 && (
        <div className="alert alert--error mb-0">
          <p className="font-bold">Nog nodig</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5">
            {nodig.map((p) => (
              <li key={p.tekst}>{p.tekst}</li>
            ))}
          </ul>
        </div>
      )}
      {letOp.length > 0 && (
        <div className="alert alert--warning mb-0">
          <p className="font-bold">Let op</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5">
            {letOp.map((p) => (
              <li key={p.tekst}>{p.tekst}</li>
            ))}
          </ul>
        </div>
      )}
      {verbeterd.length > 0 && (
        <div className="alert alert--info mb-0">
          <p className="font-bold">Verbeterd in de mail</p>
          <p className="text-sm">Taalfouten en huisstijl; de brief in Asana blijft zoals hij is.</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5">
            {verbeterd.map((p) => (
              <li key={p.tekst}>{p.tekst}</li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}

export function MaileonConcept() {
  const [bestand, setBestand] = useState<Bestand | null>(null);
  const [bestandMelding, setBestandMelding] = useState<{ tekst: string; soort: "error" | "warning" } | null>(null);
  const [naam, setNaam] = useState("");
  const [dmid, setDmid] = useState("");
  const [onderwerp, setOnderwerp] = useState("");
  const [previewTekst, setPreviewTekst] = useState("");
  const [bestaand, setBestaand] = useState<Bestaand | null>(null);
  const [bezig, setBezig] = useState(false);
  const [fout, setFout] = useState<Fout | null>(null);
  const [uitkomst, setUitkomst] = useState<Uitkomst | null>(null);
  const [gekopieerd, setGekopieerd] = useState(false);
  const invoerRef = useRef<HTMLInputElement>(null);

  // Asana
  const [taken, setTaken] = useState<TaakKort[] | null>(null);
  const [takenFout, setTakenFout] = useState<string | null>(null);
  const [gekozen, setGekozen] = useState("");
  const [briefBezig, setBriefBezig] = useState(false);
  const [brief, setBrief] = useState<AsanaBrief | null>(null);
  const [briefFout, setBriefFout] = useState<string | null>(null);
  const [builderState, setBuilderState] = useState<MailBuilderState | null>(null);
  const [voorbeeld, setVoorbeeld] = useState("");

  // Templates in Maileon
  const [templates, setTemplates] = useState<MaileonTemplate[] | null>(null);
  const [templatesFout, setTemplatesFout] = useState<string | null>(null);
  const [templatesLetOp, setTemplatesLetOp] = useState<string[]>([]);
  const [templatesMap, setTemplatesMap] = useState("");
  const [andereMappen, setAndereMappen] = useState<string[]>([]);
  const [gekozenTemplate, setGekozenTemplate] = useState("");
  const [template, setTemplate] = useState<MaileonTemplate | null>(null);

  // Automaat
  const [ronde, setRonde] = useState<Ronde | null>(null);
  const [rondeBezig, setRondeBezig] = useState(false);
  const [rondeFout, setRondeFout] = useState<string | null>(null);

  const maileonNaam = conceptNaam(naam, dmid);
  const naamTeLang = maileonNaam.length > MAX_NAAM;
  const naamLang = maileonNaam.length > NAAM_ADVIES;

  // De open taken in het Asana-testproject.
  const laadTaken = useCallback(async () => {
    try {
      const res = await fetch("/api/marnix/asana");
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setTakenFout(data.error ?? `Asana gaf een fout (${res.status}).`);
        setTaken([]);
        return;
      }
      setTakenFout(null);
      setTaken((data.taken as TaakKort[] | undefined) ?? []);
    } catch {
      setTakenFout("Asana is niet bereikbaar.");
      setTaken([]);
    }
  }, []);

  useEffect(() => {
    void laadTaken();
  }, [laadTaken]);

  // De templates uit de map voor PSV Tools in Maileon, van de nieuwe en de oude editor.
  const laadTemplates = useCallback(async () => {
    try {
      const res = await fetch("/api/marnix/maileon-templates");
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setTemplatesFout(data.error ?? `Maileon gaf een fout (${res.status}).`);
        setTemplates([]);
        return;
      }
      setTemplatesFout(null);
      setTemplatesLetOp((data.fouten as string[] | undefined) ?? []);
      setTemplatesMap(typeof data.map === "string" ? data.map : "");
      setAndereMappen((data.andereMappen as string[] | undefined) ?? []);
      setTemplates((data.templates as MaileonTemplate[] | undefined) ?? []);
    } catch {
      setTemplatesFout("PSV Tools is niet bereikbaar.");
      setTemplates([]);
    }
  }, []);

  useEffect(() => {
    void laadTemplates();
  }, [laadTemplates]);

  /** Eén ronde van de automaat, zonder op de cron te wachten. */
  async function draaiNu() {
    setRondeBezig(true);
    setRondeFout(null);
    setRonde(null);
    try {
      const res = await fetch("/api/marnix/asana/automaat");
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setRondeFout(data.error ?? `Er ging iets mis (${res.status}).`);
        return;
      }
      setRonde(data as Ronde);
      void laadTaken();
    } catch {
      setRondeFout("PSV Tools is niet bereikbaar.");
    } finally {
      setRondeBezig(false);
    }
  }

  // Staat er al een concept voor deze mail? Dan werkt opnieuw zetten dat concept bij.
  // Mails uit Asana staan per taak, de rest per DMID of naam.
  const asanaTaakId = bestand?.asanaTaakId ?? "";
  useEffect(() => {
    if (!dmid.trim() && maileonNaam.length < 3) {
      setBestaand(null);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const params = new URLSearchParams({ dmid: dmid.trim(), naam, ...(asanaTaakId && { asana: asanaTaakId }) });
        const res = await fetch(`/api/marnix/maileon-concept?${params}`, { signal: controller.signal });
        const data = await res.json().catch(() => ({}));
        setBestaand(res.ok ? ((data.concept as Bestaand | null) ?? null) : null);
      } catch {
        // Afgebroken of geen verbinding: dan tonen we niets.
      }
    }, 400);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [dmid, naam, maileonNaam.length, uitkomst, asanaTaakId]);

  function wisUitkomst() {
    setUitkomst(null);
    setFout(null);
    setBestandMelding(null);
  }

  async function haalBrief() {
    if (!gekozen) return;
    wisUitkomst();
    setTemplate(null);
    setBriefBezig(true);
    setBriefFout(null);
    setBrief(null);
    try {
      const res = await fetch(`/api/marnix/asana/${gekozen}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setBriefFout(data.error ?? `Er ging iets mis (${res.status}).`);
        return;
      }
      const taak = data.taak as AsanaBrief["taak"];
      const u = data.uitkomst as { opzet: MailOpzet | null; onderwerp: string; punten: Punt[] };
      setOnderwerp(u.onderwerp);
      if (!u.opzet) {
        setBrief({ taak, punten: u.punten });
        setBestand(null);
        setBuilderState(null);
        setVoorbeeld("");
        return;
      }
      const opzet = u.opzet;
      const mail = mailUitOpzet(opzet);
      // Wat de Mail Builder zelf zou weigeren bij Download, hoort er ook bij.
      const builder = builderPunten(mail.problemen);
      setBrief({ taak, punten: [...u.punten, ...builder] });
      setBuilderState(mail.state);
      setBestand({
        naam: taak.naam,
        html: mail.html,
        kb: Math.round(mail.html.length / 1024),
        template: mail.state.template,
        asanaTaakId: taak.gid,
        briefTemplate: { template: opzet.template, label: TEMPLATES[opzet.template].label, templateNaam: opzet.templateNaam },
      });
      setVoorbeeld(mail.voorbeeld);
      setNaam(opzet.mailNaam);
      setDmid(opzet.dmid ?? "");
      setPreviewTekst(opzet.preheaderTekst);
    } catch {
      setBriefFout("PSV Tools is niet bereikbaar.");
    } finally {
      setBriefBezig(false);
    }
  }

  /** Dezelfde mail als Download voor de Mail Builder, om hem daar met de hand bij te werken. */
  function downloadVoorBuilder() {
    if (!builderState) return;
    const html = generateEmailHTML(builderState, true);
    const staat = JSON.stringify(builderState).replace(/-->/g, "--\\u003E");
    const blob = new Blob([`${html}\n<!-- mailbuilder-state:${staat} -->`], { type: "text/html" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `psv-mail-${builderState.template}-${builderState.dmid || "asana"}.html`;
    a.click();
    URL.revokeObjectURL(url);
  }

  /** Een template uit Maileon als bron: dan geen Asana-brief of HTML. */
  function kiesTemplate() {
    const t = (templates ?? []).find((x) => templateSleutel(x) === gekozenTemplate);
    if (!t) return;
    wisUitkomst();
    setBrief(null);
    setBestand(null);
    setBuilderState(null);
    setVoorbeeld("");
    setTemplate(t);
  }

  function kiesBestand(file: File) {
    wisUitkomst();
    setTemplate(null);
    setBrief(null);
    setBuilderState(null);
    setVoorbeeld("");
    const reader = new FileReader();
    reader.onload = () => {
      const tekst = typeof reader.result === "string" ? reader.result : "";
      if (!/<html[\s>]/i.test(tekst)) {
        setBestand(null);
        setBestandMelding({ soort: "error", tekst: "Dit bestand lijkt geen HTML van een mail. Gebruik de Download uit de Mail Builder." });
        return;
      }
      const match = tekst.match(STAAT);
      let staat: Record<string, unknown> = {};
      if (match) {
        try {
          staat = JSON.parse(match[1]) as Record<string, unknown>;
        } catch {
          // Geen bruikbare staat: de velden vult de collega dan zelf in.
        }
      }
      const veld = (sleutel: string): string | undefined =>
        typeof staat[sleutel] === "string" ? (staat[sleutel] as string) : undefined;
      setBestand({ naam: file.name, html: tekst.replace(STAAT, ""), kb: Math.round(file.size / 1024), template: veld("template") });
      const mailNaam = veld("mailNaam");
      const staatDmid = veld("dmid");
      const preheader = veld("preheaderTekst");
      if (mailNaam !== undefined) setNaam(mailNaam);
      if (staatDmid !== undefined) setDmid(staatDmid);
      if (preheader !== undefined) setPreviewTekst(preheader);
      if (!match) {
        setBestandMelding({ soort: "warning", tekst: "Er zit geen opgeslagen staat van de Mail Builder in dit bestand. Vul de velden hieronder zelf in." });
      }
    };
    reader.onerror = () => setBestandMelding({ soort: "error", tekst: "Het bestand kon niet worden gelezen." });
    reader.readAsText(file, "utf-8");
  }

  const problemen = [
    !bestand && !template && "Kies een Asana-taak, de HTML uit de Mail Builder of een template uit Maileon.",
    maileonNaam.length < 3 && "Vul de mailnaam in.",
    naamTeLang && `De naam in Maileon is te lang (${maileonNaam.length} tekens).`,
    !onderwerp.trim() && "Vul het onderwerp in.",
  ].filter((p): p is string => typeof p === "string");

  async function zetInMaileon(nieuw = false) {
    if ((!bestand && !template) || problemen.length > 0) return;
    setBezig(true);
    setFout(null);
    setUitkomst(null);
    setGekopieerd(false);
    try {
      // Een template: altijd een nieuw concept op dat template. Anders de HTML.
      const res = template
        ? await fetch("/api/marnix/maileon-templates", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              template: { pad: template.pad, editor: template.editor },
              naam,
              dmid,
              onderwerp,
              previewTekst,
            }),
          })
        : await fetch("/api/marnix/maileon-concept", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              html: bestand?.html,
              naam,
              dmid,
              onderwerp,
              previewTekst,
              nieuw,
              ...(bestand?.asanaTaakId && { asanaTaakId: bestand.asanaTaakId }),
            }),
          });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFout({ melding: data.error ?? `Er ging iets mis (${res.status}).`, code: data.code });
        return;
      }
      setUitkomst(data as Uitkomst);
    } catch {
      setFout({ melding: "PSV Tools is niet bereikbaar. Controleer je verbinding en probeer het opnieuw." });
    } finally {
      setBezig(false);
    }
  }

  const volledigeLink =
    uitkomst?.voorbeeldUrl && typeof window !== "undefined" ? new URL(uitkomst.voorbeeldUrl, window.location.origin).toString() : "";
  // Een concept op een template is altijd nieuw; een eerder concept voor deze DMID blijft dan staan.
  const bijwerken = !!bestaand && !template;
  const beideEditors = new Set((templates ?? []).map((t) => t.editor)).size > 1;
  // Het template in Maileon dat het beginpunt wordt voor de mail uit Asana (zelfde keuze als de server).
  const keuze = bestand?.asanaTaakId && bestand.briefTemplate ? kiesMaileonTemplate(templates ?? [], bestand.briefTemplate) : {};
  const startTemplate = keuze.template;
  const templateMappen = [...new Set((templates ?? []).map((t) => t.map))];

  async function kopieer() {
    await navigator.clipboard.writeText(volledigeLink);
    setGekopieerd(true);
    setTimeout(() => setGekopieerd(false), 2000);
  }

  return (
    <div className="max-w-3xl space-y-6">
      {/* Automatisch */}
      <Card>
        <CardHeader>
          <CardTitle className="text-xl">Automatisch</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Elke 5 minuten kijkt PSV Tools in de sectie Nieuwe aanvraag van het Asana-testproject. Is de brief compleet,
            dan komt de mail als concept in Maileon, met een reactie met de voorbeeldlink, en gaat de taak naar
            Feedback. Zo niet, dan een reactie met wat er mist, en de taak gaat naar Wachten op input. Past de
            aanvrager de brief aan, dan pakt de volgende ronde hem weer op.
          </p>
          <Button type="button" variant="outline" onClick={draaiNu} disabled={rondeBezig}>
            {rondeBezig ? <Loader2 className="animate-spin" /> : <RefreshCw />}
            Nu verwerken
          </Button>
          {rondeFout && <div className="alert alert--error mb-0">{rondeFout}</div>}
          {ronde && (
            <div className="alert alert--info mb-0">
              <p>
                {ronde.bekeken} {ronde.bekeken === 1 ? "taak" : "taken"} bekeken.
                {ronde.verwerkt.length === 0 && " Niets te doen: geen nieuwe of gewijzigde briefs."}
              </p>
              {ronde.verwerkt.length > 0 && (
                <ul className="mt-1 list-disc space-y-0.5 pl-5">
                  {ronde.verwerkt.map((v) => (
                    <li key={v.gid}>
                      <span className="font-bold">{v.naam}</span>: {ACTIE_TEKST[v.actie] ?? v.actie}
                      {v.mailingId ? ` (mailing ${v.mailingId})` : ""}
                      {v.melding && v.actie !== "teruggezet" ? `. ${v.melding}` : ""}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* 1. De mail */}
      <Card>
        <CardHeader>
          <CardTitle className="text-xl">1. De mail</CardTitle>
        </CardHeader>
        <CardContent className="space-y-5">
          {/* Uit Asana */}
          <div className="space-y-3">
            <Label htmlFor="mc-taak">Uit Asana (testproject)</Label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <select
                id="mc-taak"
                className={SELECT_KLASSEN}
                value={gekozen}
                onChange={(e) => setGekozen(e.target.value)}
                disabled={!taken || taken.length === 0}
              >
                <option value="">{taken === null ? "Taken laden…" : taken.length ? "Kies een taak" : "Geen open taken"}</option>
                {(taken ?? []).map((t) => (
                  <option key={t.gid} value={t.gid}>
                    {t.naam}
                    {t.sectie ? ` · ${t.sectie}` : ""}
                  </option>
                ))}
              </select>
              <Button type="button" onClick={haalBrief} disabled={!gekozen || briefBezig} className="shrink-0">
                {briefBezig ? <Loader2 className="animate-spin" /> : <Check />}
                Brief ophalen
              </Button>
            </div>
            {takenFout && <div className="alert alert--error mb-0">{takenFout}</div>}
            {briefFout && <div className="alert alert--error mb-0">{briefFout}</div>}
            {brief && (
              <div className="space-y-3">
                <p className="text-sm">
                  <span className="font-bold">{brief.taak.naam}</span>
                  {brief.taak.sectie && <span className="text-muted-foreground"> · {brief.taak.sectie}</span>}
                  {brief.taak.url && (
                    <>
                      {" "}
                      <a href={brief.taak.url} target="_blank" rel="noopener noreferrer" className="underline">
                        Open in Asana
                      </a>
                    </>
                  )}
                </p>
                <PuntenLijst punten={startTemplate ? zonderFooterbeeld(brief.punten) : brief.punten} />
                {bestand?.briefTemplate && templates !== null && (
                  <p className="text-sm">
                    {startTemplate ? (
                      <>
                        Template in Maileon: <span className="font-bold">{startTemplate.naam}</span>. Dat is het beginpunt;
                        PSV Tools vult het met de brief.
                        {keuze.variantOntbreekt && ` Er staat geen template "${keuze.variantOntbreekt}" in Maileon.`}
                      </>
                    ) : !TE_VULLEN.has(bestand.briefTemplate.template) ? (
                      <span className="text-muted-foreground">
                        Een template uit Maileon voor {bestand.briefTemplate.label} kan PSV Tools nog niet vullen, dus de mail
                        komt uit de Mail Builder.
                      </span>
                    ) : (
                      <span className="text-muted-foreground">
                        Geen template voor {bestand.briefTemplate.templateNaam ?? bestand.briefTemplate.label} in de map{" "}
                        {templatesMap || "Templates - Mail Builder"} in Maileon, dus de mail komt uit de Mail Builder.
                      </span>
                    )}
                  </p>
                )}
                {builderState && (
                  <Button type="button" size="sm" variant="outline" onClick={downloadVoorBuilder}>
                    <Download />
                    Download voor de Mail Builder
                  </Button>
                )}
              </div>
            )}
          </div>

          {/* Of uit de Mail Builder */}
          <div className="space-y-3 border-t border-border pt-5">
            <Label>Of: HTML uit de Mail Builder</Label>
            <p className="text-sm text-muted-foreground">
              Gebruik de Download uit de Mail Builder. Daar zit de staat in, zodat naam, DMID en preview-tekst vanzelf
              worden ingevuld.
            </p>
            <input
              ref={invoerRef}
              type="file"
              accept=".html,.htm,text/html"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) kiesBestand(file);
                if (invoerRef.current) invoerRef.current.value = "";
              }}
            />
            <Button type="button" variant="outline" onClick={() => invoerRef.current?.click()}>
              <FileUp />
              HTML kiezen
            </Button>
            {bestand && !bestand.asanaTaakId && (
              <p className="text-sm">
                <span className="font-bold">{bestand.naam}</span>{" "}
                <span className="text-muted-foreground">
                  · {bestand.kb} kB{bestand.template ? ` · template ${bestand.template}` : ""}
                </span>
              </p>
            )}
            {bestandMelding && <div className={`alert alert--${bestandMelding.soort} mb-0`}>{bestandMelding.tekst}</div>}
          </div>

          {/* Of een template uit Maileon */}
          <div className="space-y-3 border-t border-border pt-5">
            <Label htmlFor="mc-template">Of: een template uit Maileon</Label>
            <p className="text-sm text-muted-foreground">
              De templates uit de map {templatesMap || "Templates - Mail Builder"} in Maileon. PSV Tools maakt een nieuw
              concept op het template, met de naam, het onderwerp en de preview-tekst hieronder. De inhoud vul je daarna in
              Maileon in.
            </p>
            <div className="flex flex-col gap-2 sm:flex-row">
              <select
                id="mc-template"
                className={SELECT_KLASSEN}
                value={gekozenTemplate}
                onChange={(e) => setGekozenTemplate(e.target.value)}
                disabled={!templates || templates.length === 0}
              >
                <option value="">
                  {templates === null ? "Templates laden…" : templates.length ? `Kies een template (${templates.length})` : "Geen templates gevonden"}
                </option>
                {templateMappen.map((map) => (
                  <optgroup key={map || "-"} label={map || "Zonder map"}>
                    {(templates ?? [])
                      .filter((t) => t.map === map)
                      .map((t) => (
                        <option key={templateSleutel(t)} value={templateSleutel(t)}>
                          {t.naam}
                          {beideEditors ? ` · ${EDITOR[t.editor]}` : ""}
                        </option>
                      ))}
                  </optgroup>
                ))}
              </select>
              <Button type="button" variant="outline" onClick={kiesTemplate} disabled={!gekozenTemplate} className="shrink-0">
                <Check />
                Template kiezen
              </Button>
            </div>
            {templatesFout && <div className="alert alert--error mb-0">{templatesFout}</div>}
            {templates?.length === 0 && andereMappen.length > 0 && (
              <div className="alert alert--warning mb-0">
                Geen templates in de map {templatesMap || "Templates - Mail Builder"}. Wel gevonden in Maileon:{" "}
                {andereMappen.join(", ")}.
              </div>
            )}
            {templatesLetOp.length > 0 && (
              <div className="alert alert--warning mb-0">
                <ul className="list-disc space-y-0.5 pl-5">
                  {templatesLetOp.map((m) => (
                    <li key={m}>{m}</li>
                  ))}
                </ul>
              </div>
            )}
            {template && (
              <p className="text-sm">
                <span className="font-bold">{template.naam}</span>{" "}
                <span className="text-muted-foreground">
                  · {template.map || "zonder map"} · {EDITOR[template.editor]}
                  {template.aangemaakt ? ` · gemaakt ${datum(template.aangemaakt)}` : ""}
                </span>
              </p>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Voorbeeld van een mail uit Asana */}
      {voorbeeld && (
        <Card>
          <CardHeader>
            <CardTitle className="text-xl">Voorbeeld</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <p className="text-sm text-muted-foreground">
              Zoals de Mail Builder hem toont. Dynamische velden staan hier nog als token; in het voorbeeld van Maileon
              zijn ze ingevuld.
              {startTemplate && ` In Maileon komt dezelfde tekst in het template ${startTemplate.naam}, dus de opmaak kan verschillen.`}
            </p>
            <iframe
              title="Voorbeeld van de mail"
              srcDoc={voorbeeld}
              sandbox=""
              className="h-[720px] w-full max-w-[640px] rounded-md border border-border bg-white"
            />
          </CardContent>
        </Card>
      )}

      {/* 2. Gegevens */}
      <Card>
        <CardHeader>
          <CardTitle className="text-xl">2. Gegevens</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-[1fr_12rem]">
            <div className="space-y-2">
              <Label htmlFor="mc-naam">Mailnaam</Label>
              <Input
                id="mc-naam"
                placeholder="2026.11.27 PSV Kaartverkoop - Bezoekersinfo Real Madrid"
                value={naam}
                onChange={(e) => setNaam(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="mc-dmid">DMID</Label>
              <Input id="mc-dmid" placeholder="DMID26-22619" value={dmid} onChange={(e) => setDmid(e.target.value)} />
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            Naam in Maileon: <code>{maileonNaam || "…"}</code> ({maileonNaam.length} tekens). Moet uniek zijn in Maileon.
            {naamLang && (
              <span className="text-warning">
                {" "}
                De API-documentatie van Maileon noemt {NAAM_ADVIES} tekens als maximum. Weigert Maileon de naam, maak hem dan korter.
              </span>
            )}
          </p>

          <div className="space-y-2">
            <Label htmlFor="mc-onderwerp">Onderwerp</Label>
            <Input
              id="mc-onderwerp"
              placeholder="🎟️ Belangrijke ticketinformatie Real Madrid - PSV"
              value={onderwerp}
              onChange={(e) => setOnderwerp(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">{onderwerp.trim().length} tekens. Op mobiel zie je er ongeveer 40 tot 50.</p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="mc-preview">Preview-tekst</Label>
            <Input
              id="mc-preview"
              placeholder="Lees deze informatie goed door"
              value={previewTekst}
              onChange={(e) => setPreviewTekst(e.target.value)}
            />
          </div>
        </CardContent>
      </Card>

      {/* 3. Naar Maileon */}
      <Card>
        <CardHeader>
          <CardTitle className="text-xl">3. Naar Maileon</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {bijwerken && bestaand && !uitkomst && (
            <div className="alert alert--info mb-0">
              Er staat al een concept voor deze mail: mailing {bestaand.mailingId}
              {bestaand.account && ` in account ${bestaand.account}`}, bijgewerkt {tijdstip(bestaand.bijgewerkt)}.
              Opnieuw zetten werkt dat concept bij, met dezelfde{" "}
              <a href={bestaand.voorbeeldUrl} target="_blank" rel="noopener noreferrer" className="underline">
                voorbeeldlink
              </a>
              .
            </div>
          )}

          {problemen.length > 0 && (
            <ul className="list-disc space-y-0.5 pl-5 text-xs text-muted-foreground">
              {problemen.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          )}

          <Button type="button" onClick={() => zetInMaileon(false)} disabled={bezig || problemen.length > 0}>
            {bezig ? <Loader2 className="animate-spin" /> : <Check />}
            {bijwerken ? "Concept bijwerken in Maileon" : "Als concept in Maileon zetten"}
          </Button>
          {bestand?.asanaTaakId && (
            <p className="text-xs text-muted-foreground">
              Daarna komt er een reactie met de voorbeeldlink op de Asana-taak, en gaat de taak naar Feedback.
            </p>
          )}

          {fout && (
            <div className="alert alert--error mb-0 space-y-3">
              <p className="flex items-start gap-2">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{fout.melding}</span>
              </p>
              {fout.code === "aangepast" && (
                <Button type="button" size="sm" variant="outline" onClick={() => zetInMaileon(true)} disabled={bezig}>
                  Toch een nieuw concept maken
                </Button>
              )}
              {fout.code === "aangepast" && (
                <p className="text-xs">Het nieuwe concept krijgt dezelfde naam; geeft Maileon een fout, pas dan de mailnaam aan.</p>
              )}
            </div>
          )}

          {uitkomst && (
            <div className="alert alert--success mb-0 space-y-3">
              <p>
                <span className="font-bold">{uitkomst.nieuw ? "Nieuw concept in Maileon." : "Concept bijgewerkt in Maileon."}</span>{" "}
                Mailing {uitkomst.mailingId}
                {uitkomst.account && ` in account ${uitkomst.account}`}: {uitkomst.naam}.
                {uitkomst.vervangen && " Het vorige concept bestond niet meer in Maileon; dit is een nieuw."}
                {uitkomst.template && ` Op het template ${uitkomst.template.pad}; vul de inhoud in Maileon in.`}
                {uitkomst.maileonTemplate && ` Op het template ${uitkomst.maileonTemplate}, gevuld met de brief.`}
              </p>
              {uitkomst.letOp && uitkomst.letOp.length > 0 && (
                <div className="text-sm">
                  <p className="font-bold">Let op</p>
                  <ul className="list-disc space-y-0.5 pl-5">
                    {uitkomst.letOp.map((t) => (
                      <li key={t}>{t}</li>
                    ))}
                  </ul>
                </div>
              )}
              {uitkomst.voorbeeldUrl ? (
                <>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <Input readOnly value={volledigeLink} onFocus={(e) => e.target.select()} className="font-text text-foreground" />
                    <div className="flex gap-2">
                      <Button type="button" size="sm" variant="outline" onClick={kopieer}>
                        {gekopieerd ? <Check /> : <Copy />}
                        {gekopieerd ? "Gekopieerd" : "Kopieer"}
                      </Button>
                      <Button type="button" size="sm" variant="outline" asChild>
                        <a href={uitkomst.voorbeeldUrl} target="_blank" rel="noopener noreferrer">
                          <ExternalLink />
                          Open
                        </a>
                      </Button>
                    </div>
                  </div>
                  <p className="text-xs">
                    {uitkomst.voorbeeldBron === "maileon"
                      ? "Het voorbeeld komt van Maileon zelf, met een algemeen contact (geen persoonsgegevens)."
                      : uitkomst.maileonTemplate
                        ? "Maileon gaf geen voorbeeld; bekijk het concept in Maileon."
                        : "Maileon gaf geen voorbeeld; dit voorbeeld komt uit de export, zonder dynamische velden."}{" "}
                    De link werkt zonder inloggen{uitkomst.template ? "." : " en blijft hetzelfde bij een nieuwe versie."}
                  </p>
                </>
              ) : (
                <p className="text-xs">Maileon gaf geen voorbeeld, dus er is geen voorbeeldlink. Bekijk het concept in Maileon.</p>
              )}
              {uitkomst.asana && (
                <p className="text-xs">
                  {uitkomst.asana.reactie
                    ? `Reactie met de link geplaatst in Asana${uitkomst.asana.sectie ? `, taak naar ${uitkomst.asana.sectie}` : ""}.`
                    : `Het concept staat erin, maar de reactie in Asana lukte niet: ${uitkomst.asana.fout ?? "onbekende fout"}`}
                </p>
              )}
            </div>
          )}

          <p className="text-xs text-muted-foreground">
            Daarna in Maileon: doelgroep kiezen (met de preference-regel), testmail en inplannen. PSV Tools verstuurt niets.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
