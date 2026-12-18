// Pure wheel math for the roulette scene. Angles in radians; 0 points right, positive is clockwise
// (screen y grows down). Sector i starts at the top and spans [i * s, (i + 1) * s] from there.
// The server has already picked the index: this only decides where the wheel visually stops.

const TURN = Math.PI * 2;
/** Above this, sectors become slivers: draw this many decorative ones and highlight the exact arc. */
export const MAX_DRAWN_SECTORS = 72;

export const sectorAngle = (count: number) => TURN / count;

/** Start angle (wheel-local) of sector `index`, measured from the top. */
export const sectorStart = (index: number, count: number) =>
  -Math.PI / 2 + index * sectorAngle(count);

/**
 * Wheel rotation that puts the middle of sector `index` under the top pointer,
 * reached from `current` going clockwise with `turns` extra full turns.
 */
export function landingRotation(
  current: number,
  index: number,
  count: number,
  turns: number,
) {
  const target = -(index + 0.5) * sectorAngle(count);
  const delta = (((target - current) % TURN) + TURN) % TURN;
  return current + delta + turns * TURN;
}

export const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;

/** Rotation at time `elapsed` of a spin from `from` to `to` lasting `duration` ms. */
export function rotationAt(
  from: number,
  to: number,
  elapsed: number,
  duration: number,
) {
  if (duration <= 0 || elapsed >= duration) return to;
  return from + (to - from) * easeOutCubic(elapsed / duration);
}

/** Ball radii as fractions of the wheel radius: rolling on the track, resting in a pocket. */
export const BALL_TRACK = 0.875;
export const BALL_POCKET = 0.72;
/** Where the ball always comes to rest: under the pointer (top). */
export const BALL_REST_ANGLE = -Math.PI / 2;

const easeOutBounce = (x: number) => {
  const n = 7.5625;
  const d = 2.75;
  if (x < 1 / d) return n * x * x;
  if (x < 2 / d) return n * (x - 1.5 / d) ** 2 + 0.75;
  if (x < 2.5 / d) return n * (x - 2.25 / d) ** 2 + 0.9375;
  return n * (x - 2.625 / d) ** 2 + 0.984375;
};

/**
 * Ball at progress `t` (0..1) of a spin: it runs counter-clockwise on the track `turns` times,
 * drops with a bounce into the pocket ring and ends exactly at the rest angle, in the pocket —
 * where the wheel brings the chosen sector.
 */
export function ballAt(t: number, turns: number) {
  const p = Math.min(Math.max(t, 0), 1);
  const angle = BALL_REST_ANGLE + turns * TURN * (1 - easeOutCubic(p));
  let radius = BALL_TRACK;
  if (p < 0.06) radius = BALL_POCKET + (BALL_TRACK - BALL_POCKET) * (p / 0.06);
  else if (p > 0.62)
    radius =
      BALL_TRACK -
      (BALL_TRACK - BALL_POCKET) *
        easeOutBounce(Math.min((p - 0.62) / 0.28, 1));
  return { angle, radius };
}
