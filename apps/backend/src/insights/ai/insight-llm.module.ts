import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import OpenAI from 'openai';
import {
  NoopInsightProvider,
  OpenAiCompatibleInsightProvider,
} from './insight-llm.provider';
import {
  AI_CHAT_CLIENT,
  AI_CHAT_MODEL,
  chatClientFrom,
  type ChatClient,
} from './chat-client';

@Module({
  providers: [
    {
      provide: 'INSIGHT_LLM_PROVIDER',
      useFactory: (config: ConfigService) => {
        const enabled = config.get<string>('AI_INSIGHTS_ENABLED') === 'true';
        if (!enabled) return new NoopInsightProvider();
        const apiKey = config.get<string>('AI_PROVIDER_API_KEY');
        const model = config.get<string>('AI_MODEL') ?? 'gpt-4o-mini';
        const baseURL = config.get<string>('AI_BASE_URL') || undefined;
        if (!apiKey) return new NoopInsightProvider();
        const client = new OpenAI({ apiKey, baseURL });
        return new OpenAiCompatibleInsightProvider(client as never, model);
      },
      inject: [ConfigService],
    },
    {
      // Ask LUXA's tool-calling client (T42), from the same AI_* settings.
      provide: AI_CHAT_CLIENT,
      useFactory: (config: ConfigService) =>
        chatClientFrom(
          config,
          (options) => new OpenAI(options) as unknown as ChatClient,
        ),
      inject: [ConfigService],
    },
    {
      provide: AI_CHAT_MODEL,
      useFactory: (config: ConfigService) =>
        config.get<string>('AI_MODEL') ?? 'gpt-4o-mini',
      inject: [ConfigService],
    },
  ],
  exports: ['INSIGHT_LLM_PROVIDER', AI_CHAT_CLIENT, AI_CHAT_MODEL],
})
export class InsightLlmModule {}
