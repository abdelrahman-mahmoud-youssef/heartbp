import * as Speech from 'expo-speech';
import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } from 'expo-speech-recognition';
import { useCallback, useEffect, useState } from 'react';

import type { Language } from '@/core/i18n/language';

const locale = (language: Language) => (language === 'ar' ? 'ar-EG' : 'en-US');

export type VoiceProblem = 'unavailable' | 'denied';

// Dictation fills the text box only; what was heard never leaves the device except as the sent message.
export function useDictation(language: Language, onText: (text: string) => void) {
  const [listening, setListening] = useState(false);
  const [problem, setProblem] = useState<VoiceProblem>();

  useSpeechRecognitionEvent('result', (event) => {
    const text = event.results[0]?.transcript;
    if (text != null) onText(text);
  });
  useSpeechRecognitionEvent('end', () => setListening(false));
  useSpeechRecognitionEvent('error', () => setListening(false));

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
      requiresOnDeviceRecognition: ExpoSpeechRecognitionModule.supportsOnDeviceRecognition(),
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
