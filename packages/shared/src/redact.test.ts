// Run: npm test -w @flowguard/shared
import { test } from "node:test";
import assert from "node:assert/strict";
import { isInternalHostname, redactDeep, redactSecrets, scrubUrl } from "./index.js";

test("masks quoted values in sentences about secrets", () => {
  assert.equal(redactSecrets('Type "MyP@ssw0rd!" into the password field'), 'Type "••••••" into the password field');
  assert.equal(redactSecrets("Type “4829” into the PIN box"), "Type “••••••” into the PIN box");
});

test("leaves ordinary steps alone", () => {
  for (const s of ['Click "Pay with card"', 'Click "Add" for "Vitamin C brightening serum"', "Type {{random_email}} into the email field", 'Check that "Order confirmed" is visible']) {
    assert.equal(redactSecrets(s), s);
  }
});

test("masks card numbers, JWTs, bearer tokens and provider keys anywhere", () => {
  assert.match(redactSecrets("Type 4111 1111 1111 1111 into the field"), /••••••/);
  assert.doesNotMatch(redactSecrets("Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.SflKxwRJSMeKKF2QT4fwpM"), /eyJ/);
  assert.doesNotMatch(redactSecrets("leaked sk_live_abcdefghijklmnop"), /sk_live_abc/);
  assert.doesNotMatch(redactSecrets("key github_pat_11ABCDEFG0123456789abcdef"), /github_pat_11/);
});

test("scrubs credential query parameters and keeps the rest", () => {
  assert.equal(scrubUrl("https://x.com/a?token=1&page=2"), "https://x.com/a?token=REDACTED&page=2");
  assert.equal(scrubUrl("https://x.com/a?page=2"), "https://x.com/a?page=2");
  assert.match(redactSecrets("GET https://api.shop.com/cart?session=abc123&item=4 failed"), /session=REDACTED&item=4/);
});

test("redactDeep keeps identifiers and media links working", () => {
  const out = redactDeep({ shareId: "abc", videoUrl: "https://s.co/v.webm?token=signed", steps: [{ instruction: 'Type "hunter22" into the PIN box' }] });
  assert.equal(out.shareId, "abc");
  assert.equal(out.videoUrl, "https://s.co/v.webm?token=signed");
  assert.equal(out.steps[0].instruction, 'Type "••••••" into the PIN box');
});

// Regressions found on a real public replay page (29 Nov 2026).
test("masks the value inside nested quotes in error messages", () => {
  const s = 'Step 1 ("Type "SuperSecret-PW-77" into the password field") failed';
  assert.doesNotMatch(redactSecrets(s), /SuperSecret-PW-77/);
  assert.match(redactSecrets(s), /Type "••••••" into the password field/);
});

test("scrubs network log addresses stored under a `path` field", () => {
  const out = redactDeep({ networkErrors: [{ method: "GET", path: "https://api.example.com/me?token=LEAKY-TOKEN-123&x=1" }] });
  assert.equal(out.networkErrors[0].path, "https://api.example.com/me?token=REDACTED&x=1");
});

test("recognises internal hosts", () => {
  for (const h of ["localhost", "169.254.169.254", "10.0.0.5", "printer.local", "[::1]", "app.internal"]) assert.equal(isInternalHostname(h), true, h);
  for (const h of ["shop.com", "oluso-cyan.vercel.app", "8.8.8.8"]) assert.equal(isInternalHostname(h), false, h);
});

// Values typed into secret fields, however they're written (found by the public replay test).
test("masks a password typed without quotes", () => {
  const out = redactSecrets("Type Hunter2025! into the password field");
  assert.doesNotMatch(out, /Hunter2025/);
  assert.match(out, /into the password field/);
});

test("masks a passphrase with spaces, in steps and inside error messages", () => {
  for (const s of [
    "Type “correct horse battery staple” into the passphrase field",
    'Type "correct horse battery staple" into the password box and press Enter',
    'Step 4 ("Type “correct horse battery staple” into the passphrase field") failed: field disabled',
  ]) assert.doesNotMatch(redactSecrets(s), /horse|battery|staple/, s);
});

test("masks values in other ways of writing the same step", () => {
  for (const s of [
    "Fill the password field with Hunter2025!",
    "Fill in the PIN with 4829",
    "Set the password to “my long secret”",
    "Enter Hunter2025! as the password",
    "type hunter 2025 into the security code field",
  ]) assert.doesNotMatch(redactSecrets(s), /Hunter2025|4829|my long secret|hunter 2025/i, s);
});

test("leaves values typed into ordinary fields, and fresh-value placeholders, alone", () => {
  for (const s of [
    "Type ada@example.com into the email field",
    "Type “Ada Obi” into the name field",
    "Type {{random_password}} into the password field",
    "Fill the coupon field with SAVE10",
  ]) assert.equal(redactSecrets(s), s);
});
