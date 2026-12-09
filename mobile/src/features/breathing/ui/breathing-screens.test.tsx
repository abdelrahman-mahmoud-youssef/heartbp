import { act, fireEvent, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import { AccessibilityInfo } from 'react-native';

import ar from '@/core/i18n/ar.json';
import en from '@/core/i18n/en.json';
import type { Language } from '@/core/i18n/language';

import { renderApp } from '../../../../test/render-app';
import { expectAccessible } from '../../../../test/screen-checks';
import { BreathingScreen } from './breathing-screen';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));

const strings = { ar, en };

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

const advance = async (ms: number) => {
  await act(async () => {
    jest.advanceTimersByTime(ms);
  });
};

describe.each(['ar', 'en'] as const)('in %s', (language: Language) => {
  const text = strings[language];

  test('a session breathes in, then out, then offers to measure', async () => {
    await renderApp(<BreathingScreen />, { language });
    expectAccessible('breathing-screen');
    expect(screen.getByText(text.clinical.breathing.disclaimer)).toBeOnTheScreen();

    await fireEvent.press(screen.getByTestId('breathing-minutes-3'));
    await fireEvent.press(screen.getByTestId('breathing-start'));
    expect(screen.getByTestId('breathing-phase')).toHaveTextContent(text.breathing.in);
    await advance(5_000);
    expect(screen.getByTestId('breathing-phase')).toHaveTextContent(text.breathing.out);

    await advance(3 * 60_000);
    expect(screen.queryByTestId('breathing-phase')).toBeNull();
    await fireEvent.press(screen.getByTestId('breathing-measure'));
    expect(router.push).toHaveBeenCalledWith('/reading/new');
  });

  test('with reduce motion on, a countdown replaces the circle', async () => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
    await renderApp(<BreathingScreen />, { language });
    await act(async () => {});

    await fireEvent.press(screen.getByTestId('breathing-start'));

    expect(screen.queryByTestId('breathing-circle')).toBeNull();
    expect(screen.getByTestId('breathing-countdown')).toHaveTextContent('5');
    await advance(2_000);
    expect(screen.getByTestId('breathing-countdown')).toHaveTextContent('3');
  });

  test('stopping returns to the start without offering to measure', async () => {
    await renderApp(<BreathingScreen />, { language });
    await fireEvent.press(screen.getByTestId('breathing-start'));
    expect(screen.getByTestId('breathing-circle')).toBeOnTheScreen();

    await fireEvent.press(screen.getByTestId('breathing-stop'));

    expect(screen.getByTestId('breathing-start')).toBeOnTheScreen();
    expect(screen.queryByTestId('breathing-measure')).toBeNull();
  });
});
