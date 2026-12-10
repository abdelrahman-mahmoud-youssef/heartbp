const expoPreset = require('jest-expo/jest-preset');
const webPreset = require('jest-expo/web/jest-preset');

// uuid 14 and the FormatJS polyfills ship only ES modules, so they are transformed like Expo's.
const withUuid = (patterns) => [
  patterns[0].replace('(?!(', '(?!(uuid|@formatjs|'),
  ...patterns.slice(1),
];

module.exports = {
  projects: [
    {
      displayName: 'native',
      preset: 'jest-expo',
      globalSetup: '<rootDir>/test/global-setup.js',
      resolver: '<rootDir>/test/jest-resolver.js',
      // The native notifications module is replaced at its boundary; the app's adapter still runs.
      moduleNameMapper: {
        '^expo-notifications$': '<rootDir>/test/fakes/expo-notifications.ts',
        '^expo-background-task$': '<rootDir>/test/fakes/expo-background-task.ts',
        '^expo-task-manager$': '<rootDir>/test/fakes/expo-task-manager.ts',
        '^expo-sqlite/kv-store$': '<rootDir>/test/fakes/kv-store.ts',
        '^expo-location$': '<rootDir>/test/fakes/expo-location.ts',
        '^expo-sms$': '<rootDir>/test/fakes/expo-sms.ts',
        '^expo-contacts$': '<rootDir>/test/fakes/expo-contacts.ts',
        '^expo-print$': '<rootDir>/test/fakes/expo-print.ts',
        '^expo-sharing$': '<rootDir>/test/fakes/expo-sharing.ts',
        '^expo-file-system$': '<rootDir>/test/fakes/expo-file-system.ts',
        '^@maplibre/maplibre-react-native$': '<rootDir>/test/fakes/maplibre.tsx',
        '^@react-native-community/datetimepicker$': '<rootDir>/test/fakes/datetimepicker.tsx',
      },
      transformIgnorePatterns: withUuid(expoPreset.transformIgnorePatterns),
    },
    {
      displayName: 'web',
      preset: 'jest-expo/web',
      testMatch: ['**/?(*.)+(spec|test).web.[jt]s?(x)'],
      transformIgnorePatterns: withUuid(webPreset.transformIgnorePatterns),
    },
  ],
};
