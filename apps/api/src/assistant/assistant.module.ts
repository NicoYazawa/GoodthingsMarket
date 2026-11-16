import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module.js';
import { AssistantController } from './assistant.controller.js';
import { AssistantService } from './assistant.service.js';
import { LLM_CLIENT, OpenAiCompatibleClient, UnconfiguredLlmClient } from './llm.client.js';

@Module({
  imports: [CatalogModule],
  controllers: [AssistantController],
  providers: [
    AssistantService,
    {
      provide: LLM_CLIENT,
      useFactory: () => {
        const baseUrl = process.env.LLM_BASE_URL;
        const apiKey = process.env.LLM_API_KEY;
        if (!baseUrl || !apiKey) return new UnconfiguredLlmClient();
        return new OpenAiCompatibleClient(baseUrl, apiKey, process.env.LLM_MODEL ?? 'deepseek-chat');
      },
    },
  ],
})
export class AssistantModule {}
