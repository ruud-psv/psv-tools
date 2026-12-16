"use client";

import { useState } from "react";
import { Check, Copy, ExternalLink, Link2, Loader2, MousePointerClick } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { Punt } from "@/lib/asana/brief";
import { heeftBlokBeelden, utmVan, type Briefing } from "@/lib/mail-briefer/brief";

import { BlokBeelden, CopyVelden, HeaderVeld } from "./velden";
import { VoorbeeldFrame } from "./voorbeeld-frame";
import { leesJson, veldElementId, type VeldId, type Voorbeeld } from "./types";

export function Punten({ punten }: { punten: Punt[] }) {
  const nodig = punten.filter((p) => p.soort === "nodig");
  const letOp = punten.filter((p) => p.soort === "let-op");
  if (!punten.length) return null;
  return (
    <div className="space-y-2">
      {nodig.length > 0 && (
        <div className="alert alert--error mb-0">
          <p className="font-bold">Nog nodig</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5">
            {nodig.map((p, i) => (
              <li key={i}>{p.tekst}</li>
            ))}
          </ul>
        </div>
      )}
      {letOp.length > 0 && (
        <div className="alert alert--warning mb-0">
          <p className="font-bold">Let op</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5">
            {letOp.map((p, i) => (
              <li key={i}>{p.tekst}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** Hoe de mail in de inbox staat: onderwerp en preview-tekst. */
export function Inbox({ onderwerp, previewTekst }: { onderwerp: string; previewTekst: string }) {
  return (
    <div className="rounded-md border border-border bg-muted/40 px-4 py-3 text-sm">
      <p className="font-bold">{onderwerp || "(nog geen onderwerp)"}</p>
      <p className="truncate text-muted-foreground">{previewTekst || "(nog geen preview-tekst)"}</p>
    </div>
  );
}

/**
 * Hoe de links getagd worden. Dat doet de automaat zelf, net als de Mail
 * Builder: utm_source maileon, utm_medium email en utm_campaign de DMID die
 * Asana later maakt. Andere tags in de link (zoals utm_content uit de UTM
 * Builder) blijven staan.
 */
export function UtmLinks({ briefing }: { briefing: Briefing }) {
  const links = (briefing.knoppen.length ? briefing.knoppen.map((k, i) => ({ naam: k.tekst.trim() || `Knop ${i + 1}`, link: k.link })) : [{ naam: "Header", link: briefing.headerLink }])
    .map((l) => ({ ...l, utm: utmVan(l.link) }))
    .filter((l) => l.utm);
  return (
    <div className="space-y-2 rounded-md border border-border p-4">
      <p className="font-heading text-sm uppercase tracking-wide">Links en UTM</p>
      <p className="text-sm text-muted-foreground">
        De automaat zet de UTM-tags er zelf achter: <code>utm_source=maileon</code>, <code>utm_medium=email</code> en <code>utm_campaign</code> met de DMID die
        Asana maakt. Daar hoef je niets voor te doen.
      </p>
      {links.length ? (
        <ul className="space-y-2 text-sm">
          {links.map((l, i) => (
            <li key={i} className="break-all">
              <span className="font-bold">{l.naam}</span>: {l.utm!.link}
              <span className="text-muted-foreground">{l.utm!.link.includes("?") ? "&" : "?"}utm_source=maileon&amp;utm_medium=email&amp;utm_campaign=[DMID]</span>
              {l.utm!.eigen.length > 0 && <span className="block text-xs text-muted-foreground">Blijft staan: {l.utm!.eigen.join(", ")}</span>}
              {l.utm!.overschreven.length > 0 && (
                <span className="block text-xs text-warning">{l.utm!.overschreven.join(", ")} in deze link vervangt de automaat door de vaste waarden.</span>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">Nog geen link: vul de link van een knop in.</p>
      )}
      <p className="text-xs text-muted-foreground">
        Wil je per link meer meten, zoals welke knop werkt? Maak de link met de{" "}
        <a href="/dashboard/utm-builder" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 underline">
          UTM Builder <ExternalLink className="h-3 w-3" />
        </a>{" "}
        en plak hem bij de knop; utm_content en utm_term blijven dan staan.
      </p>
    </div>
  );
}

export function StapPreview({
  briefing,
  zet,
  voorbeeld,
  laden,
}: {
  briefing: Briefing;
  zet: (deel: Partial<Briefing>) => void;
  voorbeeld: Voorbeeld | null;
  laden: boolean;
}) {
  const [deel, setDeel] = useState<{ id: string; url: string } | null>(null);
  const [deelBezig, setDeelBezig] = useState(false);
  const [deelFout, setDeelFout] = useState<string | null>(null);
  const [gekopieerd, setGekopieerd] = useState(false);

  function springNaar(veld: VeldId) {
    const el = document.getElementById(veldElementId(veld));
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    const invoer = el.querySelector<HTMLElement>("textarea, input:not([type=hidden]), button");
    invoer?.focus({ preventScroll: true });
    el.classList.add("ring-2", "ring-psv-red-primary", "rounded-md");
    setTimeout(() => el.classList.remove("ring-2", "ring-psv-red-primary", "rounded-md"), 1500);
  }

  async function maakDeellink() {
    setDeelBezig(true);
    setDeelFout(null);
    try {
      const res = await fetch("/api/marnix/mail-briefer/voorbeeld", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ briefing, deel: true, ...(deel && { deelId: deel.id }) }),
      });
      const data = await leesJson<{ deel?: { id: string; pad: string } }>(res);
      if (!res.ok || !data.deel) throw new Error(data.error ?? "De deellink kon niet worden gemaakt.");
      setDeel({ id: data.deel.id, url: new URL(data.deel.pad, window.location.origin).toString() });
    } catch (err) {
      setDeelFout(err instanceof Error ? err.message : "De deellink kon niet worden gemaakt.");
    } finally {
      setDeelBezig(false);
    }
  }

  async function kopieer() {
    if (!deel) return;
    await navigator.clipboard.writeText(deel.url);
    setGekopieerd(true);
    setTimeout(() => setGekopieerd(false), 2000);
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
      <div className="space-y-6">
        <HeaderVeld header={briefing.header} onHeader={(header) => zet({ header })} />
        {heeftBlokBeelden(briefing.template) && <BlokBeelden briefing={briefing} zet={zet} blokken={voorbeeld?.blokken ?? []} />}
        <CopyVelden briefing={briefing} zet={zet} compact />
        <UtmLinks briefing={briefing} />
      </div>

      <div className="space-y-3 lg:sticky lg:top-4 lg:self-start">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <MousePointerClick className="h-4 w-4" /> Klik in de mail op wat je wilt aanpassen.
          {laden && <Loader2 className="h-4 w-4 animate-spin" />}
        </div>
        <Inbox onderwerp={briefing.onderwerp} previewTekst={briefing.previewTekst} />
        {voorbeeld?.voorbeeld ? (
          <VoorbeeldFrame html={voorbeeld.voorbeeld} briefing={briefing} blokken={voorbeeld.blokken} onKies={springNaar} />
        ) : (
          <div className="flex h-64 items-center justify-center rounded-md border border-dashed border-border text-sm text-muted-foreground">
            {laden ? "Voorbeeld maken…" : "Nog geen voorbeeld: kies een template en vul de tekst in."}
          </div>
        )}
        {voorbeeld && <Punten punten={voorbeeld.punten} />}

        <div className="space-y-2 rounded-md border border-border p-4">
          <p className="font-heading text-sm uppercase tracking-wide">Laten zien aan een collega</p>
          <p className="text-sm text-muted-foreground">
            Een link naar dit voorbeeld, zonder inloggen en zonder testmail. Werk je de mail bij, maak de link dan opnieuw: hij blijft hetzelfde.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" size="sm" onClick={maakDeellink} disabled={deelBezig || !voorbeeld?.voorbeeld}>
              {deelBezig ? <Loader2 className="animate-spin" /> : <Link2 />}
              {deel ? "Link bijwerken" : "Deellink maken"}
            </Button>
            {deel && (
              <>
                <a href={deel.url} target="_blank" rel="noopener noreferrer" className="truncate text-sm underline">
                  {deel.url}
                </a>
                <Button type="button" variant="ghost" size="sm" onClick={kopieer}>
                  {gekopieerd ? <Check /> : <Copy />} {gekopieerd ? "Gekopieerd" : "Kopieer"}
                </Button>
              </>
            )}
          </div>
          {deelFout && <div className="alert alert--error mb-0">{deelFout}</div>}
        </div>
        <p className="text-xs text-muted-foreground">
          Zo maakt de automaat de mail. Het concept in Maileon komt op het template uit Maileon zelf; de opmaak kan daar iets anders zijn.
          De voornaam staat hier als John; in de mail komt de echte voornaam.
        </p>
      </div>
    </div>
  );
}
