import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  BALL_POCKET,
  BALL_REST_ANGLE,
  BALL_TRACK,
  ballAt,
  landingRotation,
  rotationAt,
  sectorAngle,
  sectorStart,
} from "./wheel-geometry.ts";

const TURN = Math.PI * 2;
/** World angle of the middle of sector `index` after rotating the wheel by `rotation`. */
const middleAt = (index: number, count: number, rotation: number) =>
  sectorStart(index, count) + sectorAngle(count) / 2 + rotation;
const sameAngle = (a: number, b: number) =>
  Math.abs(((((a - b) % TURN) + TURN + Math.PI) % TURN) - Math.PI) < 1e-9;

describe("landingRotation", () => {
  it("stops the chosen sector under the top pointer", () => {
    for (const count of [1, 2, 7, 24, 73, 1000])
      for (const index of [0, Math.floor(count / 2), count - 1])
        for (const current of [0, 1.3, -4, 25.7]) {
          const r = landingRotation(current, index, count, 5);
          assert.ok(sameAngle(middleAt(index, count, r), -Math.PI / 2));
        }
  });

  it("always turns clockwise by the extra full turns plus less than one turn", () => {
    const r = landingRotation(10, 3, 24, 6);
    assert.ok(r - 10 >= 6 * TURN && r - 10 < 7 * TURN);
  });
});

describe("rotationAt", () => {
  it("starts at from, ends exactly at to, never overshoots", () => {
    assert.equal(rotationAt(0, 10, 0, 4000), 0);
    assert.equal(rotationAt(0, 10, 4000, 4000), 10);
    assert.equal(rotationAt(0, 10, 9999, 4000), 10);
    assert.ok(rotationAt(0, 10, 2000, 4000) < 10);
    assert.equal(rotationAt(0, 10, 0, 0), 10);
  });
});

describe("ballAt", () => {
  it("starts and ends in the pocket under the pointer, rolls on the track in between", () => {
    const start = ballAt(0, 4);
    const end = ballAt(1, 4);
    assert.equal(start.radius, BALL_POCKET);
    assert.equal(end.radius, BALL_POCKET);
    assert.ok(sameAngle(end.angle, BALL_REST_ANGLE));
    assert.equal(ballAt(0.3, 4).radius, BALL_TRACK);
  });

  it("only ever moves counter-clockwise and stays between pocket and track", () => {
    let previous = ballAt(0, 4).angle;
    for (let i = 1; i <= 200; i++) {
      const { angle, radius } = ballAt(i / 200, 4);
      assert.ok(angle <= previous + 1e-12);
      assert.ok(radius >= BALL_POCKET - 1e-9 && radius <= BALL_TRACK + 1e-9);
      previous = angle;
    }
  });
});
