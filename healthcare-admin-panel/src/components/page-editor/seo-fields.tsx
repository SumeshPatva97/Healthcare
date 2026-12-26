"use client";

import { useState } from "react";
import { FormField, FormTextArea, useFormResult } from "../ui/action-form";
import { Field } from "../ui/field";
import { TextAreaField } from "../ui/more-fields";
import { Tick } from "../ui/tick";
import { useEditor } from "./editor";
import { FormImage } from "./image-field";

/** About what Google shows before it cuts the text off. */
const TITLE_FITS = 60;
const DESCRIPTION_FITS = 160;
const count = (text: string, fits: number) => `${text.length} characters. Google shows about ${fits}${text.length > fits ? ", so the end may be cut off" : ""}.`;
const cut = (text: string, fits: number) => (text.length > fits ? `${text.slice(0, fits).trimEnd()}…` : text);

type Seo = { seoTitle: string | null; seoDescription: string | null; seoImageId: string | null; canonical: string | null; noindex: boolean; schemaMarkup: string | null };

export function SeoFields({ seo, path, article }: { seo: Seo; path: string; article: boolean }) {
  const { typed } = useEditor();
  const { fields } = useFormResult();
  const [title, setTitle] = useState(seo.seoTitle ?? "");
  const [description, setDescription] = useState(seo.seoDescription ?? "");
  const written = (name: string) => String(typed?.form.get(name) ?? "").trim();
  const shownTitle = title.trim() || written("title") || "No title yet";
  const shownDescription = description.trim() || written("excerpt");
  return (
    <>
      <section aria-label="Preview of the search result" className="space-y-1 rounded-xl border border-line bg-raised p-4">
        <p className="text-sm font-semibold text-muted">How it may look in Google</p>
        <p className="text-sm">Healtheasy{path === "/" ? "" : path.replaceAll("/", " › ")}</p>
        <p className="text-lg font-semibold text-accent-text">{cut(`${shownTitle}${path === "/" ? "" : " | Healtheasy"}`, TITLE_FITS)}</p>
        <p className="text-sm text-muted">{shownDescription ? cut(shownDescription, DESCRIPTION_FITS) : "No description. Google then picks some words from the page."}</p>
        {written("noindex") === "yes" && <p className="text-sm font-semibold text-warning">Hidden from search engines, so it will not appear.</p>}
      </section>
      <Field label="Title for search engines" name="seoTitle" required={false} maxLength={70} value={title} onChange={(event) => setTitle(event.target.value)} error={fields?.seoTitle} hint={title ? count(title, TITLE_FITS) : "Empty: the title of the page is used."} />
      <TextAreaField label="Description for search engines" name="seoDescription" required={false} rows={3} maxLength={170} value={description} onChange={(event) => setDescription(event.target.value)} error={fields?.seoDescription} hint={description ? count(description, DESCRIPTION_FITS) : "Empty: the short summary is used."} />
      <FormImage name="seoImageId" label="Image for shared links" defaultValue={seo.seoImageId} hint="Shown on WhatsApp, Facebook and others. Empty: the cover image is used. Best size: 1200 by 630." />
      <FormField label="Address of the original (canonical)" name="canonical" maxLength={300} defaultValue={seo.canonical ?? ""} hint="Only if this text was first published somewhere else, such as https://example.com/post. Search engines then show that page instead of this one." />
      <Tick name="noindex" label="Hide from search engines" hint="The page stays open to visitors, but leaves Google and the sitemap." defaultChecked={seo.noindex} />
      <FormTextArea
        label="Structured data (schema markup, JSON-LD)" name="schemaMarkup" rows={8} maxLength={20000} defaultValue={seo.schemaMarkup ?? ""} spellCheck={false}
        hint={`${article ? "The website already describes the article, its author and its questions by itself." : "The website already describes the questions of this page by itself."} Paste more only if your SEO expert gives you some. An entry of the same kind replaces the automatic one.`}
      />
    </>
  );
}
