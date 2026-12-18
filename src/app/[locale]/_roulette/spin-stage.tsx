"use client";

import { useRouter } from "next/navigation";
import {
  useActionState,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";
import type { SpinResult } from "@/domain/roulette.ts";
import { Icon } from "@/shared/ui/icon.tsx";
import styles from "./roulette-panel.module.css";
import { RouletteWheel, type WheelSpin } from "./roulette-wheel.tsx";
import { SPIN_RESULT_ID } from "./spin-result.ts";

/** Wheel and SPIN button. The server picks; the wheel turns to its pick; then the page refreshes. */
export function SpinStage({
  submit,
  count,
  idempotencyKey,
  disabled,
  t,
}: {
  /** spinAction bound to the locale and target, passed down by the panel. */
  submit: (
    state: SpinResult | null,
    form: FormData,
  ) => Promise<SpinResult | null>;
  count: number;
  idempotencyKey: string;
  disabled: boolean;
  t: { spin: string; spinning: string; wheel: string };
}) {
  const router = useRouter();
  const [result, action, pending] = useActionState<SpinResult | null, FormData>(
    submit,
    null,
  );
  // Stable per result: a new object would restart the animation on every render.
  const spin = useMemo<WheelSpin | null>(
    () =>
      result?.kind === "spun"
        ? {
            id: result.spinId,
            index: result.selectedIndex,
            count: result.eligibleCount,
          }
        : null,
    [result],
  );
  const [landed, setLanded] = useState<string | null>(null);
  // Tracked so "busy" lasts until the refreshed page (new pool, waiting request) is on screen.
  const [refreshing, startRefresh] = useTransition();

  // Nothing to animate (empty pool, request still waiting): just show the new state.
  useEffect(() => {
    if (result && result.kind !== "spun") startRefresh(() => router.refresh());
  }, [result, router]);

  const busy = pending || refreshing || (spin !== null && landed !== spin.id);
  // The wheel keeps the pool it spun until the refreshed page arrives, then shows the new one.
  const wheelSpin = busy ? spin : null;

  // The button is disabled while the wheel turns, so focus drops to the page. Every spin ends
  // with a refresh; once the refreshed page is on screen, put focus back: on the result note
  // (see RoulettePanel) when spinning is now closed, else on the button for another go.
  const button = useRef<HTMLButtonElement>(null);
  const settling = useRef(false);
  const closed = disabled || count === 0;
  useEffect(() => {
    if (refreshing) settling.current = true;
    else if (settling.current) {
      settling.current = false;
      if (closed) document.getElementById(SPIN_RESULT_ID)?.focus();
      else button.current?.focus();
    }
  }, [refreshing, closed]);
  return (
    <div className={styles.stage}>
      <RouletteWheel
        count={Math.max(count, 1)}
        spin={wheelSpin}
        label={t.wheel.replace("{count}", String(count))}
        onSpinEnd={(spinId) => {
          setLanded(spinId);
          startRefresh(() => router.refresh());
        }}
      />
      <form action={action}>
        {/* One rendered form = one spin: a double submit reuses the key. */}
        <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
        <button
          ref={button}
          type="submit"
          className={styles.spin}
          disabled={closed || busy}
          aria-busy={busy}
        >
          <Icon name="spin" size={22} />
          {busy ? t.spinning : t.spin}
        </button>
      </form>
    </div>
  );
}
