import { router, type Href } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputKeyPressEvent,
} from 'react-native';

import { isolateLtr, ltrLayout } from '@/core/i18n/isolate';
import { formatTime } from '@/core/i18n/format';
import { toLanguage, type Language } from '@/core/i18n/language';
import { errorMessage } from '@/core/network/error-messages';
import { readSetting, settingsStorage } from '@/core/settings';
import { useThemedStyles, useTokens } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';
import { Card } from '@/core/ui/card';
import { EmergencyCallButton } from '@/core/ui/emergency-call-button';
import { ErrorNotice } from '@/core/ui/error-notice';
import { Icon } from '@/core/ui/icon';
import type { Interaction } from '@/core/ui/interaction';
import { Notice } from '@/core/ui/notice';
import { PageHeader } from '@/core/ui/page-header';
import { PrimaryButton } from '@/core/ui/primary-button';
import { Screen } from '@/core/ui/screen';
import { Skeleton } from '@/core/ui/skeleton';
import { SecondaryButton } from '@/core/ui/secondary-button';
import { useEmergencyCall } from '@/features/emergency/ui/use-emergency-call';

import type {
  AssistantAction,
  AssistantScreen as Destination,
  ChatMessage,
} from '../domain/conversation';
import { Appear, ListeningPulse, TypingDots, useTypewriter } from './motion';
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
        <Skeleton label={t('assistant.loading')} />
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
          icon="check"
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
  const [openedAt] = useState(() => Date.now());
  const dictation = useDictation(language, setDraft);
  const readAloud = useReadAloud(language);
  const lastId = messages.at(-1)?.id;

  const submit = (text: string) => {
    if (text.trim() === '' || sending) return;
    setDraft('');
    void send(text);
  };

  return (
    <Screen
      testID="assistant-screen"
      header={<CallFirst />}
      footer={
        <Composer
          draft={draft}
          onDraft={setDraft}
          onSubmit={() => submit(draft)}
          sending={sending}
          remaining={remaining}
          dictation={dictation}
        />
      }
    >
      <PageHeader title={t('assistant.title')}>
        {messages.length > 0 && (
          <Pressable
            accessibilityRole="button"
            onPress={clear}
            testID="assistant-clear"
            style={({ pressed, hovered }: Interaction) => [
              styles.chip,
              styles.clear,
              (hovered || pressed) && styles.chipActive,
            ]}
          >
            <Icon
              name="trash-can-outline"
              color={styles.chipText.color}
              size={styles.small.fontSize}
            />
            <Text style={styles.chipText}>{t('assistant.clear')}</Text>
          </Pressable>
        )}
      </PageHeader>
      <Notice text={disclaimer} />
      <View style={styles.thread}>
        <AssistantRow>
          <View style={[styles.bubble, styles.theirs]}>
            <Text style={styles.body}>{t('assistant.cardBody')}</Text>
          </View>
        </AssistantRow>
        {messages.length === 0 && (
          <View accessibilityLabel={t('assistant.suggestionsLabel')} style={styles.suggestions}>
            {suggestions.map((s) => (
              <Pressable
                key={s}
                accessibilityRole="button"
                onPress={() => submit(t(`assistant.suggestions.${s}`))}
                testID={`suggestion-${s}`}
                style={({ pressed, hovered }: Interaction) => [
                  styles.chip,
                  (hovered || pressed) && styles.chipActive,
                ]}
              >
                <Text style={styles.chipText}>{t(`assistant.suggestions.${s}`)}</Text>
              </Pressable>
            ))}
          </View>
        )}
        {messages.map((m) => (
          <Appear key={m.id} animate={m.createdAt.getTime() >= openedAt}>
            <MessageView
              message={m}
              streaming={sending && m.id === lastId}
              speaking={readAloud.speakingId === m.id}
              onReadAloud={() => readAloud.toggle(m.id, m.text)}
            />
          </Appear>
        ))}
      </View>
      {failure != null && <ErrorNotice message={failure} />}
    </Screen>
  );
}

function Composer({
  draft,
  onDraft,
  onSubmit,
  sending,
  remaining,
  dictation,
}: {
  draft: string;
  onDraft: (text: string) => void;
  onSubmit: () => void;
  sending: boolean;
  remaining: number;
  dictation: ReturnType<typeof useDictation>;
}) {
  const { t, i18n } = useTranslation();
  const tokens = useTokens();
  const styles = useThemedStyles(makeStyles);
  const [focused, setFocused] = useState(false);
  const canSend = draft.trim() !== '' && !sending;

  const enterSends = (event: TextInputKeyPressEvent) => {
    const key = event.nativeEvent as TextInputKeyPressEvent['nativeEvent'] & { shiftKey?: boolean };
    if (Platform.OS !== 'web' || key.key !== 'Enter' || key.shiftKey === true) return;
    event.preventDefault();
    onSubmit();
  };

  return (
    <>
      {dictation.problem != null && (
        <Notice
          tone="warning"
          text={t(
            dictation.problem === 'denied'
              ? Platform.OS === 'web'
                ? 'assistant.micDeniedWeb'
                : 'assistant.micDenied'
              : dictation.problem === 'notHeard'
                ? 'assistant.notHeard'
                : 'assistant.voiceUnavailable',
          )}
        />
      )}
      <View style={styles.composer}>
        <View style={[styles.field, focused && styles.fieldFocused]}>
          <ListeningWrap listening={dictation.listening}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t(
                dictation.listening ? 'assistant.listening' : 'assistant.speak',
              )}
              accessibilityState={{ selected: dictation.listening }}
              onPress={() => void dictation.toggle()}
              testID="assistant-speak"
              style={({ pressed, hovered }: Interaction) => [
                styles.round,
                styles.mic,
                (hovered || pressed) && styles.micActive,
                dictation.listening && styles.recording,
              ]}
            >
              <Icon
                name={dictation.listening ? 'stop' : 'microphone'}
                color={dictation.listening ? tokens.color.onPrimary : tokens.color.primary}
              />
            </Pressable>
          </ListeningWrap>
          <TextInput
            accessibilityLabel={t('assistant.inputLabel')}
            placeholder={t(dictation.listening ? 'assistant.listening' : 'assistant.inputLabel')}
            placeholderTextColor={tokens.color.inkMuted}
            value={draft}
            onChangeText={onDraft}
            onKeyPress={enterSends}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            multiline
            {...(Platform.OS === 'web' && { numberOfLines: 1 })}
            maxLength={2000}
            testID="assistant-input"
            style={[
              styles.input,
              Platform.OS === 'web' &&
                (i18n.dir() === 'rtl' ? styles.alignRight : styles.alignLeft),
            ]}
          />
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('assistant.send')}
          accessibilityState={{ disabled: !canSend }}
          onPress={onSubmit}
          testID="assistant-send"
          style={({ pressed, hovered }: Interaction) => [
            styles.round,
            styles.send,
            (hovered || pressed) && styles.sendActive,
            !canSend && styles.sendIdle,
          ]}
        >
          <Icon name="send" color={tokens.color.onPrimary} directional />
        </Pressable>
      </View>
      <Text style={styles.small}>{t('assistant.remaining', { count: remaining })}</Text>
    </>
  );
}

function ListeningWrap({ listening, children }: { listening: boolean; children: ReactNode }) {
  return listening ? <ListeningPulse>{children}</ListeningPulse> : <>{children}</>;
}

function AssistantRow({ children }: { children: ReactNode }) {
  const tokens = useTokens();
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.row}>
      <View style={styles.avatar}>
        <Icon
          name="robot-happy-outline"
          color={tokens.color.onPrimary}
          size={tokens.iconSizeSmall}
        />
      </View>
      <View style={styles.theirsColumn}>{children}</View>
    </View>
  );
}

function clock(at: Date, language: Language) {
  const pad = (n: number) => String(n).padStart(2, '0');
  return formatTime(`${pad(at.getHours())}:${pad(at.getMinutes())}`, language);
}

function MessageView({
  message,
  streaming,
  speaking,
  onReadAloud,
}: {
  message: ChatMessage;
  streaming: boolean;
  speaking: boolean;
  onReadAloud: () => void;
}) {
  const { t, i18n } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  const { emergency, call } = useEmergencyCall();
  const language = toLanguage(i18n.language);
  const text =
    message.kind === 'deferral'
      ? t('clinical.assistant.doseDeferral')
      : message.kind === 'error'
        ? t('assistant.failed')
        : message.text;
  const typed = useTypewriter(text, streaming);
  const time = clock(message.createdAt, language);

  if (message.role === 'user') {
    return (
      <View style={styles.mineColumn} testID="message-user">
        <View style={[styles.bubble, styles.mine]}>
          <Text style={styles.mineText}>{message.text}</Text>
        </View>
        <Text style={styles.time}>{time}</Text>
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
  const waiting = streaming && text === '' && message.actions.length === 0;
  return (
    <AssistantRow>
      <View
        style={[styles.bubble, styles.theirs, message.kind === 'error' && styles.failed]}
        testID={`message-${message.kind}`}
      >
        {waiting ? (
          <TypingDots label={t('assistant.writing')} />
        ) : (
          typed !== '' && <Text style={styles.body}>{typed}</Text>
        )}
        {message.actions.map((action, i) => (
          <ActionView key={i} action={action} />
        ))}
      </View>
      {!waiting && (
        <View style={styles.meta}>
          <Text style={styles.time}>{time}</Text>
          {message.kind === 'text' && text !== '' && !streaming && (
            <Pressable
              accessibilityRole="button"
              onPress={onReadAloud}
              style={({ pressed, hovered }: Interaction) => [
                styles.listen,
                (hovered || pressed) && styles.chipActive,
              ]}
            >
              <Icon
                name={speaking ? 'stop-circle-outline' : 'volume-high'}
                color={styles.listenText.color}
                size={styles.small.fontSize}
              />
              <Text style={styles.listenText}>
                {t(speaking ? 'assistant.stopReading' : 'assistant.readAloud')}
              </Text>
            </Pressable>
          )}
        </View>
      )}
    </AssistantRow>
  );
}

function ActionView({ action }: { action: AssistantAction }) {
  const { t } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  if (action.kind === 'open_screen') {
    return (
      <SecondaryButton
        label={t(`assistant.openScreen.${action.screen}`)}
        icon="open-in-new"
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
        icon="pencil-outline"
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
    small: { ...tokens.type.label, color: tokens.color.inkMuted, textAlign: 'auto' },
    time: { ...tokens.type.label, color: tokens.color.inkMuted, textAlign: 'auto' },
    heading: { ...tokens.type.heading, color: tokens.color.ink, textAlign: 'auto' },
    reading: { ...tokens.type.title, color: tokens.color.ink, textAlign: 'left' },
    thread: { gap: tokens.space.md },
    row: { flexDirection: 'row', alignItems: 'flex-end', gap: tokens.space.sm },
    avatar: {
      width: tokens.space.xl,
      height: tokens.space.xl,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: tokens.radius.pill,
      backgroundColor: tokens.color.primary,
      marginBottom: tokens.space.lg,
    },
    theirsColumn: {
      flexShrink: 1,
      maxWidth: '88%',
      gap: tokens.space.xs,
      alignItems: 'flex-start',
    },
    mineColumn: {
      alignSelf: 'flex-end',
      maxWidth: '85%',
      gap: tokens.space.xs,
      alignItems: 'flex-end',
    },
    bubble: {
      gap: tokens.space.sm,
      paddingHorizontal: tokens.space.md,
      paddingVertical: tokens.space.sm + tokens.space.xs,
      borderRadius: tokens.radius.card,
    },
    theirs: {
      borderBottomStartRadius: tokens.space.xs,
      backgroundColor: tokens.color.surface,
      ...tokens.elevation.raised,
    },
    failed: { backgroundColor: tokens.color.statusSevereSoft },
    mine: { borderBottomEndRadius: tokens.space.xs, backgroundColor: tokens.color.primary },
    mineText: { ...tokens.type.body, color: tokens.color.onPrimary, textAlign: 'auto' },
    meta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: tokens.space.sm },
    listen: {
      minHeight: tokens.touchTarget,
      flexDirection: 'row',
      alignItems: 'center',
      gap: tokens.space.xs,
      paddingHorizontal: tokens.space.sm,
      borderRadius: tokens.radius.pill,
    },
    listenText: { ...tokens.type.label, color: tokens.color.primary },
    suggestions: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: tokens.space.sm,
      paddingStart: tokens.space.xl + tokens.space.sm,
    },
    chip: {
      minHeight: tokens.touchTarget,
      flexDirection: 'row',
      alignItems: 'center',
      gap: tokens.space.xs,
      paddingHorizontal: tokens.space.md,
      borderRadius: tokens.radius.pill,
      borderWidth: 1,
      borderColor: tokens.color.outline,
      backgroundColor: tokens.color.surface,
    },
    clear: { alignSelf: 'flex-start' },
    chipActive: { backgroundColor: tokens.color.accentSoft },
    chipText: { ...tokens.type.label, color: tokens.color.ink, textAlign: 'auto' },
    composer: { flexDirection: 'row', alignItems: 'flex-end', gap: tokens.space.sm },
    round: {
      width: tokens.touchTarget,
      height: tokens.touchTarget,
      minWidth: tokens.touchTarget,
      minHeight: tokens.touchTarget,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: tokens.radius.pill,
    },
    mic: { backgroundColor: tokens.color.surface },
    micActive: { backgroundColor: tokens.color.accentSoft },
    recording: { backgroundColor: tokens.color.emergency },
    send: { backgroundColor: tokens.color.primary },
    sendActive: { backgroundColor: tokens.color.primaryPressed },
    sendIdle: { backgroundColor: tokens.color.inkMuted },
    field: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'flex-end',
      borderRadius: tokens.radius.card,
      borderWidth: 2,
      borderColor: tokens.color.outline,
      backgroundColor: tokens.color.surface,
    },
    fieldFocused: { borderColor: tokens.color.focus },
    // react-native-web gives inputs dir="auto", so an empty Arabic box would align its hint left.
    alignRight: { textAlign: 'right' },
    alignLeft: { textAlign: 'left' },
    input: {
      ...tokens.type.body,
      flex: 1,
      minHeight: tokens.touchTarget,
      maxHeight: tokens.touchTarget * 3,
      paddingEnd: tokens.space.md,
      paddingVertical: tokens.space.sm + tokens.space.xs / 2,
      color: tokens.color.ink,
      textAlign: 'auto',
    },
    proposal: {
      gap: tokens.space.sm,
      padding: tokens.space.md,
      borderRadius: tokens.radius.control,
      backgroundColor: tokens.color.sunken,
    },
  });
