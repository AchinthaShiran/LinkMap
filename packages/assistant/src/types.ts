/** Neutral types shared by every provider and the agent loop. No provider SDK types here. */

export type ProviderId = 'anthropic' | 'vertex' | 'gemini' | 'ollama';

export interface ToolSpec {
  name: string;
  description: string;
  /** JSON Schema of the tool input. */
  inputSchema: Record<string, unknown>;
}

export type ContentPart =
  | { type: 'text'; text: string }
  | { type: 'tool_call'; id: string; name: string; input: unknown }
  | { type: 'tool_result'; callId: string; text: string; isError: boolean };

export interface ChatMessage {
  role: 'user' | 'assistant';
  parts: ContentPart[];
  /**
   * The provider's own form of an assistant message (e.g. with thinking blocks), replayed
   * unchanged when the same provider continues the conversation.
   */
  native?: { provider: ProviderId; content: unknown };
}

export interface ModelTurn {
  system: string;
  messages: readonly ChatMessage[];
  tools: readonly ToolSpec[];
  signal?: AbortSignal;
}

export type StopReason = 'end_turn' | 'tool_use' | 'max_tokens' | 'refusal' | 'other';

export type ModelEvent =
  | { type: 'text'; text: string }
  | { type: 'end'; message: ChatMessage; stopReason: StopReason; detail?: string };

export interface ProviderStatus {
  ready: boolean;
  /** One line for the settings page, e.g. "Key found in ANTHROPIC_API_KEY". */
  summary: string;
  /** What to fix, in plain words. Empty when ready. */
  problems: string[];
}

/** A model provider. The agent loop and the UI only use this interface. */
export interface ModelProvider {
  readonly id: ProviderId;
  readonly label: string;
  readonly model: string;
  status(): Promise<ProviderStatus>;
  stream(turn: ModelTurn): AsyncIterable<ModelEvent>;
}

export type Env = Readonly<Record<string, string | undefined>>;
