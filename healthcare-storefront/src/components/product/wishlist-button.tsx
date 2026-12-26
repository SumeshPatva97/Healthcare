import { cookies } from "next/headers";
import { cache, Suspense } from "react";
import { setSaved } from "@/app/account/wishlist/actions";
import { WishlistForm } from "@/app/account/wishlist/wishlist-form";
import { api } from "@/lib/api/server";

type WishlistButtonProps = { productId: string; productName: string };

/** Asked once for each page, however many buttons it has. Saving twice is harmless, so a failure counts as "not saved". */
const LOGIN_COOKIE = /^(?:__Host-)?healtheasy_customer$/;
export const loadSaved = cache(async (): Promise<string[]> => {
  // Only customers have a wishlist, so nobody else has to wait for an answer.
  if (!(await cookies()).getAll().some(({ name }) => LOGIN_COOKIE.test(name))) return [];
  try {
    return (await api.GET("/v1/store/wishlist")).data?.data ?? [];
  } catch {
    return [];
  }
});

async function ReadyButton({ productId, productName }: WishlistButtonProps) {
  const saved = (await loadSaved()).includes(productId);
  return <WishlistForm saved={saved} productName={productName} action={setSaved.bind(null, productId, !saved)} />;
}

/** Saves a product to the wishlist, or takes it out. The rest of the page does not wait for it. */
export function WishlistButton(props: WishlistButtonProps) {
  return (
    <Suspense fallback={<WishlistForm saved={false} productName={props.productName} />}>
      <ReadyButton {...props} />
    </Suspense>
  );
}
