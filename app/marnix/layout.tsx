import type { Metadata } from "next";

import { TestpaginaLayout } from "@/components/testpagina-layout";

/**
 * Testpagina's buiten het menu: `/marnix/<tool>`. Geen sidebar, geen
 * menu-item. Alleen admins komen hier (zie `TEST_HREFS` in `lib/access.ts`);
 * de middleware stuurt anderen terug naar het dashboard.
 */

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default function TestLayout({ children }: { children: React.ReactNode }) {
  return <TestpaginaLayout>{children}</TestpaginaLayout>;
}
