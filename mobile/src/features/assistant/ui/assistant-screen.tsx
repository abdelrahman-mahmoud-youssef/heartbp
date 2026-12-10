import { router, type Href } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { isolateLtr, ltrLayout } from '@/core/i18n/isolate';
import { toLanguage } from '@/core/i18n/language';
import { errorMessage } from '@/core/network/error-messages';
import { readSetting, settingsStorage } from '@/core/settings';
import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';
import { Card } from '@/core/ui/card';
import { EmergencyCallButton } from '@/core/ui/emergency-call-button';
import { ErrorNotice } from '@/core/ui/error-notice';
import { Notice } from '@/core/ui/notice';
import { PageHeader } from '@/core/ui/page-header';
import { PrimaryButton } from '@/core/ui/primary-button';
import { Screen } from '@/core/ui/screen';
import { SecondaryButton } from '@/core/ui/secondary-button';
import { TextField } from '@/core/ui/text-field';
import { useEmergencyCall } from '@/features/emergency/ui/use-emergency-call';

import type {
  AssistantAction,
  AssistantScreen as Destination,
  ChatMessage,
} from '../domain/conversation';
import { useAssistantConsent, useAssistantStatus, useConversation } from './use-assistant';
import { useDictation, useReadAloud } from './use-voice';

const INTRO_SEEN = 'assistant.introSeen';

const destinations: Record<Destination, Href> = {
  emergency: '/emergency',
  hospitals: '/hospitals',
  report: '/report',
  medications: '/medications',
  breathing: '/breathing',
};

const suggestions = ['latest', 'week', 'measure', 'insights'] as const;

function CallFirst() {
  const { t } = useTranslation();
  const { emergency, call } = useEmergencyCall();
  return (
    <EmergencyCallButton
      label={t('clinical.emergency.call', { number: isolateLtr(emergency.number) })}
      onPress={call}
      testID="assistant-call-first"
    />
  );
}

export function AssistantScreen() {
  const { t } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  const status = useAssistantStatus();
  const consent = useAssistantConsent();
  const [introSeen, setIntroSeen] = useState(
    () => readSetting(settingsStorage, INTRO_SEEN) != null,
  );
  const { emergency } = useEmergencyCall();

  const choose = (allow: boolean) => {
    settingsStorage.setItemSync(INTRO_SEEN, '1');
    setIntroSeen(true);
    if (allow) consent.mutate(true);
  };

  if (status.isPending) {
    return (
      <Screen testID="assistant-screen">
        <CallFirst />
        <PageHeader title={t('assistant.title')} />
        <Text style={styles.body}>{t('assistant.loading')}</Text>
      </Screen>
    );
  }
  if (status.isError) {
    return (
      <Screen testID="assistant-screen">
        <CallFirst />
        <PageHeader title={t('assistant.title')} />
        <ErrorNotice message={errorMessage(status.error)} />
      </Screen>
    );
  }
  if (!status.data.available) {
    return (
      <Screen testID="assistant-screen">
        <CallFirst />
        <PageHeader title={t('assistant.title')} />
        <Notice text={t('assistant.unavailable')} />
      </Screen>
    );
  }
  if (!introSeen && !status.data.consent) {
    return (
      <Screen testID="assistant-screen">
        <CallFirst />
        <PageHeader title={t('assistant.consentTitle')} />
        <Text style={styles.body}>{t('assistant.consentBody')}</Text>
        <Notice
          text={t('clinical.assistant.disclaimer', { number: isolateLtr(emergency.number) })}
        />
        <PrimaryButton
          label={t('assistant.consentAllow')}
          icon="checkmark"
          onPress={() => choose(true)}
          testID="assistant-allow"
        />
        <SecondaryButton
          label={t('assistant.consentWithout')}
          onPress={() => choose(false)}
          testID="assistant-without"
        />
      </Screen>
    );
  }
  return (
    <Chat
      remaining={status.data.remainingToday}
      disclaimer={t('clinical.assistant.disclaimer', { number: isolateLtr(emergency.number) })}
    />
  );
}

function Chat({ remaining, disclaimer }: { remaining: number; disclaimer: string }) {
  const { t, i18n } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  const language = toLanguage(i18n.language);
  const { messages, send, sending, failure, clear } = useConversation();
  const [draft, setDraft] = useState('');
  const dictation = useDictation(language, setDraft);
  const readAloud = useReadAloud(language);

  const submit = (text: string) => {
    if (text.trim() === '') return;
    setDraft('');
    void send(text);
  };

  return (
    <Screen testID="assistant-screen">
      <CallFirst />
      <PageHeader title={t('assistant.title')} />
      <Notice text={disclaimer} />
      {messages.length === 0 && (
        <View accessibilityLabel={t('assistant.suggestionsLabel')} style={styles.suggestions}>
          {suggestions.map((s) => (
            <SecondaryButton
              key={s}
              label={t(`assistant.suggestions.${s}`)}
              onPress={() => submit(t(`assistant.suggestions.${s}`))}
              testID={`suggestion-${s}`}
            />
          ))}
        </View>
      )}
      {messages.map((m) => (
        <MessageView
          key={m.id}
          message={m}
          speaking={readAloud.speakingId === m.id}
          onReadAloud={() => readAloud.toggle(m.id, m.text)}
        />
      ))}
      {sending && <Text style={styles.muted}>{t('assistant.writing')}</Text>}
      {failure != null && <ErrorNotice message={failure} />}
      <Card>
        <TextField
          label={t('assistant.inputLabel')}
          value={draft}
          onChangeText={setDraft}
          multiline
          onSubmitEditing={() => submit(draft)}
          testID="assistant-input"
        />
        {dictation.problem != null && (
          <Notice
            tone="warning"
            text={t(
              dictation.problem === 'denied' ? 'assistant.micDenied' : 'assistant.voiceUnavailable',
            )}
          />
        )}
        <SecondaryButton
          label={t(dictation.listening ? 'assistant.listening' : 'assistant.speak')}
          icon={dictation.listening ? 'stop-circle-outline' : 'mic-outline'}
          onPress={() => void dictation.toggle()}
          testID="assistant-speak"
        />
        <PrimaryButton
          label={t('assistant.send')}
          icon="send"
          onPress={() => submit(draft)}
          testID="assistant-send"
        />
        <Text style={styles.muted}>{t('assistant.remaining', { count: remaining })}</Text>
      </Card>
      {messages.length > 0 && (
        <SecondaryButton
          label={t('assistant.clear')}
          icon="trash-outline"
          onPress={clear}
          testID="assistant-clear"
        />
      )}
    </Screen>
  );
}

function MessageView({
  message,
  speaking,
  onReadAloud,
}: {
  message: ChatMessage;
  speaking: boolean;
  onReadAloud: () => void;
}) {
  const { t } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  const { emergency, call } = useEmergencyCall();

  if (message.role === 'user') {
    return (
      <View style={styles.user} testID="message-user">
        <Text style={styles.who}>{t('assistant.you')}</Text>
        <Text style={styles.body}>{message.text}</Text>
      </View>
    );
  }
  if (message.kind === 'emergency') {
    return (
      <Card testID="message-emergency">
        <Text accessibilityRole="header" style={styles.heading}>
          {t('clinical.emergency.title')}
        </Text>
        <EmergencyCallButton
          label={t('clinical.emergency.call', { number: isolateLtr(emergency.number) })}
          onPress={call}
          testID="assistant-call"
        />
        <SecondaryButton
          label={t('assistant.openScreen.emergency')}
          onPress={() => router.push('/emergency')}
        />
      </Card>
    );
  }
  const text =
    message.kind === 'deferral'
      ? t('clinical.assistant.doseDeferral')
      : message.kind === 'error'
        ? t('assistant.failed')
        : message.text;
  return (
    <Card testID={`message-${message.kind}`}>
      <Text style={styles.who}>{t('assistant.title')}</Text>
      {text !== '' && <Text style={styles.body}>{text}</Text>}
      {message.actions.map((action, i) => (
        <ActionView key={i} action={action} />
      ))}
      {message.kind === 'text' && text !== '' && (
        <SecondaryButton
          label={t(speaking ? 'assistant.stopReading' : 'assistant.readAloud')}
          icon={speaking ? 'stop-circle-outline' : 'volume-high-outline'}
          onPress={onReadAloud}
        />
      )}
    </Card>
  );
}

function ActionView({ action }: { action: AssistantAction }) {
  const { t } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  if (action.kind === 'open_screen') {
    return (
      <SecondaryButton
        label={t(`assistant.openScreen.${action.screen}`)}
        icon="open-outline"
        onPress={() => router.push(destinations[action.screen])}
        testID={`open-${action.screen}`}
      />
    );
  }
  const values = `${action.systolicMmhg}/${action.diastolicMmhg}`;
  return (
    <View style={styles.proposal} testID="reading-proposal">
      <Text style={styles.heading}>{t('assistant.proposeTitle')}</Text>
      <View style={ltrLayout}>
        <Text style={styles.reading}>
          {values} {t('readings.mmhg')}
        </Text>
      </View>
      {action.pulseBpm != null && (
        <Text style={styles.body}>{t('readings.pulseValue', { pulse: action.pulseBpm })}</Text>
      )}
      <SecondaryButton
        label={t('assistant.proposeAction')}
        icon="create-outline"
        onPress={() =>
          router.push({
            pathname: '/reading/new',
            params: {
              systolic: String(action.systolicMmhg),
              diastolic: String(action.diastolicMmhg),
              ...(action.pulseBpm != null && { pulse: String(action.pulseBpm) }),
            },
          })
        }
        testID="proposal-open"
      />
    </View>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    body: { ...tokens.type.body, color: tokens.color.ink, textAlign: 'auto' },
    muted: { ...tokens.type.label, color: tokens.color.inkMuted, textAlign: 'auto' },
    who: { ...tokens.type.label, color: tokens.color.inkMuted, textAlign: 'auto' },
    heading: { ...tokens.type.heading, color: tokens.color.ink, textAlign: 'auto' },
    reading: { ...tokens.type.title, color: tokens.color.ink, textAlign: 'left' },
    suggestions: { gap: tokens.space.sm },
    user: {
      gap: tokens.space.xs,
      padding: tokens.space.md,
      borderRadius: tokens.radius.card,
      backgroundColor: tokens.color.accentSoft,
      marginStart: tokens.space.xl,
    },
    proposal: {
      gap: tokens.space.sm,
      padding: tokens.space.md,
      borderRadius: tokens.radius.control,
      backgroundColor: tokens.color.sunken,
    },
  });
