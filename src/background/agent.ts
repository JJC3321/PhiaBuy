import {
  getState, setStatus, setIntent, setCurrentStep,
  setError, addConversationMessage, addActionLog, resetState,
  setComparisonResult, setIframeUrl, setCheckoutScreenshot,
} from './state';
import { disableIframeRules, enableIframeForDomain } from './frame-utils';
import { checkoutViaZo, confirmPurchaseViaZo, uniqloSearchViaZo } from './zo-client';

// ── Module State ──

let activeTabId: number | null = null;
let mainTabId: number | null = null;
let iframeFrameId: number | null = null;
let sessionAborted = false;

export function setActiveTab(tabId: number): void {
  activeTabId = tabId;
  if (!mainTabId) mainTabId = tabId;
}

function createSessionAbort(): void {
  sessionAborted = false;
}

function abortSession(): void {
  sessionAborted = true;
}

function isSessionAborted(): boolean {
  return sessionAborted;
}

// ── Iframe Frame ID Detection ──

/**
 * Wait for an iframe to finish loading in the given tab and return its frameId.
 * Uses chrome.webNavigation.onCompleted to detect when a sub-frame matching
 * `urlMatch` finishes loading.
 */
function waitForIframeFrame(tabId: number, urlMatch: string, timeoutMs = 10000): Promise<number> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      cleanup();
      reject(new Error(`Timed out waiting for iframe matching "${urlMatch}" to load`));
    }, timeoutMs);

    const listener = (details: chrome.webNavigation.WebNavigationFramedCallbackDetails) => {
      if (
        details.tabId === tabId &&
        details.frameId > 0 &&
        details.url.includes(urlMatch)
      ) {
        cleanup();
        resolve(details.frameId);
      }
    };

    const cleanup = () => {
      clearTimeout(timeout);
      chrome.webNavigation.onCompleted.removeListener(listener);
    };

    chrome.webNavigation.onCompleted.addListener(listener);
  });
}

/**
 * Set the iframe src and resolve with the iframe's frameId once it finishes loading.
 * Listener is attached BEFORE the URL is set to avoid missing the onCompleted event.
 */
async function loadIframeAndWait(tabId: number, url: string): Promise<number> {
  const hostMatch = new URL(url).hostname;
  const framePromise = waitForIframeFrame(tabId, hostMatch, 15000);
  setIframeUrl(url);
  broadcastStateToContent();
  return framePromise;
}

// ── Main Session Flow ──

/**
 * Start a new shopping session from a user command.
 * All browsing happens inside the overlay iframe — the user's tab is never navigated.
 */
export async function startSession(command: string): Promise<void> {
  createSessionAbort();

  setStatus('processing');
  setIntent(command);
  setCurrentStep('Starting shopping session...');
  setComparisonResult(null);
  setIframeUrl(null);
  addConversationMessage({ role: 'user', content: command });
  addActionLog({ action: 'start', detail: `New session: ${command}`, success: true });
  broadcastStateToContent();

  const tabId = activeTabId;
  if (!tabId) {
    setError('No active tab found');
    broadcastStateToContent();
    return;
  }

  try {
    setStatus('acting');
    setCurrentStep('Finding product via Zo...');
    broadcastStateToContent();
    sendSpeakToContent('Looking up the product for you. This may take a moment...');

    // Enable iframe header stripping for Uniqlo (root domain so every
    // subdomain — www., checkout., secure., etc. — is covered by one rule).
    await enableIframeForDomain('uniqlo.com');
    await new Promise((resolve) => setTimeout(resolve, 300));

    // ── Step 1: Poll Zo until we get a valid product URL ──
    let productUrl: string | null = null;
    const maxAttempts = 10;
    let attempt = 0;

    while (attempt < maxAttempts && !productUrl) {
      if (isSessionAborted()) throw new Error('Session cancelled');

      attempt++;
      setCurrentStep(`Waiting for Zo... (attempt ${attempt}/${maxAttempts})`);
      broadcastStateToContent();

      try {
        const url = await uniqloSearchViaZo(command);
        // Accept any valid URL Zo returns
        if (url && url.startsWith('http')) {
          productUrl = url;
          break;
        }
      } catch (zoErr) {
        const detail = zoErr instanceof Error ? zoErr.message : 'Zo request failed';
        console.warn('[PhiaBuy Agent] Zo attempt', attempt, 'failed:', detail);
        addActionLog({ action: 'zo_search', detail: `Attempt ${attempt}: ${detail}`, success: false });
      }

      // Wait before retrying
      if (!productUrl && attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 2000));
      }
    }

    if (isSessionAborted()) throw new Error('Session cancelled');

    if (!productUrl) {
      throw new Error('Zo could not find a matching product after multiple attempts. Please try a different search.');
    }

    // Zo gave us a product page — load it directly in the overlay iframe.
    // Add-to-cart happens server-side via POST /checkout when the user confirms.
    addActionLog({ action: 'zo_search', detail: `Zo product URL: ${productUrl}`, success: true });
    setCurrentStep(`Loading product page...`);
    broadcastStateToContent();
    iframeFrameId = await loadIframeAndWait(tabId, productUrl);
    await new Promise((r) => setTimeout(r, 1500));

    if (isSessionAborted()) throw new Error('Session cancelled');

    pendingProductUrl = productUrl;
    pendingProductInfo = command;

    setStatus('confirming');
    setCurrentStep('Product shown below. Say "confirm" to add to cart and checkout, or "cancel" to stop.');
    broadcastStateToContent();
    sendSpeakToContent(`Here's the product. Say "confirm" to add it to your cart and go to checkout, or "cancel" to stop.`);

  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Unknown error';
    if (msg === 'Session cancelled') {
      console.log('[PhiaBuy Agent] Session was cancelled by user');
      return;
    }
    setError(msg);
    broadcastStateToContent();
    sendSpeakToContent(`Sorry, something went wrong: ${msg}`);
  }
}

// ── Pending State for Confirmation ──

let pendingProductUrl: string | null = null;
let pendingProductInfo: string = '';
let pendingCheckoutSessionId: string | null = null;
let awaitingFinalConfirm = false;

// ── Confirmation Handler ──

export async function handleConfirmation(confirmed: boolean): Promise<void> {
  if (!confirmed) {
    await cancelSession();
    return;
  }

  if (awaitingFinalConfirm) {
    await finalizePurchase();
    return;
  }

  await prepareCheckout();
}

async function prepareCheckout(): Promise<void> {
  createSessionAbort();
  setStatus('acting');
  setCurrentStep('Adding to cart via Zo Playwright...');
  broadcastStateToContent();
  sendSpeakToContent('Adding to cart and preparing checkout.');

  try {
    if (!pendingProductUrl) {
      throw new Error('No product URL available.');
    }

    const result = await checkoutViaZo(pendingProductUrl);

    if (isSessionAborted()) throw new Error('Session cancelled');

    if (!result.sessionId || !result.screenshot) {
      throw new Error('Zo checkout did not return a session id or screenshot.');
    }

    console.log('[PhiaBuy Agent] Zo checkout ready:', {
      sessionId: result.sessionId,
      checkoutUrl: result.checkoutUrl,
    });

    addActionLog({
      action: 'zo_checkout',
      detail: `Zo added "${pendingProductInfo}" to cart (session ${result.sessionId})`,
      success: true,
    });

    pendingCheckoutSessionId = result.sessionId;
    awaitingFinalConfirm = true;

    setIframeUrl(null);
    setCheckoutScreenshot(result.screenshot);
    setStatus('confirming');
    setCurrentStep('Review the checkout above. Say "confirm" to place the order, or "cancel" to stop.');
    broadcastStateToContent();
    sendSpeakToContent('Here is your checkout page. Say "confirm" to place the order, or "cancel" to stop.');
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Unknown error';
    if (msg === 'Session cancelled') return;
    addActionLog({ action: 'zo_checkout', detail: msg, success: false });
    setError(msg);
    broadcastStateToContent();
    sendSpeakToContent(`Sorry, I couldn't prepare the checkout: ${msg}`);
  }
}

async function finalizePurchase(): Promise<void> {
  createSessionAbort();
  setStatus('acting');
  setCurrentStep('Placing the order via Zo...');
  broadcastStateToContent();
  sendSpeakToContent('Placing your order now.');

  try {
    if (!pendingCheckoutSessionId) {
      throw new Error('No checkout session available.');
    }

    const result = await confirmPurchaseViaZo(pendingCheckoutSessionId);

    if (isSessionAborted()) throw new Error('Session cancelled');

    if (!result.success) {
      throw new Error(result.message || 'Zo reported the order was not placed.');
    }

    addActionLog({
      action: 'zo_confirm',
      detail: result.orderId ? `Order placed: ${result.orderId}` : (result.message || 'Order placed'),
      success: true,
    });

    setStatus('done');
    setCurrentStep(result.orderId ? `Order placed: ${result.orderId}` : 'Order placed.');
    broadcastStateToContent();
    sendSpeakToContent(
      result.orderId
        ? `Your order is placed. Confirmation number ${result.orderId}.`
        : 'Your order has been placed.'
    );

    pendingProductUrl = null;
    pendingProductInfo = '';
    pendingCheckoutSessionId = null;
    awaitingFinalConfirm = false;
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Unknown error';
    if (msg === 'Session cancelled') return;
    addActionLog({ action: 'zo_confirm', detail: msg, success: false });
    setError(msg);
    broadcastStateToContent();
    sendSpeakToContent(`Sorry, I couldn't place the order: ${msg}`);
  }
}

// ── Cancel Session ──

export async function cancelSession(): Promise<void> {
  abortSession();

  sendStopToContent();
  sendSpeakToContent('Shopping session cancelled.');

  await cleanupIframe();

  // Clear module-level state
  activeTabId = null;
  mainTabId = null;
  iframeFrameId = null;
  pendingProductUrl = null;
  pendingProductInfo = '';
  pendingCheckoutSessionId = null;
  awaitingFinalConfirm = false;

  setCheckoutScreenshot(null);
  resetState();
  broadcastStateToContent();
}

// ── Iframe Helpers ──

let iframeActive = false;

async function cleanupIframe(): Promise<void> {
  if (iframeActive && mainTabId) {
    try {
      chrome.tabs.sendMessage(mainTabId, { type: 'LOAD_IFRAME', url: null }, () => {
        if (chrome.runtime.lastError) { /* ignore */ }
      });
    } catch { /* ignore */ }
  }
  iframeActive = false;
  iframeFrameId = null;
  setIframeUrl(null);
  await disableIframeRules();
}

// ── Communication Helpers ──

function sendStopToContent(): void {
  const targetTabId = mainTabId || activeTabId;
  if (!targetTabId || !chrome.runtime?.id) return;
  try {
    chrome.tabs.sendMessage(targetTabId, { type: 'STOP_SESSION' }, () => {
      if (chrome.runtime.lastError) { /* ignore */ }
    });
  } catch { /* ignore */ }
}

function sendSpeakToContent(text: string): void {
  const targetTabId = mainTabId || activeTabId;
  if (!targetTabId || !chrome.runtime?.id) return;
  try {
    chrome.tabs.sendMessage(targetTabId, { type: 'SPEAK', text }, () => {
      if (chrome.runtime.lastError) {
        console.log('[PhiaBuy Agent] Speak message failed:', chrome.runtime.lastError.message);
      }
    });
  } catch (e) {
    console.warn('[PhiaBuy Agent] Failed to send speak message:', e);
  }
}

function broadcastStateToContent(): void {
  const targetTabId = mainTabId || activeTabId;
  if (!targetTabId || !chrome.runtime?.id) return;
  try {
    chrome.tabs.sendMessage(targetTabId, {
      type: 'UPDATE_WIDGET',
      state: getState(),
    }, () => {
      if (chrome.runtime.lastError) {
        console.log('[PhiaBuy Agent] Broadcast state failed:', chrome.runtime.lastError.message);
      }
    });
  } catch (e) {
    console.warn('[PhiaBuy Agent] Failed to broadcast state:', e);
  }
}
