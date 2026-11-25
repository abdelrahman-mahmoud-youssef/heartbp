import { screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import i18n from '@/core/i18n/i18n';
import { light } from '@/core/theme/tokens';

import { renderApp } from '../../../../test/render-app';
import { HomeScreen } from './home-screen';

type Node = ReturnType<typeof screen.getByTestId>;

const PHYSICAL_KEYS =
  /^(left|right|marginLeft|marginRight|paddingLeft|paddingRight|borderLeft\w*|borderRight\w*)$/;

function physicalStyleKeys(root: Node): string[] {
  const found: string[] = [];
  const visit = (node: Node) => {
    for (const prop of ['style', 'contentContainerStyle']) {
      const style = StyleSheet.flatten(node.props[prop]) ?? {};
      found.push(...Object.keys(style).filter((key) => PHYSICAL_KEYS.test(key)));
    }
    node.children.forEach((child) => typeof child !== 'string' && visit(child));
  };
  visit(root);
  return found;
}

describe.each([
  ['ar', 'أهلًا بك', 'التطبيق جاهز. لا توجد بيانات محفوظة بعد.'],
  ['en', 'Welcome', 'The app is ready. Nothing is saved yet.'],
] as const)('home screen in %s', (language, title, body) => {
  test('renders the title as a header and the body from the translation file', async () => {
    await renderApp(<HomeScreen />, { language });

    expect(screen.getByRole('header', { name: title })).toBeOnTheScreen();
    expect(screen.getByText(body)).toBeOnTheScreen();
    expect(i18n.language).toBe(language);
  });

  test("uses the language's fonts from the tokens", async () => {
    await renderApp(<HomeScreen />, { language });

    const titleStyle = StyleSheet.flatten(screen.getByRole('header').props.style);
    const bodyStyle = StyleSheet.flatten(screen.getByText(body).props.style);
    expect(titleStyle.fontFamily).toBe(light.typeByLanguage[language].title.fontFamily);
    expect(bodyStyle.fontFamily).toBe(light.typeByLanguage[language].bodyLarge.fontFamily);
  });

  test('uses only logical layout properties, so native RTL mirrors it in Arabic', async () => {
    await renderApp(<HomeScreen />, { language });

    expect(physicalStyleKeys(screen.getByTestId('home-screen'))).toEqual([]);
  });
});

test('Arabic and English use different body fonts', () => {
  expect(light.typeByLanguage.ar.bodyLarge.fontFamily).toBe('NotoSansArabic-Regular');
  expect(light.typeByLanguage.en.bodyLarge.fontFamily).toBe('NotoSans-Regular');
});
