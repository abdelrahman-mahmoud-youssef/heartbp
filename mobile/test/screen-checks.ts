import { screen, within } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { light } from '@/core/theme/tokens';

import { physicalStyleKeys } from './layout';

// The heartbp-ui-design checklist items a test can check: logical layout, touch targets, and the
// persistent emergency button on every screen but the emergency screen itself.
export function expectAccessible(testID: string, { emergencyBar = true } = {}) {
  const root = screen.getByTestId(testID);
  expect(physicalStyleKeys(root)).toEqual([]);
  for (const button of screen.queryAllByRole('button')) {
    expect(StyleSheet.flatten(button.props.style).minHeight).toBeGreaterThanOrEqual(
      light.touchTarget,
    );
  }
  if (emergencyBar) expect(within(root).getByTestId('emergency-bar')).toBeOnTheScreen();
  else expect(within(root).queryByTestId('emergency-bar')).toBeNull();
}
