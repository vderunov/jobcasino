// Stand-ins for the request-scoped Next.js APIs, which only work inside a running server.
// Call before importing the module under test (node:test module mocks apply to later imports).
import { createRequire } from "node:module";
import { mock } from "node:test";

export const request = {
  locale: "en",
  headers: new Headers(),
  /** What usePathname() and useSearchParams() return (the router only exists inside Next.js). */
  pathname: "/en",
  search: new URLSearchParams(),
};

export function mockNextRequest() {
  mock.module("next/headers", {
    namedExports: {
      headers: async () => request.headers,
      cookies: async () => ({ get: () => undefined }),
    },
  });
  mock.module("next/root-params", {
    namedExports: { locale: async () => request.locale },
  });
  mock.module("next/server", {
    namedExports: { connection: async () => {} },
  });
  // redirect() and notFound() stay real; only the router hooks need stand-ins.
  const navigation = createRequire(import.meta.url)("next/navigation");
  mock.module("next/navigation", {
    namedExports: {
      ...navigation,
      usePathname: () => request.pathname,
      useSearchParams: () => request.search,
      useRouter: () => ({ refresh() {}, push() {}, replace() {} }),
    },
  });
}

/** Where a `redirect()` call pointed, or rethrows anything else. */
export async function redirectOf(run: () => Promise<unknown>) {
  try {
    await run();
  } catch (error) {
    const digest = (error as { digest?: string }).digest ?? "";
    if (digest.startsWith("NEXT_REDIRECT")) return digest.split(";")[2];
    if (digest.startsWith("NEXT_HTTP_ERROR_FALLBACK;404")) return "404";
    throw error;
  }
  return null;
}
