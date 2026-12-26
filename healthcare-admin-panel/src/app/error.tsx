"use client";

import { Button } from "@/components/ui/button";
import { PageTitle } from "@/components/ui/page-parts";

/** For example when the API does not answer. */
export default function ErrorPage({ retry }: { retry: () => void }) {
  return (
    <main id="main" className="space-y-4 p-6">
      <PageTitle>This page could not be loaded</PageTitle>
      <p>The server did not answer as expected. Please try again in a moment.</p>
      <Button onClick={retry}>Try again</Button>
    </main>
  );
}
