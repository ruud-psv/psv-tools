import { test } from "node:test";
import assert from "node:assert/strict";
import { nextSeatRebuild, type SeatRebuild } from "./seat-rebuild";

const NOW = "2026-12-10T10:00:00.000Z";
const idle = { rows: 0, reachedEnd: false, reset: false };
const end = (rows = 10) => ({ rows, reachedEnd: true, reset: false });
const reset = { rows: 0, reachedEnd: false, reset: true };

test("zonder verversing geen opbouw", () => {
  assert.deepEqual(nextSeatRebuild(null, true, end(), end(), NOW), { rebuild: null, publish: false });
});

test("een verversing bij een complete stand begint een opbouw", () => {
  const step = nextSeatRebuild(null, true, end(5), reset, NOW);
  assert.equal(step.publish, false);
  assert.deepEqual(step.rebuild, { manifests: false, sales: true, startedAt: NOW, read: 5 });
});

test("bij de eerste vulling geen aparte opbouw", () => {
  assert.deepEqual(nextSeatRebuild(null, false, idle, reset, NOW), { rebuild: null, publish: false });
});

test("de opbouw loopt door tot de ververste stroom bij is, en wordt dan live", () => {
  const busy: SeatRebuild = { manifests: false, sales: true, startedAt: NOW, read: 5 };
  const halfway = nextSeatRebuild(busy, true, end(1), { rows: 1000, reachedEnd: false, reset: false }, "later");
  assert.deepEqual(halfway, { rebuild: { ...busy, read: 1006 }, publish: false });

  assert.deepEqual(nextSeatRebuild(halfway.rebuild, true, idle, end(20), "later"), { rebuild: null, publish: true });
});

test("een tweede verversing tijdens de opbouw wacht ook op die stroom", () => {
  const busy: SeatRebuild = { manifests: false, sales: true, startedAt: NOW, read: 0 };
  const step = nextSeatRebuild(busy, true, reset, end(), "later");
  assert.deepEqual(step, { rebuild: { manifests: true, sales: false, startedAt: NOW, read: 10 }, publish: false });
});
