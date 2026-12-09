"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { CheckCircle2, CornerDownRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { normaliseerCode, toonCode } from "@/lib/fotomoment/code";
import { rolVan, type Indeling, type Opname } from "@/lib/fotomoment/koppelen";

const tijdFormaat = new Intl.DateTimeFormat("nl-NL", { hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: "UTC" });

/**
 * Codes overtypen, foto voor foto. Links alle foto's op volgorde met bij elke
 * foto een codeveld, rechts groot de foto waar je bent, zodat je de code van
 * het kaartje kunt lezen. Een code invullen maakt van die foto een kaartje;
 * de foto's erna horen bij die code tot het volgende kaartje.
 *
 * Toetsen: Enter of ↓ naar de volgende foto, ↑ naar de vorige.
 */
export function CodesInvullen({
  opnames,
  thumbVan,
  bestandVan,
  indeling,
  geldig,
  onCode,
}: {
  opnames: Opname[];
  thumbVan: (id: string) => string | undefined;
  bestandVan: (id: string) => File | undefined;
  indeling: Indeling;
  geldig: ReadonlySet<string>;
  onCode: (id: string, waarde: string) => void;
}) {
  const [actief, setActief] = useState<string | null>(opnames[0]?.id ?? null);
  const [groot, setGroot] = useState<string | null>(null);
  const velden = useRef(new Map<string, HTMLInputElement>());

  // Bij welke code hoort elke foto, en hoeveel foto's heeft elk kaartje?
  const { hoortBij, aantal } = useMemo(() => {
    const hoortBij = new Map<string, string | null>();
    const aantal = new Map<string, number>();
    for (const g of indeling.groepen) {
      aantal.set(g.kaartje, g.fotos.length);
      for (const id of g.fotos) hoortBij.set(id, g.code);
    }
    return { hoortBij, aantal };
  }, [indeling]);

  // De foto waar je bent in volle grootte: daarop lees je de code.
  useEffect(() => {
    const file = actief ? bestandVan(actief) : undefined;
    const url = file ? URL.createObjectURL(file) : null;
    setGroot(url);
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [actief, bestandVan]);

  function ga(vanaf: string, stap: number) {
    const i = opnames.findIndex((o) => o.id === vanaf);
    const doel = opnames[i + stap];
    if (!doel) return;
    const veld = velden.current.get(doel.id);
    veld?.focus();
    veld?.scrollIntoView({ block: "nearest" });
  }

  const index = opnames.findIndex((o) => o.id === actief);
  const actieveOpname = index >= 0 ? opnames[index] : null;

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
      <ol className="max-h-[80vh] space-y-1 overflow-y-auto rounded-lg border border-border bg-card p-2 shadow-card">
        {opnames.map((o) => {
          const rol = rolVan(o);
          const waarde = o.code ?? (o.qr ? toonCode(o.qr) : "");
          const code = rol === "kaartje" ? (o.code !== undefined ? normaliseerCode(o.code) : o.qr) : null;
          const bekend = code ? geldig.has(code) : false;
          const bij = hoortBij.get(o.id);
          return (
            <li
              key={o.id}
              className={cn(
                "flex items-center gap-3 rounded-md border p-2",
                o.id === actief ? "border-primary bg-accent" : "border-transparent",
                rol === "kaartje" && "mt-3"
              )}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={thumbVan(o.id)} alt="" className="h-16 w-24 shrink-0 rounded object-cover" loading="lazy" />
              <div className="min-w-0 flex-1 space-y-1">
                <p className="truncate text-xs text-muted-foreground" title={o.naam}>
                  {o.tijd !== null ? tijdFormaat.format(o.tijd) : "geen tijd"} · {o.naam.split("/").pop()}
                </p>
                <input
                  ref={(el) => {
                    if (el) velden.current.set(o.id, el);
                    else velden.current.delete(o.id);
                  }}
                  aria-label={`Code op foto ${o.naam}`}
                  className={cn(
                    "h-8 w-full rounded-md border bg-background px-2 font-mono text-sm",
                    rol === "kaartje" && !bekend ? "border-destructive" : "border-input"
                  )}
                  placeholder={rol === "kaartje" ? "" : "code, als dit een kaartje is"}
                  value={rol === "overslaan" ? "" : waarde}
                  disabled={rol === "overslaan"}
                  onFocus={() => setActief(o.id)}
                  onChange={(e) => onCode(o.id, e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === "ArrowDown") {
                      e.preventDefault();
                      ga(o.id, 1);
                    } else if (e.key === "ArrowUp") {
                      e.preventDefault();
                      ga(o.id, -1);
                    }
                  }}
                />
                <p className="text-xs">
                  {rol === "overslaan" ? (
                    <span className="text-muted-foreground">Overgeslagen</span>
                  ) : rol === "kaartje" ? (
                    bekend ? (
                      <span className="flex items-center gap-1 text-success">
                        <CheckCircle2 className="h-3 w-3" /> Kaartje · {aantal.get(o.id) ?? 0} foto(&apos;s) erna
                      </span>
                    ) : (
                      <span className="text-destructive">{code ? "Deze code staat niet in de lijst" : "Nog geen geldige code"}</span>
                    )
                  ) : bij !== undefined ? (
                    <span className="flex items-center gap-1 text-muted-foreground">
                      <CornerDownRight className="h-3 w-3" /> Gezinsfoto bij {bij ? toonCode(bij) : "kaartje zonder code"}
                    </span>
                  ) : (
                    <span className="text-warning">Geen kaartje ervoor</span>
                  )}
                </p>
              </div>
            </li>
          );
        })}
      </ol>

      <div className="lg:sticky lg:top-4 lg:self-start">
        <div className="rounded-lg border border-border bg-black shadow-card">
          {groot ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={groot} alt="" className="mx-auto max-h-[72vh] w-full object-contain" />
          ) : (
            <div className="flex h-64 items-center justify-center text-sm text-white/70">Klik in een codeveld om de foto groot te zien</div>
          )}
        </div>
        {actieveOpname && (
          <p className="mt-2 text-sm text-muted-foreground">
            Foto {index + 1} van {opnames.length}. Staat hier een kaartje? Typ de code over en druk op Enter. Is het een
            gezinsfoto, druk dan alleen op Enter.
          </p>
        )}
      </div>
    </div>
  );
}
