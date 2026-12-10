import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useData } from '@/core/data-services';
import { newId } from '@/core/db/ids';
import { toLanguage } from '@/core/i18n/language';
import { errorMessage, type ErrorMessage } from '@/core/network/error-messages';
import { useServices } from '@/core/providers';

import {
  getAssistantStatus,
  sendAssistantMessage,
  setAssistantConsent,
  type AssistantStatus,
} from '../data/assistant-api';
import {
  applyEvent,
  historyOf,
  type AssistantAction,
  type ChatMessage,
} from '../domain/conversation';

const STATUS = ['assistant-status'];

export function useAssistantStatus() {
  const { session } = useServices();
  return useQuery({ queryKey: STATUS, queryFn: () => getAssistantStatus(session) });
}

export function useAssistantConsent() {
  const { session } = useServices();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (on: boolean) => setAssistantConsent(session, on),
    onSuccess: (status: AssistantStatus) => queryClient.setQueryData(STATUS, status),
  });
}

export function useConversation() {
  const { conversation } = useData();
  const { session, apiClient } = useServices();
  const { i18n } = useTranslation();
  const queryClient = useQueryClient();
  const { data: rows } = useLiveQuery(conversation.listQuery());
  const messages: ChatMessage[] = (rows ?? []).map((r) => ({
    ...r,
    actions: r.actions as AssistantAction[],
  }));
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<ErrorMessage>();
  const abort = useRef<AbortController | null>(null);

  useEffect(() => () => abort.current?.abort(), []);

  const send = useCallback(
    async (text: string) => {
      const message = text.trim();
      if (message === '' || sending) return;
      setFailure(undefined);
      setSending(true);
      const history = historyOf(conversation.list());
      const now = Date.now();
      conversation.save({
        id: newId(),
        role: 'user',
        kind: 'text',
        text: message,
        redFlags: [],
        actions: [],
        createdAt: new Date(now),
      });
      let reply: ChatMessage = {
        id: newId(),
        role: 'assistant',
        kind: 'text',
        text: '',
        redFlags: [],
        actions: [],
        createdAt: new Date(now + 1),
      };
      conversation.save(reply);
      abort.current = new AbortController();
      try {
        await sendAssistantMessage(
          session,
          apiClient,
          { message, language: toLanguage(i18n.language), history },
          (event) => {
            reply = applyEvent(reply, event);
            conversation.save(reply);
          },
          abort.current.signal,
        );
        if (reply.kind === 'text' && reply.text === '' && reply.actions.length === 0) {
          reply = { ...reply, kind: 'error' };
          conversation.save(reply);
        }
      } catch (error) {
        setFailure(errorMessage(error));
        conversation.save({ ...reply, kind: 'error' });
      } finally {
        setSending(false);
        void queryClient.invalidateQueries({ queryKey: STATUS });
      }
    },
    [apiClient, conversation, i18n.language, queryClient, sending, session],
  );

  const clear = useCallback(() => conversation.clear(), [conversation]);

  return { messages, send, sending, failure, clear };
}
