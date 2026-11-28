const assert = require("node:assert/strict");
const path = require("node:path");
const { test } = require("node:test");
const { audioLaunch } = require("./open-files.cjs");

test("the Explorer play action accepts audio paths with spaces", () => {
  assert.deepEqual(audioLaunch(["--cadence-play", "Night Bus.flac"], __dirname), {
    paths: [path.join(__dirname, "Night Bus.flac")],
    action: "play",
  });
});

test("normal file opening leaves autoplay up to the user's preference", () => {
  assert.deepEqual(audioLaunch(["track.mp3", "notes.txt"], __dirname), {
    paths: [path.join(__dirname, "track.mp3")],
    action: "open",
  });
});

test("the Explorer queue action carries all selected audio paths without requesting playback", () => {
  assert.deepEqual(audioLaunch(["--cadence-queue", "Night Bus.flac", "Copper Wire.wav", "notes.txt"], __dirname), {
    paths: [path.join(__dirname, "Night Bus.flac"), path.join(__dirname, "Copper Wire.wav")],
    action: "queue",
  });
});
