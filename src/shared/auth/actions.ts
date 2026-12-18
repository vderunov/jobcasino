"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { deleteAccount } from "@/domain/account.ts";
import { isLocale } from "@/i18n/config.ts";
import { requireActingUser } from "./acting-user.ts";
import { auth } from "./auth.ts";

export async function signOut(locale: string) {
  await auth.api.signOut({ headers: await headers() });
  redirect(`/${isLocale(locale) ? locale : "en"}`);
}

/** Deletes the signed-in user for good, then drops the session cookie. */
export async function deleteAccountAction(locale: string, form: FormData) {
  if (!isLocale(locale)) return;
  const user = await requireActingUser(locale, `/${locale}/start`);
  // The form's checkbox is required; a request without it changes nothing.
  if (form.get("confirm") !== "on") redirect(`/${locale}/start`);
  await deleteAccount(user.id);
  // The session row went with the user; this clears the cookie.
  await auth.api.signOut({ headers: await headers() });
  redirect(`/${locale}`);
}
