// Run: npm test -w @flowguard/shared
import { test } from "node:test";
import assert from "node:assert/strict";
import { FLOW_TEMPLATES, stepHint } from "./index.js";

test("recognises the phrasings the builder suggests", () => {
  assert.equal(stepHint("Click “Add to cart”").kind, "click");
  assert.equal(stepHint('Type "ada@example.com" into the email field').kind, "type");
  assert.equal(stepHint("Type {{random_email}} into the email field").text, "Types a fresh random email into the email field.");
  assert.equal(stepHint("Check that “Order confirmed” is visible").kind, "check");
  assert.equal(stepHint("Go to /pricing").kind, "goto");
  assert.equal(stepHint("Check the URL contains /thank-you").kind, "url");
  assert.equal(stepHint("Press Enter").kind, "press");
  assert.match(stepHint('Type "x" into the password field and press Enter').text, /Then presses Enter/);
});

test("flags steps a run would probably not understand", () => {
  assert.equal(stepHint("Make the checkout work").ok, false);
  assert.equal(stepHint("Check the order is fine").ok, false);
  assert.equal(stepHint("Type ada@example.com").ok, false);
  assert.equal(stepHint("Go to the pricing page").ok, false);
});

test("treats 'open the menu' as a click and 'check the box' as a tick", () => {
  assert.equal(stepHint("Open the menu").kind, "click");
  assert.equal(stepHint("Check the newsletter box").kind, "click");
});

test("every template step is understood", () => {
  for (const t of FLOW_TEMPLATES) for (const s of t.steps) assert.equal(stepHint(s).ok, true, `${t.id}: ${s}`);
});
