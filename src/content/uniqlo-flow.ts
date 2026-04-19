import { isElementBlocked } from '../shared/safety';

export interface StepResult {
  success: boolean;
  detail: string;
}

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function waitFor<T extends Element>(
  query: () => T | null,
  timeoutMs = 10000,
  pollMs = 250
): Promise<T | null> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const el = query();
    if (el) return el;
    await delay(pollMs);
  }
  return null;
}

function isVisible(el: Element): boolean {
  const s = window.getComputedStyle(el);
  if (s.display === 'none' || s.visibility === 'hidden' || s.opacity === '0') return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
}

function clickEl(el: Element): void {
  (el as HTMLElement).scrollIntoView({ block: 'center', behavior: 'smooth' });
  (el as HTMLElement).click();
}

function findButtonByText(texts: RegExp[], root: ParentNode = document): HTMLElement | null {
  const candidates = Array.from(
    root.querySelectorAll<HTMLElement>('button, a, [role="button"], input[type="submit"], input[type="button"]')
  );
  for (const el of candidates) {
    if (!isVisible(el)) continue;
    if ((el as HTMLButtonElement).disabled) continue;
    const text = (el.textContent?.trim() || (el as HTMLInputElement).value?.trim() || '').toLowerCase();
    if (!text) continue;
    if (texts.some((pat) => pat.test(text))) return el;
  }
  return null;
}

/**
 * Click the first matching product tile on the search results page.
 * Uniqlo product detail URLs look like /us/en/products/E<digits>-000 .
 */
export async function pickFirstProduct(): Promise<StepResult> {
  const el = await waitFor(() => {
    const anchors = Array.from(
      document.querySelectorAll<HTMLAnchorElement>('a[href*="/products/"]')
    ).filter((a) => isVisible(a) && /\/products\/E\d+/i.test(a.href));
    return anchors[0] ?? null;
  }, 12000);

  if (!el) {
    return { success: false, detail: 'No product tile found on search results page' };
  }
  clickEl(el);
  return { success: true, detail: `Clicked product: ${el.href.split('?')[0]}` };
}

/**
 * Select the first enabled size option on a product detail page.
 * Uniqlo uses button-style size selectors with short text like "S", "M", "L", or numeric ("28", "30").
 */
export async function selectFirstSize(): Promise<StepResult> {
  const btn = await waitFor(() => {
    const buttons = Array.from(
      document.querySelectorAll<HTMLButtonElement>('button')
    ).filter((b) => isVisible(b) && !b.disabled && b.getAttribute('aria-disabled') !== 'true');

    // Prefer buttons inside containers that mention "size"
    const sized: HTMLButtonElement[] = [];
    const unsized: HTMLButtonElement[] = [];
    for (const b of buttons) {
      const text = (b.textContent?.trim() ?? '').toUpperCase();
      if (!/^(XXS|XS|S|M|L|XL|XXL|XXXL|\d{1,3})$/.test(text)) continue;
      const ancestor = b.closest('[class*="size" i],[data-test*="size" i],[aria-label*="size" i]');
      if (ancestor) sized.push(b);
      else unsized.push(b);
    }
    return sized[0] ?? unsized[0] ?? null;
  }, 8000);

  if (!btn) {
    // Not all products require size selection — don't treat as hard failure.
    return { success: false, detail: 'No size option found (product may not require one)' };
  }
  clickEl(btn);
  return { success: true, detail: `Selected size: ${btn.textContent?.trim()}` };
}

/**
 * Add to Cart text patterns - flexible matching for various e-commerce sites
 */
const ADD_TO_CART_PATTERNS = [
  /add\s*to\s*(cart|bag|shopping\s*(cart|bag)|tote)/i,
  /add\s*to\s*shopping\s*list/i,
  /^add\s*$/i,  // Some sites just have "ADD"
  /^(cart|bag)\s*it$/i,
  /^buy\s*(it|now)?$/i,
  /^purchase$/i,
  /^(add\s*item|add\s*product)$/i,
];

/**
 * Check if text matches add to cart patterns
 */
function isAddToCartText(text: string): boolean {
  if (!text) return false;
  const normalized = text.trim().toLowerCase();
  return ADD_TO_CART_PATTERNS.some(pattern => pattern.test(normalized));
}

/**
 * Find add to cart button using multiple strategies:
 * 1. Uniqlo-specific button ID and name attributes
 * 2. data-testid attributes (modern e-commerce pattern)
 * 3. aria-label attributes
 * 4. Button value attributes (for input[type="button"])
 * 5. Flexible text content matching
 * 6. Generic class-based selectors and formaction attributes
 * 7. Visual element detection using computed styles
 */
function findAddToCartButton(): HTMLElement | null {
  // Strategy 1: Uniqlo-specific button ID and name attributes
  const idSelectors = [
    'button[id*="add-to-cart" i]',
    'button[id*="addToCart" i]',
    'button[id*="addtocart" i]',
    'button[name*="add-to-cart" i]',
    'button[name*="addToCart" i]',
    'button[name*="addtocart" i]',
    'input[id*="add-to-cart" i]',
    'input[id*="addToCart" i]',
  ];
  for (const selector of idSelectors) {
    const btn = document.querySelector<HTMLElement>(selector);
    if (btn && isVisible(btn) && !(btn as HTMLButtonElement).disabled) return btn;
  }

  // Strategy 2: data-testid/data-automation attributes (modern e-commerce)
  const testIdSelectors = [
    '[data-testid*="add-to-cart" i]',
    '[data-testid*="add-to-bag" i]',
    '[data-testid*="add-to-cart-button" i]',
    '[data-testid*="add-to-bag-button" i]',
    '[data-testid*="add-to-cart-btn" i]',
    '[data-testid*="add-to-bag-btn" i]',
    '[data-automation*="add-to-cart" i]',
    '[data-automation*="add-to-bag" i]',
    '[data-qa*="add-to-cart" i]',
    '[data-qa*="add-to-bag" i]',
    '[data-cy*="add-to-cart" i]',
    '[data-cy*="add-to-bag" i]',
    '[data-component="add-to-cart"]',
    '[data-track="add-to-cart"]',
  ];
  for (const selector of testIdSelectors) {
    try {
      const btn = document.querySelector<HTMLElement>(selector);
      if (btn && isVisible(btn) && !(btn as HTMLButtonElement).disabled) return btn;
    } catch {
      // Invalid selector, skip
    }
  }

  // Strategy 3: aria-label attributes
  const ariaSelectors = [
    '[aria-label*="add to cart" i]',
    '[aria-label*="add to bag" i]',
    '[aria-label*="add to shopping bag" i]',
    '[aria-label*="add to shopping cart" i]',
    '[aria-label*="add item to cart" i]',
    '[title*="add to cart" i]',
    '[title*="add to bag" i]',
  ];
  for (const selector of ariaSelectors) {
    try {
      const btn = document.querySelector<HTMLElement>(selector);
      if (btn && isVisible(btn) && !(btn as HTMLButtonElement).disabled) return btn;
    } catch {
      // Invalid selector, skip
    }
  }

  // Strategy 4: Button value attributes (for input[type="button"|"submit"])
  const allInputs = Array.from(document.querySelectorAll<HTMLInputElement>('input[type="button"], input[type="submit"]'));
  for (const input of allInputs) {
    if (!isVisible(input) || input.disabled) continue;
    const value = input.value?.trim() || '';
    if (isAddToCartText(value)) return input;
  }

  // Strategy 5: Broad element search with flexible text matching
  // Search buttons, links, and divs/span styled as buttons
  const allClickables = Array.from(document.querySelectorAll<HTMLElement>(
    'button, a, [role="button"], input[type="button"], input[type="submit"]'
  ));
  
  // Also check common clickable div/span patterns
  const styledButtons = Array.from(document.querySelectorAll<HTMLElement>(
    'div[class*="btn" i], div[class*="button" i], span[class*="btn" i], span[class*="button" i]'
  )).filter(el => {
    const style = window.getComputedStyle(el);
    return style.cursor === 'pointer' && isVisible(el);
  });
  
  const candidates = [...allClickables, ...styledButtons];
  
  for (const btn of candidates) {
    if (!isVisible(btn)) continue;
    if ((btn as HTMLButtonElement).disabled) continue;
    if ((btn as HTMLInputElement).disabled) continue;
    
    const text = btn.textContent?.trim() || '';
    const ariaLabel = btn.getAttribute('aria-label') || '';
    const title = btn.getAttribute('title') || '';
    
    // Check text content
    if (isAddToCartText(text)) return btn;
    // Check aria-label
    if (isAddToCartText(ariaLabel)) return btn;
    // Check title attribute
    if (isAddToCartText(title)) return btn;
  }

  // Strategy 6: Generic selectors for e-commerce buttons
  const genericSelectors = [
    'button[class*="add" i][class*="cart" i]',
    'button[class*="add" i][class*="bag" i]',
    'button[class*="buy" i]',
    'button[class*="purchase" i]',
    'button[class*="atc" i]',  // ATC = Add To Cart
    'a[class*="add" i][class*="cart" i]',
    'a[class*="add" i][class*="bag" i]',
    '[class*="product-form__add" i]',  // Shopify pattern
    '[class*="add-to-cart" i]',
    '[class*="addToCart" i]',
    'button[type="submit"]:not([disabled])',
    'button[formaction*="cart" i]',
    'button[formaction*="bag" i]',
    'button[data-variant-id]',  // Common on product pages
    'button[data-product-id]',
    '#add-to-cart',
    '#addToCart',
    '#add-to-bag',
    '#addToBag',
    '.add-to-cart',
    '.addToCart',
    '.add-to-bag',
    '.addToBag',
    '[id*="AddToCart" i]',
    '[id*="AddToBag" i]',
  ];
  for (const selector of genericSelectors) {
    try {
      const btn = document.querySelector<HTMLElement>(selector);
      if (btn && isVisible(btn) && !(btn as HTMLButtonElement).disabled) {
        // Verify it's not a "Buy Now" / direct purchase button (which might skip cart)
        const text = btn.textContent?.trim().toLowerCase() || '';
        if (!text.includes('buy now') && !text.includes('checkout') && !text.includes('purchase now')) {
          return btn;
        }
      }
    } catch {
      // Invalid selector, skip
    }
  }

  // Strategy 7: Look for buttons near product info sections
  const productSections = document.querySelectorAll('[class*="product" i], [id*="product" i], [class*="pdp" i]');
  for (const section of Array.from(productSections)) {
    const buttons = section.querySelectorAll('button, a[role="button"], input[type="button"]');
    for (const btn of Array.from(buttons)) {
      if (!isVisible(btn) || (btn as HTMLButtonElement).disabled) continue;
      const text = btn.textContent?.trim() || '';
      if (isAddToCartText(text)) return btn as HTMLElement;
    }
  }

  return null;
}

interface VisualDetectionResponse {
  success: boolean;
  found?: boolean;
  x?: number;
  y?: number;
  confidence?: number;
  error?: string;
}

/**
 * Use Gemini Vision API to find the Add to Cart button visually.
 * Sends message to background script to handle the API call.
 */
async function findAddToCartButtonVisual(): Promise<{ element: HTMLElement | null; coordinates: { x: number; y: number } | null }> {
  try {
    // Capture screenshot via background script
    const screenshotResponse = await new Promise<{ success: boolean; dataUrl?: string; error?: string }>((resolve) => {
      chrome.runtime.sendMessage({ type: 'CAPTURE_SCREENSHOT' }, resolve);
    });
    
    if (!screenshotResponse.success || !screenshotResponse.dataUrl) {
      console.log('[PhiaBuy] Screenshot capture failed:', screenshotResponse.error);
      return { element: null, coordinates: null };
    }
    
    // Send screenshot to background for visual analysis
    const result = await new Promise<VisualDetectionResponse>((resolve) => {
      chrome.runtime.sendMessage(
        {
          type: 'VISUAL_DETECTION',
          screenshot: screenshotResponse.dataUrl,
          target: 'Find the "Add to Cart" or "Add to Bag" button on this product page'
        },
        resolve
      );
    });
    
    if (result.success && result.found && result.x !== undefined && result.y !== undefined) {
      // Find element at the specified coordinates
      const { x, y } = result;
      const element = document.elementFromPoint(x, y) as HTMLElement;
      if (element && isVisible(element)) {
        return { element, coordinates: { x, y } };
      }
      return { element: null, coordinates: { x, y } };
    }
    
    return { element: null, coordinates: null };
  } catch (error) {
    console.log('[PhiaBuy] Visual detection failed:', error);
    return { element: null, coordinates: null };
  }
}

/**
 * Click the "Add to Cart" button on a product detail page.
 * Uses multiple detection strategies and falls back to visual detection.
 */
export async function addToCart(): Promise<StepResult> {
  // Strategy 1: DOM-based detection
  let btn = await waitFor(() => findAddToCartButton(), 8000);
  
  // Strategy 2: If DOM detection fails, try visual detection
  if (!btn) {
    console.log('[PhiaBuy] DOM detection failed, trying visual detection...');
    const visualResult = await findAddToCartButtonVisual();
    if (visualResult.element) {
      btn = visualResult.element;
      console.log('[PhiaBuy] Found Add to Cart button via visual detection');
    } else if (visualResult.coordinates) {
      // Click at the visual coordinates
      const { x, y } = visualResult.coordinates;
      const clickEvent = new MouseEvent('click', {
        bubbles: true,
        cancelable: true,
        clientX: x,
        clientY: y,
        view: window
      });
      const target = document.elementFromPoint(x, y);
      if (target) {
        target.dispatchEvent(clickEvent);
        return { success: true, detail: 'Clicked Add to Cart at visual coordinates' };
      }
    }
  }
  
  if (!btn) {
    return { success: false, detail: 'Add to Cart button not found (tried DOM and visual detection)' };
  }
  
  if (isElementBlocked(btn)) {
    return { success: false, detail: 'Add to Cart button matched safety blocklist (unexpected)' };
  }
  
  clickEl(btn);
  return { success: true, detail: 'Clicked Add to Cart' };
}

/**
 * Click the "View cart" button after adding item to cart.
 * This appears in a modal/popup after successful add to cart.
 */
export async function clickViewCart(): Promise<StepResult> {
  const btn = await waitFor(() => {
    // Try aria-label first
    const ariaBtn = document.querySelector<HTMLElement>('[aria-label="View cart"]');
    if (ariaBtn && isVisible(ariaBtn) && !(ariaBtn as HTMLButtonElement).disabled) {
      return ariaBtn;
    }
    // Fallback: text-based search
    return findButtonByText([/^view cart$/i, /^view bag$/i, /^go to cart$/i, /^cart$/i], document);
  }, 8000);

  if (!btn) return { success: false, detail: 'View cart button not found' };
  if (isElementBlocked(btn)) {
    return { success: false, detail: 'View cart button matched safety blocklist' };
  }
  clickEl(btn);
  return { success: true, detail: 'Clicked View Cart' };
}

/**
 * On the cart page, click the "Checkout" / "Proceed to Checkout" button.
 * Safety layer blocks "Place Order" / "Pay Now" so we'll stop at the checkout review page.
 */
export async function clickCheckout(): Promise<StepResult> {
  const btn = await waitFor(
    () => findButtonByText(
      [/^checkout$/i, /^proceed to checkout$/i, /^go to checkout$/i, /^continue to checkout$/i],
      document
    ),
    10000
  );
  if (!btn) return { success: false, detail: 'Checkout button not found on cart page' };
  if (isElementBlocked(btn)) {
    return { success: false, detail: 'Checkout button matched safety blocklist' };
  }
  clickEl(btn);
  return { success: true, detail: 'Clicked Checkout' };
}
