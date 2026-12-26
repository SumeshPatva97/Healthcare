import { DataTable } from "@/components/ui/data-table";
import type { components } from "@/lib/api/schema";
import { formatPaise, formatRate } from "@/lib/labels";

export type Unit = components["schemas"]["Report"]["figures"][number]["unit"];
export const formatValue = (value: number, unit: Unit) => (unit === "money" ? formatPaise(value) : unit === "percent" ? formatRate(value) : value.toLocaleString("en-IN"));

const compact = new Intl.NumberFormat("en-IN", { notation: "compact", maximumFractionDigits: 1 });
const dayFormat = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
const monthFormat = new Intl.DateTimeFormat("en-IN", { month: "short", year: "numeric", timeZone: "UTC" });
/** "2026-12-31" becomes "31 Dec", and "2026-12" becomes "Dec 2026". */
const formatPoint = (label: string) => (label.length === 7 ? monthFormat : dayFormat).format(new Date(label));

/** Round numbers from below the lowest value to above the highest, always with 0. */
export function axisTicks(values: number[], unit: Unit): number[] {
  const [low, high] = [Math.min(0, ...values), Math.max(0, ...values)];
  const rough = (high - low) / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  // Never less than one unit, one rupee or one percent.
  const step = Math.max([1, 2, 5, 10].map((factor) => factor * power).find((size) => size >= rough) ?? rough, unit === "number" ? 1 : 100);
  const [first, last] = [Math.floor(low / step), Math.ceil(high / step)];
  return Array.from({ length: last - first + 1 }, (_, index) => (first + index) * step);
}

type BarChartProps = { title: string; unit: Unit; points: { label: string; value: number }[] };

/** One bar for each day or month, drawn on the server. Places are percentages, so the text keeps its size on a narrow screen. */
export function BarChart({ title, unit, points }: BarChartProps) {
  if (points.every(({ value }) => value === 0)) {
    return (
      <figure className="space-y-4 rounded-2xl border border-line bg-surface p-5 sm:p-6">
        <figcaption className="text-xl font-bold">{title}</figcaption>
        <p className="text-muted">Nothing to show for this period.</p>
      </figure>
    );
  }
  const ticks = axisTicks(points.map(({ value }) => value), unit);
  const [bottom, top] = [ticks[0]!, ticks.at(-1)!];
  const percent = (part: number) => `${Number((part * 100).toFixed(3))}%`;
  const y = (value: number) => (top - value) / (top - bottom);
  const size = unit === "number" ? 1 : 100;
  const long = Math.max(top, -bottom) / size >= 10_000;
  const tickText = (value: number) => {
    if (!long) return formatValue(value, unit);
    const text = compact.format(Math.abs(value) / size);
    return `${value < 0 ? "-" : ""}${unit === "money" ? "₹" : ""}${text}${unit === "percent" ? "%" : ""}`;
  };
  const by = (better: (a: number, b: number) => boolean) => points.reduce((best, point) => (better(point.value, best.value) ? point : best));
  const [highest, lowest] = [by((a, b) => a > b), by((a, b) => a < b)];
  const inWords = ({ label, value }: BarChartProps["points"][number]) => `${formatPoint(label)}: ${formatValue(value, unit)}`;
  const last = points.length - 1;
  const named = new Set([0, Math.floor(last / 2), last]);
  // Under many thin bars, the outer labels stay inside the chart. Otherwise every label is centred under its bar.
  const edge = (index: number) => (last < 12 ? "middle" : index === 0 ? "start" : index === last ? "end" : "middle");

  return (
    <figure className="space-y-4 rounded-2xl border border-line bg-surface p-5 sm:p-6">
      <figcaption className="text-xl font-bold">{title}</figcaption>
      <div className="flex gap-2 pt-2 pb-7">
        <svg aria-hidden="true" className="h-56 w-14 shrink-0 overflow-visible">
          {ticks.map((tick) => <text key={tick} x="100%" y={percent(y(tick))} textAnchor="end" dominantBaseline="middle" className="fill-muted text-xs tabular-nums">{tickText(tick)}</text>)}
        </svg>
        <svg role="img" aria-label={`${title}. Highest, ${inWords(highest)}.${lowest.value < 0 ? ` Lowest, ${inWords(lowest)}.` : ""}`} className="h-56 min-w-0 flex-1 overflow-visible">
          {ticks.map((tick) => <line key={tick} x1="0" x2="100%" y1={percent(y(tick))} y2={percent(y(tick))} className={tick === 0 ? "stroke-control" : "stroke-line"} />)}
          {points.map((point, index) => {
            // A small value must still be visible.
            const height = point.value ? Math.max(Math.abs(y(point.value) - y(0)), 0.005) : 0;
            return (
              <svg key={point.label} x={percent(index / points.length)} width={percent(1 / points.length)} className="group overflow-visible">
                <title>{inWords(point)}</title>
                {/* The whole column answers to the pointer, not only the bar. */}
                <rect width="100%" height="100%" className="fill-transparent" />
                <rect x="50%" y={percent(point.value > 0 ? y(0) - height : y(0))} height={percent(height)} className="w-[min(70%,1.5rem)] -translate-x-1/2 fill-accent transform-fill group-hover:fill-accent-hover" />
                {named.has(index) && (
                  <text x={{ start: "0", middle: "50%", end: "100%" }[edge(index)]} y="100%" dy="1.5em" textAnchor={edge(index)} className="fill-muted text-xs">
                    {formatPoint(point.label)}
                  </text>
                )}
              </svg>
            );
          })}
        </svg>
      </div>
      <details>
        <summary className="min-h-11 cursor-pointer content-center font-semibold">Show the numbers</summary>
        <DataTable
          caption={title}
          rows={points}
          rowKey={({ label }) => label}
          empty=""
          columns={[
            { header: points[0]!.label.length === 7 ? "Month" : "Day", cell: ({ label }) => formatPoint(label) },
            { header: "Value", align: "right", cell: ({ value }) => formatValue(value, unit) },
          ]}
        />
      </details>
    </figure>
  );
}
