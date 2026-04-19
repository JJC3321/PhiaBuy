import type { AgentActionType } from '../../shared/types';

export interface ToolDefinition {
  name: AgentActionType;
  description: string;
  parameters: Record<string, { type: string; description: string; required?: boolean }>;
  allowed: boolean;
  dangerous: boolean;
}

const TOOL_DEFINITIONS: ToolDefinition[] = [
  {
    name: 'navigate',
    description: 'Navigate the browser to a URL.',
    parameters: { url: { type: 'string', description: 'Full URL to navigate to', required: true } },
    allowed: true, dangerous: false,
  },
  {
    name: 'click',
    description: 'Click an element by its ref ID from the DOM snapshot.',
    parameters: { selector: { type: 'string', description: 'Ref ID of the element', required: true } },
    allowed: true, dangerous: false,
  },
  {
    name: 'type',
    description: 'Type text into an input field by its ref ID.',
    parameters: {
      selector: { type: 'string', description: 'Ref ID of the input', required: true },
      text: { type: 'string', description: 'Text to type', required: true },
    },
    allowed: true, dangerous: false,
  },
  {
    name: 'scroll',
    description: 'Scroll the page up or down.',
    parameters: { direction: { type: 'string', description: '"up" or "down"', required: true } },
    allowed: true, dangerous: false,
  },
  {
    name: 'speak',
    description: 'Speak a message to the user via TTS.',
    parameters: { message: { type: 'string', description: 'Message to speak', required: true } },
    allowed: true, dangerous: false,
  },
  {
    name: 'confirm_purchase',
    description: 'Ask user to confirm item and price before adding to cart.',
    parameters: {
      item: { type: 'string', description: 'Product name', required: true },
      price: { type: 'string', description: 'Product price', required: true },
    },
    allowed: true, dangerous: true,
  },
  {
    name: 'done',
    description: 'Signal task completion.',
    parameters: { message: { type: 'string', description: 'Completion message' } },
    allowed: true, dangerous: false,
  },
  {
    name: 'wait',
    description: 'Wait for page to finish loading.',
    parameters: {},
    allowed: true, dangerous: false,
  },
  {
    name: 'screenshot',
    description: 'Capture a screenshot for visual analysis.',
    parameters: {},
    allowed: true, dangerous: false,
  },
  {
    name: 'extract_info',
    description: 'Extract specific information from the page.',
    parameters: { query: { type: 'string', description: 'What to extract', required: true } },
    allowed: true, dangerous: false,
  },
];

export function getAllowedTools(): ToolDefinition[] {
  return TOOL_DEFINITIONS.filter((t) => t.allowed);
}

export function isToolAllowed(name: AgentActionType): boolean {
  return TOOL_DEFINITIONS.find((t) => t.name === name)?.allowed ?? false;
}

export function isToolDangerous(name: AgentActionType): boolean {
  return TOOL_DEFINITIONS.find((t) => t.name === name)?.dangerous ?? true;
}

export function formatToolsForPrompt(): string {
  return getAllowedTools().map((t) => {
    const params = Object.entries(t.parameters)
      .map(([k, v]) => `${k}: ${v.type}${v.required ? ' (required)' : ''}`)
      .join(', ');
    return `- ${t.name}(${params}): ${t.description}`;
  }).join('\n');
}
