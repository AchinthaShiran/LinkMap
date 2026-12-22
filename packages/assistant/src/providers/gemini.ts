import { type Content, type FunctionCall, GoogleGenAI, type Part } from '@google/genai';
import type {
  ChatMessage,
  ContentPart,
  Env,
  ModelEvent,
  ModelProvider,
  ModelTurn,
  ProviderStatus,
  StopReason,
} from '../types.js';

export const GEMINI_DEFAULT_MODEL = 'gemini-2.5-pro';

/**
 * Gemini on Vertex AI, through Google's Gen AI SDK. Project and location from
 * GOOGLE_CLOUD_PROJECT and GOOGLE_CLOUD_LOCATION; sign-in from gcloud or a service-account
 * key file in GOOGLE_APPLICATION_CREDENTIALS.
 */
export class GeminiProvider implements ModelProvider {
  readonly id = 'gemini' as const;
  readonly label = 'Gemini (Vertex AI)';
  readonly model: string;
  private sdk?: GoogleGenAI;

  constructor(
    model: string,
    private readonly env: Env,
  ) {
    this.model = model || GEMINI_DEFAULT_MODEL;
  }

  async status(): Promise<ProviderStatus> {
    const problems: string[] = [];
    if (!this.env.GOOGLE_CLOUD_PROJECT) problems.push('Set the Google Cloud project.');
    if (!this.env.GOOGLE_CLOUD_LOCATION)
      problems.push('Set the location, for example "global" or "us-central1".');
    if (problems.length > 0)
      return { ready: false, summary: 'Gemini on Vertex AI is not configured', problems };
    const auth = this.env.GOOGLE_APPLICATION_CREDENTIALS ? 'a key file' : 'gcloud';
    return {
      ready: true,
      summary: `Project ${this.env.GOOGLE_CLOUD_PROJECT}, ${this.env.GOOGLE_CLOUD_LOCATION}. Sign-in from ${auth}.`,
      problems: [],
    };
  }

  private client(): GoogleGenAI {
    const keyFilename = this.env.GOOGLE_APPLICATION_CREDENTIALS;
    this.sdk ??= new GoogleGenAI({
      vertexai: true,
      ...(this.env.GOOGLE_CLOUD_PROJECT ? { project: this.env.GOOGLE_CLOUD_PROJECT } : {}),
      ...(this.env.GOOGLE_CLOUD_LOCATION ? { location: this.env.GOOGLE_CLOUD_LOCATION } : {}),
      ...(keyFilename ? { googleAuthOptions: { keyFilename } } : {}),
    });
    return this.sdk;
  }

  async *stream(turn: ModelTurn): AsyncIterable<ModelEvent> {
    const stream = await this.client().models.generateContentStream({
      model: this.model,
      contents: toContents(turn.messages),
      config: {
        systemInstruction: turn.system,
        tools: [
          {
            functionDeclarations: turn.tools.map((t) => ({
              name: t.name,
              description: t.description,
              parametersJsonSchema: { type: 'object', ...t.inputSchema },
            })),
          },
        ],
        ...(turn.signal ? { abortSignal: turn.signal } : {}),
        ...(turn.maxTokens ? { maxOutputTokens: turn.maxTokens } : {}),
      },
    });
    const parts: Part[] = [];
    let finish: string | undefined;
    let usage: { inputTokens: number; outputTokens: number } | undefined;
    for await (const chunk of stream) {
      const candidate = chunk.candidates?.[0];
      for (const part of candidate?.content?.parts ?? []) {
        parts.push(part);
        if (part.text && !part.thought) yield { type: 'text', text: part.text };
      }
      if (candidate?.finishReason) finish = candidate.finishReason;
      const meta = chunk.usageMetadata;
      if (meta) {
        usage = {
          inputTokens: meta.promptTokenCount ?? 0,
          outputTokens: (meta.candidatesTokenCount ?? 0) + (meta.thoughtsTokenCount ?? 0),
        };
      }
    }
    yield { ...toEnd(parts, finish), ...(usage ? { usage } : {}) };
  }
}

function toEnd(parts: Part[], finish: string | undefined): Extract<ModelEvent, { type: 'end' }> {
  const neutral: ContentPart[] = [];
  let n = 0;
  for (const part of parts) {
    if (part.text && !part.thought) {
      const last = neutral.at(-1);
      if (last?.type === 'text') last.text += part.text;
      else neutral.push({ type: 'text', text: part.text });
    } else if (part.functionCall) {
      const call: FunctionCall = part.functionCall;
      // Gemini ids are optional; give every call one so its result can be matched.
      const id = call.id || `gemini-${Date.now().toString(36)}-${n++}`;
      call.id = id;
      neutral.push({ type: 'tool_call', id, name: call.name ?? '', input: call.args ?? {} });
    }
  }
  const hasCalls = neutral.some((p) => p.type === 'tool_call');
  const stopReason: StopReason = hasCalls
    ? 'tool_use'
    : finish === 'MAX_TOKENS'
      ? 'max_tokens'
      : finish &&
          ['SAFETY', 'RECITATION', 'BLOCKLIST', 'PROHIBITED_CONTENT', 'SPII'].includes(finish)
        ? 'refusal'
        : finish === 'STOP' || finish === undefined
          ? 'end_turn'
          : 'other';
  return {
    type: 'end',
    stopReason,
    ...(stopReason === 'refusal' ? { detail: `Gemini stopped: ${finish}` } : {}),
    // Native parts keep thought signatures, which Gemini needs to continue a tool loop.
    message: { role: 'assistant', parts: neutral, native: { provider: 'gemini', content: parts } },
  };
}

export function toContents(messages: readonly ChatMessage[]): Content[] {
  const names = new Map<string, string>();
  return messages.map((m) => {
    for (const p of m.parts) if (p.type === 'tool_call') names.set(p.id, p.name);
    if (m.role === 'assistant') {
      if (m.native?.provider === 'gemini')
        return { role: 'model', parts: m.native.content as Part[] };
      return {
        role: 'model',
        parts: m.parts.flatMap((p): Part[] =>
          p.type === 'text'
            ? [{ text: p.text }]
            : p.type === 'tool_call'
              ? [
                  {
                    functionCall: {
                      id: p.id,
                      name: p.name,
                      args: (p.input ?? {}) as Record<string, unknown>,
                    },
                  },
                ]
              : [],
        ),
      };
    }
    return {
      role: 'user',
      parts: m.parts.flatMap((p): Part[] =>
        p.type === 'text'
          ? [{ text: p.text }]
          : p.type === 'tool_result'
            ? [
                {
                  functionResponse: {
                    id: p.callId,
                    name: names.get(p.callId) ?? '',
                    response: p.isError ? { error: p.text } : { output: p.text },
                  },
                },
              ]
            : [],
      ),
    };
  });
}
