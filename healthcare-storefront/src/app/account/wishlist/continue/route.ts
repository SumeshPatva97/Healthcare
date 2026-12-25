import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { api } from "@/lib/api/server";
import { COME_BACK } from "../come-back";

/** After login: back to the product the visitor wanted to save. The address comes from our own product list, so it cannot lead elsewhere. */
export async function GET() {
  const jar = await cookies();
  const ids = jar.get(COME_BACK)?.value;
  jar.delete(COME_BACK);
  const result = ids ? await api.GET("/v1/store/products", { params: { query: { ids } } }).catch(() => null) : null;
  const slug = result?.data?.data[0]?.slug;
  redirect(slug ? `/products/${slug}` : "/account");
}
