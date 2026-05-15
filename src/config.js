import 'dotenv/config';

const need = (key) => {
  if (!process.env[key]) throw new Error(`Missing env var: ${key}`);
  return process.env[key];
};

export const config = {
  port: Number(process.env.PORT) || 3001,
  frontendUrl: process.env.FRONTEND_URL || 'http://localhost:5173',
  sessionSecret: need('SESSION_SECRET'),
  anthropicApiKey: process.env.ANTHROPIC_API_KEY || '',
  databaseUrl: need('DATABASE_URL'),
  linkedin: {
    clientId: process.env.LINKEDIN_CLIENT_ID || '',
    clientSecret: process.env.LINKEDIN_CLIENT_SECRET || '',
    redirectUri: process.env.LINKEDIN_REDIRECT_URI || 'http://localhost:3001/auth/linkedin/callback',
    organizationId: process.env.LINKEDIN_ORG_ID || '',
  },
  microsoft: {
    clientId: process.env.MS_CLIENT_ID || '',
    clientSecret: process.env.MS_CLIENT_SECRET || '',
    tenantId: process.env.MS_TENANT_ID || '',
    redirectUri: process.env.MS_REDIRECT_URI || 'http://localhost:3001/auth/microsoft/callback',
  },
  google: {
    clientId:     process.env.GOOGLE_CLIENT_ID || '',
    clientSecret: process.env.GOOGLE_CLIENT_SECRET || '',
    redirectUri:  process.env.GOOGLE_REDIRECT_URI || 'http://localhost:3001/auth/google/callback',
    cvInbox:      process.env.CV_INBOX_EMAIL || 'careers@raketman.io',
  },
  sharepoint: {
    site:       process.env.SHAREPOINT_SITE        || '',
    folderPath: process.env.SHAREPOINT_FOLDER_PATH || '',
  },
};
