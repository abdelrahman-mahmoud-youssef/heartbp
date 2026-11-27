import { screen } from '@testing-library/react-native';
import { I18nManager, StyleSheet } from 'react-native';

import { renderApp } from '../../../test/render-app';
import { Icon } from './icon';

const transform = (name: string) =>
  StyleSheet.flatten(
    screen.getByTestId(`icon-${name}`, { includeHiddenElements: true }).props.style,
  )?.transform;

test('in RTL a directional icon mirrors and a non-directional one does not', async () => {
  jest.replaceProperty(I18nManager, 'isRTL', true);

  await renderApp(
    <>
      <Icon name="chevron-forward" color="black" directional />
      <Icon name="today-outline" color="black" />
    </>,
    { language: 'ar' },
  );

  expect(transform('chevron-forward')).toEqual([{ scaleX: -1 }]);
  expect(transform('today-outline')).toBeUndefined();
});

test('in LTR nothing mirrors', async () => {
  jest.replaceProperty(I18nManager, 'isRTL', false);

  await renderApp(<Icon name="chevron-forward" color="black" directional />, { language: 'en' });

  expect(transform('chevron-forward')).toBeUndefined();
});
