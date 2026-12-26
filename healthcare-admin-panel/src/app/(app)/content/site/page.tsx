import type { Metadata } from "next";
import { ActionForm, FormField, FormTextArea } from "@/components/ui/action-form";
import { Badge } from "@/components/ui/badge";
import { ImagePicker } from "@/components/ui/image-picker";
import { NoAccess, PageTitle, Panel, Reveal } from "@/components/ui/page-parts";
import { RowsField } from "@/components/ui/rows-field";
import { Tick } from "@/components/ui/tick";
import { api, load } from "@/lib/api/server";
import { timeText } from "@/lib/labels";
import { menuRows } from "@/lib/menu-text";
import { requireSession } from "@/lib/session";
import { removeItem, saveBanner, saveFaq, saveMenu, savePopup, saveRedirect } from "../actions";
import { ContentTabs } from "../tabs";

export const metadata: Metadata = { title: "Menus, banners and questions" };
const summary = "cursor-pointer rounded-xl font-semibold";
const item = "rounded-xl border border-line p-4";
type Shown = { linkLabel: string | null; href: string | null; startsAt: string | null; endsAt: string | null; published: boolean };

export default async function SitePage() {
  const session = await requireSession();
  const can = (permission: string) => session.permissions.includes(permission);
  const [menus, banners, popups, faqs, redirects, library] = await Promise.all([
    load(api.GET("/v1/admin/menus")), load(api.GET("/v1/admin/banners")), load(api.GET("/v1/admin/popups")), load(api.GET("/v1/admin/faqs")), load(api.GET("/v1/admin/redirects")),
    load(api.GET("/v1/admin/media", { params: { query: { pageSize: 60 } } })),
  ]);
  if (!menus || !banners || !popups || !faqs || !redirects || !library) return <NoAccess />;
  const publisher = can("cms:approve");
  const mayChange = (row: { published: boolean }) => can("cms:update") && (publisher || !row.published);
  const hidden = (row?: { id: string }) => row && <input type="hidden" name="id" value={row.id} />;
  const show = (row?: { published: boolean }) => publisher && <Tick name="published" label="Show to visitors" defaultChecked={row?.published} />;
  const state = (row: { published: boolean }) => (row.published ? <Badge tone="success">Shown</Badge> : <Badge>Hidden</Badge>);
  const remove = (kind: "banner" | "popup" | "faq" | "redirect", row: { id: string }) =>
    can("cms:delete") && (
      <div className="mt-3">
        <Reveal title={`Delete this ${kind === "faq" ? "question" : kind}`}>
          <ActionForm action={removeItem} submitLabel="Delete" variant="danger">{hidden(row)}<input type="hidden" name="kind" value={kind} /></ActionForm>
        </Reveal>
      </div>
    );
  const shownFields = (row?: Shown) => (
    <div className="grid gap-4 sm:grid-cols-2">
      <FormField label="Button text" name="linkLabel" maxLength={60} defaultValue={row?.linkLabel ?? ""} />
      <FormField label="Button link" name="href" maxLength={300} defaultValue={row?.href ?? ""} hint="Such as /products" />
      <FormField label="From" name="startsAt" type="datetime-local" defaultValue={timeText(row?.startsAt)} />
      <FormField label="Until" name="endsAt" type="datetime-local" defaultValue={timeText(row?.endsAt)} />
    </div>
  );

  const bannerForm = (row?: (typeof banners.data)[number]) => (
    <ActionForm action={saveBanner} submitLabel={row ? "Save banner" : "Add banner"} variant="secondary" keepValues={Boolean(row)} className="space-y-4 pt-4">
      {hidden(row)}
      <FormField label="Title" name="title" required maxLength={120} defaultValue={row?.title} />
      <FormField label="Text" name="text" maxLength={300} defaultValue={row?.text ?? ""} />
      {shownFields(row)}
      <FormField label="Place in the list" name="position" type="number" min={0} defaultValue={row?.position ?? banners.data.length} />
      <ImagePicker key={row?.imageId ?? banners.data.length} name="imageId" legend="Image (optional)" images={library.data} selected={row?.imageId ? [row.imageId] : []} />
      {show(row)}
    </ActionForm>
  );
  const popupForm = (row?: (typeof popups.data)[number]) => (
    <ActionForm action={savePopup} submitLabel={row ? "Save popup" : "Add popup"} variant="secondary" keepValues={Boolean(row)} className="space-y-4 pt-4">
      {hidden(row)}
      <FormField label="Title" name="title" required maxLength={120} defaultValue={row?.title} />
      <FormTextArea label="Text" name="text" required maxLength={500} defaultValue={row?.text} />
      {shownFields(row)}
      {show(row)}
    </ActionForm>
  );
  const faqForm = (row?: (typeof faqs.data)[number]) => (
    <ActionForm action={saveFaq} submitLabel={row ? "Save question" : "Add question"} variant="secondary" keepValues={Boolean(row)} className="space-y-4 pt-4">
      {hidden(row)}
      <FormField label="Topic" name="topic" required maxLength={80} defaultValue={row?.topic} hint="Such as Delivery or Returns" />
      <FormField label="Question" name="question" required maxLength={300} defaultValue={row?.question} />
      <FormTextArea label="Answer" name="answer" required maxLength={5000} defaultValue={row?.answer} />
      <FormField label="Place in the topic" name="position" type="number" min={0} defaultValue={row?.position ?? 0} />
      {show(row)}
    </ActionForm>
  );

  return (
    <div className="max-w-4xl space-y-6">
      <PageTitle>Menus, banners and questions</PageTitle>
      <ContentTabs current="/content/site" />
      {publisher ? menus.data.map((menu) => (
        <Panel key={menu.place} title={menu.place === "HEADER" ? "Menu at the top" : "Menu at the bottom"}>
          <ActionForm action={saveMenu} submitLabel="Save menu" variant="secondary">
            <input type="hidden" name="place" value={menu.place} />
            <RowsField
              key={JSON.stringify(menu.items)} name="items" legend="Links" addLabel="Add a link" hint="To place a link inside the main link above it, write yes in the last box." rows={menuRows(menu.items)}
              columns={[{ key: "label", label: "Text" }, { key: "href", label: "Link", wide: true }, { key: "inside", label: "Inside the one above?" }]}
            />
          </ActionForm>
        </Panel>
      )) : <p className="text-muted">Menus, redirects and anything visitors already see can be changed by someone who can publish.</p>}
      <Panel title="Banners">
        <ul className="space-y-3">
          {banners.data.map((row) => <li key={row.id} className={item}><p className="flex flex-wrap items-center gap-3"><strong>{row.title}</strong>{state(row)}</p>{mayChange(row) && <details className="mt-2"><summary className={summary}>Change</summary>{bannerForm(row)}</details>}{remove("banner", row)}</li>)}
        </ul>
        {can("cms:create") && <details><summary className={summary}>Add a banner</summary>{bannerForm()}</details>}
      </Panel>
      <Panel title="Popups">
        <p className="text-muted">Visitors see one popup at a time, the newest one that is shown.</p>
        <ul className="space-y-3">
          {popups.data.map((row) => <li key={row.id} className={item}><p className="flex flex-wrap items-center gap-3"><strong>{row.title}</strong>{state(row)}</p>{mayChange(row) && <details className="mt-2"><summary className={summary}>Change</summary>{popupForm(row)}</details>}{remove("popup", row)}</li>)}
        </ul>
        {can("cms:create") && <details><summary className={summary}>Add a popup</summary>{popupForm()}</details>}
      </Panel>
      <Panel title="Questions and answers">
        <ul className="space-y-3">
          {faqs.data.map((row) => <li key={row.id} className={item}><p className="flex flex-wrap items-center gap-3"><span className="text-muted">{row.topic}</span><strong>{row.question}</strong>{state(row)}</p>{mayChange(row) && <details className="mt-2"><summary className={summary}>Change</summary>{faqForm(row)}</details>}{remove("faq", row)}</li>)}
        </ul>
        {can("cms:create") && <details><summary className={summary}>Add a question</summary>{faqForm()}</details>}
      </Panel>
      <Panel title="Redirects">
        <p className="text-muted">Send visitors from an old address to a new one. Changing a page&apos;s address adds one by itself.</p>
        <ul className="space-y-3">{redirects.data.map((row) => <li key={row.id} className={item}><p className="font-mono break-all">{row.fromPath} → {row.toPath}</p>{remove("redirect", row)}</li>)}</ul>
        {publisher && (
          <ActionForm action={saveRedirect} submitLabel="Add redirect" variant="secondary">
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="Old address" name="fromPath" required maxLength={300} hint="Such as /old-page" />
              <FormField label="New address" name="toPath" required maxLength={300} />
            </div>
          </ActionForm>
        )}
      </Panel>
    </div>
  );
}
