"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, CalendarDays, Check, ChevronLeft, ChevronRight, ExternalLink, List, Loader2, RefreshCw, Search, X } from "lucide-react";
import { Badge, SectionCard, TONE_BAR } from "@/components/paid-ads/shared";
import {
  ASANA_KLEUREN,
  DRUK_GRENZEN,
  drukVan,
  perDag,
  plusDagen,
  weekdag,
  type Druk,
  type KalenderTaak,
} from "@/lib/asana/kalender";
import type { Tone } from "@/lib/paid-ads/derive";
import { cn } from "@/lib/utils";

/* ---------- Opmaak ---------- */

const MAANDEN = ["januari", "februari", "maart", "april", "mei", "juni", "juli", "augustus", "september", "oktober", "november", "december"];
const DAGEN_KORT = ["Ma", "Di", "Wo", "Do", "Vr", "Za", "Zo"];
const DAGEN = ["maandag", "dinsdag", "woensdag", "donderdag", "vrijdag", "zaterdag", "zondag"];

const DRUK_TONE: Record<Druk, Tone> = { geen: "neutral", rustig: "good", druk: "warn", "heel-druk": "bad" };
const DRUK_LABEL: Record<Druk, string> = { geen: "Geen mails", rustig: "Rustig", druk: "Druk", "heel-druk": "Heel druk" };

/** Kleuren voor onderwerpen, uit de PSV-tokens. Een onderwerp houdt binnen de maand dezelfde kleur. */
const PALET = [
  "bg-psv-red-primary",
  "bg-info",
  "bg-psv-gold",
  "bg-success",
  "bg-warning",
  "bg-psv-neutralDark",
  "bg-psv-red-light",
  "bg-psv-gray-09",
  "bg-psv-red-dark",
  "bg-psv-gray-11",
];

const ONDERWERP = "__onderwerp";

function vandaagAmsterdam(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Amsterdam" }).format(new Date());
}

function maandTekst(maand: string): string {
  return `${MAANDEN[Number(maand.slice(5, 7)) - 1]} ${maand.slice(0, 4)}`;
}

function verschuif(maand: string, n: number): string {
  const d = new Date(`${maand}-15T12:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 7);
}

function dagTekst(dag: string): string {
  return `${DAGEN[weekdag(dag)]} ${Number(dag.slice(8, 10))} ${MAANDEN[Number(dag.slice(5, 7)) - 1]}`;
}

function aantalMails(n: number): string {
  return `${n} ${n === 1 ? "mail" : "mails"}`;
}

/* ---------- Kleur per taak ---------- */

interface Kleur {
  className?: string;
  style?: React.CSSProperties;
  label: string;
}

function useKleuren(taken: KalenderTaak[], kleurOp: string) {
  return useMemo(() => {
    const onderwerpen = [...new Set(taken.map((t) => t.onderwerp))].sort((a, b) => a.localeCompare(b, "nl"));
    const index = new Map(onderwerpen.map((o, i) => [o, i]));
    const kleurVan = (t: KalenderTaak): Kleur => {
      if (kleurOp === ONDERWERP) return { className: PALET[(index.get(t.onderwerp) ?? 0) % PALET.length], label: t.onderwerp };
      const veld = t.velden.find((v) => v.naam === kleurOp);
      if (!veld) return { className: "bg-psv-gray-08", label: "Leeg" };
      const hex = veld.kleur ? ASANA_KLEUREN[veld.kleur] : undefined;
      return hex ? { style: { backgroundColor: hex }, label: veld.waarde } : { className: "bg-psv-gray-08", label: veld.waarde };
    };
    const legenda = new Map<string, Kleur>();
    for (const t of taken) {
      const k = kleurVan(t);
      if (!legenda.has(k.label)) legenda.set(k.label, k);
    }
    return { kleurVan, legenda: [...legenda.values()].sort((a, b) => a.label.localeCompare(b.label, "nl")) };
  }, [taken, kleurOp]);
}

/* ---------- Data ---------- */

interface Antwoord {
  maand: string;
  van: string;
  tot: string;
  taken: KalenderTaak[];
  opgehaaldOm: string;
}

function useMaand(maand: string) {
  const [data, setData] = useState<Antwoord | null>(null);
  const [fout, setFout] = useState<string | null>(null);
  const [laden, setLaden] = useState(true);

  const laad = useCallback(async () => {
    setLaden(true);
    setFout(null);
    try {
      const res = await fetch(`/api/contactdruk?maand=${maand}`, { cache: "no-store" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || `Laden mislukt (${res.status})`);
      setData(json as Antwoord);
    } catch (err) {
      setFout(err instanceof Error ? err.message : String(err));
    } finally {
      setLaden(false);
    }
  }, [maand]);

  useEffect(() => {
    void laad();
  }, [laad]);

  return { data: data?.maand === maand ? data : null, fout, laden, laad };
}

/* ---------- Pagina ---------- */

export function ContactdrukKalender() {
  const vandaag = vandaagAmsterdam();
  const [maand, setMaand] = useState(vandaag.slice(0, 7));
  const [weergave, setWeergave] = useState<"kalender" | "lijst">("kalender");
  const [kleurOp, setKleurOp] = useState(ONDERWERP);
  const [zoek, setZoek] = useState("");
  const [open, setOpen] = useState<KalenderTaak | null>(null);
  const { data, fout, laden, laad } = useMaand(maand);

  const alleTaken = useMemo(() => data?.taken ?? [], [data]);
  const taken = useMemo(() => {
    const q = zoek.trim().toLowerCase();
    if (!q) return alleTaken;
    return alleTaken.filter((t) =>
      [t.naam, t.eigenaar, t.sectie, ...t.tags, ...t.velden.map((v) => v.waarde)].some((x) => x?.toLowerCase().includes(q))
    );
  }, [alleTaken, zoek]);

  const keuzevelden = useMemo(() => {
    const namen = new Set<string>();
    for (const t of alleTaken) for (const v of t.velden) if (v.kleur) namen.add(v.naam);
    return [...namen].sort((a, b) => a.localeCompare(b, "nl"));
  }, [alleTaken]);

  const { kleurVan, legenda } = useKleuren(taken, kleurOp);
  const dagen = useMemo(() => perDag(taken), [taken]);

  return (
    <div className="space-y-6">
      {/* Bediening */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1">
          <button type="button" className="btn btn--ghost btn--medium px-2" onClick={() => setMaand(verschuif(maand, -1))} aria-label="Vorige maand">
            <ChevronLeft className="h-4 w-4" />
          </button>
          <h2 className="min-w-[11rem] text-center text-2xl">{maandTekst(maand)}</h2>
          <button type="button" className="btn btn--ghost btn--medium px-2" onClick={() => setMaand(verschuif(maand, 1))} aria-label="Volgende maand">
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
        {maand !== vandaag.slice(0, 7) && (
          <button type="button" className="btn btn--outlined btn--medium" onClick={() => setMaand(vandaag.slice(0, 7))}>
            Vandaag
          </button>
        )}

        <div className="flex border border-border">
          {(["kalender", "lijst"] as const).map((w) => (
            <button
              key={w}
              type="button"
              onClick={() => setWeergave(w)}
              className={cn(
                "flex items-center gap-1.5 px-3 py-1.5 font-heading text-sm uppercase tracking-wide",
                weergave === w ? "bg-psv-red-primary text-white" : "text-muted-foreground hover:bg-muted"
              )}
            >
              {w === "kalender" ? <CalendarDays className="h-4 w-4" /> : <List className="h-4 w-4" />}
              {w}
            </button>
          ))}
        </div>

        <label className="flex items-center gap-2 text-sm">
          <span className="label">Kleur op</span>
          <select
            value={kleurOp}
            onChange={(e) => setKleurOp(e.target.value)}
            className="border border-border bg-background px-2 py-1.5 text-sm"
          >
            <option value={ONDERWERP}>Onderwerp (voor de |)</option>
            {keuzevelden.map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </select>
        </label>

        <label className="relative flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-2 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="search"
            value={zoek}
            onChange={(e) => setZoek(e.target.value)}
            placeholder="Zoek op naam, eigenaar, veld…"
            className="w-full border border-border bg-background py-1.5 pl-8 pr-2 text-sm"
          />
        </label>

        <button type="button" className="btn btn--ghost btn--medium ml-auto inline-flex items-center gap-2" onClick={() => void laad()} disabled={laden}>
          {laden ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
          Vernieuwen
        </button>
      </div>

      {fout && (
        <div className="alert alert--error flex items-start gap-2">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{fout}</span>
        </div>
      )}

      {!data && laden && (
        <div className="flex items-center gap-2 text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Taken uit Asana ophalen…
        </div>
      )}

      {data && (
        <>
          <Samenvatting maand={maand} van={data.van} tot={data.tot} dagen={dagen} vandaag={vandaag} />

          {legenda.length > 0 && (
            <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs">
              {legenda.map((k) => (
                <span key={k.label} className="flex items-center gap-1.5">
                  <span className={cn("h-3 w-3 rounded-sm", k.className)} style={k.style} />
                  {k.label}
                </span>
              ))}
            </div>
          )}

          {weergave === "kalender" ? (
            <Maandraster maand={maand} van={data.van} tot={data.tot} dagen={dagen} vandaag={vandaag} kleurVan={kleurVan} onOpen={setOpen} />
          ) : (
            <Lijst maand={maand} dagen={dagen} vandaag={vandaag} kleurVan={kleurVan} onOpen={setOpen} />
          )}

          <p className="text-xs text-muted-foreground">
            {taken.length} van {alleTaken.length} taken met een vervaldatum in deze weergave. Opgehaald om{" "}
            {new Date(data.opgehaaldOm).toLocaleTimeString("nl-NL", { hour: "2-digit", minute: "2-digit" })}.
          </p>
        </>
      )}

      {open && <Details taak={open} kleur={kleurVan(open)} onSluit={() => setOpen(null)} />}
    </div>
  );
}

/* ---------- Samenvatting ---------- */

function Samenvatting({
  maand,
  van,
  tot,
  dagen,
  vandaag,
}: {
  maand: string;
  van: string;
  tot: string;
  dagen: Map<string, KalenderTaak[]>;
  vandaag: string;
}) {
  const inMaand: { dag: string; aantal: number }[] = [];
  for (let d = van; d <= tot; d = plusDagen(d, 1)) if (d.startsWith(maand)) inMaand.push({ dag: d, aantal: dagen.get(d)?.length ?? 0 });
  const totaal = inMaand.reduce((s, d) => s + d.aantal, 0);
  const max = Math.max(1, ...inMaand.map((d) => d.aantal));
  const drukste = inMaand.reduce((a, b) => (b.aantal > a.aantal ? b : a), inMaand[0]);
  const drukkeDagen = inMaand.filter((d) => d.aantal >= DRUK_GRENZEN.druk).length;

  return (
    <SectionCard
      title="Contactdruk deze maand"
      hint={`Druk vanaf ${DRUK_GRENZEN.druk} mails op een dag, heel druk vanaf ${DRUK_GRENZEN.heelDruk}.`}
    >
      <div className="mb-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Kerncijfer label="Mails" waarde={String(totaal)} />
        <Kerncijfer label="Gemiddeld per dag" waarde={(totaal / Math.max(1, inMaand.length)).toLocaleString("nl-NL", { maximumFractionDigits: 1 })} />
        <Kerncijfer label="Drukste dag" waarde={drukste && drukste.aantal > 0 ? `${Number(drukste.dag.slice(8))} ${MAANDEN[Number(drukste.dag.slice(5, 7)) - 1].slice(0, 3)} · ${drukste.aantal}` : "–"} />
        <Kerncijfer label="Drukke dagen" waarde={String(drukkeDagen)} />
      </div>
      <div className="flex h-28 items-end gap-[2px]" role="img" aria-label="Aantal mails per dag">
        {inMaand.map((d) => (
          <div key={d.dag} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1" title={`${dagTekst(d.dag)}: ${aantalMails(d.aantal)}`}>
            {d.aantal > 0 && <span className="text-[10px] tabular-nums text-muted-foreground">{d.aantal}</span>}
            <div className={cn("w-full rounded-t-sm", TONE_BAR[DRUK_TONE[drukVan(d.aantal)]])} style={{ height: `${(d.aantal / max) * 80}%`, minHeight: d.aantal ? 3 : 0 }} />
            <span className={cn("text-[10px] tabular-nums", d.dag === vandaag ? "font-bold text-psv-red-primary" : weekdag(d.dag) >= 5 ? "text-muted-foreground/60" : "text-muted-foreground")}>
              {Number(d.dag.slice(8))}
            </span>
          </div>
        ))}
      </div>
    </SectionCard>
  );
}

function Kerncijfer({ label, waarde }: { label: string; waarde: string }) {
  return (
    <div>
      <div className="label text-muted-foreground">{label}</div>
      <div className="font-heading text-2xl tabular-nums">{waarde}</div>
    </div>
  );
}

/* ---------- Kalender ---------- */

type KleurVan = (t: KalenderTaak) => Kleur;

function Maandraster({
  maand,
  van,
  tot,
  dagen,
  vandaag,
  kleurVan,
  onOpen,
}: {
  maand: string;
  van: string;
  tot: string;
  dagen: Map<string, KalenderTaak[]>;
  vandaag: string;
  kleurVan: KleurVan;
  onOpen: (t: KalenderTaak) => void;
}) {
  const rijen: string[][] = [];
  for (let d = van; d <= tot; d = plusDagen(d, 1)) {
    if (weekdag(d) === 0) rijen.push([]);
    rijen[rijen.length - 1].push(d);
  }

  return (
    <div className="overflow-x-auto">
      <div className="min-w-[960px] border-l border-t border-border">
        <div className="grid grid-cols-[repeat(7,minmax(0,1fr))_4.5rem]">
          {DAGEN_KORT.map((d) => (
            <div key={d} className="label border-b border-r border-border bg-muted px-2 py-1.5 text-muted-foreground">
              {d}
            </div>
          ))}
          <div className="label border-b border-r border-border bg-muted px-2 py-1.5 text-muted-foreground">Week</div>
        </div>
        {rijen.map((week) => {
          const weektotaal = week.reduce((s, d) => s + (dagen.get(d)?.length ?? 0), 0);
          return (
            <div key={week[0]} className="grid grid-cols-[repeat(7,minmax(0,1fr))_4.5rem]">
              {week.map((dag) => {
                const lijst = dagen.get(dag) ?? [];
                const druk = drukVan(lijst.length);
                const buiten = !dag.startsWith(maand);
                return (
                  <div key={dag} className={cn("min-h-28 border-b border-r border-border p-1.5", buiten && "bg-muted/40")}>
                    <div className="mb-1.5 flex items-center justify-between gap-1">
                      <span
                        className={cn(
                          "flex h-6 min-w-6 items-center justify-center rounded-sm px-1 font-heading text-sm tabular-nums",
                          dag === vandaag ? "bg-psv-red-primary text-white" : buiten ? "text-muted-foreground/60" : ""
                        )}
                      >
                        {Number(dag.slice(8))}
                      </span>
                      {lijst.length > 0 && (
                        <Badge tone={DRUK_TONE[druk]} title={DRUK_LABEL[druk]}>
                          {aantalMails(lijst.length)}
                        </Badge>
                      )}
                    </div>
                    <div className="space-y-1">
                      {lijst.map((t) => (
                        <TaakKaart key={t.gid} taak={t} kleur={kleurVan(t)} onOpen={onOpen} />
                      ))}
                    </div>
                  </div>
                );
              })}
              <div className="flex items-start justify-center border-b border-r border-border bg-muted/40 p-1.5">
                <span className="font-heading text-lg tabular-nums">{weektotaal}</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function TaakKaart({ taak, kleur, onOpen }: { taak: KalenderTaak; kleur: Kleur; onOpen: (t: KalenderTaak) => void }) {
  return (
    <button
      type="button"
      onClick={() => onOpen(taak)}
      title={taak.naam}
      className={cn(
        "flex w-full overflow-hidden rounded-sm border border-border bg-card text-left text-xs leading-snug shadow-sm hover:border-psv-red-primary",
        taak.afgerond && "opacity-70"
      )}
    >
      <span className={cn("w-1.5 shrink-0", kleur.className)} style={kleur.style} />
      <span className="min-w-0 flex-1 px-1.5 py-1">
        <span className="block break-words">{taak.naam}</span>
        <span className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[11px] text-muted-foreground">
          {taak.afgerond && <Check className="h-3 w-3 text-success" aria-label="Afgerond" />}
          {taak.tijd && <span className="tabular-nums">{taak.tijd}</span>}
          {taak.eigenaar && <span className="truncate">{taak.eigenaar}</span>}
        </span>
      </span>
    </button>
  );
}

/* ---------- Lijst ---------- */

function Lijst({
  maand,
  dagen,
  vandaag,
  kleurVan,
  onOpen,
}: {
  maand: string;
  dagen: Map<string, KalenderTaak[]>;
  vandaag: string;
  kleurVan: KleurVan;
  onOpen: (t: KalenderTaak) => void;
}) {
  const inMaand = [...dagen.entries()].filter(([d]) => d.startsWith(maand));
  if (!inMaand.length) return <p className="text-muted-foreground">Geen mails met een vervaldatum in deze maand.</p>;

  return (
    <div className="space-y-4">
      {inMaand.map(([dag, lijst]) => {
        const druk = drukVan(lijst.length);
        return (
          <section key={dag} className="border border-border bg-card">
            <header className="flex flex-wrap items-center gap-2 border-b border-border bg-muted px-3 py-2">
              <h3 className={cn("text-lg", dag === vandaag && "text-psv-red-primary")}>{dagTekst(dag)}</h3>
              <Badge tone={DRUK_TONE[druk]}>
                {aantalMails(lijst.length)} · {DRUK_LABEL[druk]}
              </Badge>
            </header>
            <ul className="divide-y divide-border">
              {lijst.map((t) => {
                const kleur = kleurVan(t);
                return (
                  <li key={t.gid}>
                    <button type="button" onClick={() => onOpen(t)} className="flex w-full items-start gap-3 px-3 py-2 text-left text-sm hover:bg-muted/60">
                      <span className={cn("mt-1 h-3 w-3 shrink-0 rounded-sm", kleur.className)} style={kleur.style} title={kleur.label} />
                      <span className="w-12 shrink-0 tabular-nums text-muted-foreground">{t.tijd ?? ""}</span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-start gap-1.5">
                          {t.afgerond && <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-label="Afgerond" />}
                          <span className="break-words">{t.naam}</span>
                        </span>
                        {t.velden.length > 0 && (
                          <span className="mt-1 flex flex-wrap gap-1">
                            {t.velden.map((v) => (
                              <VeldChip key={v.naam} naam={v.naam} waarde={v.waarde} kleur={v.kleur} />
                            ))}
                          </span>
                        )}
                      </span>
                      <span className="hidden w-40 shrink-0 truncate text-muted-foreground sm:block">{t.eigenaar ?? ""}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

function VeldChip({ naam, waarde, kleur }: { naam: string; waarde: string; kleur?: string }) {
  const hex = kleur ? ASANA_KLEUREN[kleur] : undefined;
  return (
    <span className="inline-flex items-center gap-1 rounded-sm border border-border px-1.5 py-0.5 text-[11px]" title={`${naam}: ${waarde}`}>
      {hex && <span className="h-2 w-2 rounded-full" style={{ backgroundColor: hex }} />}
      <span className="text-muted-foreground">{naam}:</span> {waarde}
    </span>
  );
}

/* ---------- Details ---------- */

function Details({ taak, kleur, onSluit }: { taak: KalenderTaak; kleur: Kleur; onSluit: () => void }) {
  useEffect(() => {
    const opEsc = (e: KeyboardEvent) => e.key === "Escape" && onSluit();
    window.addEventListener("keydown", opEsc);
    return () => window.removeEventListener("keydown", opEsc);
  }, [onSluit]);

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-psv-neutralDark/60 p-4" onClick={onSluit}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={taak.naam}
        className="max-h-[85vh] w-full max-w-xl overflow-y-auto border-t-4 border-t-psv-red-primary bg-card p-5 shadow-psv-lg"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-start gap-3">
          <span className={cn("mt-1.5 h-3 w-3 shrink-0 rounded-sm", kleur.className)} style={kleur.style} />
          <h3 className="flex-1 break-words font-sans text-lg font-bold normal-case">{taak.naam}</h3>
          <button type="button" onClick={onSluit} aria-label="Sluiten" className="text-muted-foreground hover:text-foreground">
            <X className="h-5 w-5" />
          </button>
        </div>
        <dl className="mb-4 grid grid-cols-[8rem_1fr] gap-x-3 gap-y-1.5 text-sm">
          <dt className="text-muted-foreground">Vervaldatum</dt>
          <dd>
            {dagTekst(taak.dag)}
            {taak.tijd && `, ${taak.tijd}`}
          </dd>
          <dt className="text-muted-foreground">Status</dt>
          <dd>{taak.afgerond ? "Afgerond" : "Open"}</dd>
          {taak.eigenaar && (
            <>
              <dt className="text-muted-foreground">Eigenaar</dt>
              <dd>{taak.eigenaar}</dd>
            </>
          )}
          {taak.sectie && (
            <>
              <dt className="text-muted-foreground">Sectie</dt>
              <dd>{taak.sectie}</dd>
            </>
          )}
          {taak.tags.length > 0 && (
            <>
              <dt className="text-muted-foreground">Tags</dt>
              <dd>{taak.tags.join(", ")}</dd>
            </>
          )}
        </dl>
        {taak.velden.length > 0 && (
          <div className="mb-4 flex flex-wrap gap-1">
            {taak.velden.map((v) => (
              <VeldChip key={v.naam} naam={v.naam} waarde={v.waarde} kleur={v.kleur} />
            ))}
          </div>
        )}
        {taak.notes && <p className="mb-4 whitespace-pre-line text-sm">{taak.notes}</p>}
        {taak.url && (
          <a href={taak.url} target="_blank" rel="noopener noreferrer" className="btn btn--medium inline-flex items-center gap-2">
            Open in Asana <ExternalLink className="h-4 w-4" />
          </a>
        )}
      </div>
    </div>
  );
}
