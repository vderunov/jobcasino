"use client";

import { useSearchParams } from "next/navigation";
import styles from "./app-header.module.css";
import { Icon } from "./icon.tsx";

/** Shown after an action was refused by the rate limit (`?limited=1`). */
export function LimitedNotice({ text }: { text: string }) {
  if (useSearchParams().get("limited") !== "1") return null;
  return (
    <p className={`container ${styles.limited}`} role="alert">
      <Icon name="clock" size={18} />
      {text}
    </p>
  );
}
