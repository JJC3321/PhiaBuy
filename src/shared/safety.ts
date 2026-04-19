/**
 * Safety guards to prevent the agent from completing purchases automatically.
 * These are HARDCODED and never overridden by the LLM.
 */

// Selectors that the agent must NEVER click
const BLOCKED_SELECTOR_PATTERNS = [
  // Amazon
  '[name="placeYourOrder1"]',
  '#submitOrderButtonId',
  '#bottomSubmitOrderButtonId',
  'input[value="Place your order"]',
  '[data-feature-id="placeOrderButton"]',
  // Generic patterns
  'button[type="submit"][class*="place-order"]',
  'button[type="submit"][class*="placeOrder"]',
  '[data-action="place-order"]',
  '[data-action="placeOrder"]',
  '[data-testid="place-order"]',
  '[data-testid="placeOrder"]',
];

// Text patterns in buttons that should never be auto-clicked
const BLOCKED_BUTTON_TEXT_PATTERNS = [
  /place\s*(your\s*)?order/i,
  /complete\s*purchase/i,
  /submit\s*order/i,
  /confirm\s*and\s*pay/i,
  /pay\s*now/i,
  /finalize\s*order/i,
  /complete\s*order/i,
];

/**
 * Check if a CSS selector is blocked by safety rules.
 */
export function isSelectorBlocked(selector: string): boolean {
  return BLOCKED_SELECTOR_PATTERNS.some(
    (pattern) => selector.toLowerCase().includes(pattern.toLowerCase())
  );
}

/**
 * Check if an element's text content matches blocked patterns.
 */
export function isButtonTextBlocked(text: string): boolean {
  return BLOCKED_BUTTON_TEXT_PATTERNS.some((pattern) => pattern.test(text));
}

/**
 * Check if a given DOM element should be blocked from clicking.
 * This runs in the content script context where we have access to the DOM.
 */
export function isElementBlocked(element: Element): boolean {
  // Check against blocked selectors
  for (const selector of BLOCKED_SELECTOR_PATTERNS) {
    try {
      if (element.matches(selector)) return true;
    } catch {
      // Invalid selector, skip
    }
  }

  // Check button text
  const text = element.textContent?.trim() ?? '';
  if (isButtonTextBlocked(text)) return true;

  // Check aria-label
  const ariaLabel = element.getAttribute('aria-label') ?? '';
  if (isButtonTextBlocked(ariaLabel)) return true;

  // Check value (for input buttons)
  const value = (element as HTMLInputElement).value ?? '';
  if (isButtonTextBlocked(value)) return true;

  return false;
}

/**
 * Validate a price is within the user's max spend limit.
 */
export function isPriceWithinLimit(
  priceStr: string,
  maxSpend: number | null
): boolean {
  if (maxSpend === null) return true;
  const price = parseFloat(priceStr.replace(/[^0-9.]/g, ''));
  if (isNaN(price)) return true; // Can't parse, let confirmation gate handle it
  return price <= maxSpend;
}
