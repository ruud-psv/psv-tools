import type { Metadata } from "next";
import { DemoPlaat } from "@/components/demo-plaat";

export const metadata: Metadata = { title: "Zo is Tools gebouwd · PSV Tools" };

/**
 * Plaatpraat voor demo's: hoe Tools is opgebouwd, van databronnen tot agents.
 * Eén plaat van 1920 × 1080 die meeschaalt met de ruimte naast de zijbalk.
 * Staat niet in het menu en hoort bij geen pagina in het gebruikersbeheer:
 * iedereen die is ingelogd, kan hem openen.
 */
export default function DemoPage() {
  return <DemoPlaat />;
}
