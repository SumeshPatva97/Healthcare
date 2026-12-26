import type { Metadata } from "next";
import { Art } from "@/components/art";
import { SearchBox } from "@/components/catalogue/search-box";
import { TextLink } from "@/components/text-link";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <section className="space-y-6 py-10">
      <Art name="stones" className="w-48" />
      <h1 className="headline text-4xl sm:text-6xl">This page does not exist</h1>
      <p className="text-muted">The address may be wrong, or the page may have moved. Try a search instead.</p>
      <SearchBox label="Search instead" className="max-w-md" />
      <p className="flex flex-wrap gap-6"><TextLink href="/products">See all products</TextLink><TextLink href="/">Go to the homepage</TextLink></p>
    </section>
  );
}
