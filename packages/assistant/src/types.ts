/** Neutral types shared by every provider and the agent loop. No provider SDK types here. */

/** Providers a user chooses between. Vertex AI serves both Claude and Gemini models. */
export type ProviderId = 'anthropic' | 'vertex' | 'ollama';

/** The code that talks to a model; Gemini models on Vertex AI have their own. */
export type EngineId = ProviderId | 'gemini';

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
  native?: { provider: EngineId; content: unknown };
}

export interface ModelTurn {
  system: string;
  messages: readonly ChatMessage[];
  tools: readonly ToolSpec[];
  signal?: AbortSignal;
  /** Output cap for this turn; providers default to a large one. */
  maxTokens?: number;
  /** How hard to think, where the provider supports it. Defaults to high. */
  effort?: 'low' | 'medium' | 'high';
}

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
}

export type StopReason = 'end_turn' | 'tool_use' | 'max_tokens' | 'refusal' | 'other';

export type ModelEvent =
  | { type: 'text'; text: string }
  | {
      type: 'end';
      message: ChatMessage;
      stopReason: StopReason;
      detail?: string;
      usage?: TokenUsage;
    };

export interface ProviderStatus {
  ready: boolean;
  /** One line for the settings page, e.g. "Key found in ANTHROPIC_API_KEY". */
  summary: string;
  /** What to fix, in plain words. Empty when ready. */
  problems: string[];
}

/** A model provider. The agent loop and the UI only use this interface. */
export interface ModelProvider {
  readonly id: EngineId;
  readonly label: string;
  readonly model: string;
  status(): Promise<ProviderStatus>;
  stream(turn: ModelTurn): AsyncIterable<ModelEvent>;
}

export type Env = Readonly<Record<string, string | undefined>>;
