import { mountWidget, toggleWidget, showOverlay } from './overlay';
import { handleServiceWorkerMessage } from './messages';

console.log('[PhiaBuy] Content script loaded');

// Detect if we're running inside an iframe (e.g. the Uniqlo iframe in the overlay)
let isInIframe = false;
try { isInIframe = window.self !== window.top; } catch { isInIframe = true; }

// Guard: bail early if extension context is already invalidated (stale content script)
if (!chrome.runtime?.id) {
  console.warn('[PhiaBuy] Extension context invalidated, skipping initialization');
} else if (isInIframe) {
  // Inside an iframe: only set up message listener for DOM snapshots & action execution.
  // Do NOT mount the overlay widget — it belongs in the top frame only.
  console.log('[PhiaBuy] Running inside iframe, skipping overlay mount');
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (!chrome.runtime?.id) return false;
    return handleServiceWorkerMessage(message, sender, sendResponse);
  });
} else {
  // Top frame: full initialization with overlay + message listener
  mountWidget();

  // Listen for close-overlay event dispatched by the widget's close button
  window.addEventListener('phiabuy-close-overlay', () => {
    toggleWidget();
  });

  // Listen for show-overlay event dispatched by the widget when session is active after navigation
  window.addEventListener('phiabuy-show-overlay', () => {
    showOverlay();
  });

  // Listen for messages from the service worker
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    // Double-check context is still valid before handling
    if (!chrome.runtime?.id) return false;
    return handleServiceWorkerMessage(message, sender, sendResponse);
  });
}
