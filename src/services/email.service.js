import fetch from 'node-fetch';

const GRAPH = 'https://graph.microsoft.com/v1.0';

export async function sendEmailViaMicrosoft(msAccessToken, { to, toName, subject, html }) {
  const res = await fetch(`${GRAPH}/me/sendMail`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${msAccessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      message: {
        subject,
        body: { contentType: 'HTML', content: html },
        toRecipients: [{ emailAddress: { address: to, ...(toName && { name: toName }) } }],
      },
      saveToSentItems: true,
    }),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: { message: res.statusText } }));
    throw new Error(err.error?.message ?? res.statusText);
  }
}

export function welcomeEmailHtml({ fullName, designation, startDate }) {
  const name = fullName || 'New Colleague';
  const start = startDate ? new Date(startDate).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
  return `
<p>Dear ${name},</p>
<p>Welcome to <strong>Raketman</strong>! We are delighted to have you joining us${designation ? ` as <strong>${designation}</strong>` : ''}${start ? ` on <strong>${start}</strong>` : ''}.</p>
<p>Your onboarding journey starts now. You will be hearing from your respective department contacts shortly with everything you need to get started.</p>
<p>We look forward to having you on board!</p>
<br/>
<p>Warm regards,<br/>The Raketman HR Team</p>
  `.trim();
}

export function jobOfferEmailHtml({ fullName, designation }) {
  const name = fullName || 'Candidate';
  return `
<p>Dear ${name},</p>
<p>We are pleased to inform you that your job offer${designation ? ` for the position of <strong>${designation}</strong>` : ''} has been approved.</p>
<p>Please review the attached offer details and confirm your acceptance at your earliest convenience.</p>
<p>We look forward to welcoming you to the team!</p>
<br/>
<p>Warm regards,<br/>The Raketman HR Team</p>
  `.trim();
}

export function deptNotificationEmailHtml({ fullName, designation, startDate, deptLabel }) {
  const name = fullName || 'a new hire';
  const start = startDate ? new Date(startDate).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
  return `
<p>Dear ${deptLabel} Team,</p>
<p>Please be informed that <strong>${name}</strong>${designation ? `, <strong>${designation}</strong>,` : ''} will be joining Raketman${start ? ` on <strong>${start}</strong>` : ''}.</p>
<p>Kindly complete your department's onboarding tasks in the system at your earliest convenience.</p>
<br/>
<p>Warm regards,<br/>The Raketman HR Team</p>
  `.trim();
}
