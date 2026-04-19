import { handleContentMessage } from './messages';
import { restoreState, getState, resetState } from './state';
import { KEEPALIVE_ALARM_NAME, KEEPALIVE_INTERVAL_MINUTES } from '../shared/constants';

/**
 * Safely send a message to a tab, handling cases where the extension context
 * is invalidated or the tab is no longer available.
 */
function safeSendMessageTab(tabId: number, message: unknown): void {
  try {
    if (!chrome.runtime?.id) {
      console.warn('[PhiaBuy BG] Extension context invalidated, cannot send message to tab');
      return;
    }
    chrome.tabs.sendMessage(tabId, message, () => {
      if (chrome.runtime.lastError) {
        console.log('[PhiaBuy BG] Tab message failed:', chrome.runtime.lastError.message);
      }
    });
  } catch (e) {
    console.warn('[PhiaBuy BG] Failed to send message to tab:', e);
  }
}

console.log('[PhiaBuy] Service worker starting');

// ── Restore state on SW restart ──

restoreState().then(() => {
  console.log('[PhiaBuy] State restored:', getState().status);
});

// ── Message listener ──

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  return handleContentMessage(message, sender, sendResponse);
});

// ── Keepalive alarm ──
// MV3 service workers are killed after ~30s of inactivity.
// We use an alarm to keep alive during active sessions.

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === KEEPALIVE_ALARM_NAME) {
    const state = getState();
    if (state.status === 'idle' || state.status === 'done') {
      // No active session, stop keepalive
      chrome.alarms.clear(KEEPALIVE_ALARM_NAME);
    }
    // Otherwise, the alarm firing keeps the SW alive
    console.log('[PhiaBuy] Keepalive ping, status:', state.status);
  }
});

/**
 * Start the keepalive alarm when a session is active.
 */
function ensureKeepalive(): void {
  chrome.alarms.get(KEEPALIVE_ALARM_NAME, (alarm) => {
    if (!alarm) {
      chrome.alarms.create(KEEPALIVE_ALARM_NAME, {
        periodInMinutes: KEEPALIVE_INTERVAL_MINUTES,
      });
    }
  });
}

// Listen for state changes that need keepalive
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'session' || area === 'local') {
    const state = getState();
    if (state.status !== 'idle' && state.status !== 'done') {
      ensureKeepalive();
    }
  }
});

// ── Extension icon click → show overlay ──

chrome.action.onClicked.addListener(async (tab) => {
  // Show overlay and start voice detection in the current tab
  // Note: Extension image is fetched AFTER user gives a command, not before
  if (tab.id) {
    safeSendMessageTab(tab.id, { type: 'TOGGLE_OVERLAY' });
    safeSendMessageTab(tab.id, { type: 'START_LISTENING' });
    // Send current state to the widget (without image - will be set after user command)
    safeSendMessageTab(tab.id, { type: 'UPDATE_WIDGET', state: getState() });
  }
});

// ── Install handler ──

chrome.runtime.onInstalled.addListener((details) => {
  if (details.reason === 'install') {
    chrome.runtime.openOptionsPage();
  }
});
