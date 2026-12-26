import type { Metadata } from "next";
import { ContentPage } from "@/components/content-blocks";
import { findPage, pageMetadata } from "@/lib/content";

export async function generateMetadata(): Promise<Metadata> {
  const page = await findPage("home");
  return page ? { ...pageMetadata(page), title: { absolute: page.seoTitle ?? "Healtheasy" } } : {};
}

export default async function HomePage() {
  const page = await findPage("home");
  if (page) return <ContentPage page={page} />;
  return (
    <section className="py-12 sm:py-20">
      <h1 className="max-w-3xl text-4xl font-extrabold tracking-tight text-balance sm:text-6xl">
        Everyday health, clearly explained.
      </h1>
      <p className="mt-6 max-w-xl text-lg text-muted">
        Nutrition, supplements and Ayurvedic products with their ingredients and details in plain view. The store is being prepared.
      </p>
    </section>
  );
}
