import type { ReactNode } from "react";
import styles from "./form.module.css";

/** Label + control + optional hint / error, wired for screen readers. */
export function Field({
  name,
  label,
  hint,
  error,
  className,
  children,
}: {
  name: string;
  label: string;
  hint?: string;
  error?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={`${styles.field} ${className ?? ""}`}>
      <label htmlFor={name}>{label}</label>
      {children}
      {hint && (
        <span id={`${name}-hint`} className={styles.small}>
          {hint}
        </span>
      )}
      {error && (
        <span id={`${name}-error`} className={styles.fieldError} role="alert">
          {error}
        </span>
      )}
    </div>
  );
}
