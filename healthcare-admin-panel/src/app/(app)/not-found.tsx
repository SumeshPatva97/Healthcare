import Link from "next/link";
import { PageTitle, textLink } from "@/components/ui/page-parts";

/** Also shown for records of other employees, so it does not say whether the record exists. */
export default function NotFound() {
  return (
    <div className="space-y-4 p-6">
      <PageTitle>Not found</PageTitle>
      <p>This record or page does not exist, or it is assigned to someone else.</p>
      <p><Link href="/" className={textLink}>Go to the overview</Link></p>
    </div>
  );
}
