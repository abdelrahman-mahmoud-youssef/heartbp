import { defineRailway, github, postgres, preserve, service } from 'railway/iac';

const EUROPE_WEST = 'europe-west4-drams3a';
const WEB_DOMAIN = 'heartbp-web-staging.up.railway.app';

export default defineRailway((ctx, project) => {
  const staging = ctx.isEnvironment('staging');
  if (!staging && !ctx.isEnvironment('production')) {
    throw new Error('only the staging and production environments are defined here');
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
    env: {
      RAILPACK_GO_BIN: 'api',
      DATABASE_URL: db.env.DATABASE_URL,
      AUTH_HMAC_KEY: preserve(),
      CORS_ALLOWED_ORIGINS: staging
        ? `https://${WEB_DOMAIN}`
        : 'https://${{web.RAILWAY_PUBLIC_DOMAIN}}',
      // The OAuth server and /mcp are on in staging only, until production is asked for.
      ...(staging && {
        PUBLIC_API_URL: 'https://${{RAILWAY_PUBLIC_DOMAIN}}',
        PUBLIC_WEB_URL: `https://${WEB_DOMAIN}`,
      }),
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
    networking: staging ? { serviceDomains: { [WEB_DOMAIN]: {} } } : undefined,
    env: {
      HEARTBP_API_BASE_URL: 'https://${{api.RAILWAY_PUBLIC_DOMAIN}}',
    },
  });

  return project('heartbp', { resources: [db, api, web] });
});
