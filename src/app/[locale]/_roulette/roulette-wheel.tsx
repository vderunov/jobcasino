"use client";

import type { Application, Container, Graphics, Text } from "pixi.js";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import styles from "./roulette-wheel.module.css";
import {
  BALL_POCKET,
  BALL_REST_ANGLE,
  ballAt,
  landingRotation,
  MAX_DRAWN_SECTORS,
  rotationAt,
  sectorAngle,
  sectorStart,
} from "./wheel-geometry.ts";

const COLORS = {
  wood: 0x2a1a10,
  woodSide: 0x1a0f09,
  track: 0x4a3020,
  brass: 0xc9a24a,
  brassDark: 0x6b5320,
  brassLight: 0xf1dc9a,
  felt: 0x0f2e25,
  feltSoft: 0x1e4a3b,
  burgundy: 0x6e1f2a,
  gold: 0xe3c77a,
  ball: 0xf6f2e8,
  ballShade: 0xb9b2a2,
  shadow: 0x000000,
};
/** Vertical squash of the tilted wheel (cos of the viewing angle). */
const TILT = 0.58;
const SPIN_MS = 5200;
const EXTRA_TURNS = 5;
const BALL_TURNS = 4;
/** Wheel parts as fractions of the radius. */
const SECTOR_OUTER = 0.8;
const SECTOR_INNER = 0.34;
const HUB = 0.3;

/** A spin the server has already decided: the wheel only shows it. */
export type WheelSpin = { id: string; index: number; count: number };

type Scene = {
  app: Application;
  base: Graphics; // shadow, side wall, rim, track: does not turn
  tilt: Container; // squashes everything inside into the tilted ellipse
  wheel: Container; // the turning part
  sectors: Graphics;
  highlight: Graphics;
  cap: Graphics; // raised hub, pointer: drawn upright
  logo: Text;
  ball: Graphics;
};

type Layout = { cx: number; cy: number; r: number };

const prefersReducedMotion = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * The roulette wheel, seen at an angle, with a ball. PixiJS is loaded on the client only, on
 * this screen only; until it is ready (or if WebGL is unavailable) a flat SVG wheel is shown and
 * turned with CSS. The server has already chosen the sector: the wheel and the ball only travel
 * there. Sectors carry no data — the wheel never learns who is in the pool.
 */
export function RouletteWheel({
  count,
  spin,
  label,
  onSpinEnd,
}: {
  count: number;
  spin: WheelSpin | null;
  label: string;
  /** Called with the id of the spin once the wheel has landed on it. */
  onSpinEnd?: (spinId: string) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const scene = useRef<Scene | null>(null);
  const rotation = useRef(0);
  const ball = useRef({ angle: BALL_REST_ANGLE, radius: BALL_POCKET });
  const [ready, setReady] = useState(false);
  const [fallbackRotation, setFallbackRotation] = useState(0);
  const [fallbackMs, setFallbackMs] = useState(0);
  const shown = spin?.count ?? count;
  // Latest props for callbacks inside effects, without restarting them. currentCount is read
  // only by the WebGL redraw.
  /* node:coverage ignore next */
  const currentCount = useEffectEvent(() => shown);
  const endSpin = useEffectEvent((spinId: string) => onSpinEnd?.(spinId));

  // Create the Pixi scene once; destroy it on unmount.
  useEffect(() => {
    const host = box.current;
    // React attaches the ref before effects run: the guard only narrows the type.
    /* node:coverage ignore next */
    if (!host) return;
    let cancelled = false;
    let created: Application | null = null;
    (async () => {
      try {
        const pixi = await import("pixi.js");
        // The wheel is decorative (the result is announced in text), so Pixi's accessibility layer
        // is dropped: it adds an unnamed, focusable button on touch devices and grabs Tab. The
        // browser extensions load once (module cache), so removing it here keeps it out of init.
        await pixi.loadEnvironmentExtensions(false);
        pixi.extensions.remove(pixi.AccessibilitySystem);
        const app = new pixi.Application();
        await app.init({
          resizeTo: host,
          backgroundAlpha: 0,
          antialias: true,
          autoDensity: true,
          resolution: window.devicePixelRatio,
          preference: "webgl",
          /* node:coverage disable */
        });
        // WebGL scene: needs a real GPU-backed canvas, checked in the browser, not in tests.
        created = app;
        if (cancelled) {
          app.destroy({ removeView: true }, { children: true });
          return;
        }
        await document.fonts.ready;
        app.canvas.setAttribute("aria-hidden", "true");
        app.canvas.className = styles.canvas ?? "";
        host.prepend(app.canvas);

        const base = new pixi.Graphics();
        const tilt = new pixi.Container();
        const wheel = new pixi.Container();
        const sectors = new pixi.Graphics();
        const highlight = new pixi.Graphics();
        const cap = new pixi.Graphics();
        const logo = new pixi.Text({
          text: "jc",
          style: {
            fontFamily: getComputedStyle(host).fontFamily,
            fill: 0xf3e9d2,
          },
        });
        logo.anchor.set(0.5);
        const ballGraphic = new pixi.Graphics();
        wheel.addChild(sectors, highlight);
        tilt.addChild(wheel);
        app.stage.addChild(base, tilt, cap, logo, ballGraphic);
        scene.current = {
          app,
          base,
          tilt,
          wheel,
          sectors,
          highlight,
          cap,
          logo,
          ball: ballGraphic,
        };
        const redraw = () => {
          if (!scene.current) return;
          draw(scene.current, currentCount());
          placeBall(scene.current, ball.current);
        };
        app.renderer.on("resize", redraw);
        wheel.rotation = rotation.current;
        redraw();
        setReady(true);
        /* node:coverage enable */
      } catch {
        // No WebGL / init failed: the SVG wheel stays.
      }
    })();
    return () => {
      cancelled = true;
      scene.current = null; /* node:coverage disable */
      // A Pixi app exists only after a WebGL init.
      created?.destroy({ removeView: true }, { children: true });
    }; /* node:coverage enable */
  }, []);

  useEffect(() => {
    // Redraws the WebGL scene, if there is one.
    /* node:coverage disable */
    if (!scene.current) return;
    // A new pool means new sectors: the old pick's glow no longer marks anything.
    scene.current.highlight.clear();
    draw(scene.current, shown);
    placeBall(scene.current, ball.current);
    /* node:coverage enable */
  }, [shown]);

  // Turn the wheel and run the ball to the server-chosen sector.
  useEffect(() => {
    if (!spin) return;
    const to = landingRotation(
      rotation.current,
      spin.index,
      spin.count,
      EXTRA_TURNS,
    );
    const duration = prefersReducedMotion() ? 0 : SPIN_MS;
    const from = rotation.current;
    rotation.current = to;
    const current = scene.current;
    const finish = () => {
      ball.current = {
        angle: BALL_REST_ANGLE,
        radius: BALL_POCKET,
      }; /* node:coverage disable */
      // WebGL scene only.
      if (scene.current) {
        placeBall(scene.current, ball.current);
        highlightSector(scene.current, spin.index, spin.count);
      } /* node:coverage enable */
      endSpin(spin.id);
    };

    if (!current) {
      setFallbackMs(duration);
      setFallbackRotation(to);
      const timer = window.setTimeout(finish, duration);
      return () => window.clearTimeout(timer); /* node:coverage disable */
    }
    // Ticker animation of the WebGL scene, checked in the browser.
    current.highlight.clear();
    let elapsed = 0;
    const tick = (ticker: { deltaMS: number }) => {
      elapsed += ticker.deltaMS;
      current.wheel.rotation = rotationAt(from, to, elapsed, duration);
      ball.current = ballAt(duration > 0 ? elapsed / duration : 1, BALL_TURNS);
      placeBall(current, ball.current);
      if (elapsed >= duration) {
        current.app.ticker?.remove(tick);
        finish();
      }
    };
    current.app.ticker.add(tick);
    return () => {
      // The scene effect may have destroyed the app first (unmount, Fast Refresh): ticker is gone.
      current.app.ticker?.remove(tick);
    };
    /* node:coverage enable */
  }, [spin]);

  const flat = Math.min(shown, MAX_DRAWN_SECTORS);
  return (
    <div className={styles.wheel} role="img" aria-label={label}>
      <div ref={box} className={styles.stage}>
        {!ready && (
          <div className={styles.fallbackTilt}>
            <svg
              className={styles.fallback}
              viewBox="-250 -250 500 500"
              aria-hidden="true"
              style={{
                transform: `rotate(${fallbackRotation}rad)`,
                transition: `transform ${fallbackMs}ms cubic-bezier(0.12, 0.8, 0.18, 1)`,
              }}
            >
              <circle r="246" fill="#2a1a10" stroke="#c9a24a" strokeWidth="6" />
              {flat <= 1 && <circle r="196" fill="#1e4a3b" />}
              {Array.from({ length: flat > 1 ? flat : 0 }, (_, i) => {
                const a0 = sectorStart(i, flat);
                const a1 = a0 + sectorAngle(flat);
                const r = 196;
                return (
                  <path
                    // biome-ignore lint/suspicious/noArrayIndexKey: sectors are positional
                    key={i}
                    d={`M0 0 L${xy(r, a0)} A${r} ${r} 0 0 1 ${xy(r, a1)} Z`}
                    fill={i % 2 ? "#6e1f2a" : "#1e4a3b"}
                    stroke="#c9a24a"
                    strokeWidth="1.2"
                  />
                );
              })}
              <circle r="76" fill="#0f2e25" stroke="#c9a24a" strokeWidth="4" />
            </svg>
          </div>
        )}
      </div>
    </div>
  );
}

/** "x y" on a circle, rounded so server and browser print the same path (no hydration mismatch). */
const xy = (r: number, a: number) =>
  `${(r * Math.cos(a)).toFixed(2)} ${(r * Math.sin(a)).toFixed(2)}`;

// Drawing helpers of the WebGL scene: run only with a real canvas, checked in the browser.
/* node:coverage disable */

/** Wheel centre and radius that fit the canvas, leaving room for the side wall and shadow. */
function layout(app: Application): Layout {
  const { width, height } = app.screen;
  const r = Math.max(
    10,
    Math.min(width / 2 - 8, (height - 16) / (2 * TILT + 0.22)),
  );
  return { cx: width / 2, cy: 8 + r * (TILT + 0.04), r };
}

/** Screen point of a wheel-plane point (angle, radius) after the tilt. */
const project = ({ cx, cy }: Layout, angle: number, radius: number) => ({
  x: cx + radius * Math.cos(angle),
  y: cy + radius * Math.sin(angle) * TILT,
});

/** Draws the still parts and the sectors for `count` participants at the current canvas size. */
function draw(s: Scene, count: number) {
  const l = layout(s.app);
  const { cx, cy, r } = l;
  const depth = r * 0.11;

  // Base: soft shadow, side wall of the bowl, rim, ball track, brass diamonds.
  s.base.clear();
  for (const [grow, alpha] of [
    [1.06, 0.12],
    [1.0, 0.16],
    [0.92, 0.2],
  ] as const)
    s.base
      .ellipse(cx, cy + depth + r * 0.05, r * grow, r * TILT * grow)
      .fill({ color: COLORS.shadow, alpha });
  s.base
    .ellipse(cx, cy + depth, r, r * TILT)
    .fill(COLORS.woodSide)
    .rect(cx - r, cy, r * 2, depth)
    .fill(COLORS.woodSide)
    .ellipse(cx, cy + depth, r, r * TILT)
    .stroke({ width: 2, color: COLORS.brassDark })
    .ellipse(cx, cy, r, r * TILT)
    .fill(COLORS.wood)
    .stroke({ width: Math.max(2, r * 0.02), color: COLORS.brass })
    .ellipse(cx, cy, r * 0.93, r * 0.93 * TILT)
    .fill(COLORS.track)
    .stroke({ width: 1.5, color: COLORS.brassDark })
    .ellipse(
      cx,
      cy,
      r * SECTOR_OUTER + r * 0.012,
      (r * SECTOR_OUTER + r * 0.012) * TILT,
    )
    .fill(COLORS.woodSide);
  // A highlight on the near rim sells the bevel.
  s.base.ellipse(cx, cy + r * 0.012, r * 0.985, r * 0.985 * TILT).stroke({
    width: Math.max(1, r * 0.006),
    color: COLORS.brassLight,
    alpha: 0.35,
  });
  for (let i = 0; i < 8; i++) {
    const p = project(l, (i * Math.PI) / 4 + Math.PI / 8, r * 0.9);
    s.base
      .poly([
        p.x,
        p.y - r * 0.02,
        p.x + r * 0.03,
        p.y,
        p.x,
        p.y + r * 0.02,
        p.x - r * 0.03,
        p.y,
      ])
      .fill(COLORS.gold);
  }

  // The turning wheel lives in a squashed container: rotating inside it is a true tilt.
  s.tilt.position.set(cx, cy);
  s.tilt.scale.set(1, TILT);
  const outer = r * SECTOR_OUTER;
  const drawn = Math.max(1, Math.min(count, MAX_DRAWN_SECTORS));
  s.sectors.clear();
  if (drawn === 1) s.sectors.circle(0, 0, outer).fill(COLORS.feltSoft);
  for (let i = 0; drawn > 1 && i < drawn; i++) {
    const a0 = sectorStart(i, drawn);
    s.sectors
      .moveTo(0, 0)
      .arc(0, 0, outer, a0, a0 + sectorAngle(drawn))
      .closePath()
      .fill(i % 2 ? COLORS.burgundy : COLORS.feltSoft)
      .stroke({ width: 1.2, color: COLORS.brass });
  }
  // Pocket ring edge and the inner cone.
  s.sectors
    .circle(0, 0, outer * 0.86)
    .stroke({ width: 1, color: COLORS.brassDark, alpha: 0.9 })
    .circle(0, 0, r * SECTOR_INNER)
    .fill(COLORS.felt)
    .stroke({ width: Math.max(2, r * 0.012), color: COLORS.brass });
  s.highlight.clear();

  // Raised hub (upright, not squashed) with the logo on top, and the pointer.
  const hubTop = cy - r * 0.07;
  const hr = r * HUB * 0.62;
  s.cap
    .clear()
    .ellipse(cx, cy, hr * 1.08, hr * 1.08 * TILT)
    .fill(COLORS.brassDark)
    .rect(cx - hr, hubTop, hr * 2, cy - hubTop)
    .fill(COLORS.brassDark)
    .ellipse(cx, hubTop, hr, hr * TILT)
    .fill(COLORS.felt)
    .stroke({ width: Math.max(2, r * 0.012), color: COLORS.brass })
    .ellipse(cx - hr * 0.25, hubTop - hr * TILT * 0.3, hr * 0.45, hr * 0.12)
    .fill({ color: COLORS.brassLight, alpha: 0.12 });
  const top = project(l, -Math.PI / 2, r);
  const pw = Math.max(10, r * 0.06);
  s.cap
    .poly([
      top.x - pw,
      top.y - pw * 1.3,
      top.x + pw,
      top.y - pw * 1.3,
      top.x,
      top.y + pw * 0.9,
    ])
    .fill(COLORS.gold)
    .stroke({ width: 2, color: 0x5a4418 });
  s.logo.style.fontSize = Math.max(14, r * 0.17);
  s.logo.position.set(cx, hubTop);
  s.logo.scale.set(1, 0.8);
}

/** Puts the ball at a wheel-plane position (angle, radius as a fraction of the wheel radius). */
function placeBall(s: Scene, at: { angle: number; radius: number }) {
  const l = layout(s.app);
  const br = Math.max(4, l.r * 0.035);
  const p = project(l, at.angle, at.radius * l.r);
  const y = p.y - br * 0.6; // sits on the surface, not in it
  s.ball
    .clear()
    .ellipse(p.x + br * 0.2, p.y + br * 0.15, br * 1.05, br * 0.55)
    .fill({ color: COLORS.shadow, alpha: 0.4 })
    .circle(p.x, y, br)
    .fill(COLORS.ballShade)
    .circle(p.x - br * 0.12, y - br * 0.12, br * 0.82)
    .fill(COLORS.ball)
    .circle(p.x - br * 0.35, y - br * 0.38, br * 0.28)
    .fill({ color: 0xffffff, alpha: 0.9 });
}

/** Lights the exact arc of the chosen participant (also when sectors are decorative). */
function highlightSector(s: Scene, index: number, count: number) {
  const { r } = layout(s.app);
  const a0 = sectorStart(index, count);
  const a1 = a0 + Math.max(sectorAngle(count), 0.02);
  s.highlight
    .clear()
    .arc(0, 0, r * SECTOR_OUTER, a0, a1)
    .arc(0, 0, r * SECTOR_INNER, a1, a0, true)
    .closePath()
    .fill({ color: COLORS.gold, alpha: 0.9 });
}
/* node:coverage enable */
