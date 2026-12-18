import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "./auth.ts";

export async function getSession() {
  return auth.api.getSession({ headers: await headers() });
}

/** Returns the signed-in user or sends the visitor to sign-in, coming back to `returnTo`. */
export async function requireUser(locale: string, returnTo: string) {
  const session = await getSession();
  if (!session)
    redirect(`/${locale}/sign-in?next=${encodeURIComponent(returnTo)}`);
  return session.user;
}
