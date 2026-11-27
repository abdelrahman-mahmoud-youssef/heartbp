const expoPreset = require('jest-expo/jest-preset');

module.exports = {
  preset: 'jest-expo',
  globalSetup: '<rootDir>/test/global-setup.js',
  // The native notifications module is replaced at its boundary; the app's adapter still runs.
  moduleNameMapper: {
    '^expo-notifications$': '<rootDir>/test/fakes/expo-notifications.ts',
    '^@react-native-community/datetimepicker$': '<rootDir>/test/fakes/datetimepicker.tsx',
  },
  // uuid 14 ships only ES modules, so it must be transformed like the Expo packages.
  transformIgnorePatterns: [
    expoPreset.transformIgnorePatterns[0].replace('(?!(', '(?!(uuid|'),
    ...expoPreset.transformIgnorePatterns.slice(1),
  ],
};
