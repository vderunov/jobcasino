import "server-only";
import { createHash } from "node:crypto";
import { hit } from "@/domain/rate-limit.ts";
import { getPool } from "../db/pool.ts";

/**
 * Our own cap on sign-in emails, below the Resend Free plan (100 a day, 3,000 a month), so a
 * flood can't burn the quota and lock real people out. Free has no pay-as-you-go: past its
 * limit Resend refuses, it never bills.
 */
const PER_DAY = 90;
const PER_MONTH = 2800;
/** Stops mail-bombing one inbox. The address is hashed: no emails in the counters table. */
const PER_ADDRESS_HOUR = 3;

export async function emailAllowed(to: string) {
  const pool = getPool();
  const address = createHash("sha256")
    .update(to.trim().toLowerCase())
    .digest("hex");
  return (
    (await hit(pool, `email-to:${address}`, PER_ADDRESS_HOUR, 60 * 60)) &&
    (await hit(pool, "email:day", PER_DAY, 24 * 60 * 60)) &&
    (await hit(pool, "email:month", PER_MONTH, 30 * 24 * 60 * 60))
  );
}
