/**
 * The slice of an OpenAI-compatible chat client that Ask LUXA uses (T42).
 * Any provider speaking the OpenAI chat-completions protocol works; see the
 * AI_* settings in the README.
 */
export const AI_CHAT_CLIENT = 'AI_CHAT_CLIENT';
export const AI_CHAT_MODEL = 'AI_CHAT_MODEL';

export interface ChatToolCall {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
}

export type ChatMessage =
  | { role: 'system' | 'user'; content: string }
  | { role: 'assistant'; content: string | null; tool_calls?: ChatToolCall[] }
  | { role: 'tool'; tool_call_id: string; content: string };

export interface ChatToolDefinition {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

export interface ChatCompletion {
  choices: {
    message: { content: string | null; tool_calls?: ChatToolCall[] };
  }[];
  usage?: { prompt_tokens: number; completion_tokens: number };
}

export interface ChatClient {
  chat: {
    completions: {
      create(args: {
        model: string;
        messages: ChatMessage[];
        tools?: ChatToolDefinition[];
        tool_choice?: 'auto' | 'none';
        temperature?: number;
        max_tokens?: number;
      }): Promise<ChatCompletion>;
    };
  };
}

/** The client when AI is switched on and keyed; null otherwise. */
export function chatClientFrom(
  config: { get<T = string>(key: string): T | undefined },
  create: (options: { apiKey: string; baseURL?: string }) => ChatClient,
): ChatClient | null {
  if (config.get<string>('AI_INSIGHTS_ENABLED') !== 'true') return null;
  const apiKey = config.get<string>('AI_PROVIDER_API_KEY');
  if (!apiKey) return null;
  return create({
    apiKey,
    baseURL: config.get<string>('AI_BASE_URL') || undefined,
  });
}
