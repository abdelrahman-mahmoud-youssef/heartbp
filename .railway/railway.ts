import { defineRailway, github, postgres, preserve, service } from 'railway/iac';

const EUROPE_WEST = 'europe-west4-drams3a';

export default defineRailway((ctx, project) => {
  if (!ctx.isEnvironment('staging')) {
    throw new Error('only the staging environment is defined here');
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
      APP_ENV: 'development',
      OTP_SENDER: 'console',
      OTP_HMAC_KEY: preserve(),
    },
  });

  return project('heartbp', { resources: [db, api] });
});
