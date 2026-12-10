import * as Speech from 'expo-speech';
import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } from 'expo-speech-recognition';
import { useCallback, useEffect, useState } from 'react';
import { Platform } from 'react-native';

import type { Language } from '@/core/i18n/language';

const PROBLEM_SHOWN_MS = 6000;

const locale = (language: Language) => (language === 'ar' ? 'ar-EG' : 'en-US');

export type VoiceProblem = 'unavailable' | 'denied' | 'notHeard';

// Dictation fills the text box only; what was heard never leaves the device except as the sent message.
export function useDictation(language: Language, onText: (text: string) => void) {
  const [listening, setListening] = useState(false);
  const [problem, setProblem] = useState<VoiceProblem>();

  useEffect(() => {
    if (problem == null) return;
    const id = setTimeout(() => setProblem(undefined), PROBLEM_SHOWN_MS);
    return () => clearTimeout(id);
  }, [problem]);

  useSpeechRecognitionEvent('result', (event) => {
    const text = event.results[0]?.transcript;
    if (text != null) onText(text);
  });
  useSpeechRecognitionEvent('end', () => setListening(false));
  useSpeechRecognitionEvent('error', (event) => {
    setListening(false);
    if (event.error === 'aborted') return;
    setProblem(
      event.error === 'not-allowed'
        ? 'denied'
        : event.error === 'no-speech' || event.error === 'speech-timeout'
          ? 'notHeard'
          : 'unavailable',
    );
  });

  const toggle = useCallback(async () => {
    if (listening) {
      ExpoSpeechRecognitionModule.stop();
      return;
    }
    setProblem(undefined);
    if (!ExpoSpeechRecognitionModule.isRecognitionAvailable()) {
      setProblem('unavailable');
      return;
    }
    const permission = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
    if (!permission.granted) {
      setProblem('denied');
      return;
    }
    ExpoSpeechRecognitionModule.start({
      lang: locale(language),
      interimResults: true,
      addsPunctuation: true,
      // Browsers without the language pack downloaded fail on-device requests outright.
      requiresOnDeviceRecognition:
        Platform.OS !== 'web' && ExpoSpeechRecognitionModule.supportsOnDeviceRecognition(),
    });
    setListening(true);
  }, [language, listening]);

  return { listening, problem, toggle };
}

export function useReadAloud(language: Language) {
  const [speakingId, setSpeakingId] = useState<string>();
  useEffect(() => () => void Speech.stop(), []);

  const toggle = useCallback(
    (id: string, text: string) => {
      void Speech.stop();
      if (speakingId === id) {
        setSpeakingId(undefined);
        return;
      }
      setSpeakingId(id);
      Speech.speak(text, {
        language: locale(language),
        onDone: () => setSpeakingId(undefined),
        onStopped: () => setSpeakingId(undefined),
        onError: () => setSpeakingId(undefined),
      });
    },
    [language, speakingId],
  );

  return { speakingId, toggle };
}
