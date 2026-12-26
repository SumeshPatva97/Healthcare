import { passFile } from "@/lib/api/pass-file";

export const GET = () => passFile({ data: { path: "/v1/admin/product-imports/template" }, response: new Response() });
