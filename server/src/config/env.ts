import 'dotenv/config';

import { envSchema } from './envSchema';

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error(' Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

const CLIENT_ORIGINS = parsed.data.CLIENT_URL.split(',')
  .map((s) => s.trim())
  .filter(Boolean);

export const env = {
  ...parsed.data,
  CLIENT_ORIGINS,
  /** Where links in emails and QR codes point. On a live server that is never localhost. */
  APP_URL:
    (process.env.NODE_ENV === 'production' &&
      CLIENT_ORIGINS.find((o) => o.startsWith('https://') && !o.includes('*'))) ||
    CLIENT_ORIGINS[0]!,
};
