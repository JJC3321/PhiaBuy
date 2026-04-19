import type { DOMNode, DOMSnapshot } from '../shared/types';
import {
  MAX_DOM_DEPTH,
  MAX_DOM_NODES,
  INTERACTIVE_TAGS,
  CONTENT_TAGS,
} from '../shared/constants';

let nodeIndex = 0;

/**
 * Extract a simplified, token-efficient DOM snapshot of the current page.
 * Focuses on interactive elements and meaningful content.
 */
export function extractDOMSnapshot(): DOMSnapshot {
  nodeIndex = 0;

  const nodes = extractNodes(document.body, 0);

  return {
    url: window.location.href,
    title: document.title,
    nodes,
    timestamp: Date.now(),
  };
}

function extractNodes(element: Element, depth: number): DOMNode[] {
  if (depth > MAX_DOM_DEPTH || nodeIndex > MAX_DOM_NODES) return [];

  const nodes: DOMNode[] = [];
  const children = element.children;

  for (let i = 0; i < children.length; i++) {
    const child = children[i];
    if (!isVisible(child)) continue;

    const tag = child.tagName.toLowerCase();

    // Skip non-useful elements
    if (['script', 'style', 'noscript', 'svg', 'path', 'meta', 'link', 'br', 'hr'].includes(tag)) {
      continue;
    }

    // Skip our own widget
    if (child.id === 'phiabuy-widget-root') continue;

    const isInteractive = INTERACTIVE_TAGS.includes(tag) ||
      child.hasAttribute('onclick') ||
      child.getAttribute('role') === 'button' ||
      child.getAttribute('role') === 'link' ||
      child.getAttribute('role') === 'tab' ||
      child.getAttribute('tabindex') !== null;

    const isContent = CONTENT_TAGS.includes(tag);

    if (isInteractive || isContent) {
      const node = buildDOMNode(child, tag, isInteractive);
      if (node) {
        // For interactive elements, also extract immediate children
        if (isInteractive && depth < MAX_DOM_DEPTH) {
          const childNodes = extractNodes(child, depth + 1);
          if (childNodes.length > 0) {
            node.children = childNodes;
          }
        }
        nodes.push(node);
      }
    } else {
      // Recurse into container elements
      const childNodes = extractNodes(child, depth + 1);
      nodes.push(...childNodes);
    }

    if (nodeIndex > MAX_DOM_NODES) break;
  }

  return nodes;
}

function buildDOMNode(element: Element, tag: string, isInteractive: boolean): DOMNode | null {
  const text = getDirectText(element);

  // Skip empty non-interactive elements
  if (!isInteractive && !text && !element.querySelector('img')) return null;

  nodeIndex++;

  const node: DOMNode = {
    tag,
    index: nodeIndex,
  };

  const id = element.id;
  if (id) node.id = id;

  const classes = element.className;
  if (typeof classes === 'string' && classes.trim()) {
    // Only include meaningful class names (skip utility classes)
    const meaningful = classes.split(/\s+/).filter((c) =>
      c.length > 2 && !c.startsWith('_') && !c.match(/^[a-z]{1,2}-/)
    ).slice(0, 3);
    if (meaningful.length > 0) node.classes = meaningful;
  }

  if (text) node.text = text.slice(0, 150);

  const href = element.getAttribute('href');
  if (href && href !== '#' && !href.startsWith('javascript:')) {
    node.href = href.slice(0, 200);
  }

  const src = element.getAttribute('src');
  if (src && tag === 'img') {
    node.src = src.slice(0, 200);
  }

  // Extract image alt text for product identification
  const alt = element.getAttribute('alt');
  if (alt && tag === 'img') {
    node.alt = alt.slice(0, 150);
  }

  // Extract data-testid and similar semantic attributes (common on Twitter/X)
  const testId = element.getAttribute('data-testid');
  if (testId) {
    node.testId = testId;
  }

  const type = (element as HTMLInputElement).type;
  if (type && tag === 'input') node.type = type;

  const value = (element as HTMLInputElement).value;
  if (value && (tag === 'input' || tag === 'textarea')) node.value = value.slice(0, 100);

  const placeholder = element.getAttribute('placeholder');
  if (placeholder) node.placeholder = placeholder.slice(0, 80);

  const ariaLabel = element.getAttribute('aria-label');
  if (ariaLabel) node.ariaLabel = ariaLabel.slice(0, 100);

  const role = element.getAttribute('role');
  if (role) node.role = role;

  return node;
}

/**
 * Get text content of an element, extracting from nested children when needed.
 * For content-rich sites (Twitter, etc.), we need to dig deeper to find meaningful text.
 */
function getDirectText(element: Element): string {
  // First try direct text nodes (for simple elements)
  let text = '';
  for (const child of element.childNodes) {
    if (child.nodeType === Node.TEXT_NODE) {
      text += child.textContent?.trim() ?? '';
    }
  }

  // If no direct text, extract from all descendants (for nested content like Twitter)
  if (!text) {
    // Get all text content but prioritize visible text
    const allText = element.textContent?.trim() ?? '';
    if (allText) {
      text = allText;
    }
  }

  return text.replace(/\s+/g, ' ').trim();
}

/**
 * Check if an element is visible on screen.
 */
function isVisible(element: Element): boolean {
  const style = window.getComputedStyle(element);
  if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
    return false;
  }
  const rect = element.getBoundingClientRect();
  // Element has some dimensions (don't require on-screen, it might be scrollable)
  return rect.width > 0 && rect.height > 0;
}

/**
 * Find an element by its assigned index number.
 * Must mirror the exact traversal and skip logic of extractNodes + buildDOMNode
 * so that indices match the snapshot.
 */
export function findElementByIndex(targetIndex: number): Element | null {
  let currentIndex = 0;

  function walk(element: Element): Element | null {
    const children = element.children;
    for (let i = 0; i < children.length; i++) {
      const child = children[i];
      if (!isVisible(child)) continue;

      const tag = child.tagName.toLowerCase();
      if (['script', 'style', 'noscript', 'svg', 'path', 'meta', 'link', 'br', 'hr'].includes(tag)) continue;
      if (child.id === 'phiabuy-widget-root') continue;

      const isInteractive = INTERACTIVE_TAGS.includes(tag) ||
        child.hasAttribute('onclick') ||
        child.getAttribute('role') === 'button' ||
        child.getAttribute('role') === 'link' ||
        child.getAttribute('role') === 'tab' ||
        child.getAttribute('tabindex') !== null;

      const isContent = CONTENT_TAGS.includes(tag);

      if (isInteractive || isContent) {
        // Match buildDOMNode's skip logic: empty non-interactive elements
        // without images are skipped and never assigned an index.
        if (!isInteractive) {
          const text = getDirectText(child);
          if (!text && !child.querySelector('img')) {
            continue;
          }
        }

        currentIndex++;
        if (currentIndex === targetIndex) return child;

        if (isInteractive) {
          const found = walk(child);
          if (found) return found;
        }
      } else {
        const found = walk(child);
        if (found) return found;
      }
    }
    return null;
  }

  return walk(document.body);
}
