import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { hit } from "@/domain/rate-limit.ts";
import { getPool } from "../db/pool.ts";
import { requireUser } from "./session.ts";

/** Per user and per IP, across all app actions. Generous for people, tight for scripts. */
const PER_USER = { max: 30, windowSeconds: 60 };
const PER_IP = { max: 120, windowSeconds: 60 };

/**
 * The signed-in user about to change something. Over the limit, the visitor goes back to
 * `returnTo` with `?limited=1` (the header shows a notice) and nothing runs.
 */
export async function requireActingUser(locale: string, returnTo: string) {
  const user = await requireUser(locale, returnTo);
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim();
  const pool = getPool();
  const allowed =
    (await hit(
      pool,
      `user:${user.id}`,
      PER_USER.max,
      PER_USER.windowSeconds,
    )) &&
    (!ip || (await hit(pool, `ip:${ip}`, PER_IP.max, PER_IP.windowSeconds)));
  if (!allowed) {
    const url = new URL(returnTo, "http://x");
    url.searchParams.set("limited", "1");
    redirect(`${url.pathname}${url.search}`);
  }
  return user;
}
