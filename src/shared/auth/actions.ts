"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { isLocale } from "@/i18n/config.ts";
import { auth } from "./auth.ts";

export async function signOut(locale: string) {
  await auth.api.signOut({ headers: await headers() });
  redirect(`/${isLocale(locale) ? locale : "en"}`);
}
