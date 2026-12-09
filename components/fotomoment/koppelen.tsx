"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Check, CheckCircle2, FolderOpen, Loader2, RotateCcw, ScanText, SkipForward, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";
import { toonCode, type CodeFoto } from "@/lib/fotomoment/code";
import type { FotomomentEvent, Koppeling } from "@/lib/fotomoment/event";
import { deelIn, koppelingen, rolVan, sorteer, teBevestigen, type Groep, type Opname } from "@/lib/fotomoment/koppelen";
import { leesFoto, maakUpload, tegelijk } from "./beeld";
import { CodesInvullen } from "./invullen";
import { stopOcr } from "./ocr";

interface Bestand {
  file: File;
  thumb: string;
  /** Uitsnede van het codevak, als Tools de code probeerde te lezen. */
  vak: string | null;
  breedte: number;
  hoogte: number;
}

type UploadStatus = "wacht" | "bezig" | "klaar" | "fout" | "overgeslagen";

const tijdFormaat = new Intl.DateTimeFormat("nl-NL", { hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: "UTC" });

function ruimOp(kaart: Map<string, Bestand>) {
  kaart.forEach((b) => {
    URL.revokeObjectURL(b.thumb);
    if (b.vak) URL.revokeObjectURL(b.vak);
  });
}

function isFoto(f: File) {
  return /^image\/(jpeg|png|webp)$/.test(f.type) || /\.(jpe?g|png|webp)$/i.test(f.name);
}

export function FotosKoppelen({
  event,
  onGekoppeld,
}: {
  event: FotomomentEvent;
  onGekoppeld: (code: string, koppeling: Koppeling | null) => void;
}) {
  const [opnames, setOpnames] = useState<Opname[]>([]);
  const bestanden = useRef(new Map<string, Bestand>());
  const [lezen, setLezen] = useState<{ klaar: number; totaal: number } | null>(null);
  const [nietGelezen, setNietGelezen] = useState<string[]>([]);
  const [ocrMislukt, setOcrMislukt] = useState(false);
  const [alleenAandacht, setAlleenAandacht] = useState(false);
  const [weergave, setWeergave] = useState<"invullen" | "gezinnen">("gezinnen");
  const [vervang, setVervang] = useState(false);
  const [status, setStatus] = useState<Record<string, { status: UploadStatus; fout?: string }>>({});
  const [bezig, setBezig] = useState(false);
  const [groot, setGrootUrl] = useState<string | null>(null);
  function setGroot(id: string | null) {
    setGrootUrl((oud) => {
      if (oud) URL.revokeObjectURL(oud);
      const b = id ? bestanden.current.get(id) : undefined;
      return b ? URL.createObjectURL(b.file) : null;
    });
  }
  const mapInput = useRef<HTMLInputElement>(null);
  const losInput = useRef<HTMLInputElement>(null);

  // webkitdirectory staat niet in de types van React.
  useEffect(() => {
    mapInput.current?.setAttribute("webkitdirectory", "");
  }, []);

  // Thumbnails en de OCR opruimen als het onderdeel verdwijnt.
  useEffect(() => {
    return () => {
      ruimOp(bestanden.current);
      void stopOcr();
    };
  }, []);

  const codeLijst = useMemo(() => event.codes.map((c) => c.code), [event.codes]);
  const geldig = useMemo(() => new Set(codeLijst), [codeLijst]);
  const nummerVan = useMemo(() => new Map(event.codes.map((c) => [c.code, c.nummer])), [event.codes]);
  const gesorteerd = useMemo(() => sorteer(opnames), [opnames]);
  const indeling = useMemo(() => deelIn(gesorteerd, geldig), [gesorteerd, geldig]);
  const opId = useMemo(() => new Map(opnames.map((o) => [o.id, o])), [opnames]);
  const teKoppelen = useMemo(() => koppelingen(indeling, geldig), [indeling, geldig]);
  const al = [...teKoppelen.keys()].filter((c) => event.koppelingen[c]);
  const fouten = indeling.groepen.filter((g) => g.fotos.length > 0 && g.meldingen.some((m) => m.soort === "fout"));
  const controleer = indeling.groepen.filter((g) => g.meldingen.some((m) => m.soort === "controleer"));
  const nogBevestigen = useMemo(() => teBevestigen(indeling), [indeling]);
  const groepVelden = useRef(new Map<string, HTMLInputElement>());

  const kies = useCallback(async (lijst: FileList | File[] | null) => {
    const alle = Array.from(lijst ?? []);
    const fotos = alle.filter(isFoto);
    if (fotos.length === 0) return;
    ruimOp(bestanden.current);
    bestanden.current = new Map();
    setOcrMislukt(false);
    setOpnames([]);
    setStatus({});
    setNietGelezen(alle.filter((f) => !isFoto(f) && !f.name.startsWith(".")).map((f) => f.name));
    setLezen({ klaar: 0, totaal: fotos.length });

    const nieuw: Opname[] = [];
    const mislukt: string[] = [];
    let klaar = 0;
    await tegelijk(fotos, 3, async (file, i) => {
      try {
        const g = await leesFoto(file, codeLijst, geldig);
        const id = `f${i}`;
        bestanden.current.set(id, { file, thumb: g.thumb, vak: g.vak, breedte: g.breedte, hoogte: g.hoogte });
        if (g.ocrMislukt) setOcrMislukt(true);
        nieuw.push({ id, naam: file.webkitRelativePath || file.name, tijd: g.tijd, qr: g.qr, kaartjeQr: g.kaartjeQr, ocr: g.ocr });
      } catch {
        mislukt.push(file.name);
      }
      klaar++;
      if (klaar % 5 === 0 || klaar === fotos.length) setLezen({ klaar, totaal: fotos.length });
    });
    setNietGelezen((oud) => [...oud, ...mislukt]);
    setOpnames(nieuw);
    setLezen(null);
    // Herkende Tools kaartjes, dan begin je met controleren; anders met overtypen.
    setWeergave(nieuw.some((o) => o.qr || o.kaartjeQr) ? "gezinnen" : "invullen");
  }, [codeLijst, geldig]);

  function pas(id: string, wijziging: Partial<Opname>) {
    setOpnames((lijst) => lijst.map((o) => (o.id === id ? { ...o, ...wijziging } : o)));
  }

  /** Een code getypt bij een foto: dan is het een kaartje. Leeggemaakt: weer gewoon een foto. */
  const zetCode = useCallback((id: string, waarde: string) => {
    setOpnames((lijst) =>
      lijst.map((o) => {
        if (o.id !== id) return o;
        const vanzelf = !!(o.qr || o.kaartjeQr || o.ocr);
        if (waarde.trim() === "") return { ...o, code: vanzelf ? "" : undefined, rol: vanzelf ? "foto" : undefined };
        return { ...o, code: waarde, rol: "kaartje" };
      })
    );
  }, []);
  const thumbVan = useCallback((id: string) => bestanden.current.get(id)?.thumb, []);

  /** Gelezen code klopt: bevestigen en door naar het volgende kaartje dat nog moet. */
  function bevestig(id: string) {
    pas(id, { bevestigd: true });
    const volgende = nogBevestigen.find((g) => g.kaartje !== id);
    if (volgende) {
      const veld = groepVelden.current.get(volgende.kaartje);
      veld?.focus();
      veld?.scrollIntoView({ block: "center", behavior: "smooth" });
    }
  }
  const bestandVan = useCallback((id: string) => bestanden.current.get(id)?.file, []);

  async function upload() {
    setBezig(true);
    const codes = [...teKoppelen.keys()];
    const start: Record<string, { status: UploadStatus; fout?: string }> = {};
    for (const c of codes) start[c] = { status: !vervang && event.koppelingen[c] ? "overgeslagen" : "wacht" };
    setStatus(start);
    const zet = (c: string, s: UploadStatus, fout?: string) => setStatus((oud) => ({ ...oud, [c]: { status: s, fout } }));

    // Koppelen één voor één: het event in PSV Tools is één bestand.
    let rij = Promise.resolve();
    await tegelijk(
      codes.filter((c) => start[c].status === "wacht"),
      3,
      async (code) => {
        zet(code, "bezig");
        try {
          const fotos: CodeFoto[] = [];
          for (const id of teKoppelen.get(code) ?? []) {
            const b = bestanden.current.get(id);
            if (!b) continue;
            const { blob, breedte, hoogte } = await maakUpload(b.file);
            const res = await fetch(
              `/api/fotomoment/foto?slug=${encodeURIComponent(event.slug)}&code=${code}`,
              { method: "POST", headers: { "Content-Type": "image/jpeg" }, body: blob }
            );
            const body = (await res.json().catch(() => ({}))) as { id?: string; error?: string };
            if (!res.ok || !body.id) throw new Error(body.error ?? `Upload mislukt (HTTP ${res.status}).`);
            fotos.push({ id: body.id, breedte, hoogte });
          }
          // Koppelen in de rij; een fout hier geldt voor deze code, de rij gaat door.
          const stap = rij.then(async () => {
            const res = await fetch("/api/fotomoment/koppel", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ slug: event.slug, code, fotos }),
            });
            const body = (await res.json().catch(() => ({}))) as { koppeling?: Koppeling | null; error?: string };
            if (!res.ok) throw new Error(body.error ?? `Koppelen mislukt (HTTP ${res.status}).`);
            onGekoppeld(code, body.koppeling ?? null);
          });
          rij = stap.catch(() => undefined);
          await stap;
          zet(code, "klaar");
        } catch (err) {
          zet(code, "fout", err instanceof Error ? err.message : "Mislukt.");
        }
      }
    );
    setBezig(false);
  }

  const uploadAantallen = Object.values(status).reduce(
    (t, s) => ({ ...t, [s.status]: (t[s.status] ?? 0) + 1 }),
    {} as Partial<Record<UploadStatus, number>>
  );
  const uploadKlaar = (uploadAantallen.klaar ?? 0) + (uploadAantallen.fout ?? 0) + (uploadAantallen.overgeslagen ?? 0);
  const uploadTotaal = Object.keys(status).length;

  const zichtbaar = alleenAandacht
    ? indeling.groepen.filter(
        (g) =>
          g.meldingen.some((m) => m.soort !== "info") ||
          (g.bron === "ocr" && !g.bevestigd) ||
          (g.code && status[g.code]?.status === "fout")
      )
    : indeling.groepen;

  function Thumb({ id, groep }: { id: string; groep?: Groep }) {
    const o = opId.get(id);
    const b = bestanden.current.get(id);
    if (!o || !b) return null;
    const rol = rolVan(o);
    return (
      <figure className={cn("group relative w-36 shrink-0", rol === "overslaan" && "opacity-40")}>
        <button type="button" onClick={() => setGroot(id)} className="block w-full overflow-hidden rounded border border-border bg-muted">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={b.thumb} alt={o.naam} className="aspect-[4/3] w-full object-cover" loading="lazy" />
        </button>
        <figcaption className="mt-1 truncate text-xs text-muted-foreground" title={o.naam}>
          {o.tijd !== null ? tijdFormaat.format(o.tijd) : "geen tijd"} · {o.naam.split("/").pop()}
        </figcaption>
        <div className="mt-1 flex flex-wrap gap-1">
          {groep && rol === "kaartje" ? (
            <button type="button" className="text-xs text-primary underline" onClick={() => pas(id, { rol: "foto", code: undefined })}>
              Is geen kaartje
            </button>
          ) : rol === "overslaan" ? (
            <button type="button" className="text-xs text-primary underline" onClick={() => pas(id, { rol: undefined })}>
              Toch meenemen
            </button>
          ) : (
            <>
              <button type="button" className="text-xs text-primary underline" onClick={() => pas(id, { rol: "kaartje", code: "" })}>
                Is een kaartje
              </button>
              <button type="button" className="text-xs text-muted-foreground underline" onClick={() => pas(id, { rol: "overslaan" })}>
                Overslaan
              </button>
            </>
          )}
        </div>
      </figure>
    );
  }

  return (
    <div className="space-y-6">
      <section className="rounded-lg border border-border bg-card p-4 shadow-card">
        <h2 className="font-heading text-xl uppercase">1. Kies de map met foto&apos;s</h2>
        <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
          Kies de hele map van de fotograaf. Tools zet de foto&apos;s op volgorde van opname, herkent de kaartjes aan
          de QR-code en leest de code in het witte vak. Een foto met een kaartje begint een nieuw gezin; de foto&apos;s
          erna horen bij dat kaartje. Alles gebeurt op je eigen computer: online komt alleen een verkleinde kopie van de
          gezinsfoto&apos;s, zonder metadata.
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          <Button onClick={() => mapInput.current?.click()} disabled={!!lezen || bezig}>
            <FolderOpen /> Kies een map
          </Button>
          <Button variant="outline" onClick={() => losInput.current?.click()} disabled={!!lezen || bezig}>
            Of kies losse foto&apos;s
          </Button>
          <input ref={mapInput} type="file" multiple hidden onChange={(e) => kies(e.target.files)} />
          <input ref={losInput} type="file" multiple accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => kies(e.target.files)} />
        </div>
        {lezen && (
          <div className="mt-4 max-w-md space-y-1">
            <Progress value={(lezen.klaar / lezen.totaal) * 100} />
            <p className="text-sm text-muted-foreground">
              Foto&apos;s lezen en codes zoeken: {lezen.klaar} van {lezen.totaal}
            </p>
          </div>
        )}
        {ocrMislukt && (
          <div className="alert alert--warning mt-4 text-sm">
            De tekstherkenning kon niet starten. Tools herkent de kaartjes nog wel, maar je moet de codes zelf overtypen.
          </div>
        )}
        {nietGelezen.length > 0 && (
          <div className="alert alert--warning mt-4 text-sm">
            {nietGelezen.length} bestand(en) overgeslagen, geen JPEG, PNG of WebP of niet te lezen:{" "}
            {nietGelezen.slice(0, 5).join(", ")}
            {nietGelezen.length > 5 ? " …" : ""}
          </div>
        )}
      </section>

      {opnames.length > 0 && (
        <>
          <section className="rounded-lg border border-border bg-card p-4 shadow-card">
            <h2 className="font-heading text-xl uppercase">2. Codes invullen en controleren</h2>
            <div className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-sm">
              <span><strong>{opnames.length}</strong> foto&apos;s</span>
              <span><strong>{indeling.groepen.length}</strong> kaartjes</span>
              <span><strong>{teKoppelen.size}</strong> gezinnen klaar om online te zetten</span>
              {fouten.length > 0 && <span className="text-destructive"><strong>{fouten.length}</strong> met een fout</span>}
              {nogBevestigen.length > 0 && <span className="text-warning"><strong>{nogBevestigen.length}</strong> codes nog bevestigen</span>}
              {controleer.length > 0 && <span className="text-warning"><strong>{controleer.length}</strong> om na te kijken</span>}
            </div>
            {indeling.zonderTijd > 0 && (
              <div className="alert alert--warning mt-3 text-sm">
                {indeling.zonderTijd} foto&apos;s hebben geen opnametijd. Alles staat daarom op volgorde van
                bestandsnaam. Klopt die volgorde met de volgorde van fotograferen?
              </div>
            )}
            <div className="mt-4 flex flex-wrap gap-2">
              {([
                ["gezinnen", "Controleren per gezin"],
                ["invullen", "Foto voor foto"],
              ] as const).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setWeergave(id)}
                  className={cn(
                    "rounded-md border px-3 py-1.5 font-heading text-sm uppercase tracking-wide",
                    weergave === id ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card"
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
            {weergave === "invullen" ? (
              <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
                <li>Alle foto&apos;s staan op volgorde van opname. Klik in het eerste codeveld.</li>
                <li>
                  Zie je rechts een kaartje? Typ de code over en druk op Enter. Een gezinsfoto: alleen Enter. Elke foto
                  na een kaartje hoort bij die code, tot het volgende kaartje.
                </li>
                <li>Codes die Tools al las, zijn ingevuld.</li>
                <li>Klaar? Bevestig de gelezen codes bij <em>Controleren per gezin</em>.</li>
              </ul>
            ) : (
              <>
                <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
                  <li>
                    Per kaartje zie je het codevak en de code die Tools las. Klopt hij? Druk op Enter of op{" "}
                    <em>Klopt</em>; je gaat vanzelf naar het volgende kaartje. Klopt hij niet, typ dan de goede code.
                  </li>
                  <li>
                    Kijk ook even naar de foto&apos;s ernaast: staat er een kaartje tussen? Klik eronder op{" "}
                    <em>Is een kaartje</em> en typ de code over.
                  </li>
                  <li>Mislukte of dubbele foto&apos;s haal je eruit met <em>Overslaan</em>. Klik op een foto om hem groot te zien.</li>
                </ul>
                <label className="mt-3 flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={alleenAandacht} onChange={(e) => setAlleenAandacht(e.target.checked)} className="h-4 w-4 accent-primary" />
                  Toon alleen wat aandacht vraagt
                </label>
              </>
            )}
          </section>

          {weergave === "invullen" && (
            <CodesInvullen
              opnames={gesorteerd}
              thumbVan={thumbVan}
              bestandVan={bestandVan}
              indeling={indeling}
              geldig={geldig}
              onCode={zetCode}
            />
          )}

          {weergave === "gezinnen" && (<>
          {indeling.zonderKaartje.length > 0 && !alleenAandacht && (
            <section className="rounded-lg border border-warning bg-card p-4 shadow-card">
              <h3 className="font-heading text-lg uppercase">Vóór het eerste kaartje</h3>
              <p className="mt-1 text-sm text-muted-foreground">
                Deze foto&apos;s horen bij geen enkel kaartje en gaan niet online, tenzij je er een als kaartje aanwijst.
              </p>
              <div className="mt-3 flex flex-wrap gap-3">
                {indeling.zonderKaartje.map((id) => <Thumb key={id} id={id} />)}
              </div>
            </section>
          )}

          <div className="space-y-3">
            {zichtbaar.map((g) => {
              const kaartje = opId.get(g.kaartje);
              const s = g.code ? status[g.code] : undefined;
              const fout = g.meldingen.some((m) => m.soort === "fout") && g.fotos.length > 0;
              const vak = bestanden.current.get(g.kaartje)?.vak;
              const moetBevestigen = g.bron === "ocr" && !g.bevestigd;
              return (
                <section
                  key={g.kaartje}
                  className={cn(
                    "rounded-lg border bg-card p-4 shadow-card",
                    fout
                      ? "border-destructive"
                      : moetBevestigen || g.meldingen.some((m) => m.soort === "controleer")
                        ? "border-warning"
                        : "border-border"
                  )}
                >
                  <div className="flex flex-col gap-4 lg:flex-row">
                    <div className="w-full shrink-0 space-y-2 lg:w-80">
                      {vak ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={vak} alt="Codevak van het kaartje" className="w-full rounded border border-border" />
                      ) : (
                        <Thumb id={g.kaartje} groep={g} />
                      )}
                      <div className="flex items-center gap-2">
                        <ScanText className="h-4 w-4 shrink-0 text-muted-foreground" />
                        <Input
                          ref={(el) => {
                            if (el) groepVelden.current.set(g.kaartje, el);
                            else groepVelden.current.delete(g.kaartje);
                          }}
                          aria-label="Code van het kaartje"
                          className="h-10 font-mono text-lg"
                          value={kaartje?.code ?? (kaartje?.qr ? toonCode(kaartje.qr) : (kaartje?.ocr?.code ?? ""))}
                          onChange={(e) => pas(g.kaartje, { code: e.target.value })}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" && moetBevestigen) {
                              e.preventDefault();
                              bevestig(g.kaartje);
                            }
                          }}
                        />
                        {moetBevestigen && (
                          <Button size="sm" onClick={() => bevestig(g.kaartje)} disabled={!g.code || !geldig.has(g.code)}>
                            <Check /> Klopt
                          </Button>
                        )}
                      </div>
                      {g.bron === "ocr" && (
                        <p className={cn("flex items-center gap-1 text-xs", g.bevestigd ? "text-success" : "text-warning")}>
                          {g.bevestigd ? (
                            <>
                              <CheckCircle2 className="h-3 w-3" /> Gelezen door Tools, gecontroleerd
                              <button type="button" className="ml-1 text-muted-foreground underline" onClick={() => pas(g.kaartje, { bevestigd: false })}>
                                ongedaan maken
                              </button>
                            </>
                          ) : (
                            <>
                              <AlertTriangle className="h-3 w-3" /> Gelezen door Tools. Klopt de code met het vak hierboven?
                            </>
                          )}
                        </p>
                      )}
                      {vak && (
                        <button type="button" className="text-xs text-primary underline" onClick={() => setGroot(g.kaartje)}>
                          Hele foto van het kaartje bekijken
                        </button>
                      )}
                      {g.code && geldig.has(g.code) && (
                        <p className="text-xs text-muted-foreground">
                          Kaartje {nummerVan.get(g.code)}
                          {event.koppelingen[g.code] ? ` · staat al online (${event.koppelingen[g.code].fotos.length} foto's)` : ""}
                        </p>
                      )}
                      {g.meldingen.map((m, i) => (
                        <p
                          key={i}
                          className={cn(
                            "flex items-start gap-1 text-xs",
                            m.soort === "fout" ? "text-destructive" : m.soort === "controleer" ? "text-warning" : "text-muted-foreground"
                          )}
                        >
                          {m.soort !== "info" && <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />}
                          {m.tekst}
                        </p>
                      ))}
                      {s && (
                        <p className={cn("flex items-center gap-1 text-xs", s.status === "fout" ? "text-destructive" : "text-muted-foreground")}>
                          {s.status === "bezig" && <Loader2 className="h-3 w-3 animate-spin" />}
                          {s.status === "klaar" && <CheckCircle2 className="h-3 w-3 text-success" />}
                          {s.status === "overgeslagen" && <SkipForward className="h-3 w-3" />}
                          {{ wacht: "Wacht", bezig: "Bezig…", klaar: "Online", fout: s.fout, overgeslagen: "Overgeslagen: stond al online" }[s.status]}
                        </p>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-3">
                      {g.fotos.map((id) => <Thumb key={id} id={id} />)}
                      {g.fotos.length === 0 && <p className="text-sm text-muted-foreground">Geen foto&apos;s na dit kaartje.</p>}
                    </div>
                  </div>
                </section>
              );
            })}
          </div>

          {indeling.overgeslagen.length > 0 && !alleenAandacht && (
            <section className="rounded-lg border border-border bg-card p-4 shadow-card">
              <h3 className="font-heading text-lg uppercase">Overgeslagen</h3>
              <div className="mt-3 flex flex-wrap gap-3">
                {indeling.overgeslagen.map((id) => <Thumb key={id} id={id} />)}
              </div>
            </section>
          )}

          </>)}

          <section className={cn("rounded-lg border border-border bg-card p-4 shadow-card", weergave === "gezinnen" && "sticky bottom-0 z-10")}>
            <h2 className="font-heading text-xl uppercase">3. Zet online</h2>
            {fouten.length > 0 ? (
              <p className="mt-1 text-sm text-destructive">
                Los eerst de {fouten.length} kaartje(s) met een fout op: typ de code over, of zet het kaartje op &quot;Is geen kaartje&quot;.
              </p>
            ) : nogBevestigen.length > 0 ? (
              <p className="mt-1 text-sm text-warning">
                Bevestig eerst nog {nogBevestigen.length} code(s) die Tools las. Pas daarna kan alles tegelijk online.
              </p>
            ) : (
              <p className="mt-1 text-sm text-muted-foreground">
                {teKoppelen.size} gezinnen, {[...teKoppelen.values()].reduce((n, l) => n + l.length, 0)} foto&apos;s.
                {al.length > 0 && ` ${al.length} codes staan al online.`}
              </p>
            )}
            {al.length > 0 && (
              <label className="mt-2 flex items-center gap-2 text-sm">
                <input type="checkbox" checked={vervang} onChange={(e) => setVervang(e.target.checked)} className="h-4 w-4 accent-primary" />
                Vervang de foto&apos;s van codes die al online staan (anders slaan we die over)
              </label>
            )}
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <Button onClick={upload} disabled={bezig || fouten.length > 0 || nogBevestigen.length > 0 || teKoppelen.size === 0}>
                {bezig ? <Loader2 className="animate-spin" /> : <Upload />} Zet online
              </Button>
              {!bezig && (uploadAantallen.fout ?? 0) > 0 && (
                <Button variant="outline" onClick={upload}>
                  <RotateCcw /> Probeer de mislukte opnieuw
                </Button>
              )}
            </div>
            {uploadTotaal > 0 && (
              <div className="mt-3 max-w-md space-y-1">
                <Progress value={(uploadKlaar / uploadTotaal) * 100} />
                <p className="text-sm text-muted-foreground">
                  {uploadAantallen.klaar ?? 0} online
                  {uploadAantallen.overgeslagen ? `, ${uploadAantallen.overgeslagen} overgeslagen` : ""}
                  {uploadAantallen.fout ? `, ${uploadAantallen.fout} mislukt` : ""} van {uploadTotaal}
                </p>
              </div>
            )}
          </section>
        </>
      )}

      {groot && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4" onClick={() => setGroot(null)}>
          <button type="button" className="absolute right-4 top-4 text-white" aria-label="Sluiten" onClick={() => setGroot(null)}>
            <X className="h-8 w-8" />
          </button>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={groot}
            alt=""
            className="max-h-full max-w-full object-contain"
          />
        </div>
      )}
    </div>
  );
}

