/**
 * Shared DOM utility helpers used by content script.
 */

/**
 * Wait for an element matching a selector to appear in the DOM.
 */
export function waitForElement(
  selector: string,
  timeout = 5000
): Promise<Element | null> {
  return new Promise((resolve) => {
    const existing = document.querySelector(selector);
    if (existing) {
      resolve(existing);
      return;
    }

    const observer = new MutationObserver(() => {
      const el = document.querySelector(selector);
      if (el) {
        observer.disconnect();
        resolve(el);
      }
    });

    observer.observe(document.body, { childList: true, subtree: true });

    setTimeout(() => {
      observer.disconnect();
      resolve(null);
    }, timeout);
  });
}

/**
 * Wait for navigation / page load to settle.
 */
export function waitForPageLoad(timeout = 10000): Promise<void> {
  return new Promise((resolve) => {
    if (document.readyState === 'complete') {
      // Give a brief moment for dynamic content
      setTimeout(resolve, 500);
      return;
    }

    const onLoad = () => {
      window.removeEventListener('load', onLoad);
      setTimeout(resolve, 500);
    };
    window.addEventListener('load', onLoad);

    setTimeout(() => {
      window.removeEventListener('load', onLoad);
      resolve();
    }, timeout);
  });
}

/**
 * Scroll to an element smoothly.
 */
export function scrollToElement(element: Element): void {
  element.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

/**
 * Get visible text of an element, truncated.
 */
export function getVisibleText(element: Element, maxLength = 100): string {
  const text = element.textContent?.trim() ?? '';
  return text.length > maxLength ? text.slice(0, maxLength) + '…' : text;
}

/**
 * Common selectors for popup/modal close buttons and dismiss links.
 */
const POPUP_CLOSE_SELECTORS = [
  // Generic close buttons (aria-label)
  'button[aria-label="Close"]',
  'button[aria-label="close"]',
  'button[aria-label="Close dialog"]',
  'button[aria-label="Close modal"]',
  'button[aria-label="Dismiss"]',
  '[aria-label="Close"]',
  '[aria-label="close"]',
  '[role="dialog"] button[aria-label="Close"]',
  '[role="dialog"] .close',
  '.modal .close',
  '.modal-close',
  '.popup-close',
  '.overlay-close',
  // Common class patterns
  'button.close-button',
  'button.btn-close',
  'button.dismiss',
  '[class*="close-btn"]',
  '[class*="closeBtn"]',
  '[class*="close_btn"]',
  '[class*="dismiss"]',
  // Klaviyo (common e-commerce email popup)
  '.klaviyo-close-form',
  'button.needsclick.klaviyo-close-form',
  '.klaviyo-popup .close',
  // Shopify popups
  '.popup-overlay .close',
  '.modal-overlay .close',
  // Gamified / spin-to-win popups
  '[class*="wheel"] [class*="close"]',
  '[class*="spin"] [class*="close"]',
  '[class*="game"] [class*="close"]',
  '[class*="coupon"] [class*="close"]',
  '[class*="prize"] [class*="close"]',
  '[class*="wheel"] button',
  '[class*="spin"] button[aria-label]',
  // Common popup widget providers
  '[class*="omnisend"] [class*="close"]',
  '[class*="privy"] [class*="close"]',
  '[class*="justuno"] [class*="close"]',
  '[class*="optinmonster"] [class*="close"]',
  '[class*="wheelio"] [class*="close"]',
  '[class*="spinwheel"] [class*="close"]',
  '[class*="optin"] [class*="close"]',
  // iframes and embedded popups
  'iframe[class*="popup"]',
  // Generic X / × close buttons inside dialogs
  '[role="dialog"] button:has(svg)',
];

/**
 * Text patterns for "dismiss" / "no thanks" links inside popups.
 */
const POPUP_DISMISS_TEXT = [
  /^no,?\s*thanks?$/i,
  /^no\s*thank\s*you$/i,
  /^dismiss$/i,
  /^close$/i,
  /^not?\s*now$/i,
  /^maybe\s*later$/i,
  /^skip$/i,
  /^cancel$/i,
  /^i('|')m\s*not\s*interested$/i,
  /^decline$/i,
  /^no\s*discount/i,
  /^i\s*don.?t\s*want/i,
  /^continue\s*(without|browsing|shopping)/i,
  /^exit$/i,
];

/**
 * Overlay container selector — covers standard + gamified popup wrappers.
 */
const OVERLAY_SELECTOR = [
  '[role="dialog"]',
  '[role="alertdialog"]',
  '.modal',
  '.popup',
  '.overlay',
  '[class*="modal"]',
  '[class*="popup"]',
  '[class*="overlay"]',
  '[class*="wheel"]',
  '[class*="spin"]',
  '[class*="coupon"]',
  '[class*="optin"]',
  '[class*="lightbox"]',
  '[class*="interstitial"]',
  '[class*="newsletter"]',
  '[class*="signup"]',
  '[class*="subscribe"]',
].join(', ');

/**
 * Check if an element is currently visible on screen.
 */
function isElementVisible(el: Element): boolean {
  const style = window.getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') return false;
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

/**
 * Check whether an element (or its only-child SVG) looks like a close icon.
 */
function hasCloseIcon(el: Element): boolean {
  const text = (el.textContent?.trim() ?? '').slice(0, 10);
  // Single-char × / X / ✕ / ✖ / ✗ / ╳
  if (/^[×xX✕✖✗╳]$/.test(text)) return true;

  const ariaLabel = (el.getAttribute('aria-label') ?? '').toLowerCase();
  if (/close|dismiss|exit/i.test(ariaLabel)) return true;

  const title = (el.getAttribute('title') ?? '').toLowerCase();
  if (/close|dismiss|exit/i.test(title)) return true;

  // Check for SVG that is likely a close icon (small viewBox, or path-based X)
  const svg = el.querySelector('svg') ?? (el.tagName === 'svg' ? el : null);
  if (svg) {
    const paths = svg.querySelectorAll('path, line');
    // Most close-icon SVGs have 1-2 paths/lines
    if (paths.length > 0 && paths.length <= 4) return true;
  }

  return false;
}

/**
 * Detect whether a full-screen or semi-transparent overlay is blocking the page.
 * Returns both the backdrop element and the inner modal content box if found.
 */
function findBlockingOverlay(): { backdrop: HTMLElement; modal: HTMLElement | null } | null {
  const candidates = document.querySelectorAll(OVERLAY_SELECTOR);
  const vw = window.innerWidth;
  const vh = window.innerHeight;

  // Sort by z-index descending so we find the top-most overlay first
  const sorted = Array.from(candidates).map((el) => {
    const style = window.getComputedStyle(el);
    return { el: el as HTMLElement, style, z: parseInt(style.zIndex, 10) || 0 };
  }).sort((a, b) => b.z - a.z);

  for (const { el, style } of sorted) {
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') continue;
    const rect = el.getBoundingClientRect();
    if (rect.width < 80 || rect.height < 80) continue;

    const isFixed = style.position === 'fixed' || style.position === 'absolute';
    const highZ = parseInt(style.zIndex, 10) > 100;
    const coversScreen = rect.width >= vw * 0.8 && rect.height >= vh * 0.8;
    const hasDarkBg = /rgba?\(\s*\d{1,2}\s*,\s*\d{1,2}\s*,\s*\d{1,2}/.test(style.backgroundColor)
      || parseFloat(style.opacity) < 1;

    if (highZ || isFixed || coversScreen || hasDarkBg) {
      // Try to find the inner modal content (a smaller child box)
      let modal: HTMLElement | null = null;
      for (const child of el.children) {
        const cr = child.getBoundingClientRect();
        if (cr.width >= 100 && cr.height >= 100 && cr.width < vw * 0.95) {
          const cs = window.getComputedStyle(child);
          if (cs.display !== 'none' && cs.visibility !== 'hidden') {
            modal = child as HTMLElement;
            break;
          }
        }
      }
      return { backdrop: el, modal };
    }
  }
  return null;
}

/**
 * Find a close button by position — looks for small clickable elements in the
 * top-right corner of the given container (typical close button location).
 */
function findCloseButtonByPosition(container: HTMLElement): HTMLElement | null {
  const containerRect = container.getBoundingClientRect();
  const clickables = container.querySelectorAll('button, a, [role="button"], span, div');
  let bestCandidate: HTMLElement | null = null;
  let bestScore = Infinity;

  for (const el of clickables) {
    if (!isElementVisible(el)) continue;
    const rect = el.getBoundingClientRect();
    // Must be a small element (close buttons are usually < 60×60)
    if (rect.width > 60 || rect.height > 60 || rect.width < 8 || rect.height < 8) continue;

    // Check if it's near the top-right corner of the container
    const distRight = Math.abs(rect.right - containerRect.right);
    const distTop = Math.abs(rect.top - containerRect.top);
    const score = distRight + distTop;

    // Must be within 80px of the top-right corner
    if (distRight < 80 && distTop < 80 && score < bestScore) {
      // Extra confidence: check for close-icon traits or cursor pointer
      const cs = window.getComputedStyle(el);
      const looksClickable = cs.cursor === 'pointer'
        || el.tagName === 'BUTTON'
        || el.getAttribute('role') === 'button'
        || hasCloseIcon(el);

      if (looksClickable) {
        bestCandidate = el as HTMLElement;
        bestScore = score;
      }
    }
  }

  return bestCandidate;
}

/**
 * Try clicking outside the modal content (on the backdrop) to dismiss it.
 */
function clickOutsideModal(backdrop: HTMLElement, modal: HTMLElement | null): boolean {
  const modalRect = modal?.getBoundingClientRect();
  const backdropRect = backdrop.getBoundingClientRect();

  // Click coordinates: just outside the modal content or in the backdrop margin
  let clickX: number;
  let clickY: number;

  if (modalRect) {
    // Click 20px to the left of the modal, vertically centered
    clickX = Math.max(backdropRect.left + 10, modalRect.left - 20);
    clickY = modalRect.top + modalRect.height / 2;
  } else {
    // No identifiable inner modal — click near the edge of the backdrop
    clickX = backdropRect.left + 10;
    clickY = backdropRect.top + 10;
  }

  // Dispatch a real-ish click at that position
  const target = document.elementFromPoint(clickX, clickY);
  if (target && target !== document.documentElement && target !== document.body) {
    // Only click if the target looks like a backdrop (not interactive content)
    const tag = target.tagName.toLowerCase();
    const isBackdrop = tag === 'div' || tag === 'section' || tag === 'aside';
    if (isBackdrop) {
      target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: clickX, clientY: clickY }));
      return true;
    }
  }
  // Fallback: click the backdrop element directly
  backdrop.click();
  return true;
}

/**
 * Try to dismiss any visible popups/modals/overlays that are blocking the page.
 * Returns true if a popup was found and dismissed.
 */
export async function dismissPopups(): Promise<boolean> {
  const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

  // Strategy 1: Click known close-button selectors
  for (const selector of POPUP_CLOSE_SELECTORS) {
    try {
      const btn = document.querySelector(selector);
      if (btn && isElementVisible(btn)) {
        console.log('[PhiaBuy] Dismissing popup via selector:', selector);
        (btn as HTMLElement).click();
        await delay(350);
        return true;
      }
    } catch {
      // Invalid selector or click failed, continue
    }
  }

  // Strategy 2: Find a blocking overlay and look for close / dismiss elements inside it
  const result = findBlockingOverlay();
  if (!result) return false;

  const { backdrop, modal } = result;
  const searchRoot = modal ?? backdrop;

  // 2a: Scan interactive elements inside the overlay for close-like traits
  const clickables = searchRoot.querySelectorAll('button, a, [role="button"], span');
  for (const btn of clickables) {
    if (!isElementVisible(btn)) continue;
    const text = (btn.textContent?.trim() ?? '').slice(0, 60);

    // Close icon detection (×, SVG, aria-label)
    if (hasCloseIcon(btn)) {
      console.log('[PhiaBuy] Dismissing popup via close icon');
      (btn as HTMLElement).click();
      await delay(350);
      return true;
    }

    // "No, thanks" type dismiss text
    if (POPUP_DISMISS_TEXT.some((p) => p.test(text))) {
      console.log('[PhiaBuy] Dismissing popup via dismiss text:', text);
      (btn as HTMLElement).click();
      await delay(350);
      return true;
    }
  }

  // Strategy 3: Position-based detection — find close button in top-right corner
  const positionalBtn = findCloseButtonByPosition(searchRoot as HTMLElement);
  if (positionalBtn) {
    console.log('[PhiaBuy] Dismissing popup via top-right position button');
    positionalBtn.click();
    await delay(350);
    return true;
  }

  // Also check the backdrop itself (close button may be outside modal content)
  if (modal) {
    const backdropBtn = findCloseButtonByPosition(backdrop);
    if (backdropBtn) {
      console.log('[PhiaBuy] Dismissing popup via backdrop position button');
      backdropBtn.click();
      await delay(350);
      return true;
    }
  }

  // Strategy 4: Click outside the modal (backdrop click)
  if (modal) {
    console.log('[PhiaBuy] Dismissing popup via backdrop click');
    clickOutsideModal(backdrop, modal);
    await delay(500);
    // Verify it actually dismissed
    if (!findBlockingOverlay()) return true;
  }

  // Strategy 5: Press Escape key
  console.log('[PhiaBuy] Dismissing popup via Escape key');
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true }));
  document.dispatchEvent(new KeyboardEvent('keyup', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true }));
  await delay(500);
  if (!findBlockingOverlay()) return true;

  // Strategy 6: Force-hide the overlay via inline style as a nuclear option
  console.log('[PhiaBuy] Force-hiding overlay via style');
  backdrop.style.setProperty('display', 'none', 'important');
  // Also remove any body scroll lock
  document.body.style.removeProperty('overflow');
  document.documentElement.style.removeProperty('overflow');
  return true;
}
