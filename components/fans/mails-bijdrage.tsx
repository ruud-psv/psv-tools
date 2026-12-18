"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, ArrowDown, ArrowUp, ArrowUpDown, ExternalLink, Info, Loader2, Search, X } from "lucide-react";
import { RateBadge } from "@/components/maileon/rate-badge";
import { DataTable, SectionCard, Td, Th } from "@/components/paid-ads/shared";
import { datumKort, datumLang, getal } from "@/components/psv-play/format";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { MailOverzicht, MailPeriode, MailRij, MailSoort } from "@/lib/fans/mails";
import { cn } from "@/lib/utils";

/**
 * Welke mails droegen bij aan Active & Engaged Fans: per mail het bereik en
 * de eerste klikken, voor het seizoen of een maand (`/api/fans/mails`).
 */

interface Antwoord {
  overzicht: MailOverzicht;
  /** Tot welke dag het inlezen nu kan komen. */
  doel: string | null;
  status: { lastRunAt: string | null; lastError: string | null; bezig: boolean };
}

/** Zolang het inlezen loopt, ververst het deel zo vaak, en hooguit zo lang. */
const VERVERS_MS = 60_000;
const MAX_VERVERSEN = 45;
/** Een run die zo kort geleden klaar was en nog niet bij is, start zelf de volgende. */
const VERVOLG_MS = 10 * 60_000;

const MAANDEN = ["januari", "februari", "maart", "april", "mei", "juni", "juli", "augustus", "september", "oktober", "november", "december"];
/** Zoveel mails staan er standaard; de rest achter "Toon alle". */
const STANDAARD_RIJEN = 15;

const KEUZE_KLASSEN =
  "h-9 rounded-md border border-input bg-background px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function periodeNaam(sleutel: string): string {
  if (sleutel === "seizoen") return "Hele seizoen";
  return `${MAANDEN[Number(sleutel.slice(5, 7)) - 1]} ${sleutel.slice(0, 4)}`;
}

function aandeel(deel: number, geheel: number): string {
  return geheel > 0 ? `${getal((deel / geheel) * 100, 1)}%` : "–";
}


export function MailsBijdrage({ versie }: { versie: number }) {
  const [data, setData] = useState<Antwoord | null>(null);
  const [fout, setFout] = useState<string | null>(null);
  const [sleutel, setSleutel] = useState("seizoen");
  const [ververst, setVerverst] = useState(0);

  const tot = data?.overzicht.tot ?? null;
  const doel = data?.doel ?? null;
  const achter = Boolean(doel && (!tot || tot < doel));
  // Tussen twee runs is het slot even vrij; een run die net klaar was en nog niet bij is, telt als bezig.
  const vlakNaRun = Boolean(data?.status.lastRunAt && Date.now() - new Date(data.status.lastRunAt).getTime() < VERVOLG_MS);
  const loopt = Boolean(data && (data.status.bezig || (achter && vlakNaRun && !data.status.lastError)));

  // Loopt het inlezen, dan af en toe opnieuw ophalen: elke run bewaart tussendoor.
  useEffect(() => {
    if (!loopt || ververst >= MAX_VERVERSEN) return;
    const t = setTimeout(() => setVerverst((n) => n + 1), VERVERS_MS);
    return () => clearTimeout(t);
  }, [loopt, ververst, data]);

  useEffect(() => {
    let actief = true;
    (async () => {
      try {
        const r = await fetch("/api/fans/mails", { cache: "no-store" });
        const body = await r.json();
        if (!r.ok) throw new Error(body.error ?? `Fout ${r.status}`);
        if (actief) {
          setData(body);
          setFout(null);
        }
      } catch (e) {
        if (actief) setFout(e instanceof Error ? e.message : String(e));
      }
    })();
    return () => {
      actief = false;
    };
  }, [versie, ververst]);

  const perioden = data?.overzicht.perioden ?? [];
  const periode = perioden.find((p) => p.sleutel === sleutel) ?? perioden[0] ?? null;

  const keuze =
    perioden.length > 0 ? (
      <select aria-label="Periode" className={KEUZE_KLASSEN} value={periode?.sleutel} onChange={(e) => setSleutel(e.target.value)}>
        {perioden.map((p) => (
          <option key={p.sleutel} value={p.sleutel}>
            {periodeNaam(p.sleutel)}
          </option>
        ))}
      </select>
    ) : undefined;

  return (
    <SectionCard
      title="Welke mails droegen bij"
      hint={tot ? `Klikken van fans met een SSO-id, tot en met ${datumLang(tot)}.` : "Klikken van fans met een SSO-id."}
      action={keuze}
    >
      {fout && (
        <div className="alert alert--error flex items-start gap-2">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{fout}</span>
        </div>
      )}
      {!data && !fout && (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          Mails ophalen…
        </div>
      )}
      {data && !periode && (
        <div className={cn("alert flex items-start gap-2", data.status.lastError ? "alert--error" : "alert--info")}>
          {loopt ? <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin" /> : <Info className="mt-0.5 h-4 w-4 shrink-0" />}
          <span>
            {data.status.lastError
              ? `De klikken per mail konden nog niet worden ingelezen. ${data.status.lastError}`
              : loopt
                ? "De klikken per mail worden nu ingelezen, vanaf 1 juli. De eerste cijfers staan hier over een paar minuten; dit deel ververst vanzelf."
                : "De klikken per mail zijn nog niet ingelezen. Dat gebeurt na de telling van elke avond, of als je op Nu bijwerken klikt."}
          </span>
        </div>
      )}
      {data && periode && achter && tot && doel && (
        <div className="mb-4 flex items-start gap-2 text-sm text-muted-foreground">
          {loopt ? <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin" /> : <Info className="mt-0.5 h-4 w-4 shrink-0" />}
          <span>
            Ingelezen tot en met {datumLang(tot)}.{" "}
            {loopt
              ? `Het inlezen loopt nog, tot en met ${datumLang(doel)}; dit deel ververst vanzelf.`
              : `De dagen tot en met ${datumLang(doel)} volgen bij de volgende run, of als je op Nu bijwerken klikt.`}
          </span>
        </div>
      )}
      {data && periode && <Periode p={periode} perioden={perioden} metCijfers={Boolean(data.overzicht.cijfersBijgewerkt)} />}
      {data?.status.lastError && periode && <p className="mt-3 text-xs text-error">Laatste fout bij het inlezen: {data.status.lastError}</p>}
    </SectionCard>
  );
}

type Kolom = "verzonden" | "ontvangers" | "klikPct" | "bereik" | "eersteKlik" | "perDuizend" | "aandeel";
type Richting = "asc" | "desc";

const TYPE_LABELS: Record<string, string> = { regular: "Campagne", trigger: "Trigger", doi: "Bevestigingsmail" };
const typeLabel = (m: MailRij) => TYPE_LABELS[m.type] ?? (m.soort === "automatisch" ? "Automatisch" : "Campagne");

/** De waarde om op te sorteren; `null` staat altijd onderaan. */
function waarde(m: MailRij, kolom: Kolom): number | null {
  if (kolom === "verzonden") {
    const t = m.verzonden ? Date.parse(m.verzonden.replace(" ", "T")) : NaN;
    return Number.isFinite(t) ? t : null;
  }
  if (kolom === "aandeel") return m.eersteKlik;
  return m[kolom];
}

/** `2026-10-02 10:00:00` → `2 okt 2026`. */
function datumMetJaar(d: string | null): string {
  return d ? `${datumKort(d)} ${d.slice(0, 4)}` : "–";
}

function perDuizend(n: number | null): string {
  return n == null ? "–" : getal(n, n < 10 ? 1 : 0);
}

function Periode({ p, perioden, metCijfers }: { p: MailPeriode; perioden: MailPeriode[]; metCijfers: boolean }) {
  const [soort, setSoort] = useState<MailSoort>("campagne");
  const [zoek, setZoek] = useState("");
  const [sortering, setSortering] = useState<{ kolom: Kolom; richting: Richting }>({ kolom: "verzonden", richting: "desc" });
  const [alle, setAlle] = useState(false);
  const [gekozen, setGekozen] = useState<number | null>(null);

  const kiesSoort = (nieuw: MailSoort) => {
    setSoort(nieuw);
    // Campagnes op datum, nieuwste eerst; automatische mails hebben geen datum.
    setSortering({ kolom: nieuw === "campagne" ? "verzonden" : "eersteKlik", richting: "desc" });
    setAlle(false);
  };
  const kiesKolom = (kolom: Kolom) =>
    setSortering((s) => (s.kolom === kolom ? { kolom, richting: s.richting === "desc" ? "asc" : "desc" } : { kolom, richting: "desc" }));

  const rijen = useMemo(() => {
    const term = zoek.trim().toLowerCase();
    const gefilterd = p.mails.filter(
      (m) => m.soort === soort && (!term || m.naam.toLowerCase().includes(term) || m.exploitatie.toLowerCase().includes(term))
    );
    const { kolom, richting } = sortering;
    return [...gefilterd].sort((a, b) => {
      const x = waarde(a, kolom);
      const y = waarde(b, kolom);
      if (x == null || y == null) return x == null && y == null ? b.eersteKlik - a.eersteKlik : x == null ? 1 : -1;
      return (richting === "desc" ? y - x : x - y) || b.eersteKlik - a.eersteKlik || a.id - b.id;
    });
  }, [p.mails, soort, zoek, sortering]);
  const zichtbaar = alle || zoek.trim() ? rijen : rijen.slice(0, STANDAARD_RIJEN);
  const aantal = (s: MailSoort) => p.mails.filter((m) => m.soort === s).length;

  const kop = (label: string, kolom: Kolom) => (
    <SorteerTh label={label} kolom={kolom} sortering={sortering} onKies={kiesKolom} />
  );

  return (
    <div className="space-y-4">
      <p className="max-w-3xl text-sm text-muted-foreground">
        <b className="text-foreground">Bereik</b>: hoeveel fans op de mail klikten. <b className="text-foreground">Eerste klik</b>: voor
        hoeveel fans dit hun eerste mail in de periode was. Zo telt elke fan één keer: samen zijn dat de{" "}
        <b className="text-foreground">{getal(p.fans)}</b> fans die in deze periode op een mail klikten.{" "}
        <b className="text-foreground">Ontvangers</b> en <b className="text-foreground">Click %</b> komen uit Maileon en gaan over alle
        ontvangers, ook zonder SSO-id: bij campagnes het totaal van de mail, bij triggers de gekozen periode.{" "}
        <b className="text-foreground">Per 1.000</b>: eerste klikken per 1.000 ontvangers.
      </p>
      {!metCijfers && (
        <p className="text-xs text-muted-foreground">Ontvangers en Click % komen na de volgende run; tot dan staat er een streepje.</p>
      )}

      {gekozen != null && <MailDetail id={gekozen} periode={p} perioden={perioden} onSluit={() => setGekozen(null)} />}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Tabs value={soort} onValueChange={(v) => kiesSoort(v as MailSoort)}>
          <TabsList>
            <TabsTrigger value="campagne" className="font-heading uppercase tracking-wide">
              Campagnes ({getal(aantal("campagne"))})
            </TabsTrigger>
            <TabsTrigger value="automatisch" className="font-heading uppercase tracking-wide">
              Triggers & automations ({getal(aantal("automatisch"))})
            </TabsTrigger>
          </TabsList>
        </Tabs>
        <div className="relative w-full sm:w-64">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input placeholder="Zoek op naam of exploitatie..." value={zoek} onChange={(e) => setZoek(e.target.value)} className="pl-9" />
        </div>
      </div>

      <div>
        <DataTable>
          <thead className="border-b border-border">
            <tr>
              <Th>Mail</Th>
              {soort === "campagne" ? kop("Datum", "verzonden") : <Th>Soort</Th>}
              {kop("Ontvangers", "ontvangers")}
              {kop("Click %", "klikPct")}
              {kop("Bereik", "bereik")}
              {kop("Eerste klik", "eersteKlik")}
              {kop("Per 1.000", "perDuizend")}
              {kop("Aandeel", "aandeel")}
            </tr>
          </thead>
          <tbody>
            {zichtbaar.map((m) => (
              <MailRegel key={m.id} m={m} fans={p.fans} gekozen={m.id === gekozen} onKies={() => setGekozen(m.id === gekozen ? null : m.id)} />
            ))}
            {zichtbaar.length === 0 && (
              <tr>
                <td colSpan={8} className="px-3 py-6 text-center text-sm text-muted-foreground">
                  {zoek.trim() ? "Geen mails gevonden." : "Geen mails in deze periode."}
                </td>
              </tr>
            )}
          </tbody>
        </DataTable>
        {!zoek.trim() && rijen.length > STANDAARD_RIJEN && (
          <button
            type="button"
            onClick={() => setAlle(!alle)}
            className="mt-3 rounded-md border px-3 py-1.5 font-heading text-xs uppercase tracking-wide transition-colors hover:bg-muted"
          >
            {alle ? "Toon minder" : `Toon alle (${getal(rijen.length)})`}
          </button>
        )}
      </div>
    </div>
  );
}

function SorteerTh({
  label,
  kolom,
  sortering,
  onKies,
}: {
  label: string;
  kolom: Kolom;
  sortering: { kolom: Kolom; richting: Richting };
  onKies: (k: Kolom) => void;
}) {
  const actief = sortering.kolom === kolom;
  const Icoon = !actief ? ArrowUpDown : sortering.richting === "desc" ? ArrowDown : ArrowUp;
  return (
    <Th align={kolom === "verzonden" ? "left" : "right"}>
      <button type="button" onClick={() => onKies(kolom)} className={cn("inline-flex items-center gap-1 uppercase", actief && "text-foreground")}>
        {label}
        <Icoon className={cn("h-3 w-3", !actief && "opacity-40")} />
      </button>
    </Th>
  );
}

function MailRegel({ m, fans, gekozen, onKies }: { m: MailRij; fans: number; gekozen: boolean; onKies: () => void }) {
  return (
    <tr onClick={onKies} className={cn("cursor-pointer border-b border-border transition-colors last:border-0 hover:bg-muted/30", gekozen && "bg-muted/50")}>
      <Td>
        <div className="max-w-[30rem] truncate font-medium" title={m.naam}>
          {m.naam}
        </div>
        <div className="text-xs text-muted-foreground">{m.exploitatie}</div>
      </Td>
      <Td className="whitespace-nowrap text-muted-foreground">{m.soort === "campagne" ? datumMetJaar(m.verzonden) : typeLabel(m)}</Td>
      <Td align="right">{getal(m.ontvangers)}</Td>
      <Td align="right">{m.klikPct == null ? "–" : <RateBadge rate={m.klikPct} thresholds={[2, 5]} />}</Td>
      <Td align="right">{getal(m.bereik)}</Td>
      <Td align="right" className="font-bold">
        {getal(m.eersteKlik)}
      </Td>
      <Td align="right">{perDuizend(m.perDuizend)}</Td>
      <Td align="right" className="text-muted-foreground">
        {aandeel(m.eersteKlik, fans)}
      </Td>
    </tr>
  );
}

/** Een gekozen mail: de cijfers in deze periode, per maand, en de mail zelf. */
function MailDetail({ id, periode, perioden, onSluit }: { id: number; periode: MailPeriode; perioden: MailPeriode[]; onSluit: () => void }) {
  const [bezig, setBezig] = useState(false);
  const [fout, setFout] = useState<string | null>(null);
  const perPeriode = perioden.flatMap((p) => {
    const m = p.mails.find((r) => r.id === id);
    return m ? [{ p, m }] : [];
  });
  const hier = periode.mails.find((r) => r.id === id);
  const m = hier ?? perPeriode[0]?.m;
  const maanden = perPeriode.filter(({ p }) => p.sleutel !== "seizoen").sort((a, b) => a.p.sleutel.localeCompare(b.p.sleutel));
  if (!m) return null;

  const bekijk = async () => {
    setBezig(true);
    setFout(null);
    try {
      const r = await fetch(`/api/maileon/archive?mailingId=${id}&account=psv`);
      const body = await r.json();
      if (!r.ok || !body.archiveUrl) throw new Error(body.error ?? "Ophalen mislukt");
      window.open(body.archiveUrl, "_blank", "noopener,noreferrer");
    } catch (e) {
      setFout(e instanceof Error ? e.message : "Ophalen mislukt");
    } finally {
      setBezig(false);
    }
  };

  return (
    <div className="rounded-md border border-border p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-heading text-base uppercase">{m.naam}</h3>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Badge variant="secondary">{typeLabel(m)}</Badge>
            <Badge variant="outline">{m.exploitatie}</Badge>
            {m.verzonden && <span className="text-xs text-muted-foreground">Verzonden: {datumLang(m.verzonden)}</span>}
          </div>
        </div>
        <button type="button" onClick={onSluit} aria-label="Sluiten" className="rounded-md p-1 hover:bg-muted">
          <X className="h-4 w-4" />
        </button>
      </div>

      {hier ? (
        <>
          <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
            {(
              [
                ["Ontvangers", getal(hier.ontvangers)],
                ["Click %", hier.klikPct == null ? "–" : `${getal(hier.klikPct, 1)}%`],
                ["Bereik", getal(hier.bereik)],
                ["Eerste klik", getal(hier.eersteKlik)],
                ["Per 1.000", perDuizend(hier.perDuizend)],
              ] as [string, string][]
            ).map(([label, w]) => (
              <div key={label}>
                <dt className="font-heading text-[10px] uppercase tracking-wider text-muted-foreground">{label}</dt>
                <dd className="text-lg font-bold tabular-nums">{w}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-1 text-xs text-muted-foreground">{periodeNaam(periode.sleutel)}</p>
        </>
      ) : (
        <p className="mt-4 text-sm text-muted-foreground">Geen klikken van fans in {periodeNaam(periode.sleutel).toLowerCase()}.</p>
      )}

      {maanden.length > 0 && (
        <div className="mt-4">
          <h4 className="mb-1 font-heading text-xs uppercase tracking-wide text-muted-foreground">Per maand</h4>
          <DataTable>
            <thead className="border-b border-border">
              <tr>
                <Th>Maand</Th>
                <Th align="right">Bereik</Th>
                <Th align="right">Eerste klik</Th>
                <Th align="right">Aandeel</Th>
              </tr>
            </thead>
            <tbody>
              {maanden.map(({ p, m: r }) => (
                <tr key={p.sleutel} className="border-b border-border last:border-0">
                  <Td>{periodeNaam(p.sleutel)}</Td>
                  <Td align="right">{getal(r.bereik)}</Td>
                  <Td align="right">{getal(r.eersteKlik)}</Td>
                  <Td align="right" className="text-muted-foreground">
                    {aandeel(r.eersteKlik, p.fans)}
                  </Td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={bekijk}
          disabled={bezig}
          className="inline-flex items-center gap-1.5 rounded-md bg-psv-red-primary px-3 py-2 font-heading text-xs uppercase tracking-wide text-white transition-colors hover:bg-psv-red-secondary disabled:opacity-50"
        >
          {bezig ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ExternalLink className="h-3.5 w-3.5" />}
          Bekijk e-mail
        </button>
        {fout && <span className="text-xs text-error">{fout}</span>}
      </div>
    </div>
  );
}
