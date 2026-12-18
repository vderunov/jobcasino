"use client";

import { useEffect, useState } from "react";
import styles from "./app-header.module.css";

/**
 * Count of unseen introduction requests. Rendered with the page; re-checked only when the
 * user returns to the tab (visibilitychange). No polling: a forgotten tab never wakes the DB.
 */
export function IntroBadge({
  initial,
  label,
}: {
  initial: number;
  label: string;
}) {
  const [count, setCount] = useState(initial);
  // A fresh server count (navigation, refresh) replaces the local one, during render.
  const [fromServer, setFromServer] = useState(initial);
  if (initial !== fromServer) {
    setFromServer(initial);
    setCount(initial);
  }

  useEffect(() => {
    const recheck = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const response = await fetch("/api/intros/unseen", {
          cache: "no-store",
        });
        if (response.ok) setCount((await response.json()).count);
      } catch {
        // offline: keep the last known count
      }
    };
    document.addEventListener("visibilitychange", recheck);
    return () => document.removeEventListener("visibilitychange", recheck);
  }, []);

  if (count <= 0) return null;
  return (
    <span className={styles.badge}>
      <span aria-hidden="true">{count > 99 ? "99+" : count}</span>
      <span className="visually-hidden">
        {label.replace("{count}", String(count))}
      </span>
    </span>
  );
}
