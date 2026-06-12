import fetch from 'node-fetch';

const GRAPH = 'https://graph.microsoft.com/v1.0';

// attachments: [{ name, contentBytes (base64), contentType }]
export async function sendEmailViaMicrosoft(msAccessToken, { to, toName, subject, html, attachments = [] }) {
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
        ...(attachments.length && {
          attachments: attachments.map(a => ({
            '@odata.type': '#microsoft.graph.fileAttachment',
            name: a.name,
            contentType: a.contentType || 'application/pdf',
            contentBytes: a.contentBytes,
          })),
        }),
      },
      saveToSentItems: true,
    }),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: { message: res.statusText } }));
    throw new Error(err.error?.message ?? res.statusText);
  }
}

// Convert plain text (with \n) into simple HTML paragraphs
export function textToHtml(text) {
  const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return String(text)
    .split(/\n{2,}/)
    .map(p => `<p>${esc(p).replace(/\n/g, '<br/>')}</p>`)
    .join('\n');
}

// ── Default email bodies (plain text — editable in the UI before sending) ──

export function welcomeEmailText({ fullName, designation, startDate }) {
  const name = fullName || 'New Colleague';
  const start = startDate ? new Date(startDate).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
  return `Dear ${name},

Welcome to VCF (Vandermarliere Cigar Family)! We are delighted to have you joining us${designation ? ` as ${designation}` : ''}${start ? ` on ${start}` : ''}.

Your onboarding journey starts now. You will be hearing from your respective department contacts shortly with everything you need to get started.

We look forward to having you on board!

Warm regards,
The VCF HR Team`;
}

export function jobOfferEmailText({ fullName, designation }) {
  const name = fullName || 'Candidate';
  return `Dear ${name},

We are pleased to inform you that your job offer${designation ? ` for the position of ${designation}` : ''} has been approved.

Please review the attached offer details and confirm your decision using the buttons below.

We look forward to welcoming you to the team!

Warm regards,
The VCF HR Team`;
}

export function contractEmailText({ fullName, designation }) {
  const name = fullName || 'Candidate';
  return `Dear ${name},

Congratulations once again on accepting your offer${designation ? ` for the position of ${designation}` : ''}!

Please find your employment contract attached to this email. Kindly review it carefully, sign it, and return a signed copy to us at your earliest convenience.

If you have any questions about the terms, do not hesitate to reach out.

Warm regards,
The VCF HR Team`;
}

export function deptNotificationEmailText({ fullName, designation, startDate, deptLabel }) {
  const name = fullName || 'a new hire';
  const start = startDate ? new Date(startDate).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
  return `Dear ${deptLabel} Team,

Please be informed that ${name}${designation ? `, ${designation},` : ''} will be joining VCF${start ? ` on ${start}` : ''}.

Kindly complete your department's onboarding tasks in the system at your earliest convenience.

Warm regards,
The VCF HR Team`;
}

// Accept / Reject button block appended to job offer emails
export function offerButtonsHtml({ acceptUrl, rejectUrl }) {
  return `
<table cellpadding="0" cellspacing="0" style="margin:28px 0;">
  <tr>
    <td style="padding-right:14px;">
      <a href="${acceptUrl}" style="background:#3E7C4F;color:#ffffff;text-decoration:none;padding:12px 32px;border-radius:6px;font-family:Georgia,serif;font-size:15px;display:inline-block;">Accept Offer</a>
    </td>
    <td>
      <a href="${rejectUrl}" style="background:#A8402F;color:#ffffff;text-decoration:none;padding:12px 32px;border-radius:6px;font-family:Georgia,serif;font-size:15px;display:inline-block;">Decline Offer</a>
    </td>
  </tr>
</table>
<p style="color:#6B5B4B;font-size:12px;">If the buttons don't work, copy this link into your browser:<br/>Accept: ${acceptUrl}<br/>Decline: ${rejectUrl}</p>`;
}

// Button block linking a department team to their tab in the system
export function deptLinkHtml({ url, deptLabel }) {
  return `
<table cellpadding="0" cellspacing="0" style="margin:20px 0;">
  <tr><td>
    <a href="${url}" style="background:#AE7C58;color:#ffffff;text-decoration:none;padding:10px 24px;border-radius:6px;font-family:Georgia,serif;font-size:14px;display:inline-block;">Open ${deptLabel} Onboarding Tasks</a>
  </td></tr>
</table>
<p style="color:#6B5B4B;font-size:12px;">Or copy this link: ${url}</p>`;
}

// HR notification when candidate responds to the offer
export function offerResponseEmailHtml({ fullName, designation, decision, systemUrl }) {
  const colour = decision === 'ACCEPTED' ? '#3E7C4F' : '#A8402F';
  return `
<p>Hi HR Manager,</p>
<p><strong>${fullName || 'The candidate'}</strong>${designation ? ` (${designation})` : ''} has
<strong style="color:${colour};">${decision}</strong> the job offer.</p>
${systemUrl ? `
<table cellpadding="0" cellspacing="0" style="margin:20px 0;">
  <tr><td>
    <a href="${systemUrl}" style="background:#AE7C58;color:#ffffff;text-decoration:none;padding:10px 24px;border-radius:6px;font-family:Georgia,serif;font-size:14px;display:inline-block;">Open Candidate in HR with Annemone</a>
  </td></tr>
</table>
<p style="color:#6B5B4B;font-size:12px;">Or copy this link: ${systemUrl}</p>` : ''}
<br/>
<p>Best Regards,<br/>HR with Annemone</p>`;
}

// Branded page shown to the candidate after clicking accept/reject
export function offerResponsePageHtml({ fullName, decision }) {
  const accepted = decision === 'ACCEPTED';
  return `<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Offer ${accepted ? 'Accepted' : 'Declined'} - VCF</title></head>
<body style="margin:0;background:#F7F3EC;font-family:Georgia,'Times New Roman',serif;">
<div style="max-width:480px;margin:80px auto;background:#fff;border:1px solid #E5DCCC;border-radius:12px;padding:48px;text-align:center;">
  <div style="color:#503629;font-size:20px;font-weight:bold;letter-spacing:1px;">VANDERMARLIERE CIGAR FAMILY</div>
  <div style="height:2px;background:#D9A35C;margin:18px 0 32px;"></div>
  <div style="font-size:48px;margin-bottom:16px;">${accepted ? '🤝' : '📝'}</div>
  <h1 style="color:#2E2117;font-size:24px;margin:0 0 12px;">${accepted ? 'Offer Accepted' : 'Offer Declined'}</h1>
  <p style="color:#6B5B4B;font-size:15px;line-height:1.6;">
    ${accepted
      ? `Thank you${fullName ? `, ${fullName}` : ''}! We are thrilled you're joining the family. Our HR team has been notified and will be in touch with the next steps shortly.`
      : `Thank you for letting us know${fullName ? `, ${fullName}` : ''}. We appreciate the time you spent with us and wish you all the best in your career.`}
  </p>
</div>
</body></html>`;
}

// Already-responded page
export function offerAlreadyRespondedPageHtml() {
  return `<!doctype html>
<html><head><meta charset="utf-8"><title>Offer - VCF</title></head>
<body style="margin:0;background:#F7F3EC;font-family:Georgia,serif;">
<div style="max-width:480px;margin:80px auto;background:#fff;border:1px solid #E5DCCC;border-radius:12px;padding:48px;text-align:center;">
  <div style="color:#503629;font-size:20px;font-weight:bold;">VANDERMARLIERE CIGAR FAMILY</div>
  <div style="height:2px;background:#D9A35C;margin:18px 0 32px;"></div>
  <p style="color:#6B5B4B;font-size:15px;">This offer has already been responded to. If you believe this is an error, please contact our HR team.</p>
</div>
</body></html>`;
}
