import { google } from 'googleapis';
import { config } from '../config.js';

export function buildOAuthClient(session) {
  const auth = new google.auth.OAuth2(
    config.google.clientId,
    config.google.clientSecret,
    config.google.redirectUri
  );
  auth.setCredentials({
    access_token:  session.googleAccessToken,
    refresh_token: session.googleRefreshToken,
    expiry_date:   session.googleTokenExpiry,
  });

  auth.on('tokens', (tokens) => {
    if (tokens.access_token)  session.googleAccessToken  = tokens.access_token;
    if (tokens.refresh_token) session.googleRefreshToken = tokens.refresh_token;
    if (tokens.expiry_date)   session.googleTokenExpiry  = tokens.expiry_date;
  });

  return auth;
}

export async function fetchNewCvEmails(session) {
  const auth   = buildOAuthClient(session);
  const gmail  = google.gmail({ version: 'v1', auth });

  const listRes = await gmail.users.messages.list({
    userId: 'me',
    q: `to:${config.google.cvInbox} has:attachment is:unread`,
    maxResults: 20,
  });

  const messages = listRes.data.messages || [];
  const results  = [];

  for (const msg of messages) {
    const full = await gmail.users.messages.get({
      userId: 'me',
      id: msg.id,
      format: 'full',
    });

    const headers = full.data.payload.headers;
    const from    = headers.find(h => h.name === 'From')?.value || '';
    const subject = headers.find(h => h.name === 'Subject')?.value || '';

    const nameMatch  = from.match(/^(.+?)\s*</);
    const emailMatch = from.match(/<(.+?)>/) || from.match(/(\S+@\S+)/);
    const senderName  = nameMatch  ? nameMatch[1].replace(/"/g, '').trim() : 'Unknown';
    const senderEmail = emailMatch ? emailMatch[1] : from;

    const pdfs = [];
    function findParts(part) {
      if (part.mimeType === 'application/pdf' && part.body?.attachmentId) {
        pdfs.push({ filename: part.filename, attachmentId: part.body.attachmentId });
      }
      if (part.parts) part.parts.forEach(findParts);
    }
    findParts(full.data.payload);

    for (const pdf of pdfs) {
      const attRes = await gmail.users.messages.attachments.get({
        userId: 'me',
        messageId: msg.id,
        id: pdf.attachmentId,
      });

      results.push({
        senderName,
        senderEmail,
        subject,
        filename:    pdf.filename || `${senderName}-cv.pdf`,
        pdfBase64:   attRes.data.data,
        gmailMsgId:  msg.id,
      });
    }

    await gmail.users.messages.modify({
      userId: 'me',
      id: msg.id,
      requestBody: { removeLabelIds: ['UNREAD'] },
    });
  }

  return results;
}
