import "server-only";
import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { captcha, magicLink } from "better-auth/plugins";
import { getPool } from "../db/pool.ts";
import { emailAllowed } from "../email/budget.ts";
import { magicLinkEmail } from "../email/magic-link.ts";
import { sendEmail } from "../email/send.ts";
import { env } from "../env.ts";
import { authSchemaOptions } from "./schema-options.ts";

export const auth = betterAuth({
  ...authSchemaOptions,
  database: getPool(),
  secret: env.authSecret,
  baseURL: {
    allowedHosts: [
      "localhost:*",
      "jobcasino.dev",
      "jobcasino.vercel.app",
      "jobcasino-*.vercel.app",
    ],
    fallback: process.env.BETTER_AUTH_URL ?? "http://localhost:3000",
  },
  telemetry: { enabled: false },
  rateLimit: {
    ...authSchemaOptions.rateLimit,
    enabled: true,
    customRules: { "/sign-in/magic-link": { window: 60, max: 3 } },
  },
  plugins: [
    magicLink({
      expiresIn: 15 * 60,
      storeToken: "hashed",
      sendMagicLink: async ({ email, url, metadata }) => {
        // Over our email budget: answer 429, the form shows "too many tries".
        if (!(await emailAllowed(email)))
          throw new APIError("TOO_MANY_REQUESTS", {
            message: "Email limit reached",
          });
        await sendEmail({
          to: email,
          ...magicLinkEmail(url, metadata?.locale),
        });
      },
    }),
    // Bot check on sign-in. Without keys (local dev, CI) it is off; production must set them.
    ...(env.turnstileSecretKey
      ? [
          captcha({
            provider: "cloudflare-turnstile",
            secretKey: env.turnstileSecretKey,
            // Sign-in is the only Turnstile action on the site, so no expectedAction check
            // (Cloudflare's test keys also return no action).
            endpoints: ["/sign-in/magic-link"],
          }),
        ]
      : []),
    nextCookies(), // must stay last
  ],
});
