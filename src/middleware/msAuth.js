import fetch from 'node-fetch';
import { config } from '../config.js';

const TOKEN_URL =
  `https://login.microsoftonline.com/${config.microsoft.tenantId}/oauth2/v2.0/token`;

export async function msAuth(req, res, next) {
  const { msAccessToken, msRefreshToken, msTokenExpiry } = req.session;

  if (!msAccessToken) {
    return res.status(401).json({
      error: 'Not authenticated with Microsoft. Visit /auth/microsoft to connect.',
    });
  }

  const expiresInMs = msTokenExpiry - Date.now();
  if (expiresInMs < 120_000) {
    if (!msRefreshToken) {
      return res.status(401).json({
        error: 'Microsoft token expired and no refresh token available. Re-authenticate at /auth/microsoft.',
      });
    }

    try {
      const r = await fetch(TOKEN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'refresh_token',
          refresh_token: msRefreshToken,
          client_id: config.microsoft.clientId,
          client_secret: config.microsoft.clientSecret,
          scope: 'Calendars.ReadWrite OnlineMeetings.ReadWrite User.Read Files.ReadWrite.All Mail.Send offline_access',
        }),
      });

      if (!r.ok) {
        console.error('Token refresh failed:', await r.text());
        return res.status(401).json({
          error: 'Microsoft token refresh failed. Re-authenticate at /auth/microsoft.',
        });
      }

      const t = await r.json();
      req.session.msAccessToken  = t.access_token;
      req.session.msRefreshToken = t.refresh_token ?? msRefreshToken;
      req.session.msTokenExpiry  = Date.now() + t.expires_in * 1000;
      console.log('MS token refreshed, new expiry in', Math.round(t.expires_in / 60), 'minutes');
    } catch (e) {
      return res.status(500).json({ error: `Token refresh error: ${e.message}` });
    }
  }

  next();
}
