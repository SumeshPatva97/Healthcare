import "server-only";
import { required } from "@/app/account/require";
import { api } from "./api/server";
import type { StoreOrder, StoreReturn } from "./orders";

/** An order of the customer, or of the guest who has its key. Anything else is "not found". */
export const findOrder = (id: string, key?: string): Promise<StoreOrder> => required(api.GET("/v1/store/orders/{id}", { params: { path: { id }, query: { key } } }));

/** Only a delivered order can have returns. */
export const loadReturns = async ({ id, deliveredAt }: StoreOrder, key?: string): Promise<StoreReturn[]> =>
  deliveredAt ? (await required(api.GET("/v1/store/orders/{id}/returns", { params: { path: { id }, query: { key } } }))).data : [];

/** The key from a guest's link, on pages that customers open without one. */
export const keyFrom = (value: string | string[] | undefined) => (typeof value === "string" ? value : undefined);
