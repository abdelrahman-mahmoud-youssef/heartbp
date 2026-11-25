import { resolveApiBaseUrl } from '../../app.config';

test('local development falls back to localhost', () => {
  expect(resolveApiBaseUrl({})).toBe('http://localhost:8080');
});

test('a trailing slash is removed', () => {
  expect(resolveApiBaseUrl({ HEARTBP_API_BASE_URL: 'https://api.example.com/' })).toBe(
    'https://api.example.com',
  );
});

test('an EAS build without a base URL fails', () => {
  expect(() => resolveApiBaseUrl({ EAS_BUILD: 'true' })).toThrow('must be set');
});

test('an EAS build rejects plain http', () => {
  expect(() =>
    resolveApiBaseUrl({ EAS_BUILD: 'true', HEARTBP_API_BASE_URL: 'http://api.example.com' }),
  ).toThrow('https');
});

test('a value that is not a URL fails', () => {
  expect(() => resolveApiBaseUrl({ HEARTBP_API_BASE_URL: 'api.example.com' })).toThrow();
});
