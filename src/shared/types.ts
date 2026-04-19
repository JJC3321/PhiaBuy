// ── Session & State Types ──

export type SessionStatus =
  | 'idle'
  | 'listening'
  | 'processing'
  | 'acting'
  | 'confirming'
  | 'done'
  | 'error';

export interface CartItem {
  name: string;
  price: string;
  url: string;
  quantity: number;
}

export interface SessionState {
  status: SessionStatus;
  intent: string | null;
  currentStep: string | null;
  cartItems: CartItem[];
  conversationHistory: ConversationMessage[];
  actionLog: ActionLogEntry[];
  startedAt: number | null;
  lastActivityAt: number | null;
  error: string | null;
  // Multi-agent task planning
  taskPlan: TaskPlan | null;
  // Multi-site comparison results
  comparisonResult: ComparisonResult | null;
  // Embedded store iframe URL (null = no iframe)
  iframeUrl: string | null;
  // Data URL (or remote URL) of the checkout screenshot Zo returned — shown in
  // the overlay while awaiting the second voice confirmation.
  checkoutScreenshot: string | null;
}

export interface ConversationMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
  timestamp: number;
}

export interface ActionLogEntry {
  action: string;
  detail: string;
  timestamp: number;
  success: boolean;
}

// ── Agent Action Types ──

export type AgentActionType =
  | 'navigate'
  | 'click'
  | 'type'
  | 'scroll'
  | 'extract_info'
  | 'screenshot'
  | 'speak'
  | 'confirm_purchase'
  | 'done'
  | 'wait';

export interface AgentAction {
  type: AgentActionType;
  selector?: string;
  url?: string;
  text?: string;
  direction?: 'up' | 'down';
  query?: string;
  message?: string;
  item?: string;
  price?: string;
}

// ── DOM Snapshot Types ──

export interface DOMNode {
  tag: string;
  id?: string;
  classes?: string[];
  text?: string;
  href?: string;
  src?: string;
  alt?: string;
  type?: string;
  value?: string;
  placeholder?: string;
  ariaLabel?: string;
  role?: string;
  testId?: string;
  children?: DOMNode[];
  index: number; // unique index for referencing in actions
}

export interface DOMSnapshot {
  url: string;
  title: string;
  nodes: DOMNode[];
  timestamp: number;
}

// ── Task Plan Types (Multi-Agent Architecture) ──

export type TaskStepStatus = 'pending' | 'in_progress' | 'done' | 'failed' | 'skipped';

export interface TaskStep {
  id: number;
  description: string;
  status: TaskStepStatus;
  actionType?: AgentActionType;
  retryCount: number;
  maxRetries: number;
  error?: string;
  result?: string;
}

export interface TaskPlan {
  goal: string;
  steps: TaskStep[];
  currentStepIndex: number;
  totalReplans: number;
  maxReplans: number;
  createdAt: number;
  lastUpdatedAt: number;
}

// ── Multi-Site Discovery & Comparison Types ──

export type SiteAvailability = 'in_stock' | 'out_of_stock' | 'unknown' | 'error';

export interface DiscoveredSite {
  url: string;
  siteName: string;
  estimatedPrice: string;
  productTitle: string;
}

export interface SiteCheckResult {
  site: DiscoveredSite;
  productName: string;
  price: string | null;
  numericPrice: number | null;
  availability: SiteAvailability;
  confidence: number;
  productUrl: string;
  tabId: number | null;
  error?: string;
}

export interface ComparisonResult {
  winner: SiteCheckResult;
  allResults: SiteCheckResult[];
  reason: string;
}

// ── Zo Shop Agent Types ──

export type ZoJobStatus = 'processing' | 'completed' | 'failed';

export interface ZoAnalyzeRequest {
  image_url: string;
  context: string;
  store_preference: string;
}

export interface ZoAnalyzeResponse {
  status: ZoJobStatus;
  job_id: string;
}

export interface ZoJobResult {
  status: ZoJobStatus;
  job_id: string;
  result?: unknown;
  error?: string;
}
