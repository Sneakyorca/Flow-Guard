/**
 * Plain-language feedback for one step while someone types it in the flow builder.
 * Mirrors the phrasings the worker's heuristic resolver understands
 * (apps/worker/src/resolvers/heuristic.ts), so the hint says what a run will actually do.
 */
export type StepHintKind = "goto" | "click" | "type" | "check" | "url" | "press" | "submit" | "unknown" | "empty";

export interface StepHint {
  kind: StepHintKind;
  /** One short sentence: what Oluso will do with this step, or how to fix it. */
  text: string;
  /** False when the step probably won't be understood. */
  ok: boolean;
}

const quoted = (s: string) => s.match(/["“'‘]([^"”'’]+)["”'’]/)?.[1];
const trimTarget = (s: string) => s.replace(/^(?:on\s+)?(?:the\s+)?/i, "").replace(/[.]$/, "").trim();

/** One clause ("and then" splits are handled by the caller showing the first verb). */
export function stepHint(raw: string): StepHint {
  const c = raw.trim().replace(/[.]$/, "");
  if (!c) return { kind: "empty", ok: true, text: "Start with what a customer does: Click, Type, Check or Go to." };
  let m: RegExpMatchArray | null;

  if ((m = c.match(/^(?:press|hit|tap)\s+(?:the\s+)?(enter|return|tab|escape|esc|space|backspace|delete|arrow down|arrow up)(?:\s+key)?\b/i))) {
    return { kind: "press", ok: true, text: `Presses the ${m[1].toLowerCase()} key.` };
  }
  if ((m = c.match(/^(?:navigate|go|browse)\s+(?:to\s+)?(.+)$|^(?:open|visit|load)\s+(.+)$/i))) {
    const target = (m[1] ?? m[2]).trim();
    if (/(https?:\/\/\S+|^\/\S*)/.test(target) || /^["“']?\//.test(target)) return { kind: "goto", ok: true, text: `Opens ${target.replace(/^["“']|["”']$/g, "")}.` };
    // "Open the menu" is a click, not a page.
    if (/^open\b/i.test(c)) return { kind: "click", ok: true, text: `Clicks the thing that best matches “${trimTarget(target)}”.` };
    return { kind: "goto", ok: false, text: "Give a page address, like “Go to /pricing” or a full https:// link." };
  }
  if (/\b(?:url|address|location)\b.*?\b(?:contains?|includes?|is|equals?|ends with|matches)\s+(.+)$/i.test(c)) {
    return { kind: "url", ok: true, text: "Fails the run if the page address doesn’t match." };
  }
  if (/^(?:assert|verify|check|confirm|expect|ensure|make sure|see|wait for|should see)\b/i.test(c) || /\b(?:is|are)\s+(?:visible|shown|displayed|listed|present)\b|\bappears?\b|\bin the list\b/i.test(c)) {
    const text = quoted(c);
    // "Check the newsletter box" is a click on a checkbox, like the resolver treats it.
    if (!text && /^check\s+(?:the\s+)?\S+\s+(?:box|checkbox)\b/i.test(c)) return { kind: "click", ok: true, text: "Ticks that checkbox." };
    return text
      ? { kind: "check", ok: true, text: `Waits for “${text}” on the page, and fails the run if it never shows.` }
      : { kind: "check", ok: false, text: "Put the exact words in quotes, like: Check that “Order confirmed” is visible." };
  }
  if ((m = c.match(/^(?:type|enter|input|write|put)\s+(["“'‘].+?["”'’]|\S+)\s+(?:into|in|on)\s+(.+)$/i))) {
    const value = m[1].replace(/^["“'‘]|["”'’]$/g, "");
    const field = trimTarget(m[2]).replace(/\s+and\s+(?:press|hit).*$/i, "");
    const tail = /\band\s+(?:press|hit)\s+enter\b/i.test(c) ? " Then presses Enter." : "";
    const v = /^\{\{.+\}\}$/.test(value) ? `a fresh ${value.replace(/[{}]/g, "").replace(/_/g, " ")}` : `“${value}”`;
    return { kind: "type", ok: true, text: `Types ${v} into the ${field.replace(/\s+field$/i, "")} field.${tail}` };
  }
  if ((m = c.match(/^(?:fill(?:\s+in|\s+out)?|set|complete)\s+(.+?)\s+(?:with|to|as)\s+(.+)$/i))) {
    return { kind: "type", ok: true, text: `Types ${m[2].trim()} into ${trimTarget(m[1])}.` };
  }
  if (/^(?:type|enter|input|write|search(?:\s+for)?)\s+/i.test(c)) {
    return { kind: "type", ok: false, text: "Say which field, like: Type “ada@example.com” into the email field." };
  }
  if (/^submit\b/i.test(c)) return { kind: "submit", ok: true, text: "Clicks the form’s submit button, or presses Enter." };
  if ((m = c.match(/^(?:click|tap|press|select|choose|pick|toggle|tick|check|hit)\s+(?:on\s+)?(.+)$/i))) {
    const t = quoted(m[1]);
    return { kind: "click", ok: true, text: t ? `Clicks the button or link that says “${t}”.` : `Clicks the thing that best matches “${trimTarget(m[1])}”. Quoting the exact words is more reliable.` };
  }
  return { kind: "unknown", ok: false, text: "Oluso may not understand this. Start with Click, Type … into …, Check that “…” is visible, or Go to." };
}

/** Starting points offered in the builder. Each is a real, runnable flow shape. */
export const FLOW_TEMPLATES: Array<{ id: string; label: string; name: string; hint: string; steps: string[] }> = [
  {
    id: "checkout",
    label: "Shop checkout",
    name: "Checkout to payment",
    hint: "Stops when the payment window opens. Nothing is paid.",
    steps: ["Click “Shop”", "Click “Add to cart”", "Click “Checkout”", "Type {{random_email}} into the email field", "Click “Pay now”", "Check that “Paystack” is visible"],
  },
  {
    id: "signup",
    label: "SaaS signup",
    name: "Signup",
    hint: "Uses a fresh email address on every run.",
    steps: ["Click “Sign up”", "Type {{random_email}} into the email field", "Type “a-long-test-password-42” into the password field and press Enter", "Check that “Welcome” is visible"],
  },
  {
    id: "login",
    label: "Login",
    name: "Login",
    hint: "Use a test account, not your own.",
    steps: ["Click “Log in”", "Type “test@yourshop.com” into the email field", "Type “your-test-password” into the password field and press Enter", "Check the URL contains /dashboard"],
  },
  {
    id: "contact",
    label: "Contact form",
    name: "Contact form",
    hint: "Good for agencies and service businesses.",
    steps: ["Go to /contact", "Type “Oluso test” into the name field", "Type {{random_email}} into the email field", "Click “Send”", "Check that “Thank you” is visible"],
  },
];

/** Verb starters shown as one-tap suggestions under the step list. */
export const STEP_STARTERS: Array<{ label: string; text: string }> = [
  { label: "Click", text: "Click “”" },
  { label: "Type into a field", text: "Type “” into the  field" },
  { label: "Check text is visible", text: "Check that “” is visible" },
  { label: "Go to a page", text: "Go to /" },
  { label: "Check the URL", text: "Check the URL contains /" },
];
