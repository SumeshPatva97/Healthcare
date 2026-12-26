import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Reveal } from "@/components/ui/page-parts";
import type { paths } from "@/lib/api/schema";
import { timeText } from "@/lib/labels";
import type { Session } from "@/lib/session";

const box = "min-h-11 rounded-xl border border-control bg-surface px-3";
export type Period = { from?: string; to?: string };

export function PeriodBoxes({ from, to, required }: Period & { required?: boolean }) {
  return [["from", "From", from], ["to", "To", to]].map(([name, label, value]) => (
    <label key={name} className="block">
      <span className="mb-1.5 block font-semibold">{label}</span>
      <input type="date" name={name} defaultValue={value} required={required} className={box} />
    </label>
  ));
}

/** A plain GET form, so the browser saves the answer as a file, also without JavaScript. Without a period it has no dates. */
export function ExportForm({ action, period, children }: { action: string; period?: Period; children?: ReactNode }) {
  return (
    <form action={action} className="flex flex-wrap items-end gap-3">
      {children}
      {period && <PeriodBoxes {...period} required />}
      <label className="block">
        <span className="mb-1.5 block font-semibold">Format</span>
        <select name="format" defaultValue="xlsx" className={box}>
          <option value="xlsx">Excel</option>
          <option value="csv">CSV</option>
        </select>
      </label>
      <Button type="submit" variant="secondary">Download</Button>
    </form>
  );
}

type ListOf<Path> = Path extends `/v1/admin/exports/${infer List}` ? List : never;
type ListName = ListOf<keyof paths>;

/** From the first of this month until today, in India. */
export function thisMonth(): Required<Period> {
  const today = timeText(new Date().toISOString()).slice(0, 10);
  return { from: `${today.slice(0, 8)}01`, to: today };
}

/** The download below the filters of a list, for those who may export it. */
export function ListExport({ list, session }: { list: ListName; session: Session }) {
  if (!session.permissions.includes(`${list}:export`)) return null;
  const now = list === "products" || list === "stock";
  return (
    <Reveal title="Download as a file">
      <p className="text-muted">
        {list === "products" && "Every product that is not archived, as it is now, in the columns of the product import."}
        {list === "stock" && "Every batch, as it is now."}
        {!now && "What was added in this period, up to one year. The filters above do not change the file."}
        {list === "orders" && " Orders that were not paid in time are left out."}
      </p>
      <ExportForm action={`/exports/${list}`} period={now ? undefined : thisMonth()} />
    </Reveal>
  );
}
