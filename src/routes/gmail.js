import { Router } from 'express';
import { db } from '../db/client.js';
import { fetchNewCvEmails } from '../services/gmail.service.js';

export const gmailRouter = Router();

gmailRouter.post('/poll', async (req, res) => {
  const { jobId } = req.query;
  if (!jobId) return res.status(400).json({ error: 'jobId required' });

  if (!req.session.googleAccessToken) {
    return res.status(401).json({
      error: 'Not connected to Gmail. Visit /auth/google to connect.',
    });
  }

  let emails;
  try {
    emails = await fetchNewCvEmails(req.session);
  } catch (e) {
    return res.status(502).json({ error: `Gmail fetch failed: ${e.message}` });
  }

  if (!emails.length) {
    return res.json({ created: 0, candidates: [], message: 'No new CV emails found.' });
  }

  const created = await Promise.all(
    emails.map(e =>
      db.candidate.create({
        data: {
          jobId,
          fullName:    e.senderName,
          cvFileName:  e.filename,
          cvText:      `[PDF received via email — subject: "${e.subject}" from ${e.senderEmail}.]`,
        },
      })
    )
  );

  res.json({ created: created.length, candidates: created });
});

gmailRouter.get('/status', (req, res) => {
  res.json({
    connected: !!req.session.googleAccessToken,
    inbox: process.env.CV_INBOX_EMAIL || 'careers@raketman.io',
  });
});
