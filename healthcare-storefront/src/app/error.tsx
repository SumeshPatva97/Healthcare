"use client";

import { TextLink } from "@/components/text-link";
import { Button } from "@/components/ui/button";

/** Shown when a page could not be loaded, for example while the API is not reachable. */
export default function ErrorPage({ retry }: { retry: () => void }) {
  return (
    <section role="alert" className="space-y-6 py-16">
      <h1 className="text-3xl font-extrabold">This page cannot be shown right now</h1>
      <p className="text-muted">Something went wrong on our side, or the connection was lost. Please try again in a moment.</p>
      <p className="flex flex-wrap items-center gap-6"><Button onClick={retry}>Try again</Button><TextLink href="/">Go to the homepage</TextLink></p>
    </section>
  );
}
