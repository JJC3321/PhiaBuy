// Wake phrase configuration
export const WAKE_PHRASE = 'phia buy';
export const WAKE_PHRASE_VARIANTS = [
  'phia buy', 'fia buy', 'via buy', 'phi a buy',
  // "buying" variants — users naturally say "Phia buying this …"
  'phia buying', 'fia buying', 'via buying', 'phi a buying',
  'fear buying', 'fi buying', 'phi buying', 'thea buying',
  'fi a buying', 'fee a buying', 'fiya buying', 'thia buying', 'sia buying',
  // Common Web Speech API misheard versions
  'fear buy', 'fi buy', 'phi buy', 'thea buy', 'fiat buy',
  'fi a buy', 'fee a buy', 'free a buy', 'v a buy', 'be a buy',
  'fia by', 'via by', 'phya buy', 'fia bi', 'fi a by',
  'fear a buy', 'fiya buy', 'thia buy', 'sia buy',
];

// Timeouts (ms)
export const SILENCE_TIMEOUT_MS = 3000;
export const COMMAND_TIMEOUT_MS = 15000;
export const SESSION_TIMEOUT_MS = 5 * 60 * 1000; // 5 minutes
export const CONFIRM_TIMEOUT_MS = 30000;
export const WAKE_LISTEN_TIMEOUT_MS = 10000;

// Service worker keepalive
export const KEEPALIVE_ALARM_NAME = 'phiabuy-keepalive';
export const KEEPALIVE_INTERVAL_MINUTES = 0.4; // ~24 seconds

// Zo Computer Shop Agent
export const ZO_API_BASE = 'https://zite-3099-jjc.zo.computer';

// Zo-hosted prompt → Uniqlo product URL resolver
export const ZO_UNIQLO_SEARCH_URL_DEFAULT = 'https://jjc.zo.space/api/shop-agent/uniqlo-search';

// Zo-hosted Playwright checkout: adds product to cart and returns a checkout URL
export const ZO_CHECKOUT_URL_DEFAULT = 'https://jjc.zo.space/api/shop-agent/checkout';

// Zo-hosted final confirmation: places the order for the given Playwright session
export const ZO_CONFIRM_URL_DEFAULT = 'https://jjc.zo.space/api/shop-agent/confirm';

// AssemblyAI
export const ASSEMBLYAI_SAMPLE_RATE = 16000;

// DOM extraction
export const MAX_DOM_DEPTH = 8;
export const MAX_DOM_NODES = 200;
export const INTERACTIVE_TAGS = [
  'a', 'button', 'input', 'select', 'textarea', 'details', 'summary',
];
export const CONTENT_TAGS = [
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'span', 'li', 'td', 'th',
  'label', 'img', 'price', 'strong', 'em',
];

// Storage keys
export const STORAGE_KEY_API_KEYS = 'phiabuy_api_keys';
export const STORAGE_KEY_SESSION = 'phiabuy_session';
export const STORAGE_KEY_PREFERENCES = 'phiabuy_preferences';
