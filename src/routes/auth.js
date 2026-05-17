import { Router } from 'express';
import fetch from 'node-fetch';
import { google } from 'googleapis';
import { config } from '../config.js';

export const authRouter = Router();

// LinkedIn OAuth
authRouter.get('/linkedin', (req, res) => {
  const p = new URLSearchParams({
    response_type: 'code', client_id: config.linkedin.clientId,
    redirect_uri: config.linkedin.redirectUri,
    scope: 'r_liteprofile w_organization_social rw_organization_admin',
  });
  res.redirect(`https://www.linkedin.com/oauth/v2/authorization?${p}`);
});

authRouter.get('/linkedin/callback', async (req, res) => {
  const r = await fetch('https://www.linkedin.com/oauth/v2/accessToken', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code', code: req.query.code,
      redirect_uri: config.linkedin.redirectUri,
      client_id: config.linkedin.clientId, client_secret: config.linkedin.clientSecret,
    }),
  });
  const t = await r.json();
  req.session.linkedinToken = t.access_token;
  res.redirect(`${config.frontendUrl}/post-job?connected=linkedin`);
});

// Microsoft auth status
authRouter.get('/microsoft/status', (req, res) => {
  const connected = !!req.session.msAccessToken;
  res.json({ connected });
});

// Microsoft OAuth
authRouter.get('/microsoft', (req, res) => {
  const p = new URLSearchParams({
    client_id: config.microsoft.clientId, response_type: 'code', response_mode: 'query',
    redirect_uri: config.microsoft.redirectUri,
    scope: 'Calendars.ReadWrite OnlineMeetings.ReadWrite User.Read Files.ReadWrite.All offline_access',
  });
  res.redirect(`https://login.microsoftonline.com/${config.microsoft.tenantId}/oauth2/v2.0/authorize?${p}`);
});

authRouter.get('/microsoft/callback', async (req, res) => {
  const r = await fetch(
    `https://login.microsoftonline.com/${config.microsoft.tenantId}/oauth2/v2.0/token`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code', code: req.query.code,
        redirect_uri: config.microsoft.redirectUri,
        client_id: config.microsoft.clientId, client_secret: config.microsoft.clientSecret,
      }),
    }
  );
  const t = await r.json();
  req.session.msAccessToken  = t.access_token;
  req.session.msRefreshToken = t.refresh_token;
  req.session.msTokenExpiry  = Date.now() + t.expires_in * 1000;
  res.redirect(`${config.frontendUrl}/interviews?connected=microsoft`);
});

// Google OAuth
authRouter.get('/google', (req, res) => {
  const auth = new google.auth.OAuth2(
    config.google.clientId,
    config.google.clientSecret,
    config.google.redirectUri
  );
  const url = auth.generateAuthUrl({
    access_type: 'offline',
    prompt: 'consent',
    scope: ['https://www.googleapis.com/auth/gmail.readonly'],
  });
  res.redirect(url);
});

authRouter.get('/google/callback', async (req, res) => {
  const auth = new google.auth.OAuth2(
    config.google.clientId,
    config.google.clientSecret,
    config.google.redirectUri
  );
  const { tokens } = await auth.getToken(req.query.code);
  req.session.googleAccessToken  = tokens.access_token;
  req.session.googleRefreshToken = tokens.refresh_token;
  req.session.googleTokenExpiry  = tokens.expiry_date;
  res.redirect(`${config.frontendUrl}/shortlist?connected=google`);
});
