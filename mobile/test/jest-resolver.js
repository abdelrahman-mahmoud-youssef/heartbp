const reanimated = require('react-native-reanimated/jest/resolver');
const reactNative = require('@react-native/jest-preset/jest/resolver');

// Reanimated's resolver picks its Jest-safe files; React Native's keeps its subpaths mockable.
module.exports = (request, options) =>
  reanimated(request, {
    ...options,
    defaultResolver: (path, next) =>
      reactNative(path, { ...next, defaultResolver: options.defaultResolver }),
  });
