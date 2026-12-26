import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { api } from "@/lib/api/server";
import { COME_BACK, RETURN_PAGE } from "../come-back";

/** After login: back to the page the visitor came from, or to the product they wanted to save. */
export async function GET() {
  const jar = await cookies();
  const ids = jar.get(COME_BACK)?.value;
  jar.delete(COME_BACK);
  if (ids && RETURN_PAGE.test(ids)) redirect(ids);
  const result = ids ? await api.GET("/v1/store/products", { params: { query: { ids } } }).catch(() => null) : null;
  const slug = result?.data?.data[0]?.slug;
  redirect(slug ? `/products/${slug}` : "/account");
}
