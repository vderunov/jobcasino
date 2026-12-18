import { type NextRequest, NextResponse } from "next/server";
import { isLocale, localeCookie, negotiateLocale } from "./i18n/config.ts";

/**
 * Redirects locale-less paths to `/{locale}/…` (saved choice, else Accept-Language)
 * and remembers the locale of localized paths in a cookie.
 */
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const first = pathname.split("/")[1];
  if (isLocale(first)) {
    // Remember the last locale the visitor chose (via URL or the switcher).
    if (request.cookies.get(localeCookie)?.value === first) return;
    const response = NextResponse.next();
    response.cookies.set(localeCookie, first, {
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
      sameSite: "lax",
    });
    return response;
  }

  const saved = request.cookies.get(localeCookie)?.value;
  const locale = isLocale(saved)
    ? saved
    : negotiateLocale(request.headers.get("accept-language"));

  const url = request.nextUrl.clone();
  url.pathname = `/${locale}${pathname === "/" ? "" : pathname}`;
  return NextResponse.redirect(url);
}

export const config = {
  // Skip API routes, Next internals and files with an extension (favicon.ico, videos, images).
  matcher: ["/((?!api|_next|.*\\..*).*)"],
};
