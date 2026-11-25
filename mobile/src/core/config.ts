import Constants from 'expo-constants';

// Validated once, when app.config.ts is evaluated at build time.
export function apiBaseUrl(): string {
  return String(Constants.expoConfig?.extra?.apiBaseUrl);
}
