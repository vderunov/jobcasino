import { Icon } from "@/shared/ui/icon.tsx";
import styles from "./spin-cta.module.css";

const CHIPS = [
  { color: "#1e4a3b", edge: "#f3e9d2" },
  { color: "#c9a24a", edge: "#3e0f16" },
  { color: "#6e1f2a", edge: "#f3e9d2" },
];

/** One casino chip, worth exactly $0: spins are free. */
function Chip({ color, edge }: { color: string; edge: string }) {
  return (
    <svg viewBox="-24 -24 48 48" className={styles.chip} aria-hidden="true">
      <circle r="23" fill={color} />
      <circle
        r="19.5"
        fill="none"
        stroke={edge}
        strokeWidth="5"
        strokeDasharray="6.1 6.1"
      />
      <circle r="13" fill={color} stroke={edge} strokeWidth="1.5" />
      <text
        y="4.5"
        textAnchor="middle"
        fontSize="12"
        fontWeight="700"
        fill={edge}
      >
        $0
      </text>
    </svg>
  );
}

/**
 * The casino button that takes a ticket to the table. `compact` (one chip, smaller button) fits a
 * list row.
 */
export function SpinCta({
  href,
  label,
  context,
  compact = false,
}: {
  href: string;
  label: string;
  /** Read after the label by screen readers when several Spin links share a page. */
  context?: string;
  compact?: boolean;
}) {
  return (
    <div className={`${styles.cta} ${compact ? styles.compact : ""}`}>
      <div className={styles.chips}>
        {(compact ? CHIPS.slice(2) : CHIPS).map((chip) => (
          <Chip key={chip.color} {...chip} />
        ))}
      </div>
      <div className={styles.body}>
        <a href={href} className={styles.spin}>
          <Icon name="spin" size={22} />
          {label}
          {context && <span className="visually-hidden">: {context}</span>}
        </a>
      </div>
    </div>
  );
}
