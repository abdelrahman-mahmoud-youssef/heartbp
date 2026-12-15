import { fireEvent, screen } from '@testing-library/react-native';
import { Stack } from 'expo-router';
import { renderRouter, screen as routerScreen } from 'expo-router/testing-library';
import type { ReactNode } from 'react';
import { Text } from 'react-native';

import { ThemeProvider } from '@/core/theme/theme-provider';

import { BackButton } from './back-button';

function Themed({ children }: { children: ReactNode }) {
  return <ThemeProvider language="en">{children}</ThemeProvider>;
}

function Page() {
  return (
    <>
      <Text>page</Text>
      <BackButton />
    </>
  );
}

test('the back control on a page opened straight from a link goes Home', async () => {
  await renderRouter(
    { _layout: () => <Stack />, index: () => <Text>home</Text>, about: Page },
    { initialUrl: '/about', wrapper: Themed },
  );

  fireEvent.press(await screen.findByTestId('back'));

  expect(await screen.findByText('home')).toBeOnTheScreen();
  expect(routerScreen).toHavePathname('/');
});
