import { useMutation } from '@tanstack/react-query';
import type { AssistantChatInput, AssistantChatResult } from '@gm/shared';
import { apiFetchAuthed } from './client.js';

export function useAssistantChat() {
  return useMutation({
    mutationFn: (input: AssistantChatInput) =>
      apiFetchAuthed<AssistantChatResult>('/assistant/chat', { method: 'POST', json: input }),
  });
}
