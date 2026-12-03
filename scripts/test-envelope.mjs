import assert from "node:assert/strict";
import { build } from "esbuild";

// Bundle the real scene module (with zod and the default envelope JSON) and test it in Node.
const out = await build({
  entryPoints: [new URL("../src/newsletter/scene.ts", import.meta.url).pathname],
  bundle: true,
  format: "esm",
  platform: "node",
  write: false,
});
const { parseScene, initialScene, makeItem, footprint, unitFor } = await import(
  `data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString("base64")}`
);

// default envelope: the brief's sample set
assert.equal(initialScene.version, 2);
const kinds = initialScene.items.map((i) => i.kind);
assert.ok(kinds.includes("letter"));
assert.equal(kinds.filter((k) => k === "sticker").length, 2);
assert.ok(kinds.includes("image") && kinds.includes("note") && kinds.includes("ticket"));
assert.ok(
  initialScene.items.some((i) => i.interaction === "unfold"),
  "a folded letter",
);
assert.equal(
  new Set(initialScene.items.map((i) => i.order)).size,
  initialScene.items.length,
  "unique reveal order",
);

// round trips and isolation
assert.deepEqual(parseScene(JSON.parse(JSON.stringify(initialScene))), initialScene);
const clone = parseScene(initialScene);
clone.items[0].title = "Changed";
assert.notEqual(clone.items[0].title, initialScene.items[0].title);
assert.equal(parseScene({ ...initialScene, items: [] }).items.length, 0);

// all three image reference forms are accepted
for (const image of [
  "data:image/png;base64,iVBORw0KGgo=",
  "asset:img-abc-123",
  "/envelope-assets/img-abc.webp",
]) {
  const s = structuredClone(initialScene);
  s.items[0].image = image;
  assert.equal(parseScene(s).items[0].image, image);
}

// new objects from the editor are valid
for (const kind of ["letter", "note", "card", "image", "sticker", "ticket"]) {
  const s = structuredClone(initialScene);
  s.items.push(makeItem(kind, s));
  parseScene(s);
}

// geometry helpers
const letter = initialScene.items.find((i) => i.interaction === "unfold");
assert.equal(footprint(letter).h, (letter.h / 2) * letter.scale);
assert.equal(footprint(letter, { folded: false }).h, letter.h * letter.scale);
assert.ok(unitFor(390, 780) >= 0.5 && unitFor(1440, 900) <= 1.3);

// invalid or unsafe input is rejected
const bad = [
  (s) => (s.items[0].x = NaN),
  (s) => (s.items[0].x = 120),
  (s) => (s.items[0].scale = -1),
  (s) => (s.items[0].kind = "unknown"),
  (s) => (s.items[0].interaction = "execute"),
  (s) => (s.items[0].image = "javascript:alert(1)"),
  (s) => (s.items[0].image = "data:image/svg+xml;base64,PHN2Zz4="),
  (s) => (s.items[0].image = "/envelope-assets/../../secret.png"),
  (s) => (s.items[0].image = "https://example.com/x.png"),
  (s) => (s.items[0].id = s.items[1].id),
  (s) => ((s.items[0].text = undefined), (s.items[0].body = null)),
  (s) => (s.version = 1),
  (s) => (s.surfaceColor = "url(https://example.com)"),
  (s) => (s.envelope.color = "red"),
  (s) =>
    (s.items = Array.from({ length: 61 }, (_, i) => ({
      ...s.items[0],
      id: `x${i}`,
    }))),
];
for (const mutate of bad) {
  const s = structuredClone(initialScene);
  mutate(s);
  assert.throws(() => parseScene(s));
}
assert.throws(() => parseScene(null));

console.log(
  `Envelope: default scene, round trips, editor templates and ${bad.length} invalid inputs passed.`,
);
