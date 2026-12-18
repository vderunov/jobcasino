"use server";

import { redirect } from "next/navigation";
import {
  block,
  REPORT_REASONS,
  type ReportReason,
  report,
} from "@/domain/moderation.ts";
import {
  candidateSide,
  type IntroAction,
  opportunitySide,
  respondToIntro,
  type Side,
  type SpinResult,
  spin,
  startNewSearch,
} from "@/domain/roulette.ts";
import { isLocale } from "@/i18n/config.ts";
import { requireActingUser } from "@/shared/auth/acting-user.ts";
import { getPool, withTransaction } from "@/shared/db/pool.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const repeatableRead = <T>(fn: Parameters<typeof withTransaction<T>>[0]) =>
  withTransaction(fn, "REPEATABLE READ");

/** Where the spinning page lives. Bound arguments come from the client: never trusted. */
type Target = { opportunityId?: string };

const pagePath = (locale: string, target: Target) =>
  target.opportunityId
    ? `/${locale}/employer/opportunities/${target.opportunityId}/roulette`
    : `/${locale}/candidate/roulette`;

/** Resolves the side for the signed-in user; ownership is checked in SQL. */
async function sideFor(userId: string, target: Target): Promise<Side | null> {
  if (target.opportunityId === undefined)
    return candidateSide(getPool(), userId);
  if (!UUID.test(target.opportunityId)) return null;
  return opportunitySide(getPool(), userId, target.opportunityId);
}

/**
 * Spins and returns the server's result to the page, which animates the wheel to it.
 * Without JavaScript the returned state is ignored and the re-rendered page shows the request.
 */
export async function spinAction(
  locale: string,
  target: Target,
  _: SpinResult | null,
  form: FormData,
): Promise<SpinResult | null> {
  if (!isLocale(locale)) return null;
  const path = pagePath(locale, target);
  const user = await requireActingUser(locale, path);
  const side = await sideFor(user.id, target);
  const key = form.get("idempotencyKey");
  if (!side || typeof key !== "string" || !UUID.test(key)) return null;

  return spin(repeatableRead, {
    side,
    actorUserId: user.id,
    idempotencyKey: key,
  });
}

export async function newSearchAction(locale: string, target: Target) {
  if (!isLocale(locale)) return;
  const path = pagePath(locale, target);
  const user = await requireActingUser(locale, path);
  const side = await sideFor(user.id, target);
  if (side) await startNewSearch(repeatableRead, side);
  redirect(path);
}

const ACTIONS: IntroAction[] = ["accept", "decline", "not_a_fit"];

export async function respondAction(
  locale: string,
  introId: string,
  form: FormData,
) {
  if (!isLocale(locale)) return;
  const path = `/${locale}/intros`;
  const user = await requireActingUser(locale, path);
  const action = form.get("action") as IntroAction;
  if (!UUID.test(introId) || !ACTIONS.includes(action)) redirect(path);

  const result = await respondToIntro(repeatableRead, {
    introId,
    userId: user.id,
    action,
  });
  // The answer names the card and what was done, so the page can put focus back on that card
  // (a second answer to the same card, like "not a fit" after "accept", is a new URL too).
  redirect(
    result === "ok"
      ? `${path}?answered=${introId}&did=${action}`
      : `${path}?error=1`,
  );
}

/** Blocks the other side of an introduction; back to Intros with a notice. */
export async function blockAction(locale: string, introId: string) {
  if (!isLocale(locale)) return;
  const path = `/${locale}/intros`;
  const user = await requireActingUser(locale, path);
  if (!UUID.test(introId)) redirect(path);
  const result = await block((fn) => withTransaction(fn), {
    introId,
    userId: user.id,
  });
  redirect(result === "ok" ? `${path}?blocked=1` : `${path}?error=1`);
}

/** Reports and blocks the other side of an introduction. */
export async function reportAction(
  locale: string,
  introId: string,
  form: FormData,
) {
  if (!isLocale(locale)) return;
  const path = `/${locale}/intros`;
  const user = await requireActingUser(locale, path);
  const reason = form.get("reason") as ReportReason;
  const details = String(form.get("details") ?? "")
    .trim()
    .slice(0, 1000);
  if (!UUID.test(introId) || !REPORT_REASONS.includes(reason)) redirect(path);
  const result = await report((fn) => withTransaction(fn), {
    introId,
    userId: user.id,
    reason,
    details: details || null,
  });
  redirect(result === "ok" ? `${path}?reported=1` : `${path}?error=1`);
}
