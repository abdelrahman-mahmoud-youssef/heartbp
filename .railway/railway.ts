import { defineRailway, github, postgres, preserve, service } from 'railway/iac';

const EUROPE_WEST = 'europe-west4-drams3a';
// The names the apps, builds and MCP connectors already use, kept when staging was removed (decided 2026-12-10).
const API_DOMAIN = 'api-staging-bf060240.up.railway.app';
const WEB_DOMAIN = 'heartbp-web-staging.up.railway.app';

export default defineRailway((ctx, project) => {
  if (!ctx.isEnvironment('production')) {
    throw new Error('only the production environment is defined here');
  }

  const db = postgres('Postgres', { region: EUROPE_WEST });

  const api = service('api', {
    source: github('abdelrahman-mahmoud-youssef/heartbp', { branch: 'main', rootDirectory: '/backend' }),
    // Patterns match from the repository root even with a root directory, so only backend changes deploy.
    build: { builder: 'RAILPACK', watchPatterns: ['/backend/**'] },
    healthcheck: '/readyz',
    regions: { [EUROPE_WEST]: 1 },
    // Above the API's 25 s shutdown deadline; Railway's default of 0 sends SIGKILL right after SIGTERM.
    deploy: { drainingSeconds: 30 },
    networking: { serviceDomains: { [API_DOMAIN]: {} } },
    env: {
      RAILPACK_GO_BIN: 'api',
      DATABASE_URL: db.env.DATABASE_URL,
      AUTH_HMAC_KEY: preserve(),
      // The model key is set by hand with --stdin and never kept in this file.
      ASSISTANT_API_KEY: preserve(),
      ASSISTANT_PROVIDER: 'anthropic',
      CORS_ALLOWED_ORIGINS: `https://${WEB_DOMAIN}`,
      PUBLIC_API_URL: `https://${API_DOMAIN}`,
      PUBLIC_WEB_URL: `https://${WEB_DOMAIN}`,
    },
  });

  const web = service('web', {
    source: github('abdelrahman-mahmoud-youssef/heartbp', { branch: 'main', rootDirectory: '/mobile' }),
    build: {
      builder: 'RAILPACK',
      watchPatterns: ['/mobile/**'],
      buildCommand: 'npm run web:export',
    },
    startCommand: 'npm run web:serve',
    healthcheck: '/',
    regions: { [EUROPE_WEST]: 1 },
    networking: { serviceDomains: { [WEB_DOMAIN]: {} } },
    env: {
      HEARTBP_API_BASE_URL: `https://${API_DOMAIN}`,
    },
  });

  return project('heartbp', { resources: [db, api, web] });
});
