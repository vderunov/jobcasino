import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, describe, it } from "node:test";
import { type Side, spin } from "./roulette.ts";
import {
  candidate,
  closeTestDb,
  openTestDb,
  opportunity,
  resetData,
  runTx,
  skipWithoutDb,
  user,
} from "./test-db.ts";

describe("roulette screen (Postgres)", { skip: skipWithoutDb }, () => {
  let loadRouletteScreen: typeof import("./roulette-store.ts").loadRouletteScreen;
  before(async () => {
    await openTestDb();
    ({ loadRouletteScreen } = await import("./roulette-store.ts"));
  });
  after(closeTestDb);
  beforeEach(resetData);

  it("before a spin: the odds, nothing waiting", async () => {
    await opportunity();
    await opportunity();
    const userId = await user();
    const side: Side = {
      kind: "candidate",
      candidateId: await candidate({ userId }),
    };
    const screen = await loadRouletteScreen(side, userId, "en");
    assert.deepEqual(screen.preview, {
      eligibleCount: 2,
      waitingIntroId: null,
      outOfSpins: false,
    });
    assert.equal(screen.waitingIntro, undefined);
  });

  it("after a spin: shows the request still waiting for an answer", async () => {
    await opportunity();
    const userId = await user();
    const side: Side = {
      kind: "candidate",
      candidateId: await candidate({ userId }),
    };
    const result = await spin(runTx, {
      side,
      actorUserId: userId,
      idempotencyKey: randomUUID(),
    });
    assert.equal(result.kind, "spun");
    const screen = await loadRouletteScreen(side, userId, "en");
    assert.equal(
      screen.preview.waitingIntroId,
      result.kind === "spun" ? result.introId : "",
    );
    assert.equal(screen.waitingIntro?.id, screen.preview.waitingIntroId);
    assert.equal(screen.waitingIntro?.status, "pending");
  });
});
