import test from "node:test";
import assert from "node:assert/strict";
import { findDocument, full, valid } from "./scan.ts";

test("Keep the whole image when no edges are visible", () => {
  assert.deepEqual(
    findDocument(new Uint8Array(10000).fill(228), 100, 100),
    full,
  );
});
test("Reject crossed and collapsed corners", () => {
  assert.equal(valid([full[0], full[2], full[1], full[3]]), false);
  assert.equal(valid([full[0], full[0], full[2], full[3]]), false);
});
for (const inverted of [true, false]) {
  test(
    "Find a trapezoid with text on a " +
      (inverted ? "light" : "dark") +
      " background",
    () => {
      const gray = Uint8Array.from({ length: 101 * 101 }, (_, i) => {
        const x = i % 101,
          y = Math.floor(i / 101);
        const inside =
          y >= 10 &&
          y <= 90 &&
          x >= 20 - (y - 10) / 8 &&
          x <= 80 + (y - 10) / 8;
        const ink = y % 10 === 0 && y > 15 && y < 85 && x > 30 && x < 70;
        return (inside && !ink) !== inverted ? 220 : 36;
      });
      assert.deepEqual(findDocument(gray, 101, 101), [
        { x: 0.2, y: 0.1 },
        { x: 0.8, y: 0.1 },
        { x: 0.9, y: 0.9 },
        { x: 0.1, y: 0.9 },
      ]);
    },
  );
}
