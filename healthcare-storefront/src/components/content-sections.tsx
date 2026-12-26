import { Check, CircleCheck, Info, OctagonAlert, TriangleAlert, X } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import type { components } from "@/lib/api/schema";
import { siteUrl } from "@/lib/catalogue-seo";
import type { PageContent } from "@/lib/content";
import type { OutlineEntry } from "@/lib/content-outline";
import { FormattedText } from "./formatted-text";
import { Picture } from "./picture";

type Block = components["schemas"]["ContentBlock"];
export type SectionOf<T extends Block["type"]> = Extract<Block, { type: T }>;

/** Lines of a comfortable length. A section with centred text also centres them. */
export const READING = "max-w-2xl in-data-[align=center]:mx-auto";
const LEFT = "text-left";
const linkButton = "inline-flex min-h-11 items-center rounded-xl bg-accent px-5 font-semibold text-on-accent hover:bg-accent-hover";
const quietButton = "inline-flex min-h-11 items-center rounded-xl border border-control bg-surface px-5 font-semibold hover:bg-raised";

export type HeadingLevel = "h2" | "h3";
/** Cards come one level below the title of their section, if it has one. */
export const below = (title: string | null): HeadingLevel => (title ? "h3" : "h2");

export const Title = ({ children }: { children: ReactNode }) => children && <h2 className="text-2xl font-extrabold tracking-tight text-balance">{children}</h2>;
export const ButtonLink = ({ linkLabel, href, quiet }: { linkLabel: string | null; href: string | null; quiet?: boolean }) =>
  linkLabel && href && <Link href={href} className={quiet ? quietButton : linkButton}>{linkLabel}</Link>;
/** An empty line starts a new paragraph. */
export const Paragraphs = ({ text, className = "" }: { text: string; className?: string }) =>
  text.split(/\n{2,}/).map((part, index) => <p key={index} className={`whitespace-pre-line ${className}`}><FormattedText text={part} /></p>);

const BACKGROUND = { NONE: "", GRAY: "rounded-2xl bg-raised p-5 sm:p-8", TINT: "rounded-2xl bg-accent/10 p-5 sm:p-8", OUTLINE: "rounded-2xl border border-line p-5 sm:p-8" };
const SPACE = { NORMAL: "mt-8", COMPACT: "mt-4", LARGE: "mt-16" };

/** The space, background and direction of a section. A section with nothing to show leaves no gap. */
export function Section({ look, id, first, children }: { look?: Block["look"]; id?: string; first: boolean; children: ReactNode }) {
  const { background, align, space } = look ?? { background: "NONE", align: "LEFT", space: "NORMAL" };
  return <div id={id} data-align={align === "CENTER" ? "center" : undefined} className={`empty:hidden ${first ? "" : SPACE[space]} ${BACKGROUND[background]} ${align === "CENTER" ? "text-center" : ""}`}>{children}</div>;
}

export function HeadingSection({ text, accent, level }: SectionOf<"heading">) {
  const Heading = level === 2 ? "h2" : "h3";
  return <Heading className={`font-bold text-balance ${READING} ${level === 2 ? "text-2xl" : "text-xl"}`}>{text}{accent && <> <span className="text-accent-text">{accent}</span></>}</Heading>;
}

const WIDTH = { SMALL: "max-w-sm in-data-[align=center]:mx-auto", MEDIUM: READING, FULL: "[&_img]:w-full" };
export const ImageSection = ({ image, caption, size = "MEDIUM" }: SectionOf<"image">) =>
  image && <figure className={WIDTH[size]}><Picture image={image} />{caption && <figcaption className="mt-2 text-sm text-muted">{caption}</figcaption>}</figure>;

const TONE = {
  NEUTRAL: { box: "border-line", icon: null, label: "" },
  INFO: { box: "border-focus", icon: <Info aria-hidden className="mt-0.5 size-5 shrink-0 text-focus" />, label: "Information" },
  SUCCESS: { box: "border-success", icon: <CircleCheck aria-hidden className="mt-0.5 size-5 shrink-0 text-success" />, label: "Good to know" },
  WARNING: { box: "border-warning", icon: <TriangleAlert aria-hidden className="mt-0.5 size-5 shrink-0 text-warning" />, label: "Please note" },
  DANGER: { box: "border-danger", icon: <OctagonAlert aria-hidden className="mt-0.5 size-5 shrink-0 text-danger" />, label: "Warning" },
};
export function CalloutSection({ title, text, tone = "NEUTRAL", ...button }: SectionOf<"callout">) {
  const { box, icon, label } = TONE[tone];
  return (
    <aside className={`flex gap-3 rounded-2xl border bg-raised p-5 ${LEFT} ${box} ${READING}`}>
      {icon}
      <div className="min-w-0 space-y-3">
        {label && <span className="sr-only">{label}</span>}
        {title && <p className="font-bold">{title}</p>}
        <p className="whitespace-pre-line"><FormattedText text={text} /></p>
        <ButtonLink {...button} />
      </div>
    </aside>
  );
}

export function SplitSection({ title, text, image, side, ...button }: SectionOf<"split">) {
  return (
    <section className="grid items-center gap-6 md:grid-cols-2 md:gap-10">
      <div className="space-y-4"><Title>{title}</Title><Paragraphs text={text} /><ButtonLink {...button} /></div>
      {image && <div className={side === "LEFT" ? "md:order-first" : ""}><Picture image={image} className="mx-auto" /></div>}
    </section>
  );
}

export function PointsSection({ title, marker, columns, items }: SectionOf<"points">) {
  const List = marker === "NUMBER" ? "ol" : "ul";
  return (
    <section className="space-y-5">
      <Title>{title}</Title>
      <List className={`grid gap-5 ${LEFT} ${columns === 2 ? "sm:grid-cols-2" : READING}`}>
        {items.map((item, index) => (
          <li key={index} className="flex gap-3">
            <span aria-hidden className={`flex size-7 shrink-0 items-center justify-center rounded-full text-sm font-bold ${marker === "NUMBER" ? "bg-accent text-on-accent" : "text-accent-text"}`}>
              {marker === "NUMBER" ? index + 1 : marker === "CHECK" ? <Check className="size-5" /> : <span className="size-2 rounded-full bg-current" />}
            </span>
            <div className="min-w-0"><p className="font-semibold">{item.title}</p>{item.text && <p className="mt-1 whitespace-pre-line text-muted"><FormattedText text={item.text} /></p>}</div>
          </li>
        ))}
      </List>
    </section>
  );
}

const COLUMNS: Record<number, string> = { 1: "", 2: "sm:grid-cols-2", 3: "sm:grid-cols-2 lg:grid-cols-3" };
export function CardsSection({ title, columns, items }: SectionOf<"cards">) {
  const Heading = below(title);
  return (
    <section className="space-y-5">
      <Title>{title}</Title>
      <ul className={`grid gap-5 ${COLUMNS[columns]}`}>
        {items.map((card, index) => (
          <li key={index} className="space-y-3 rounded-2xl border border-line bg-surface p-5">
            {card.image && <Picture image={card.image} className="mx-auto" />}
            {card.tag && <p className="text-sm font-semibold text-accent-text">{card.tag}</p>}
            <Heading className="text-lg font-bold">{card.title}</Heading>
            {card.text && <Paragraphs text={card.text} className="text-muted" />}
            <ButtonLink {...card} quiet />
          </li>
        ))}
      </ul>
    </section>
  );
}

export function TableSection({ title, columns, rows, highlight, note }: SectionOf<"table">) {
  const mark = (index: number) => (index === highlight ? "bg-accent/10 font-semibold" : "");
  return (
    <section className="space-y-4">
      <Title>{title}</Title>
      {/* A wide table scrolls by itself, also with the arrow keys, instead of widening the page. */}
      <div role="region" aria-label={title ?? "Table"} tabIndex={0} className="overflow-x-auto rounded-2xl border border-line bg-surface">
        <table className={`w-full border-collapse ${LEFT}`}>
          <thead>
            <tr className="border-b border-control">{columns.map((name, index) => (name ? <th key={index} scope="col" className={`min-w-32 p-3 align-bottom sm:p-4 ${mark(index)}`}>{name}</th> : <td key={index} className="min-w-32" />))}</tr>
          </thead>
          <tbody>
            {rows.map((row, place) => (
              <tr key={place} className="border-b border-line last:border-0">
                {row.map((cell, index) => (index === 0 ? <th key={index} scope="row" className={`p-3 align-top font-semibold sm:p-4 ${mark(index)}`}>{cell}</th> : <td key={index} className={`p-3 align-top sm:p-4 ${mark(index)}`}>{cell}</td>))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {note && <p className="text-sm text-muted">{note}</p>}
    </section>
  );
}

export function ProsConsSection({ title, pros, cons }: SectionOf<"prosCons">) {
  const Heading = below(title);
  const list = (name: string, items: string[], icon: ReactNode) => (
    <div className="space-y-3 rounded-2xl border border-line bg-surface p-5">
      <Heading className="text-lg font-bold">{name}</Heading>
      <ul className="space-y-3">{items.map((item, index) => <li key={index} className="flex gap-3">{icon}<span className="min-w-0"><FormattedText text={item} /></span></li>)}</ul>
    </div>
  );
  return (
    <section className="space-y-5">
      <Title>{title}</Title>
      <div className={`grid gap-5 sm:grid-cols-2 ${LEFT}`}>
        {list("Pros", pros, <Check aria-hidden className="mt-0.5 size-5 shrink-0 text-success" />)}
        {list("Cons", cons, <X aria-hidden className="mt-0.5 size-5 shrink-0 text-danger" />)}
      </div>
    </section>
  );
}

export function QuestionList({ title, items }: { title: string | null; items: { question: string; answer: ReactNode }[] }) {
  return (
    <section className={`space-y-4 ${READING}`}>
      <Title>{title}</Title>
      {items.map(({ question, answer }, index) => (
        <details key={index} className={`rounded-xl border border-line bg-surface p-4 ${LEFT}`}>
          <summary className="cursor-pointer font-semibold">{question}</summary>
          <div className="mt-3 space-y-3">{answer}</div>
        </details>
      ))}
    </section>
  );
}

export const ActionSection = ({ title, text, linkLabel, href, secondLabel, secondHref }: SectionOf<"action">) => (
  <section className="space-y-4 rounded-2xl border border-line bg-surface p-6 sm:p-10">
    <Title>{title}</Title>
    {text && <p className={`text-lg text-muted ${READING}`}>{text}</p>}
    <div className="flex flex-wrap gap-3 in-data-[align=center]:justify-center"><ButtonLink linkLabel={linkLabel} href={href} /><ButtonLink linkLabel={secondLabel} href={secondHref} quiet /></div>
  </section>
);

export const AuthorSection = ({ name, role, text, image }: SectionOf<"author">) => (
  <aside aria-label="About the author" className={`flex flex-wrap items-start gap-4 rounded-2xl border border-line bg-surface p-5 ${LEFT} ${READING}`}>
    {image && <Picture image={image} className="size-20! rounded-full! object-cover" />}
    <div className="min-w-0 flex-1 basis-48 space-y-1"><p className="text-sm text-muted">Written by</p><p className="text-lg font-bold">{name}</p>{role && <p className="text-muted">{role}</p>}{text && <p className="pt-2 whitespace-pre-line"><FormattedText text={text} /></p>}</div>
  </aside>
);

export function ContentsSection({ title, entries }: { title: string | null; entries: OutlineEntry[] }) {
  if (!entries.length) return null;
  return (
    <nav aria-label={title ?? "On this page"} className={`rounded-2xl border border-line bg-surface p-5 ${LEFT} ${READING}`}>
      <p className="font-bold">{title ?? "On this page"}</p>
      <ol className="mt-2">
        {entries.map(({ id, text, level }) => <li key={id} className={level === 3 ? "pl-5" : ""}><a href={`#${id}`} className="inline-block py-1.5 text-accent-text underline">{text}</a></li>)}
      </ol>
    </nav>
  );
}

/** Plain links, so no other company sees a visitor before the visitor chooses to share. */
export function ShareSection({ title, page }: { title: string | null; page: Pick<PageContent, "path" | "title"> }) {
  const [address, words] = [encodeURIComponent(siteUrl(page.path)), encodeURIComponent(page.title)];
  const places = [
    ["WhatsApp", `https://wa.me/?text=${words}%20${address}`],
    ["Facebook", `https://www.facebook.com/sharer/sharer.php?u=${address}`],
    ["X", `https://twitter.com/intent/tweet?text=${words}&url=${address}`],
    ["LinkedIn", `https://www.linkedin.com/sharing/share-offsite/?url=${address}`],
    ["Email", `mailto:?subject=${words}&body=${address}`],
  ] as const;
  return (
    <section aria-label="Share this page" className="space-y-3">
      <p className="font-bold">{title ?? "Share this page"}</p>
      <ul className="flex flex-wrap gap-2 in-data-[align=center]:justify-center">
        {places.map(([name, href]) => <li key={name}><a href={href} {...(name !== "Email" && { target: "_blank", rel: "noopener noreferrer" })} className={quietButton}>{name}{name !== "Email" && <span className="sr-only"> (opens in a new tab)</span>}</a></li>)}
      </ul>
    </section>
  );
}
