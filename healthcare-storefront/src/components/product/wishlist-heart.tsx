import { Suspense } from "react";
import { setSaved } from "@/app/account/wishlist/actions";
import { WishlistForm } from "@/app/account/wishlist/wishlist-form";
import { loadSaved } from "./wishlist-button";

type WishlistHeartProps = { productId: string; productName: string };

async function ReadyHeart({ productId, productName }: WishlistHeartProps) {
  const saved = (await loadSaved()).includes(productId);
  return <WishlistForm icon saved={saved} productName={productName} action={setSaved.bind(null, productId, !saved)} />;
}

/** The wishlist as a small heart, for cards. */
export const WishlistHeart = (props: WishlistHeartProps) => <Suspense fallback={<WishlistForm icon saved={false} productName={props.productName} />}><ReadyHeart {...props} /></Suspense>;
