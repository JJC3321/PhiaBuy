import type { SessionState, SessionStatus, ActionLogEntry, CartItem, ConversationMessage, TaskPlan, TaskStep, ComparisonResult } from '../shared/types';
import { STORAGE_KEY_SESSION, SESSION_TIMEOUT_MS } from '../shared/constants';

// ── Default state ──

function createDefaultState(): SessionState {
  return {
    status: 'idle',
    intent: null,
    currentStep: null,
    cartItems: [],
    conversationHistory: [],
    actionLog: [],
    startedAt: null,
    lastActivityAt: null,
    error: null,
    taskPlan: null,
    comparisonResult: null,
    iframeUrl: null,
    checkoutScreenshot: null,
  };
}

// ── In-memory state (fast access) ──

let currentState: SessionState = createDefaultState();

// ── Public API ──

export function getState(): SessionState {
  return { ...currentState };
}

export function getStatus(): SessionStatus {
  return currentState.status;
}

export function setStatus(status: SessionStatus): void {
  currentState.status = status;
  currentState.lastActivityAt = Date.now();
  if (status !== 'idle' && !currentState.startedAt) {
    currentState.startedAt = Date.now();
  }
  persistState();
}

export function setIntent(intent: string): void {
  currentState.intent = intent;
  currentState.lastActivityAt = Date.now();
  persistState();
}

export function setCurrentStep(step: string): void {
  currentState.currentStep = step;
  currentState.lastActivityAt = Date.now();
  persistState();
}

export function setTaskPlan(plan: TaskPlan | null): void {
  currentState.taskPlan = plan;
  currentState.lastActivityAt = Date.now();
  persistState();
}

export function setComparisonResult(result: ComparisonResult | null): void {
  currentState.comparisonResult = result;
  currentState.lastActivityAt = Date.now();
  persistState();
}

export function setIframeUrl(url: string | null): void {
  currentState.iframeUrl = url;
  currentState.lastActivityAt = Date.now();
  persistState();
}

export function setCheckoutScreenshot(screenshot: string | null): void {
  currentState.checkoutScreenshot = screenshot;
  currentState.lastActivityAt = Date.now();
  persistState();
}

export function updateTaskPlanStep(
  stepId: number,
  updates: Partial<TaskStep>
): void {
  if (!currentState.taskPlan) return;

  const step = currentState.taskPlan.steps.find((s) => s.id === stepId);
  if (step) {
    Object.assign(step, updates);
    currentState.taskPlan.lastUpdatedAt = Date.now();
    currentState.lastActivityAt = Date.now();
    persistState();
  }
}

export function incrementTaskPlanStep(): void {
  if (!currentState.taskPlan) return;
  currentState.taskPlan.currentStepIndex++;
  currentState.taskPlan.lastUpdatedAt = Date.now();
  currentState.lastActivityAt = Date.now();
  persistState();
}

export function setError(error: string): void {
  currentState.status = 'error';
  currentState.error = error;
  currentState.lastActivityAt = Date.now();
  persistState();
}

export function addCartItem(item: CartItem): void {
  currentState.cartItems.push(item);
  currentState.lastActivityAt = Date.now();
  persistState();
}

export function addConversationMessage(msg: Omit<ConversationMessage, 'timestamp'>): void {
  currentState.conversationHistory.push({
    ...msg,
    timestamp: Date.now(),
  });
  currentState.lastActivityAt = Date.now();
  persistState();
}

export function addActionLog(entry: Omit<ActionLogEntry, 'timestamp'>): void {
  currentState.actionLog.push({
    ...entry,
    timestamp: Date.now(),
  });
  currentState.lastActivityAt = Date.now();
  persistState();
}

export function resetState(): void {
  currentState = createDefaultState();
  persistState();
}

/**
 * Check if the session has timed out due to inactivity.
 */
export function isSessionTimedOut(): boolean {
  if (!currentState.lastActivityAt) return false;
  return Date.now() - currentState.lastActivityAt > SESSION_TIMEOUT_MS;
}

// ── Persistence ──

async function persistState(): Promise<void> {
  try {
    await chrome.storage.session.set({ [STORAGE_KEY_SESSION]: currentState });
  } catch {
    // storage.session may not be available; fall back to local
    await chrome.storage.local.set({ [STORAGE_KEY_SESSION]: currentState });
  }
}

export async function restoreState(): Promise<void> {
  try {
    const result = await chrome.storage.session.get(STORAGE_KEY_SESSION);
    if (result[STORAGE_KEY_SESSION]) {
      currentState = result[STORAGE_KEY_SESSION] as SessionState;
      // Clear stale iframe URL if no active session
      if (currentState.status === 'idle' || currentState.status === 'done') {
        currentState.iframeUrl = null;
      }
      return;
    }
  } catch {
    // Try local fallback
  }
  try {
    const result = await chrome.storage.local.get(STORAGE_KEY_SESSION);
    if (result[STORAGE_KEY_SESSION]) {
      currentState = result[STORAGE_KEY_SESSION] as SessionState;
      // Clear stale iframe URL if no active session
      if (currentState.status === 'idle' || currentState.status === 'done') {
        currentState.iframeUrl = null;
      }
    }
  } catch {
    // Use default
  }
}
