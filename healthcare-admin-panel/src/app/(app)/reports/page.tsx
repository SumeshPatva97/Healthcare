import { redirect } from "next/navigation";

/** Every report has a tab, so a list of them would only be one more click. */
export default function ReportsPage() {
  redirect("/reports/sales");
}
