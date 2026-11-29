import type { ExpoConfig } from 'expo/config';

import ar from './src/core/i18n/ar.json';
import en from './src/core/i18n/en.json';

const fonts = [
  'Alexandria-SemiBold',
  'Alexandria-Bold',
  'NotoSansArabic-Regular',
  'NotoSansArabic-Medium',
  'NotoSansArabic-SemiBold',
  'NotoSans-Regular',
  'NotoSans-Medium',
  'NotoSans-SemiBold',
].map((name) => `./assets/fonts/${name}.ttf`);

// EAS sets EAS_BUILD for every cloud build; those must name a real https backend.
export function resolveApiBaseUrl(env: Record<string, string | undefined>): string {
  const value = env.HEARTBP_API_BASE_URL;
  const easBuild = env.EAS_BUILD === 'true' || env.EAS_BUILD === '1';
  if (value == null) {
    if (easBuild) {
      throw new Error('HEARTBP_API_BASE_URL must be set for EAS builds');
    }
    return 'http://localhost:8080';
  }
  const pattern = easBuild ? /^https:\/\/[^\s/]+/ : /^https?:\/\/[^\s/]+/;
  if (!pattern.test(value)) {
    throw new Error('HEARTBP_API_BASE_URL must be an absolute URL (https for EAS builds)');
  }
  return value.replace(/\/+$/, '');
}

// Splash and icon backgrounds are the `paper` token; app config cannot import from src/.
const paper = '#F4F6F3';
// Token colors for the native picker dialogs, which cannot read the theme at runtime.
const primary = '#1D5C52';
const ink = '#15302C';
const surface = '#FFFFFF';

function iosPermissionText(text: { location: string; contacts: string }) {
  return {
    NSLocationWhenInUseUsageDescription: text.location,
    NSContactsUsageDescription: text.contacts,
  };
}

const config: ExpoConfig = {
  name: 'HeartBP',
  slug: 'heartbp',
  owner: 'bedonassef02',
  scheme: 'heartbp',
  version: '1.0.0',
  orientation: 'portrait',
  icon: './assets/images/icon.png',
  userInterfaceStyle: 'light',
  ios: {
    bundleIdentifier: 'com.abdelrahmanmahmoud.heartbp',
    icon: './assets/expo.icon',
  },
  android: {
    package: 'com.abdelrahmanmahmoud.heartbp',
    adaptiveIcon: {
      backgroundColor: paper,
      foregroundImage: './assets/images/android-icon-foreground.png',
      backgroundImage: './assets/images/android-icon-background.png',
      monochromeImage: './assets/images/android-icon-monochrome.png',
    },
    predictiveBackGestureEnabled: false,
    // Medication reminders need exact alarms. USE_EXACT_ALARM is reserved by Play for alarm-clock apps.
    permissions: ['android.permission.SCHEDULE_EXACT_ALARM'],
    // expo-contacts declares write access; the app only reads the one contact the patient picks.
    blockedPermissions: ['android.permission.WRITE_CONTACTS'],
  },
  locales: {
    ar: { ios: iosPermissionText(ar.permissions) },
    en: { ios: iosPermissionText(en.permissions) },
  },
  plugins: [
    'expo-router',
    [
      'expo-splash-screen',
      { backgroundColor: paper, image: './assets/images/splash-icon.png', imageWidth: 76 },
    ],
    ['expo-sqlite', { useSQLCipher: true }],
    ['expo-localization', { supportsRTL: true, supportedLocales: ['ar', 'en'] }],
    ['expo-build-properties', { android: { minSdkVersion: 26 } }],
    ['expo-font', { fonts }],
    'expo-secure-store',
    'expo-notifications',
    'expo-background-task',
    [
      'expo-location',
      {
        locationWhenInUsePermission: en.permissions.location,
        locationAlwaysAndWhenInUsePermission: false,
        locationAlwaysPermission: false,
        locationFullAccuracyPermission: false,
        motionUsagePermission: false,
      },
    ],
    ['expo-contacts', { contactsPermission: en.permissions.contacts }],
    [
      '@react-native-community/datetimepicker',
      {
        android: {
          datePicker: {
            colorAccent: { light: primary },
            colorControlActivated: { light: primary },
            textColorPrimary: { light: ink },
            windowBackground: { light: surface },
          },
          timePicker: {
            background: { light: surface },
            headerBackground: { light: primary },
            numbersSelectorColor: { light: primary },
            numbersTextColor: { light: ink },
          },
        },
      },
    ],
  ],
  experiments: {
    typedRoutes: true,
    reactCompiler: true,
  },
  extra: {
    apiBaseUrl: resolveApiBaseUrl(process.env),
    eas: { projectId: '9d9932c6-2365-4b56-872f-e3d10bf74b3f' },
  },
};

export default config;
