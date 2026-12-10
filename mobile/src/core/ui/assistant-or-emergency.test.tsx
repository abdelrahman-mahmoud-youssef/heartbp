import { screen } from '@testing-library/react-native';
import { usePathname } from 'expo-router';
import { Text } from 'react-native';

import { renderApp } from '../../../test/render-app';
import { AssistantShortcutContext } from './assistant-shortcut';
import { Screen } from './screen';

jest.mock('expo-router', () => ({ router: { push: jest.fn() }, usePathname: jest.fn(() => '/') }));

const page = (shortcut: boolean) => (
  <AssistantShortcutContext.Provider value={shortcut}>
    <Screen testID="page">
      <Text>content</Text>
    </Screen>
  </AssistantShortcutContext.Provider>
);

test('patient screens show the assistant where the emergency button was', async () => {
  await renderApp(page(true), { language: 'ar' });
  expect(screen.getByTestId('assistant-button')).toBeOnTheScreen();
  expect(screen.queryByTestId('emergency-bar')).toBeNull();
});

test('the chat screen shows neither floating button, since it pins its own call button', async () => {
  jest.mocked(usePathname).mockReturnValue('/assistant');
  await renderApp(page(true), { language: 'en' });
  expect(screen.queryByTestId('emergency-bar')).toBeNull();
  expect(screen.queryByTestId('assistant-button')).toBeNull();
});

test('screens without the assistant, such as errors and linking, keep the emergency button', async () => {
  await renderApp(page(false), { language: 'ar' });
  expect(screen.getByTestId('emergency-bar')).toBeOnTheScreen();
});
