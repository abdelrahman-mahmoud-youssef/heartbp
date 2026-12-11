import type { ExpoConfig } from 'expo/config';

import pkg from './package.json';
import ar from './src/core/i18n/ar.json';
import en from './src/core/i18n/en.json';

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

// Splash and icon colours are the `paper` and `ink` tokens; app config cannot import from src/.
const paper = '#FAF4EC';
// Token colors for the native picker dialogs, which cannot read the theme at runtime.
const primary = '#1D2B4C';
const ink = '#1D2B4C';
const surface = '#FFFFFF';

function iosPermissionText(text: {
  location: string;
  contacts: string;
  microphone: string;
  speech: string;
  photoLibrary: string;
}) {
  return {
    NSLocationWhenInUseUsageDescription: text.location,
    NSContactsUsageDescription: text.contacts,
    NSMicrophoneUsageDescription: text.microphone,
    NSSpeechRecognitionUsageDescription: text.speech,
    NSPhotoLibraryUsageDescription: text.photoLibrary,
  };
}

const config: ExpoConfig = {
  name: 'Cardiology',
  slug: 'heartbp',
  owner: 'bedonassef02',
  scheme: 'heartbp',
  version: pkg.version,
  runtimeVersion: { policy: 'fingerprint' },
  updates: { url: 'https://u.expo.dev/9d9932c6-2365-4b56-872f-e3d10bf74b3f' },
  orientation: 'portrait',
  icon: './assets/images/icon.png',
  userInterfaceStyle: 'light',
  ios: {
    bundleIdentifier: 'com.abdelrahmanmahmoud.heartbp',
    icon: './assets/images/icon.png',
    infoPlist: { NSPhotoLibraryUsageDescription: en.permissions.photoLibrary },
  },
  web: { favicon: './assets/images/favicon.png' },
  android: {
    package: 'com.abdelrahmanmahmoud.heartbp',
    adaptiveIcon: {
      backgroundColor: ink,
      foregroundImage: './assets/images/android-icon-foreground.png',
      backgroundImage: './assets/images/android-icon-background.png',
      monochromeImage: './assets/images/android-icon-monochrome.png',
    },
    predictiveBackGestureEnabled: false,
    // Backups would copy the encrypted database but not its Keystore key, so a restore cannot open it.
    allowBackup: false,
    // Medication reminders need exact alarms. USE_EXACT_ALARM is reserved by Play for alarm-clock apps.
    permissions: ['android.permission.SCHEDULE_EXACT_ALARM'],
    // expo-contacts declares write access and expo-file-system legacy storage; the app reads only the
    // one contact the patient picks and writes the report to its own cache.
    blockedPermissions: [
      'android.permission.WRITE_CONTACTS',
      'android.permission.READ_EXTERNAL_STORAGE',
      'android.permission.WRITE_EXTERNAL_STORAGE',
    ],
  },
  locales: {
    ar: { ios: iosPermissionText(ar.permissions) },
    en: { ios: iosPermissionText(en.permissions) },
  },
  plugins: [
    'expo-router',
    [
      'expo-splash-screen',
      { backgroundColor: paper, image: './assets/images/splash-icon.png', imageWidth: 160 },
    ],
    ['expo-sqlite', { useSQLCipher: true }],
    ['expo-localization', { supportsRTL: true, supportedLocales: ['ar', 'en'] }],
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
      'expo-speech-recognition',
      {
        microphonePermission: en.permissions.microphone,
        speechRecognitionPermission: en.permissions.speech,
      },
    ],
    '@maplibre/maplibre-react-native',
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
