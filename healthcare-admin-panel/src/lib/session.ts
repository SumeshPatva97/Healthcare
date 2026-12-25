import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { api } from "./api/server";

/** Asked once per page view, however many components need it. */
export const getSession = cache(async () => {
  const { data, response } = await api.GET("/v1/admin/auth/session");
  if (response.status >= 500) throw new Error("The API is not available");
  return data ?? null;
});

export type Session = NonNullable<Awaited<ReturnType<typeof getSession>>>;

const NEXT_STEP = { two_factor: "/login/code", two_factor_setup: "/login/setup" } as const;
export const pathForStage = (stage: Session["stage"]) => (stage === "complete" ? "/" : NEXT_STEP[stage]);

/** For pages behind the login. The API still checks every request itself. */
export async function requireSession(): Promise<Session> {
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.stage !== "complete") redirect(pathForStage(session.stage));
  return session;
}

/** For the login pages: sends people who are already logged in to where they belong. */
export async function skipIfLoggedIn(current: Session["stage"] | null): Promise<void> {
  const session = await getSession();
  if (session ? session.stage !== current : current !== null) redirect(session ? pathForStage(session.stage) : "/login");
}
