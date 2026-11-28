const assert = require("node:assert/strict");
const { test } = require("node:test");
const { fitBounds } = require("./window-sizing.cjs");

const expanded = { width: 360, height: 400 };

test("fits within a secondary display smaller than the normal minimum", () => {
  const workArea = { x: -320, y: 80, width: 320, height: 370 };
  assert.deepEqual(
    fitBounds({ x: -200, y: 210 }, workArea, { width: 520, height: 760 }, expanded),
    workArea,
  );
});

test("moves a window fully onscreen even when its size is unchanged", () => {
  const workArea = { x: 1920, y: 32, width: 1024, height: 700 };
  assert.deepEqual(
    fitBounds({ x: 2600, y: -10 }, workArea, { width: 460, height: 480 }, expanded),
    { x: 2484, y: 32, width: 460, height: 480 },
  );
});

test("restores the preferred size when the display has room", () => {
  const workArea = { x: -1500, y: -50, width: 1440, height: 900 };
  assert.deepEqual(
    fitBounds({ x: -1300, y: 100 }, workArea, { width: 520, height: 650 }, expanded),
    { x: -1300, y: 100, width: 520, height: 650 },
  );
});

test("keeps the usual minimum size on a display with room for it", () => {
  const workArea = { x: 0, y: 0, width: 1024, height: 768 };
  assert.deepEqual(
    fitBounds({ x: 0, y: 0 }, workArea, { width: 250, height: 240 }, expanded),
    { x: 0, y: 0, width: 360, height: 400 },
  );
});
