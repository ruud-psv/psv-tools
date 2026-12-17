"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, Loader2, Search, Sparkles, Trophy } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { FAN_GRENZEN, type FanDruk } from "@/lib/contactdruk/per-fan";
import { MAX_OMSCHRIJVING, MAX_TITEL, datumTekst, isDag, type Briefing } from "@/lib/mail-briefer/brief";
import { cn } from "@/lib/utils";

import { VoorstelHint } from "./velden";
import { SELECT_KLASSEN, leesJson, type DrukAntwoord, type Opties, type Voorstel } from "./types";

/** Vanaf zoveel tekens doet de briefer vanzelf een voorstel als je het tekstvak verlaat. */
const VOORSTEL_VANAF = 40;

const DRUK_KLASSEN: Record<FanDruk, string> = {
  geen: "bg-muted text-muted-foreground",
  prima: "bg-success-bg text-success",
  veel: "bg-warning-bg text-warning",
  "te-veel": "bg-error text-white",
};

const DRUK_TEKST: Record<FanDruk, string> = {
  geen: "geen mails",
  prima: "prima",
  veel: "veel",
  "te-veel": "te veel",
};

function mails(n: number): string {
  return `${n} ${n === 1 ? "mail" : "mails"}`;
}

/** Kort: "ma 8 feb". */
function korteDag(dag: string): string {
  return new Date(`${dag}T12:00:00Z`).toLocaleDateString("nl-NL", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
}

/** Knoppen om er één of meer uit een lijst te kiezen. */
function Keuzes({
  opties,
  gekozen,
  onWissel,
  uitleg,
}: {
  opties: string[];
  gekozen: string[];
  onWissel: (waarde: string) => void;
  uitleg?: Record<string, string>;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {opties.map((o) => {
        const aan = gekozen.includes(o);
        return (
          <button
            key={o}
            type="button"
            aria-pressed={aan}
            title={uitleg?.[o]}
            onClick={() => onWissel(o)}
            className={cn(
              "rounded-md border px-3 py-1.5 text-sm transition-colors",
              aan ? "border-psv-red-primary bg-psv-red-primary text-white" : "border-border bg-background hover:border-psv-red-primary"
            )}
          >
            {o}
          </button>
        );
      })}
    </div>
  );
}

function wissel(lijst: string[], waarde: string): string[] {
  return lijst.includes(waarde) ? lijst.filter((x) => x !== waarde) : [...lijst, waarde];
}

/** Twee lijsten met dezelfde waarden, in welke volgorde ook. */
function zelfde(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((x) => b.includes(x));
}

export function StapCampagne({
  briefing,
  zet,
  opties,
  vandaag,
  voorstel,
  onVoorstel,
}: {
  briefing: Briefing;
  zet: (deel: Partial<Briefing>) => void;
  opties: Opties | null;
  vandaag: string;
  voorstel: Voorstel | null;
  onVoorstel: (voorstel: Voorstel) => void;
}) {
  const [zoek, setZoek] = useState("");
  const [voorstelBezig, setVoorstelBezig] = useState(false);
  const [voorstelFout, setVoorstelFout] = useState<string | null>(null);
  // De omschrijving waarvoor het laatste voorstel is gevraagd: niet twee keer voor dezelfde tekst.
  const gevraagdVoor = useRef<string | null>(null);
  const exploitaties = useMemo(() => {
    const alle = opties?.exploitaties ?? [];
    const z = zoek.trim().toLowerCase();
    // Wat al gekozen is, blijft zichtbaar.
    return z ? alle.filter((e) => e.toLowerCase().includes(z) || briefing.exploitaties.includes(e)) : alle;
  }, [opties, zoek, briefing.exploitaties]);
  const uitleg = useMemo(() => Object.fromEntries((opties?.doelgroepen ?? []).map((d) => [d.naam, d.uitleg])), [opties]);
  const optIns = opties?.optIns ?? [];
  const footerVan = (naam: string) => optIns.find((o) => o.naam === naam)?.footer ?? naam;

  async function vraagVoorstel() {
    const omschrijving = briefing.omschrijving.trim();
    if (!opties || omschrijving.length < 10) return;
    gevraagdVoor.current = omschrijving;
    setVoorstelBezig(true);
    setVoorstelFout(null);
    try {
      const res = await fetch("/api/marnix/mail-briefer/voorstel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          omschrijving,
          exploitaties: opties.exploitaties,
          optIns: optIns.map((o) => ({ naam: o.naam, omschrijving: o.omschrijving })),
          templates: opties.templates.map((t) => t.naam),
        }),
      });
      const data = await leesJson<{ voorstel: Voorstel }>(res);
      if (!res.ok || !data.voorstel) throw new Error(data.error ?? "Het voorstel is mislukt.");
      const v = data.voorstel;
      // Alleen lege velden vullen; wat de collega al koos, blijft staan (met het voorstel eronder).
      const deel: Partial<Briefing> = {};
      if (!briefing.titel.trim() && v.titel) deel.titel = v.titel;
      if (!briefing.exploitaties.length && v.exploitaties.length) deel.exploitaties = v.exploitaties;
      if (!briefing.optIn.trim() && v.optIn) Object.assign(deel, { optIn: v.optIn, optInFooter: footerVan(v.optIn) });
      zet(deel);
      onVoorstel(v);
    } catch (err) {
      setVoorstelFout(err instanceof Error ? err.message : "Het voorstel is mislukt.");
    } finally {
      setVoorstelBezig(false);
    }
  }

  function bijVerlaten() {
    const omschrijving = briefing.omschrijving.trim();
    const leegVeld = !briefing.titel.trim() || !briefing.exploitaties.length || !briefing.optIn.trim();
    if (omschrijving.length >= VOORSTEL_VANAF && leegVeld && gevraagdVoor.current !== omschrijving && !voorstelBezig) void vraagVoorstel();
  }

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Label htmlFor="mb-omschrijving">Waar gaat de mail over?</Label>
        <Textarea
          id="mb-omschrijving"
          rows={7}
          maxLength={MAX_OMSCHRIJVING}
          value={briefing.omschrijving}
          onChange={(e) => zet({ omschrijving: e.target.value })}
          onBlur={bijVerlaten}
          placeholder={
            "Vertel het zoals je het aan een collega zou uitleggen. Bijvoorbeeld:\n\nDe losse kaartverkoop voor PSV - Ajax op zondag 14 februari start op maandag 8 februari om 10.00 uur. Eerst voor seizoenkaarthouders, daarna vrije verkoop. Tickets via psv.nl/tickets, vanaf € 35."
          }
        />
        <p className="form-hint">
          Wat er te melden is, voor wie, welke datum en link erbij horen. Hieruit komen de voorstellen hieronder en in stap 2 de tekst van de mail.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" variant="outline" size="sm" onClick={() => void vraagVoorstel()} disabled={!opties || voorstelBezig || briefing.omschrijving.trim().length < 10}>
            {voorstelBezig ? <Loader2 className="animate-spin" /> : <Sparkles />}
            {voorstel ? "Opnieuw voorstellen" : "Stel exploitatie, opt-in en template voor"}
          </Button>
          {voorstelBezig && <span className="text-sm text-muted-foreground">Even lezen…</span>}
          {!voorstelBezig && voorstel?.uitleg && <span className="text-sm text-muted-foreground">{voorstel.uitleg}</span>}
        </div>
        {voorstelFout && <div className="alert alert--warning mb-0">{voorstelFout}</div>}
      </div>

      <div className="space-y-2">
        <Label htmlFor="mb-titel">Korte naam</Label>
        <Input
          id="mb-titel"
          value={briefing.titel}
          maxLength={MAX_TITEL}
          placeholder="Bijvoorbeeld: Kaartverkoop PSV - Ajax"
          onChange={(e) => zet({ titel: e.target.value })}
        />
        <VoorstelHint voorstel={voorstel?.titel ?? ""} huidig={briefing.titel.trim()} onGebruik={() => zet({ titel: voorstel!.titel })} />
        <p className="form-hint">Een paar woorden. Dit wordt de naam van de aanvraag in Asana.</p>
      </div>

      <div className="space-y-2">
        <Label>Exploitatie</Label>
        <div className="relative max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={zoek} onChange={(e) => setZoek(e.target.value)} placeholder="Zoek een exploitatie" className="pl-9" aria-label="Zoek een exploitatie" />
        </div>
        {opties ? (
          <Keuzes opties={exploitaties} gekozen={briefing.exploitaties} onWissel={(e) => zet({ exploitaties: wissel(briefing.exploitaties, e) })} />
        ) : (
          <p className="text-sm text-muted-foreground">Exploitaties laden…</p>
        )}
        {voorstel && voorstel.exploitaties.length > 0 && (
          <VoorstelHint
            voorstel={voorstel.exploitaties.join(", ")}
            huidig={zelfde(voorstel.exploitaties, briefing.exploitaties) ? voorstel.exploitaties.join(", ") : briefing.exploitaties.join(", ")}
            onGebruik={() => zet({ exploitaties: voorstel.exploitaties })}
          />
        )}
        <p className="form-hint">Uit het veld PSV | Exploitatie in Asana. Je mag er meer dan één kiezen.</p>
      </div>

      <OptInVeld
        briefing={briefing}
        zet={zet}
        opties={opties}
        voorstel={voorstel}
        onGebruik={(naam) => zet({ optIn: naam, optInFooter: footerVan(naam) })}
      />

      <div className="grid gap-4 sm:grid-cols-[1fr_10rem]">
        <div className="space-y-2">
          <Label htmlFor="mb-datum">Verzenddatum</Label>
          <Input id="mb-datum" type="date" min={vandaag} value={briefing.verzenddatum} onChange={(e) => zet({ verzenddatum: e.target.value })} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="mb-tijd">Tijd</Label>
          <Input id="mb-tijd" type="time" step={900} value={briefing.verzendtijd} onChange={(e) => zet({ verzendtijd: e.target.value })} />
        </div>
      </div>

      <div className="space-y-2">
        <Label>Doelgroep</Label>
        {opties ? (
          <Keuzes opties={opties.doelgroepen.map((d) => d.naam)} gekozen={briefing.doelgroepen} uitleg={uitleg} onWissel={(d) => zet({ doelgroepen: wissel(briefing.doelgroepen, d) })} />
        ) : (
          <p className="text-sm text-muted-foreground">Doelgroepen laden…</p>
        )}
        <p className="form-hint">Voor de test de doelgroepen van Contactdruk, zodat de check hieronder klopt.</p>
      </div>

      <DrukPaneel briefing={briefing} vandaag={vandaag} onKiesDag={(dag) => zet({ verzenddatum: dag })} />
    </div>
  );
}

function OptInVeld({
  briefing,
  zet,
  opties,
  voorstel,
  onGebruik,
}: {
  briefing: Briefing;
  zet: (deel: Partial<Briefing>) => void;
  opties: Opties | null;
  voorstel: Voorstel | null;
  onGebruik: (naam: string) => void;
}) {
  const optIns = opties?.optIns ?? [];
  return (
    <div className="space-y-2">
      <Label htmlFor="mb-optin">Opt-in</Label>
      {optIns.length ? (
        <select
          id="mb-optin"
          className={SELECT_KLASSEN}
          value={briefing.optIn}
          onChange={(e) => {
            const keuze = optIns.find((o) => o.naam === e.target.value);
            zet({ optIn: e.target.value, optInFooter: keuze?.footer ?? e.target.value });
          }}
        >
          <option value="">Kies een opt-in</option>
          {optIns.map((o) => (
            <option key={`${o.categorie}/${o.naam}`} value={o.naam}>
              {o.omschrijving && o.omschrijving !== o.naam ? `${o.naam}: ${o.omschrijving}` : o.naam}
              {o.categorie ? ` (${o.categorie})` : ""}
            </option>
          ))}
        </select>
      ) : (
        <Input
          id="mb-optin"
          value={briefing.optIn}
          placeholder={opties ? "Bijvoorbeeld: PSV Ticketing" : "Opt-ins laden…"}
          disabled={!opties}
          onChange={(e) => zet({ optIn: e.target.value, optInFooter: e.target.value })}
        />
      )}
      <VoorstelHint voorstel={voorstel?.optIn ?? ""} huidig={briefing.optIn} onGebruik={() => onGebruik(voorstel!.optIn)} />
      <p className="form-hint">
        Uit de voorkeuren in Maileon. De footer van de mail volgt hieruit
        {briefing.optInFooter ? `: "… interesse hebt in ${briefing.optInFooter}".` : "."}
      </p>
    </div>
  );
}

/**
 * De check op contactdruk: zodra datum en doelgroep er zijn. Een week die nog
 * niet op Contactdruk geopend is, kost een vraag aan Claude (tot een minuut).
 */
function DrukPaneel({ briefing, vandaag, onKiesDag }: { briefing: Briefing; vandaag: string; onKiesDag: (dag: string) => void }) {
  const [antwoord, setAntwoord] = useState<DrukAntwoord | null>(null);
  const [laden, setLaden] = useState(false);
  const [fout, setFout] = useState<string | null>(null);
  const klaar = isDag(briefing.verzenddatum) && briefing.verzenddatum >= vandaag && briefing.doelgroepen.length > 0;
  const sleutel = `${briefing.verzenddatum}|${[...briefing.doelgroepen].sort().join(",")}`;

  useEffect(() => {
    if (!klaar) {
      setAntwoord(null);
      setFout(null);
      return;
    }
    const controller = new AbortController();
    const wacht = setTimeout(async () => {
      setLaden(true);
      setFout(null);
      try {
        const params = new URLSearchParams({ datum: briefing.verzenddatum });
        for (const d of briefing.doelgroepen) params.append("doelgroep", d);
        const res = await fetch(`/api/marnix/mail-briefer/contactdruk?${params}`, { signal: controller.signal });
        const data = await leesJson<DrukAntwoord>(res);
        if (!res.ok || data.error) throw new Error(data.error ?? "De check is mislukt.");
        setAntwoord(data);
      } catch (err) {
        if (controller.signal.aborted) return;
        setAntwoord(null);
        setFout(err instanceof Error ? err.message : "De check is mislukt.");
      } finally {
        if (!controller.signal.aborted) setLaden(false);
      }
    }, 600);
    return () => {
      clearTimeout(wacht);
      controller.abort();
    };
    // De sleutel vat datum en doelgroepen samen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sleutel, klaar]);

  if (!klaar) {
    return (
      <div className="flex items-start gap-3 rounded-md border border-dashed border-border p-4 text-sm text-muted-foreground">
        <CalendarDays className="mt-0.5 h-4 w-4 shrink-0" />
        Kies een verzenddatum en een doelgroep: dan zie je hoeveel mails een fan die dag al krijgt.
      </div>
    );
  }
  if (laden) {
    return (
      <div className="flex items-start gap-3 rounded-md border border-border p-4 text-sm">
        <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-psv-red-primary" />
        Contactdruk checken… Is deze week nog niet bekeken op Contactdruk, dan duurt het tot een minuut.
      </div>
    );
  }
  if (fout) return <div className="alert alert--warning mb-0">Contactdruk: {fout} Je kunt gewoon verder.</div>;
  if (!antwoord) return null;

  const { check } = antwoord;
  const waarschuwing = check.druk === "veel" || check.druk === "te-veel";
  return (
    <div className={cn("rounded-md border p-4", waarschuwing ? "border-warning" : "border-border")}>
      <div className="flex flex-wrap items-center gap-3">
        <span className={cn("rounded-md px-2.5 py-1 font-heading text-sm uppercase tracking-wide", DRUK_KLASSEN[check.druk])}>
          {DRUK_TEKST[check.druk]}
        </span>
        <p className="text-sm">
          Op <span className="font-bold">{datumTekst(check.dag)}</span> krijgt een fan uit {briefing.doelgroepen.length === 1 ? "deze doelgroep" : "deze doelgroepen"}{" "}
          <span className="font-bold">{mails(check.aantal)}</span>, met deze erbij.
        </p>
      </div>
      {waarschuwing && (
        <p className="mt-2 text-sm text-warning">
          {check.druk === "te-veel" ? `Dat is te veel: vanaf ${FAN_GRENZEN.teVeel} mails op een dag haken fans af.` : "Dat is veel voor één dag."} Kies liever een
          rustigere dag, als dat kan.
        </p>
      )}

      {check.perDoelgroep.some((d) => d.aantal > 0) && (
        <div className="mt-3 space-y-1 text-sm">
          <p className="font-heading text-xs uppercase tracking-wide text-muted-foreground">Al gepland die dag</p>
          <ul className="space-y-1">
            {check.perDoelgroep
              .filter((d) => d.aantal > 0)
              .map((d) => (
                <li key={d.doelgroep}>
                  <span className="font-bold">{d.doelgroep}</span>: {d.mails.join("; ")}
                </li>
              ))}
          </ul>
        </div>
      )}
      {check.wedstrijden.length > 0 && (
        <p className="mt-2 flex items-center gap-2 text-sm">
          <Trophy className="h-4 w-4 text-psv-gold" /> Wedstrijd die dag: {check.wedstrijden.join(", ")}
        </p>
      )}

      {check.rustig.length > 0 ? (
        <div className="mt-3">
          <p className="font-heading text-xs uppercase tracking-wide text-muted-foreground">Rustigere dagen deze week</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {check.rustig.map((d) => (
              <button
                key={d.dag}
                type="button"
                onClick={() => onKiesDag(d.dag)}
                title={d.wedstrijden.length ? `Wedstrijd: ${d.wedstrijden.join(", ")}` : undefined}
                className="flex items-center gap-2 rounded-md border border-border px-3 py-1.5 text-sm transition-colors hover:border-psv-red-primary"
              >
                <span>{korteDag(d.dag)}</span>
                <span className={cn("rounded px-1.5 text-xs", DRUK_KLASSEN[d.druk])}>{mails(d.aantal)}</span>
                {d.wedstrijden.length > 0 && <Trophy className="h-3.5 w-3.5 text-psv-gold" />}
              </button>
            ))}
          </div>
        </div>
      ) : (
        waarschuwing && <p className="mt-3 text-sm text-muted-foreground">Geen rustigere dag meer in deze week.</p>
      )}
      {check.onbekend.length > 0 && (
        <p className="mt-2 text-xs text-muted-foreground">Niet meegeteld (onbekend bij Contactdruk): {check.onbekend.join(", ")}.</p>
      )}
      <p className="mt-3 text-xs text-muted-foreground">
        Een schatting uit de briefings in het productiebord, zoals op Contactdruk. Alleen een waarschuwing: je mag de dag houden.
      </p>
    </div>
  );
}
