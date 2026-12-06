"use client";

import Link from "next/link";
import { ArrowRight, CheckCheck } from "lucide-react";
import { NIEUW_HREF, ongezien, type NieuwItem } from "@/lib/nieuw";
import { markeerGezien, useGezien } from "@/lib/nieuw-gezien";
import { NieuwKaart } from "./nieuw-kaart";

/** Zoveel meldingen op het dashboard; de rest staat op `/dashboard/nieuw`. */
export const OP_DASHBOARD = 2;

/**
 * Het blok "Nieuw in Tools" op het dashboard: de nieuwste meldingen voor deze
 * collega, met een link naar het hele overzicht.
 */
export function NieuwInTools({ items }: { items: NieuwItem[] }) {
  const gezien = useGezien();
  if (items.length === 0) return null;

  const getoond = items.slice(0, OP_DASHBOARD);
  const nieuweIds = new Set(gezien ? ongezien(items, gezien).map((i) => i.id) : []);
  const aantalNieuw = nieuweIds.size;

  return (
    <section aria-labelledby="nieuw-in-tools" className="mx-auto mt-14 max-w-3xl">
      <div className="mb-4 flex animate-binnenkomen flex-wrap items-end justify-between gap-3 motion-reduce:animate-none" style={{ animationDelay: "300ms" }}>
        <div>
          <h2 id="nieuw-in-tools" className="font-heading text-2xl uppercase tracking-tight">
            Nieuw in Tools
          </h2>
          <p className="text-sm text-muted-foreground">
            {aantalNieuw > 0
              ? `${aantalNieuw} ${aantalNieuw === 1 ? "melding" : "meldingen"} die je nog niet hebt gezien.`
              : "Wat je sinds kort kunt doen in Tools."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          {aantalNieuw > 0 && (
            <button
              type="button"
              onClick={() => markeerGezien(items.map((i) => i.id))}
              className="inline-flex items-center gap-1.5 font-heading text-sm uppercase tracking-wide text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              <CheckCheck className="h-4 w-4" />
              Alles gelezen
            </button>
          )}
          <Link
            href={NIEUW_HREF}
            className="group inline-flex items-center gap-1.5 font-heading text-sm uppercase tracking-wide text-psv-red-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            Alles bekijken
            <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" />
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {getoond.map((item, i) => (
          <NieuwKaart
            key={item.id}
            className="animate-binnenkomen border-0 bg-psv-white shadow-none motion-reduce:animate-none"
            style={{ animationDelay: `${420 + i * 110}ms` }}
            item={item}
            isNieuw={nieuweIds.has(item.id)}
            onOpen={() => markeerGezien([item.id])}
          />
        ))}
      </div>
    </section>
  );
}
