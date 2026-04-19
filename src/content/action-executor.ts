import type { AgentAction } from '../shared/types';
import { isElementBlocked } from '../shared/safety';
import { findElementByIndex } from './dom-extractor';
import { scrollToElement, dismissPopups } from '../lib/dom-utils';

export interface ActionExecutionResult {
  success: boolean;
  detail: string;
}

/**
 * Execute a single agent action on the page DOM.
 */
export async function executeAction(action: AgentAction): Promise<ActionExecutionResult> {
  // Dismiss any blocking popups/modals before executing the action
  const popupDismissed = await dismissPopups();
  if (popupDismissed) {
    console.log('[PhiaBuy] Dismissed a blocking popup before executing action');
    // Wait a bit longer for dismiss animation to finish
    await new Promise((r) => setTimeout(r, 500));
  }

  switch (action.type) {
    case 'click':
      return executeClick(action.selector);

    case 'type':
      return executeType(action.selector, action.text);

    case 'scroll':
      return executeScroll(action.direction);

    default:
      return { success: false, detail: `Action "${action.type}" not handled by content script` };
  }
}

async function executeClick(selector?: string): Promise<ActionExecutionResult> {
  if (!selector) return { success: false, detail: 'No selector provided' };

  const index = parseInt(selector, 10);
  let element: Element | null = null;

  if (!isNaN(index)) {
    element = findElementByIndex(index);
  } else {
    // Fallback: treat as CSS selector
    element = document.querySelector(selector);
  }

  if (!element) {
    return { success: false, detail: `Element not found: ${selector}` };
  }

  // Safety check
  if (isElementBlocked(element)) {
    return {
      success: false,
      detail: `BLOCKED: Cannot click purchase/order button for safety. Element: "${element.textContent?.trim().slice(0, 50)}"`,
    };
  }

  scrollToElement(element);
  await new Promise((r) => setTimeout(r, 300));

  // Simulate a real click
  (element as HTMLElement).click();

  return {
    success: true,
    detail: `Clicked: "${element.textContent?.trim().slice(0, 50) || element.tagName}"`,
  };
}

async function executeType(selector?: string, text?: string): Promise<ActionExecutionResult> {
  if (!selector) return { success: false, detail: 'No selector provided' };
  if (!text) return { success: false, detail: 'No text provided' };

  const index = parseInt(selector, 10);
  let element: Element | null = null;

  if (!isNaN(index)) {
    element = findElementByIndex(index);
  } else {
    element = document.querySelector(selector);
  }

  if (!element) {
    return { success: false, detail: `Input element not found: ${selector}` };
  }

  const input = element as HTMLInputElement;
  scrollToElement(input);
  await new Promise((r) => setTimeout(r, 200));

  // Focus and clear
  input.focus();
  input.value = '';

  // Dispatch input events to trigger React/Vue/etc. state updates
  input.dispatchEvent(new Event('focus', { bubbles: true }));

  // Type character by character for realism
  for (const char of text) {
    input.value += char;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: char, bubbles: true }));
    input.dispatchEvent(new KeyboardEvent('keypress', { key: char, bubbles: true }));
    input.dispatchEvent(new KeyboardEvent('keyup', { key: char, bubbles: true }));
    await new Promise((r) => setTimeout(r, 30));
  }

  // Also set via nativeInputValueSetter for React controlled inputs
  const nativeInputValueSetter = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype, 'value'
  )?.set;
  if (nativeInputValueSetter) {
    nativeInputValueSetter.call(input, text);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }

  // Press Enter to submit search forms
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }));
  input.dispatchEvent(new KeyboardEvent('keypress', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }));
  input.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }));

  // Also try submitting the parent form
  const form = input.closest('form');
  if (form) {
    await new Promise((r) => setTimeout(r, 100));
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  }

  return {
    success: true,
    detail: `Typed "${text}" into ${input.placeholder || input.name || selector}`,
  };
}

function executeScroll(direction?: string): Promise<ActionExecutionResult> {
  const amount = direction === 'up' ? -500 : 500;
  window.scrollBy({ top: amount, behavior: 'smooth' });

  return Promise.resolve({
    success: true,
    detail: `Scrolled ${direction || 'down'}`,
  });
}
