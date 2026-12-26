export const REPORTS = { sales: "Sales", orders: "Orders", stock: "Stock", "near-expiry": "Near expiry", refunds: "Refunds", leads: "Leads" } as const;
export type ReportKey = keyof typeof REPORTS;
export const isReport = (key: string): key is ReportKey => Object.hasOwn(REPORTS, key);

const DAY = 86_400_000;
type Quick = { label: string; from: string; to: string };

/** Periods for one click, from today's date in India. Expiry dates lie ahead, everything else lies behind. */
export function quickPeriods(report: ReportKey, now = new Date()): Quick[] {
  const today = new Date(now.getTime() + 330 * 60_000);
  const [year, month] = [today.getUTCFullYear(), today.getUTCMonth()];
  const text = (date: Date) => date.toISOString().slice(0, 10);
  const fromToday = (days: number) => text(new Date(today.getTime() + days * DAY));
  const first = (ofYear: number, ofMonth: number) => new Date(Date.UTC(ofYear, ofMonth, 1));
  const to = text(today);
  if (report === "near-expiry") return [30, 90, 180].map((days) => ({ label: `Next ${days} days`, from: to, to: fromToday(days) }));
  return [
    { label: "This month", from: text(first(year, month)), to },
    { label: "Last month", from: text(first(year, month - 1)), to: text(new Date(first(year, month).getTime() - DAY)) },
    { label: "Last 30 days", from: fromToday(-29), to },
    { label: "This financial year", from: text(first(month >= 3 ? year : year - 1, 3)), to },
  ];
}
