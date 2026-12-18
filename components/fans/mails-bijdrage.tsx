"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, ArrowDown, Info, Loader2 } from "lucide-react";
import { DataTable, SectionCard, Td, Th } from "@/components/paid-ads/shared";
import { datumKort, datumLang, getal } from "@/components/psv-play/format";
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

type Sortering = "eersteKlik" | "bereik";
type SoortFilter = "alle" | MailSoort;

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
      {data && periode && <Periode p={periode} />}
      {data?.status.lastError && periode && <p className="mt-3 text-xs text-error">Laatste fout bij het inlezen: {data.status.lastError}</p>}
    </SectionCard>
  );
}

function Periode({ p }: { p: MailPeriode }) {
  const [sortering, setSortering] = useState<Sortering>("eersteKlik");
  const [soort, setSoort] = useState<SoortFilter>("alle");
  const [alle, setAlle] = useState(false);

  const rijen = useMemo(() => {
    const gefilterd = soort === "alle" ? p.mails : p.mails.filter((m) => m.soort === soort);
    const ander: Sortering = sortering === "eersteKlik" ? "bereik" : "eersteKlik";
    return [...gefilterd].sort((a, b) => b[sortering] - a[sortering] || b[ander] - a[ander] || a.id - b.id);
  }, [p.mails, soort, sortering]);
  const zichtbaar = alle ? rijen : rijen.slice(0, STANDAARD_RIJEN);
  const grootste = Math.max(1, ...p.exploitaties.map((e) => e.eersteKlik));

  return (
    <div className="space-y-5">
      <p className="max-w-3xl text-sm text-muted-foreground">
        <b className="text-foreground">Bereik</b>: hoeveel fans op de mail klikten. <b className="text-foreground">Eerste klik</b>: voor
        hoeveel fans dit hun eerste mail in de periode was. Zo telt elke fan één keer: samen zijn dat de{" "}
        <b className="text-foreground">{getal(p.fans)}</b> fans die in deze periode op een mail klikten.
      </p>

      <div>
        <h3 className="mb-2 font-heading text-xs uppercase tracking-wide text-muted-foreground">Eerste klikken per exploitatie</h3>
        <ul className="space-y-1.5">
          {p.exploitaties.map((e) => (
            <li key={e.naam} className="grid grid-cols-[minmax(0,10rem)_1fr_auto] items-center gap-3 text-sm">
              <span className="truncate" title={e.naam}>
                {e.naam}
              </span>
              <span className="h-2.5 rounded-sm bg-muted">
                <span className="block h-full rounded-sm bg-psv-red-primary" style={{ width: `${(e.eersteKlik / grootste) * 100}%` }} />
              </span>
              <span className="whitespace-nowrap text-right tabular-nums text-muted-foreground">
                {getal(e.eersteKlik)} · {aandeel(e.eersteKlik, p.fans)} · {e.mails} {e.mails === 1 ? "mail" : "mails"}
              </span>
            </li>
          ))}
        </ul>
      </div>

      <div>
        <div className="mb-2 flex flex-wrap items-center gap-2">
          {(
            [
              ["alle", "Alle mails"],
              ["campagne", "Campagnes"],
              ["automatisch", "Automatische mails"],
            ] as [SoortFilter, string][]
          ).map(([waarde, label]) => (
            <button
              key={waarde}
              type="button"
              onClick={() => setSoort(waarde)}
              className={cn(
                "rounded-md border px-3 py-1.5 font-heading text-xs uppercase tracking-wide transition-colors",
                soort === waarde ? "border-foreground bg-foreground text-background" : "hover:bg-muted"
              )}
            >
              {label}
            </button>
          ))}
        </div>
        <DataTable>
          <thead className="border-b border-border">
            <tr>
              <Th>Mail</Th>
              <Th>Verzonden</Th>
              <SorteerTh label="Bereik" waarde="bereik" sortering={sortering} onKies={setSortering} />
              <SorteerTh label="Eerste klik" waarde="eersteKlik" sortering={sortering} onKies={setSortering} />
              <Th align="right">Aandeel</Th>
            </tr>
          </thead>
          <tbody>
            {zichtbaar.map((m) => (
              <MailRegel key={m.id} m={m} fans={p.fans} />
            ))}
            {zichtbaar.length === 0 && (
              <tr>
                <Td className="text-muted-foreground">Geen mails in deze periode.</Td>
              </tr>
            )}
          </tbody>
        </DataTable>
        {rijen.length > STANDAARD_RIJEN && (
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

function SorteerTh({ label, waarde, sortering, onKies }: { label: string; waarde: Sortering; sortering: Sortering; onKies: (s: Sortering) => void }) {
  return (
    <Th align="right">
      <button type="button" onClick={() => onKies(waarde)} className={cn("inline-flex items-center gap-1 uppercase", sortering === waarde && "text-foreground")}>
        {label}
        {sortering === waarde && <ArrowDown className="h-3 w-3" />}
      </button>
    </Th>
  );
}

function MailRegel({ m, fans }: { m: MailRij; fans: number }) {
  return (
    <tr className="border-b border-border last:border-0">
      <Td>
        <div className="max-w-[34rem] truncate" title={m.naam}>
          {m.naam}
        </div>
        <div className="text-xs text-muted-foreground">
          {m.exploitatie}
          {m.soort === "automatisch" && m.exploitatie !== "Automatische mails" ? " · automatisch" : ""}
        </div>
      </Td>
      <Td className="whitespace-nowrap text-muted-foreground">{m.verzonden ? datumKort(m.verzonden) : "–"}</Td>
      <Td align="right">{getal(m.bereik)}</Td>
      <Td align="right" className="font-bold">
        {getal(m.eersteKlik)}
      </Td>
      <Td align="right" className="text-muted-foreground">
        {aandeel(m.eersteKlik, fans)}
      </Td>
    </tr>
  );
}
