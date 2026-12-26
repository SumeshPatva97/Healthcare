import { redirect } from "next/navigation";

/** Enquiries became leads. Old bookmarks keep working. */
export default function EnquiriesPage() {
  redirect("/leads");
}
