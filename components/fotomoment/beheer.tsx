"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronDown, Download, FileUp, Loader2, Plus, Printer, RefreshCw, Save, Trash2 } from "lucide-react";
import QRCode from "qrcode";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { track } from "@/lib/gebruik/client";
import { beoordeelCodes, toonCode, type Gebeurtenis } from "@/lib/fotomoment/code";
import { leesCodesCsv, type CsvUitslag } from "@/lib/fotomoment/import";
import {
  csv,
  isVoorbij,
  MAX_PER_KEER,
  qrLink,
  STANDAARD_ORIGINS,
  STANDAARD_TEKSTVERSIE,
  type FotomomentEvent,
  type Koppeling,
} from "@/lib/fotomoment/event";
import { FotosKoppelen } from "./koppelen";

async function vraag<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const body = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(body.error ?? `Er ging iets mis (HTTP ${res.status}).`);
  return body;
}

const post = (body: unknown): RequestInit => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

function datum(iso: string | null | undefined): string {
  return iso ? new Date(iso).toLocaleString("nl-NL", { dateStyle: "short", timeStyle: "short" }) : "";
}

function downloadTekst(naam: string, tekst: string) {
  const url = URL.createObjectURL(new Blob([tekst], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = naam;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ------------------------------------------------------------------ */
/* Instellingen                                                        */
/* ------------------------------------------------------------------ */

interface Formulier {
  slug: string;
  naam: string;
  einde: string;
  paginaUrl: string;
  origins: string;
  tekstversie: string;
  actief: boolean;
}

const LEEG: Formulier = {
  slug: "",
  naam: "",
  einde: "",
  paginaUrl: "https://club.psv.nl/",
  origins: STANDAARD_ORIGINS.join("\n"),
  tekstversie: STANDAARD_TEKSTVERSIE,
  actief: false,
};

function Instellingen({
  event,
  onBewaard,
}: {
  event: FotomomentEvent | null;
  onBewaard: (e: FotomomentEvent, melding?: string) => void;
}) {
  const [f, setF] = useState<Formulier>(LEEG);
  const [bezig, setBezig] = useState(false);
  const [fout, setFout] = useState<string | null>(null);

  useEffect(() => {
    setFout(null);
    setF(
      event
        ? {
            slug: event.slug,
            naam: event.naam,
            einde: event.einde,
            paginaUrl: event.paginaUrl,
            origins: event.origins.join("\n"),
            tekstversie: event.tekstversie,
            actief: event.actief,
          }
        : LEEG
    );
  }, [event]);

  async function bewaar(actief = f.actief) {
    setBezig(true);
    setFout(null);
    try {
      const res = await vraag<{ event: FotomomentEvent; bunnyFout?: string }>(
        "/api/fotomoment",
        post({ ...f, actief, origins: f.origins.split(/\s+/).filter(Boolean), nieuw: !event })
      );
      onBewaard(res.event, res.bunnyFout);
    } catch (err) {
      setFout(err instanceof Error ? err.message : "Opslaan mislukt.");
    } finally {
      setBezig(false);
    }
  }

  return (
    <section className="max-w-2xl space-y-4 rounded-lg border border-border bg-card p-4 shadow-card">
      {event && (
        <div className="flex flex-wrap items-center gap-3">
          <Badge variant={event.actief ? "success" : "warning"}>{event.actief ? "Aan" : "Uit"}</Badge>
          <span className="text-sm text-muted-foreground">
            {event.actief
              ? "Fans kunnen hun foto bekijken."
              : "Fans kunnen hun foto niet bekijken. Verwijderen en intrekken blijft wel werken."}
          </span>
          <Button size="sm" variant="outline" disabled={bezig} onClick={() => bewaar(!event.actief)}>
            {event.actief ? "Zet uit" : "Zet aan"}
          </Button>
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-2">
          <Label htmlFor="fm-naam">Naam</Label>
          <Input id="fm-naam" value={f.naam} onChange={(e) => setF({ ...f, naam: e.target.value })} placeholder="Kerstfoto 2026" />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="fm-slug">Sleutel</Label>
          <Input
            id="fm-slug"
            value={f.slug}
            disabled={!!event}
            onChange={(e) => setF({ ...f, slug: e.target.value.toLowerCase() })}
            placeholder="kerstfoto-2026"
          />
          <p className="form-hint">Staat in het adres van het script en in de widget. Ligt vast na aanmaken.</p>
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="fm-einde">Einddatum</Label>
          <Input id="fm-einde" type="date" value={f.einde} onChange={(e) => setF({ ...f, einde: e.target.value })} />
          <p className="form-hint">
            Tot en met deze dag kan iemand een code voor het eerst openen. Daarna ruim je ongebruikte foto&apos;s op.
          </p>
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="fm-versie">Versie toestemmingstekst</Label>
          <Input id="fm-versie" value={f.tekstversie} onChange={(e) => setF({ ...f, tekstversie: e.target.value })} />
          <p className="form-hint">Gaat bij elk vinkje mee in het logboek. Verhoog als de tekst op de pagina verandert.</p>
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="fm-pagina">Pagina in Playable</Label>
        <Input id="fm-pagina" value={f.paginaUrl} onChange={(e) => setF({ ...f, paginaUrl: e.target.value })} />
        <p className="form-hint">
          De QR-code op het kaartje linkt hierheen, met de code erachter:{" "}
          <code>{(f.paginaUrl || "…") + "#code=ABCD-EFGH"}</code>
        </p>
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="fm-origins">Pagina&apos;s die het script mogen aanroepen</Label>
        <Textarea id="fm-origins" rows={3} value={f.origins} onChange={(e) => setF({ ...f, origins: e.target.value })} />
        <p className="form-hint">Eén adres per regel, zonder pad: https://club.psv.nl</p>
      </div>
      {fout && <div className="alert alert--error text-sm">{fout}</div>}
      <Button onClick={() => bewaar()} disabled={bezig}>
        {bezig ? <Loader2 className="animate-spin" /> : <Save />} {event ? "Opslaan" : "Maak event"}
      </Button>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Kaartjes                                                            */
/* ------------------------------------------------------------------ */

async function printKaartjes(event: FotomomentEvent) {
  const venster = window.open("", "_blank");
  if (!venster) return;
  const domein = new URL(event.paginaUrl).host + new URL(event.paginaUrl).pathname.replace(/\/$/, "");
  const kaartjes = await Promise.all(
    event.codes.map(async (c) => {
      const svg = await QRCode.toString(qrLink(event, c.code), { type: "svg", margin: 0, errorCorrectionLevel: "M" });
      return `<div class="k"><div class="qr">${svg}</div><div class="t"><p class="kop">Jouw foto</p><p class="code">${toonCode(c.code)}</p><p>Scan de QR-code of ga naar<br><strong>${domein}</strong></p><p class="nr">${c.nummer}</p></div></div>`;
    })
  );
  venster.document.write(`<!DOCTYPE html><html lang="nl"><head><meta charset="utf-8"><title>Kaartjes ${event.naam}</title>
<style>
  @page { size: A4; margin: 10mm; }
  body { font-family: Arial, sans-serif; margin: 0; }
  .vel { display: grid; grid-template-columns: repeat(2, 85mm); grid-auto-rows: 50mm; gap: 4mm; justify-content: center; }
  .k { border: 0.3mm dashed #999; display: flex; align-items: center; gap: 5mm; padding: 5mm; box-sizing: border-box; break-inside: avoid; }
  .qr svg { width: 36mm; height: 36mm; display: block; }
  .t p { margin: 0 0 2mm; font-size: 9pt; line-height: 1.3; }
  .kop { font-weight: bold; font-size: 11pt !important; text-transform: uppercase; }
  .code { font: bold 16pt/1 "Courier New", monospace !important; letter-spacing: 0.05em; }
  .nr { color: #999; font-size: 7pt !important; }
</style></head><body><div class="vel">${kaartjes.join("")}</div></body></html>`);
  venster.document.close();
  venster.focus();
  setTimeout(() => venster.print(), 300);
}

function CodesImporteren({ event, onBijgewerkt }: { event: FotomomentEvent; onBijgewerkt: (e: FotomomentEvent) => void }) {
  const [bestand, setBestand] = useState<string | null>(null);
  const [uitslag, setUitslag] = useState<CsvUitslag | null>(null);
  const [ondanks, setOndanks] = useState(false);
  const [bezig, setBezig] = useState(false);
  const [fout, setFout] = useState<string | null>(null);
  const [klaar, setKlaar] = useState<string | null>(null);

  async function kies(file: File | undefined) {
    setFout(null);
    setKlaar(null);
    setOndanks(false);
    if (!file) return;
    setBestand(file.name);
    setUitslag(leesCodesCsv(await file.text()));
  }

  const oordeel = uitslag ? beoordeelCodes(uitslag.codes.map((c) => c.code)) : null;
  const bekend = new Set(event.codes.map((c) => c.code));
  const nieuw = uitslag ? uitslag.codes.filter((c) => !bekend.has(c.code)).length : 0;

  async function importeer() {
    if (!uitslag) return;
    setBezig(true);
    setFout(null);
    try {
      const res = await vraag<{ event: FotomomentEvent; toegevoegd: number; alBekend: number }>(
        "/api/fotomoment/codes",
        post({ slug: event.slug, codes: uitslag.codes, ondanks })
      );
      onBijgewerkt(res.event);
      setKlaar(`${res.toegevoegd} codes toegevoegd${res.alBekend ? `, ${res.alBekend} stonden er al in` : ""}.`);
      setUitslag(null);
      setBestand(null);
    } catch (err) {
      setFout(err instanceof Error ? err.message : "Importeren mislukt.");
    } finally {
      setBezig(false);
    }
  }

  return (
    <section className="max-w-2xl space-y-3 rounded-lg border border-border bg-card p-4 shadow-card">
      <h2 className="font-heading text-xl uppercase">Codes importeren</h2>
      <p className="text-sm text-muted-foreground">
        Heb je de codes al naar de drukker gestuurd? Kies dan dat CSV-bestand. Tools zoekt de kolom met &quot;code&quot;
        in de naam (anders de eerste kolom) en een kolom &quot;nummer&quot; als die er is. Hoofdletters, spaties en
        streepjes maken niet uit.
      </p>
      <label className="inline-flex">
        <span className="sr-only">CSV-bestand met codes</span>
        <input
          type="file"
          accept=".csv,.txt,text/csv,text/plain"
          className="text-sm file:mr-3 file:rounded-md file:border file:border-primary file:bg-background file:px-3 file:py-2 file:font-heading file:text-sm file:uppercase file:tracking-wide file:text-primary"
          onChange={(e) => kies(e.target.files?.[0])}
        />
      </label>

      {uitslag && (
        <div className="space-y-2 text-sm">
          <p>
            <strong>{bestand}</strong>: {uitslag.codes.length} codes in kolom &quot;{uitslag.kolom}&quot;
            {nieuw < uitslag.codes.length ? `, waarvan ${uitslag.codes.length - nieuw} al in dit event` : ""}.
          </p>
          {uitslag.codes.length > 0 && (
            <p className="text-muted-foreground">
              Bijvoorbeeld: {uitslag.codes.slice(0, 3).map((c) => toonCode(c.code)).join(", ")}
              {uitslag.codes[0].nummer !== null ? ` (met nummers, de eerste is ${uitslag.codes[0].nummer})` : ""}
            </p>
          )}
          {uitslag.botsing.length > 0 && (
            <div className="alert alert--error">
              {uitslag.botsing.length} code(s) verschillen alleen in hoofdletters van een andere code, bijvoorbeeld{" "}
              {uitslag.botsing.slice(0, 3).map((b) => `${b.a} en ${b.b}`).join("; ")}. Tools ziet dat als dezelfde code,
              dus twee gezinnen zouden elkaars foto&apos;s zien. Haal een van beide uit het bestand en geef dat gezin
              een ander kaartje.
            </div>
          )}
          {uitslag.dubbel.length > 0 && (
            <div className="alert alert--info">{uitslag.dubbel.length} code(s) staan dubbel in het bestand; die tellen één keer.</div>
          )}
          {uitslag.ongeldig.length > 0 && (
            <div className="alert alert--warning">
              {uitslag.ongeldig.length} regel(s) overgeslagen, geen code van 6 tot 24 letters en cijfers:{" "}
              {uitslag.ongeldig.slice(0, 5).map((o) => `regel ${o.regel} (${o.waarde || "leeg"})`).join(", ")}
              {uitslag.ongeldig.length > 5 ? " …" : ""}
            </div>
          )}
          {oordeel?.waarschuwing && <div className="alert alert--warning">{oordeel.waarschuwing}</div>}
          {oordeel?.fout && (
            <div className="alert alert--error space-y-2">
              <p>{oordeel.fout}</p>
              {uitslag.codes.length > 0 && (
                <label className="flex items-start gap-2">
                  <input type="checkbox" checked={ondanks} onChange={(e) => setOndanks(e.target.checked)} className="mt-0.5 h-4 w-4 accent-primary" />
                  Ik begrijp het risico en importeer ze toch
                </label>
              )}
            </div>
          )}
          <Button onClick={importeer} disabled={bezig || nieuw === 0 || uitslag.botsing.length > 0 || (!!oordeel?.fout && !ondanks)}>
            {bezig ? <Loader2 className="animate-spin" /> : <FileUp />} Importeer {nieuw} codes
          </Button>
        </div>
      )}
      {fout && <div className="alert alert--error text-sm">{fout}</div>}
      {klaar && <div className="alert alert--success text-sm">{klaar}</div>}
    </section>
  );
}

function Kaartjes({ event, onBijgewerkt }: { event: FotomomentEvent; onBijgewerkt: (e: FotomomentEvent) => void }) {
  const [aantal, setAantal] = useState(500);
  const [bezig, setBezig] = useState(false);
  const [fout, setFout] = useState<string | null>(null);

  async function maak() {
    setBezig(true);
    setFout(null);
    try {
      const res = await vraag<{ event: FotomomentEvent }>("/api/fotomoment/codes", post({ slug: event.slug, aantal }));
      onBijgewerkt(res.event);
      track("codes_gemaakt");
    } catch (err) {
      setFout(err instanceof Error ? err.message : "Codes maken mislukt.");
    } finally {
      setBezig(false);
    }
  }

  return (
    <div className="space-y-4">
      <CodesImporteren event={event} onBijgewerkt={onBijgewerkt} />

      <details className="group max-w-2xl rounded-lg border border-border bg-card p-4 shadow-card">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-heading text-xl uppercase [&::-webkit-details-marker]:hidden">
          Of laat Tools codes maken
          <ChevronDown className="h-5 w-5 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden />
        </summary>
        <div className="mt-3 space-y-3">
          <p className="text-sm text-muted-foreground">
            Er zijn nu <strong>{event.codes.length}</strong> codes. Tools maakt willekeurige codes van 8 tekens, zonder
            letters die op cijfers lijken.
          </p>
          <div className="flex flex-wrap items-end gap-3">
            <div className="flex flex-col gap-2">
              <Label htmlFor="fm-aantal">Aantal erbij</Label>
              <Input
                id="fm-aantal"
                type="number"
                min={1}
                max={MAX_PER_KEER}
                className="w-32"
                value={aantal}
                onChange={(e) => setAantal(Number(e.target.value))}
              />
            </div>
            <Button variant="outline" onClick={maak} disabled={bezig}>
              {bezig ? <Loader2 className="animate-spin" /> : <Plus />} Maak codes
            </Button>
          </div>
          {fout && <div className="alert alert--error text-sm">{fout}</div>}
        </div>
      </details>

      {event.codes.length > 0 && (
        <section className="max-w-2xl space-y-3 rounded-lg border border-border bg-card p-4 shadow-card">
          <h2 className="font-heading text-xl uppercase">Codes in dit event ({event.codes.length})</h2>
          <p className="text-sm text-muted-foreground">
            Download alle codes met nummer en een link naar de pagina met de code erin (voor een QR-code, als je die nog
            wilt laten drukken), of print zelf kaartjes.
          </p>
          <div className="flex flex-wrap gap-3">
            <Button asChild>
              <a href={`/api/fotomoment/codes?slug=${encodeURIComponent(event.slug)}`} onClick={() => track("export_gedownload")}>
                <Download /> Codes downloaden (CSV)
              </a>
            </Button>
            <Button variant="outline" onClick={() => printKaartjes(event)}>
              <Printer /> Zelf printen (A4, 10 per vel)
            </Button>
          </div>
          <p className="text-sm text-muted-foreground">
            Voorbeeld: kaartje {event.codes[0].nummer}, code <code>{toonCode(event.codes[0].code)}</code>, link{" "}
            <code>{qrLink(event, event.codes[0].code)}</code>
          </p>
        </section>
      )}

      <section className="max-w-2xl space-y-2 rounded-lg border border-border bg-card p-4 shadow-card text-sm">
        <h2 className="font-heading text-xl uppercase">Instructie voor de fotograaf</h2>
        <ol className="list-decimal space-y-1 pl-5">
          <li>Geef elk gezin bij de ingang een kaartje.</li>
          <li>
            Eerste foto: het kaartje, scherp en zo groot mogelijk in beeld, met de QR-code en het codevak er helemaal op.
            Tools herkent het kaartje aan de QR-code en leest dan de code. Leg het op een vaste plek op een standaard, of
            laat iemand het voor de borst houden.
          </li>
          <li>Daarna de foto&apos;s van het gezin. Bij het volgende gezin weer eerst het kaartje.</li>
          <li>Klok van de camera goed zetten. Werk met één camera per map.</li>
          <li>Na afloop: alle foto&apos;s in één map, ongesorteerd en zonder ze te hernoemen.</li>
        </ol>
      </section>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Overzicht                                                           */
/* ------------------------------------------------------------------ */

interface Rij {
  nummer: number;
  code: string;
  fotos: { id: string; breedte: number; hoogte: number }[];
  opgeruimd: string | null;
  eersteBekeken: string | null;
  keerBekeken: number;
  promotie: boolean;
  promotieSinds: string | null;
  promotieIngetrokken: string | null;
  verwijderd: string | null;
  logboek: Gebeurtenis[];
}

type Filter = "online" | "bekeken" | "niet-bekeken" | "promotie" | "verwijderd" | "alle";

const FILTERS: { id: Filter; label: string; past: (r: Rij) => boolean }[] = [
  { id: "online", label: "Met foto's", past: (r) => r.fotos.length > 0 },
  { id: "bekeken", label: "Bekeken", past: (r) => !!r.eersteBekeken },
  { id: "niet-bekeken", label: "Nog niet bekeken", past: (r) => r.fotos.length > 0 && !r.eersteBekeken },
  { id: "promotie", label: "Promotie: ja", past: (r) => r.promotie },
  { id: "verwijderd", label: "Verwijderd", past: (r) => !!r.verwijderd },
  { id: "alle", label: "Alle codes", past: () => true },
];

function fotoUrl(slug: string, code: string, id: string, download = false) {
  return `/api/fotomoment/foto?slug=${encodeURIComponent(slug)}&code=${code}&id=${id}${download ? "&download=1" : ""}`;
}

function Overzicht({
  event,
  onGekoppeld,
  onVerwijderd,
}: {
  event: FotomomentEvent;
  onGekoppeld: (code: string, k: Koppeling | null) => void;
  onVerwijderd: () => void;
}) {
  const [rijen, setRijen] = useState<Rij[] | null>(null);
  const [bezig, setBezig] = useState(false);
  const [fout, setFout] = useState<string | null>(null);
  const [melding, setMelding] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("online");
  const [zoek, setZoek] = useState("");

  const laad = useCallback(async () => {
    setBezig(true);
    setFout(null);
    try {
      const res = await vraag<{ rijen: Rij[] }>(`/api/fotomoment/overzicht?slug=${encodeURIComponent(event.slug)}`);
      setRijen(res.rijen);
    } catch (err) {
      setFout(err instanceof Error ? err.message : "Ophalen mislukt.");
    } finally {
      setBezig(false);
    }
  }, [event.slug]);

  useEffect(() => {
    laad();
  }, [laad]);

  const tellers = useMemo(
    () => Object.fromEntries(FILTERS.map((f) => [f.id, rijen?.filter(f.past).length ?? 0])) as Record<Filter, number>,
    [rijen]
  );
  const zichtbaar = useMemo(() => {
    const past = FILTERS.find((f) => f.id === filter)?.past ?? (() => true);
    const z = zoek.toUpperCase().replace(/[\s-]+/g, "");
    return (rijen ?? []).filter((r) => past(r) && (!z || r.code.includes(z) || String(r.nummer) === z));
  }, [rijen, filter, zoek]);

  function exportLogboek() {
    if (!rijen) return;
    const regels: (string | number | null)[][] = [["nummer", "code", "gebeurtenis", "tijd", "tekstversie"]];
    for (const r of rijen) for (const g of r.logboek) regels.push([r.nummer, toonCode(r.code), g.soort, g.tijd, g.tekst]);
    downloadTekst(`toestemmingen-${event.slug}.csv`, csv(regels));
    track("export_gedownload");
  }

  function exportStand() {
    if (!rijen) return;
    track("export_gedownload");
    downloadTekst(
      `stand-${event.slug}.csv`,
      csv([
        ["nummer", "code", "fotos", "eerst_bekeken", "keer_bekeken", "promotie", "promotie_sinds", "promotie_ingetrokken", "verwijderd", "opgeruimd"],
        ...rijen.map((r) => [
          r.nummer, toonCode(r.code), r.fotos.length, r.eersteBekeken, r.keerBekeken, r.promotie ? "ja" : "nee",
          r.promotieSinds, r.promotieIngetrokken, r.verwijderd, r.opgeruimd,
        ]),
      ])
    );
  }

  async function ontkoppel(code: string) {
    if (!confirm(`De foto's van ${toonCode(code)} offline halen en verwijderen? De fan ziet dan "foto staat er nog niet".`)) return;
    try {
      await vraag("/api/fotomoment/koppel", post({ slug: event.slug, code, fotos: [] }));
      onGekoppeld(code, null);
      await laad();
    } catch (err) {
      setFout(err instanceof Error ? err.message : "Ontkoppelen mislukt.");
    }
  }

  async function ruimOp() {
    const n = tellers["niet-bekeken"];
    if (!confirm(`${n} code(s) met foto's zijn nooit geopend. Die foto's definitief verwijderen?`)) return;
    setBezig(true);
    try {
      const res = await vraag<{ aantal: number }>("/api/fotomoment/opruimen", post({ slug: event.slug }));
      setMelding(`${res.aantal} code(s) opgeruimd.`);
      onVerwijderd();
    } catch (err) {
      setFout(err instanceof Error ? err.message : "Opruimen mislukt.");
    } finally {
      setBezig(false);
    }
  }

  async function verwijderAlles() {
    if (!confirm(`Event "${event.naam}" helemaal verwijderen, met alle foto's en codes? Het logboek met toestemmingen blijft bewaard.`)) return;
    if (prompt(`Typ ${event.slug} om te bevestigen.`) !== event.slug) return;
    try {
      await vraag(`/api/fotomoment?slug=${encodeURIComponent(event.slug)}`, { method: "DELETE" });
      onVerwijderd();
    } catch (err) {
      setFout(err instanceof Error ? err.message : "Verwijderen mislukt.");
    }
  }

  const voorbij = isVoorbij(event.einde, new Date());

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3">
        <Button variant="outline" onClick={laad} disabled={bezig}>
          {bezig ? <Loader2 className="animate-spin" /> : <RefreshCw />} Vernieuwen
        </Button>
        <Button variant="outline" onClick={exportStand} disabled={!rijen}>
          <Download /> Stand per code (CSV)
        </Button>
        <Button variant="outline" onClick={exportLogboek} disabled={!rijen}>
          <Download /> Logboek toestemmingen (CSV)
        </Button>
      </div>
      {fout && <div className="alert alert--error text-sm">{fout}</div>}
      {melding && <div className="alert alert--success text-sm">{melding}</div>}

      {rijen && (
        <>
          <div className="flex flex-wrap gap-2">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id)}
                className={cn(
                  "rounded-md border px-3 py-1.5 font-heading text-sm uppercase tracking-wide",
                  filter === f.id ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card"
                )}
              >
                {f.label} <span className="ml-1 opacity-70">{tellers[f.id]}</span>
              </button>
            ))}
            <Input className="h-9 w-48" placeholder="Zoek code of nummer" value={zoek} onChange={(e) => setZoek(e.target.value)} />
          </div>

          {filter === "promotie" && (
            <div className="alert alert--info text-sm">
              Deze fans gaven toestemming voor promotie. Kies een kleine selectie, liefst foto&apos;s met Jerdy, Phoxy of de
              Kerstman waarop duidelijk één gezin staat. Wees terughoudend met kinderen in commerciële uitingen. Kijk vlak
              voor publicatie opnieuw: toestemming kan zijn ingetrokken.
            </div>
          )}

          <div className="overflow-x-auto rounded-lg border border-border bg-card shadow-card">
            <table className="w-full text-sm">
              <thead className="bg-muted text-left">
                <tr>
                  <th className="p-2">Nr</th>
                  <th className="p-2">Code</th>
                  <th className="p-2">Foto&apos;s</th>
                  <th className="p-2">Eerst bekeken</th>
                  <th className="p-2">Promotie</th>
                  <th className="p-2">Verwijderd</th>
                  <th className="p-2" />
                </tr>
              </thead>
              <tbody>
                {zichtbaar.slice(0, 500).map((r) => (
                  <tr key={r.code} className="border-t border-border align-top">
                    <td className="p-2">{r.nummer}</td>
                    <td className="p-2 font-mono">{toonCode(r.code)}</td>
                    <td className="p-2">
                      {filter === "promotie" ? (
                        <div className="flex flex-wrap gap-2">
                          {r.fotos.map((f) => (
                            <a key={f.id} href={fotoUrl(event.slug, r.code, f.id, true)} title="Download">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img src={fotoUrl(event.slug, r.code, f.id)} alt="" loading="lazy" className="h-24 rounded border border-border" />
                            </a>
                          ))}
                        </div>
                      ) : (
                        r.fotos.length || (r.opgeruimd ? "opgeruimd" : "")
                      )}
                    </td>
                    <td className="p-2">{datum(r.eersteBekeken)}{r.keerBekeken > 1 ? ` (${r.keerBekeken}×)` : ""}</td>
                    <td className="p-2">
                      {r.promotie ? `ja, sinds ${datum(r.promotieSinds)}` : r.promotieIngetrokken ? `ingetrokken ${datum(r.promotieIngetrokken)}` : ""}
                    </td>
                    <td className="p-2">{datum(r.verwijderd)}</td>
                    <td className="p-2 text-right">
                      {r.fotos.length > 0 && (
                        <button type="button" className="text-xs text-primary underline" onClick={() => ontkoppel(r.code)}>
                          Offline halen
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {zichtbaar.length > 500 && <p className="p-2 text-sm text-muted-foreground">De eerste 500 van {zichtbaar.length}. Zoek op code of nummer.</p>}
            {zichtbaar.length === 0 && <p className="p-4 text-sm text-muted-foreground">Niets in deze lijst.</p>}
          </div>
        </>
      )}

      <section className="max-w-2xl space-y-3 rounded-lg border border-border bg-card p-4 shadow-card">
        <h2 className="font-heading text-xl uppercase">Opruimen</h2>
        <p className="text-sm text-muted-foreground">
          Na de einddatum ({new Date(event.einde).toLocaleDateString("nl-NL")}) verwijder je de foto&apos;s van codes die
          nooit zijn geopend. Het logboek met toestemmingen blijft staan; daar staan geen foto&apos;s in.
        </p>
        <div className="flex flex-wrap gap-3">
          <Button variant="outline" onClick={ruimOp} disabled={!voorbij || bezig}>
            <Trash2 /> Ongebruikte foto&apos;s verwijderen
          </Button>
          <Button variant="destructive" onClick={verwijderAlles}>
            <Trash2 /> Hele event verwijderen
          </Button>
        </div>
        {!voorbij && <p className="form-hint">Kan pas na de einddatum.</p>}
      </section>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Pagina                                                              */
/* ------------------------------------------------------------------ */

export function FotomomentBeheer() {
  const [events, setEvents] = useState<FotomomentEvent[] | null>(null);
  const [gekozen, setGekozen] = useState<string | null>(null);
  const [nieuw, setNieuw] = useState(false);
  const [bunnyMelding, setBunnyMelding] = useState<string | null>(null);
  const [melding, setMelding] = useState<string | null>(null);
  const [fout, setFout] = useState<string | null>(null);
  const [tab, setTab] = useState("instellingen");

  const laad = useCallback(async (kies?: string) => {
    try {
      const res = await vraag<{ events: FotomomentEvent[]; bunnyMelding: string | null }>("/api/fotomoment");
      setEvents(res.events);
      setBunnyMelding(res.bunnyMelding);
      setGekozen((oud) => kies ?? (oud && res.events.some((e) => e.slug === oud) ? oud : (res.events[0]?.slug ?? null)));
    } catch (err) {
      setFout(err instanceof Error ? err.message : "Ophalen mislukt.");
    }
  }, []);

  useEffect(() => {
    laad();
  }, [laad]);

  const event = nieuw ? null : (events?.find((e) => e.slug === gekozen) ?? null);

  function vervang(e: FotomomentEvent) {
    setEvents((lijst) => {
      const rest = (lijst ?? []).filter((x) => x.slug !== e.slug);
      return [e, ...rest].sort((a, b) => b.aangemaaktOp.localeCompare(a.aangemaaktOp));
    });
  }

  function gekoppeld(code: string, k: Koppeling | null) {
    if (!event) return;
    const koppelingen = { ...event.koppelingen };
    if (k) koppelingen[code] = k;
    else delete koppelingen[code];
    vervang({ ...event, koppelingen });
  }

  if (!events) {
    return fout ? <div className="alert alert--error">{fout}</div> : <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />;
  }

  return (
    <div className="space-y-6">
      {bunnyMelding && <div className="alert alert--warning text-sm">{bunnyMelding}</div>}

      <div className="flex flex-wrap items-end gap-3">
        {events.length > 0 && !nieuw && (
          <div className="flex flex-col gap-2">
            <Label htmlFor="fm-event">Event</Label>
            <select
              id="fm-event"
              className="h-10 min-w-56 rounded-md border border-input bg-background px-3 text-sm"
              value={gekozen ?? ""}
              onChange={(e) => {
                setGekozen(e.target.value);
                setMelding(null);
              }}
            >
              {events.map((e) => (
                <option key={e.slug} value={e.slug}>
                  {e.naam}
                </option>
              ))}
            </select>
          </div>
        )}
        {nieuw ? (
          <Button variant="outline" onClick={() => setNieuw(false)} disabled={events.length === 0}>
            Annuleren
          </Button>
        ) : (
          <Button
            variant="outline"
            onClick={() => {
              setNieuw(true);
              setTab("instellingen");
              setMelding(null);
            }}
          >
            <Plus /> Nieuw event
          </Button>
        )}
      </div>

      {melding && <div className="alert alert--warning text-sm">{melding}</div>}

      {nieuw || !event ? (
        <Instellingen
          event={null}
          onBewaard={(e, m) => {
            vervang(e);
            setGekozen(e.slug);
            setNieuw(false);
            setTab("kaartjes");
            setMelding(m ? `Bewaard, maar nog niet op Bunny: ${m}` : null);
          }}
        />
      ) : (
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList className="mb-6">
            <TabsTrigger value="instellingen">Instellingen</TabsTrigger>
            <TabsTrigger value="kaartjes">Kaartjes</TabsTrigger>
            <TabsTrigger value="koppelen">Foto&apos;s koppelen</TabsTrigger>
            <TabsTrigger value="overzicht">Overzicht</TabsTrigger>
          </TabsList>
          <TabsContent value="instellingen">
            <Instellingen
              event={event}
              onBewaard={(e, m) => {
                vervang(e);
                setMelding(m ? `Bewaard, maar nog niet op Bunny: ${m}` : null);
              }}
            />
          </TabsContent>
          <TabsContent value="kaartjes">
            <Kaartjes event={event} onBijgewerkt={vervang} />
          </TabsContent>
          {/* Blijft bestaan als je van tab wisselt: anders ben je de ingelezen map kwijt. */}
          <TabsContent value="koppelen" forceMount className="data-[state=inactive]:hidden">
            {event.codes.length === 0 ? (
              <div className="alert alert--info text-sm">Maak eerst codes op het tabblad Kaartjes.</div>
            ) : (
              <FotosKoppelen key={event.slug} event={event} onGekoppeld={gekoppeld} />
            )}
          </TabsContent>
          <TabsContent value="overzicht">
            <Overzicht key={event.slug} event={event} onGekoppeld={gekoppeld} onVerwijderd={() => laad()} />
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}
