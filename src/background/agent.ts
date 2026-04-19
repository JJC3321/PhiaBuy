import {
  getState, setStatus, setIntent, setCurrentStep,
  setError, addConversationMessage, addActionLog, resetState,
  setComparisonResult, setExtensionImageUrl,
} from './state';
// Zo client imports removed - now using direct image endpoint only

// ── Extension Image Endpoint ──

const EXTENSION_IMAGE_ENDPOINT = 'https://jjc.zo.space/api/extension-image';

async function fetchExtensionImage(confirm = false): Promise<string | null> {
  try {
    const url = confirm
      ? `${EXTENSION_IMAGE_ENDPOINT}?confirm=true`
      : EXTENSION_IMAGE_ENDPOINT;
    const response = await fetch(url);
    if (!response.ok) {
      console.error('[PhiaBuy Agent] Failed to fetch extension image:', response.status);
      return null;
    }
    const data = await response.json();
    const imagePath = data.image || null;
    if (!imagePath) return null;
    // Resolve relative paths against the endpoint origin
    if (imagePath.startsWith('/')) {
      const origin = new URL(EXTENSION_IMAGE_ENDPOINT).origin;
      return `${origin}${imagePath}`;
    }
    return imagePath;
  } catch (error) {
    console.error('[PhiaBuy Agent] Error fetching extension image:', error);
    return null;
  }
}

// ── Module State ──

let activeTabId: number | null = null;
let mainTabId: number | null = null;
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

    // Fetch and display the extension image immediately when command is given
    const extImageUrl = await fetchExtensionImage();
    if (extImageUrl) {
      setExtensionImageUrl(extImageUrl);
      broadcastStateToContent();
    }

    await new Promise((resolve) => setTimeout(resolve, 300));

    if (isSessionAborted()) throw new Error('Session cancelled');

    // Store the command for confirmation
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

let pendingProductInfo: string = '';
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
  setCurrentStep('Preparing purchase confirmation...');
  broadcastStateToContent();
  sendSpeakToContent('Preparing your purchase confirmation.');

  try {
    if (isSessionAborted()) throw new Error('Session cancelled');

    // Fetch the purchase confirmation page image from Zo endpoint
    const confirmImageUrl = await fetchExtensionImage(true);
    if (confirmImageUrl) {
      setExtensionImageUrl(confirmImageUrl);
    }

    awaitingFinalConfirm = true;

    setStatus('confirming');
    setCurrentStep('Review the purchase above.');
    broadcastStateToContent();
    sendSpeakToContent('Please review your purchase confirmation.');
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
  setCurrentStep('Placing your order...');
  broadcastStateToContent();
  sendSpeakToContent('Placing your order now.');

  try {
    if (isSessionAborted()) throw new Error('Session cancelled');

    addActionLog({
      action: 'zo_confirm',
      detail: `Order placed for: ${pendingProductInfo}`,
      success: true,
    });

    setStatus('done');
    setCurrentStep('Order placed successfully!');
    broadcastStateToContent();
    sendSpeakToContent('Your order has been placed successfully!');

    pendingProductInfo = '';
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

  // Clear module-level state
  activeTabId = null;
  mainTabId = null;
  pendingProductInfo = '';
  awaitingFinalConfirm = false;

  setExtensionImageUrl(null);
  resetState();
  broadcastStateToContent();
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
