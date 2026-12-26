import "@fontsource-variable/manrope";
import "@fontsource/instrument-serif/latin-400.css";
import type { Metadata } from "next";
import { headers } from "next/headers";
import type { ReactNode } from "react";
import { motionScript } from "@/lib/quality";
import { themeScript } from "@/lib/theme";
import "@/styles/globals.css";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { SitePopup } from "@/components/site-popup";
import { loadLayout } from "@/lib/content";

export const metadata: Metadata = {
  title: { default: "Healtheasy", template: "%s | Healtheasy" },
  description: "Healthcare, nutrition and Ayurvedic products.",
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const [incoming, { header, footer, popup }] = await Promise.all([headers(), loadLayout()]);
  const nonce = incoming.get("x-nonce") ?? undefined;
  return (
    <html lang="en-IN" suppressHydrationWarning>
      <head>
        {/* Browsers hide the nonce after reading it, which React would otherwise report as a difference. */}
        <script nonce={nonce} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: `${themeScript};${motionScript}` }} />
      </head>
      <body className="min-h-dvh antialiased">
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-xl focus:bg-surface focus:px-4 focus:py-3">
          Skip to content
        </a>
        <SiteHeader menu={header} />
        <main id="main" className="mx-auto w-full max-w-[76rem] px-4 py-10 sm:px-10 print:max-w-none print:p-0">
          {children}
        </main>
        <SiteFooter menu={footer} />
        {popup && <SitePopup popup={popup} />}
        {/* For the message of a form that is no longer on the page. */}
        <p id="page-status" role="status" className="sr-only" />
      </body>
    </html>
  );
}
