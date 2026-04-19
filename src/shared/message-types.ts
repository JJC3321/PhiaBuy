import type { SessionState, AgentAction, DOMSnapshot } from './types';

// ── Messages: Service Worker → Content Script ──

export interface ExecuteActionMessage {
  type: 'EXECUTE_ACTION';
  action: AgentAction;
}

export interface UpdateWidgetMessage {
  type: 'UPDATE_WIDGET';
  state: Partial<SessionState>;
}

export interface RequestDOMSnapshotMessage {
  type: 'REQUEST_DOM_SNAPSHOT';
}

export interface RequestScreenshotMessage {
  type: 'REQUEST_SCREENSHOT';
}

export interface StartListeningMessage {
  type: 'START_LISTENING';
}

export interface StopListeningMessage {
  type: 'STOP_LISTENING';
}

export interface SpeakMessage {
  type: 'SPEAK';
  text: string;
}

export interface ToggleOverlayMessage {
  type: 'TOGGLE_OVERLAY';
}

export interface LoadIframeMessage {
  type: 'LOAD_IFRAME';
  url: string | null;
}

export interface StopSessionMessage {
  type: 'STOP_SESSION';
}

export type UniqloStep = 'pick_product' | 'select_size' | 'add_to_cart' | 'click_view_cart' | 'click_checkout';

export interface RunUniqloStepMessage {
  type: 'RUN_UNIQLO_STEP';
  step: UniqloStep;
}

export type SWToCSMessage =
  | ExecuteActionMessage
  | UpdateWidgetMessage
  | RequestDOMSnapshotMessage
  | RequestScreenshotMessage
  | StartListeningMessage
  | StopListeningMessage
  | SpeakMessage
  | ToggleOverlayMessage
  | LoadIframeMessage
  | StopSessionMessage
  | RunUniqloStepMessage;

// ── Messages: Content Script → Service Worker ──

export interface MicActivatedMessage {
  type: 'MIC_ACTIVATED';
}

export interface UserCommandMessage {
  type: 'USER_COMMAND';
  transcript: string;
}

export interface DOMSnapshotMessage {
  type: 'DOM_SNAPSHOT';
  snapshot: DOMSnapshot;
}

export interface ScreenshotMessage {
  type: 'SCREENSHOT';
  dataUrl: string;
}

export interface ActionResultMessage {
  type: 'ACTION_RESULT';
  success: boolean;
  detail: string;
}

export interface UserConfirmMessage {
  type: 'USER_CONFIRM';
  confirmed: boolean;
}

export interface UserCancelMessage {
  type: 'USER_CANCEL';
}

export interface WidgetReadyMessage {
  type: 'WIDGET_READY';
}

export interface RequestAssemblyAITokenMessage {
  type: 'REQUEST_ASSEMBLYAI_TOKEN';
}

export interface CaptureScreenshotMessage {
  type: 'CAPTURE_SCREENSHOT';
}

export interface CaptureScreenshotResponse {
  success: boolean;
  dataUrl?: string;
  error?: string;
}

export interface VisualDetectionMessage {
  type: 'VISUAL_DETECTION';
  screenshot: string;
  target: string;
}

export interface VisualDetectionResponse {
  success: boolean;
  found?: boolean;
  x?: number;
  y?: number;
  confidence?: number;
  error?: string;
}

export type CSToSWMessage =
  | MicActivatedMessage
  | UserCommandMessage
  | DOMSnapshotMessage
  | ScreenshotMessage
  | ActionResultMessage
  | UserConfirmMessage
  | UserCancelMessage
  | WidgetReadyMessage
  | RequestAssemblyAITokenMessage
  | CaptureScreenshotMessage
  | VisualDetectionMessage;

// ── Union type for all messages ──

export type ExtensionMessage = SWToCSMessage | CSToSWMessage;
