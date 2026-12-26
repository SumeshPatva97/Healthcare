import type { Metadata } from "next";
import { ContentPage } from "@/components/content-blocks";
import { pageAt, pageMetadata } from "@/lib/content";

const load = async (params: PageProps<"/[...path]">["params"]) => pageAt(`/${(await params).path.join("/")}`);

export const generateMetadata = async ({ params }: PageProps<"/[...path]">): Promise<Metadata> => pageMetadata(await load(params));

/** Pages, policies and articles written in the admin panel. Pages with their own code are matched before this one. */
export default async function WrittenPage({ params }: PageProps<"/[...path]">) {
  return <ContentPage page={await load(params)} />;
}
