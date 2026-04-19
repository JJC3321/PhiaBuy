/**
 * Utilities for enabling third-party sites to load inside an iframe
 * by stripping X-Frame-Options and CSP frame-ancestors headers.
 */

const RULE_ID_XFRAME = 9001;
const RULE_ID_CSP = 9002;

/**
 * Add dynamic declarativeNetRequest rules that strip frame-blocking
 * response headers for a given domain so it can be loaded in our iframe.
 */
export async function enableIframeForDomain(domain: string): Promise<void> {
  // Remove any existing rules first
  await disableIframeRules();

  const rules: chrome.declarativeNetRequest.Rule[] = [
    {
      id: RULE_ID_XFRAME,
      priority: 1,
      action: {
        type: chrome.declarativeNetRequest.RuleActionType.MODIFY_HEADERS,
        responseHeaders: [
          {
            header: 'x-frame-options',
            operation: chrome.declarativeNetRequest.HeaderOperation.REMOVE,
          },
          {
            header: 'content-security-policy',
            operation: chrome.declarativeNetRequest.HeaderOperation.REMOVE,
          },
        ],
      },
      condition: {
        urlFilter: `||${domain}`,
        resourceTypes: [
          chrome.declarativeNetRequest.ResourceType.SUB_FRAME,
          chrome.declarativeNetRequest.ResourceType.MAIN_FRAME,
        ],
      },
    },
    {
      id: RULE_ID_CSP,
      priority: 1,
      action: {
        type: chrome.declarativeNetRequest.RuleActionType.MODIFY_HEADERS,
        responseHeaders: [
          {
            header: 'content-security-policy-report-only',
            operation: chrome.declarativeNetRequest.HeaderOperation.REMOVE,
          },
        ],
      },
      condition: {
        urlFilter: `||${domain}`,
        resourceTypes: [
          chrome.declarativeNetRequest.ResourceType.SUB_FRAME,
        ],
      },
    },
  ];

  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: [RULE_ID_XFRAME, RULE_ID_CSP],
    addRules: rules,
  });

  console.log(`[PhiaBuy] Enabled iframe for domain: ${domain}`);
}

/**
 * Remove the dynamic header-stripping rules.
 */
export async function disableIframeRules(): Promise<void> {
  try {
    await chrome.declarativeNetRequest.updateDynamicRules({
      removeRuleIds: [RULE_ID_XFRAME, RULE_ID_CSP],
    });
  } catch {
    // Rules may not exist yet — that's fine
  }
}

/**
 * Extract the domain (hostname) from a URL.
 */
export function extractDomain(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

/**
 * Return the registrable root domain (eTLD+1) for a hostname so a single
 * declarativeNetRequest rule covers every subdomain.
 *
 * Handles common multi-part TLDs (.co.uk, .com.au, etc.). For unknown suffixes,
 * falls back to the last two labels. Returns the input unchanged if parsing fails.
 */
export function rootDomain(hostname: string): string {
  if (!hostname || /^[0-9.]+$/.test(hostname)) return hostname;
  const parts = hostname.toLowerCase().split('.').filter(Boolean);
  if (parts.length <= 2) return parts.join('.');
  const twoLevelTlds = new Set([
    'co.uk', 'co.jp', 'co.kr', 'co.nz', 'co.in',
    'com.au', 'com.br', 'com.cn', 'com.mx', 'com.sg', 'com.tw', 'com.hk',
    'com.ar', 'com.tr', 'com.pe', 'com.co',
    'ne.jp', 'or.jp', 'ac.uk', 'gov.uk', 'org.uk',
  ]);
  const lastTwo = parts.slice(-2).join('.');
  if (twoLevelTlds.has(lastTwo) && parts.length >= 3) {
    return parts.slice(-3).join('.');
  }
  return lastTwo;
}
