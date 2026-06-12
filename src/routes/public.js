import { Router } from 'express';
import fetch from 'node-fetch';
import { db } from '../db/client.js';
import { config } from '../config.js';
import { sendEmailViaMicrosoft, offerResponseEmailHtml, offerResponsePageHtml, offerAlreadyRespondedPageHtml } from '../services/email.service.js';

export const publicRouter = Router();

// Exchange the stored refresh token for a fresh access token (to notify HR)
async function refreshAccessToken(refreshToken) {
  const r = await fetch(
    `https://login.microsoftonline.com/${config.microsoft.tenantId}/oauth2/v2.0/token`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: refreshToken,
        client_id: config.microsoft.clientId,
        client_secret: config.microsoft.clientSecret,
      }),
    }
  );
  if (!r.ok) throw new Error('Token refresh failed');
  const t = await r.json();
  return t.access_token;
}

// Candidate clicks Accept / Decline in the job offer email
publicRouter.get('/offer/:token/:decision', async (req, res) => {
  const { token, decision } = req.params;
  if (!['accept', 'reject'].includes(decision)) return res.status(400).send('Invalid link');

  const s = await db.onboardingSubmission.findUnique({ where: { offerToken: token } });
  if (!s) return res.status(404).send('Invalid or expired link');
  if (s.offerStatus !== 'PENDING') {
    return res.type('html').send(offerAlreadyRespondedPageHtml());
  }

  const newStatus = decision === 'accept' ? 'ACCEPTED' : 'REJECTED';
  await db.onboardingSubmission.update({
    where: { id: s.id },
    data: { offerStatus: newStatus, offerRespondedAt: new Date() },
  });
  await db.onboardingAudit.create({
    data: {
      submissionId: s.id,
      action: 'OFFER_RESPONSE',
      fromStatus: 'PENDING',
      toStatus: newStatus,
      createdBy: s.email || 'candidate',
    },
  });

  // Notify the HR sender (best-effort — page still renders if this fails)
  if (s.offerSenderEmail && s.offerSenderRefreshToken) {
    try {
      const accessToken = await refreshAccessToken(s.offerSenderRefreshToken);
      await sendEmailViaMicrosoft(accessToken, {
        to: s.offerSenderEmail,
        subject: `Offer ${newStatus === 'ACCEPTED' ? 'Accepted' : 'Declined'}: ${s.fullName || s.designation}`,
        html: offerResponseEmailHtml({
          fullName: s.fullName,
          designation: s.designation,
          decision: newStatus,
          systemUrl: `${config.frontendUrl}/onboarding/${s.id}?dept=HRM`,
        }),
      });
    } catch (err) {
      console.error('[offer-response] HR notification failed:', err.message);
    }
  }

  res.type('html').send(offerResponsePageHtml({ fullName: s.fullName, decision: newStatus }));
});
