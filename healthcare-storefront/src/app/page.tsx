import type { Metadata } from "next";
import { Home } from "@/components/immersive/home";
import { siteUrl } from "@/lib/catalogue-seo";
import { findPage, pageMetadata } from "@/lib/content";
import { loadHome } from "@/lib/home-data";

export async function generateMetadata(): Promise<Metadata> {
  const page = await findPage("home");
  return page ? { ...pageMetadata(page), title: { absolute: page.seoTitle ?? "Healtheasy" } } : { alternates: { canonical: siteUrl("/") } };
}

export default async function HomePage() {
  const [page, data] = await Promise.all([findPage("home"), loadHome()]);
  return <Home page={page} data={data} />;
}
