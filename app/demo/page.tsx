import type { Metadata } from "next";
import { DemoPlaat } from "@/components/demo-plaat";

export const metadata: Metadata = { title: "Zo is Tools gebouwd · PSV Tools" };

/**
 * Plaatpraat voor demo's: hoe Tools is opgebouwd, van databronnen tot agents.
 * Eén scherm van 1920 × 1080 dat meeschaalt met het venster, om schermvullend
 * te presenteren (F11). Hoort bij geen pagina in het gebruikersbeheer: iedereen
 * die is ingelogd, kan hem openen.
 */
export default function DemoPage() {
  return <DemoPlaat />;
}
