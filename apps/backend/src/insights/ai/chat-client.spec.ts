import { chatClientFrom } from './chat-client';

describe('chatClientFrom', () => {
  const config = (env: Record<string, string>) => ({
    get: <T = string>(key: string) => env[key] as T | undefined,
  });
  const create = jest.fn(() => ({
    chat: { completions: { create: jest.fn() } },
  }));

  beforeEach(() => create.mockClear());

  it('is null unless AI is enabled and keyed', () => {
    expect(chatClientFrom(config({}), create)).toBeNull();
    expect(
      chatClientFrom(config({ AI_INSIGHTS_ENABLED: 'true' }), create),
    ).toBeNull();
    expect(
      chatClientFrom(config({ AI_PROVIDER_API_KEY: 'k' }), create),
    ).toBeNull();
    expect(create).not.toHaveBeenCalled();
  });

  it('builds an OpenAI-compatible client from the AI_* settings', () => {
    const client = chatClientFrom(
      config({
        AI_INSIGHTS_ENABLED: 'true',
        AI_PROVIDER_API_KEY: 'k',
        AI_BASE_URL: 'https://llm.example/v1',
      }),
      create,
    );
    expect(client).not.toBeNull();
    expect(create).toHaveBeenCalledWith({
      apiKey: 'k',
      baseURL: 'https://llm.example/v1',
    });
  });
});
