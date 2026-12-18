import "server-only";
import { env } from "../env.ts";

type Email = { to: string; subject: string; text: string; html: string };

/** Sends through the Resend REST API (no SDK). */
export async function sendEmail(email: Email) {
  const apiKey = env.resendApiKey;
  if (!apiKey) {
    if (env.isProduction) throw new Error("RESEND_API_KEY is not set");
    console.info(
      `[email] to=${email.to} subject="${email.subject}"\n${email.text}`,
    );
    return;
  }

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ from: env.emailFrom, ...email }),
  });
  if (!response.ok) {
    throw new Error(
      `Resend failed: ${response.status} ${await response.text()}`,
    );
  }
}
