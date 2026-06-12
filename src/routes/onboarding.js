import { Router } from 'express';
import crypto from 'crypto';
import fetch from 'node-fetch';
import { db } from '../db/client.js';
import { config } from '../config.js';
import { userGuard } from '../middleware/userGuard.js';
import { msAuth } from '../middleware/msAuth.js';
import { initDeptRows, syncSubmissionStatus } from '../services/onboarding.service.js';
import {
  sendEmailViaMicrosoft, textToHtml,
  welcomeEmailText, jobOfferEmailText, deptNotificationEmailText, contractEmailText,
  offerButtonsHtml, deptLinkHtml,
} from '../services/email.service.js';
import { uploadToSharePoint, downloadFromSharePoint } from '../services/sharepoint.service.js';
import { generateLetterPdf, TERM_FIELDS } from '../services/pdf.service.js';

export const onboardingRouter = Router();
onboardingRouter.use(userGuard);

// Folder name in SharePoint for a submission
const spFolder = (s) => `${s.fullName || 'Unnamed'} - ${s.id}`;

// Resolve attachment docs into Graph fileAttachment objects
async function loadAttachments(msToken, attachmentIds = []) {
  if (!attachmentIds.length) return [];
  const docs = await db.onboardingDocument.findMany({ where: { id: { in: attachmentIds } } });
  const out = [];
  for (const doc of docs) {
    if (!doc.driveId || !doc.driveItemId) continue;
    const buffer = await downloadFromSharePoint(msToken, { driveId: doc.driveId, itemId: doc.driveItemId });
    out.push({ name: doc.fileName, contentBytes: buffer.toString('base64'), contentType: 'application/pdf' });
  }
  return out;
}

// Stats for welcome tile
onboardingRouter.get('/stats', async (req, res, next) => {
  try {
    const [inProgress, completed] = await Promise.all([
      db.onboardingSubmission.count({ where: { status: 'IN_PROGRESS' } }),
      db.onboardingSubmission.count({ where: { status: 'COMPLETED' } }),
    ]);
    res.json({ inProgress, completed });
  } catch (e) { next(e); }
});

// Dashboard matrix
onboardingRouter.get('/dashboard', async (req, res, next) => {
  try {
    const submissions = await db.onboardingSubmission.findMany({
      orderBy: { createdAt: 'desc' },
      include: { formData: { orderBy: { department: 'asc' } } },
    });
    const matrix = submissions.map(s => ({
      id: s.id,
      fullName: s.fullName,
      designation: s.designation,
      status: s.status,
      depts: s.formData.map(f => ({ dept: f.department, status: f.status })),
    }));
    res.json(matrix);
  } catch (e) { next(e); }
});

// List submissions
onboardingRouter.get('/', async (req, res, next) => {
  try {
    const { status } = req.query;
    const submissions = await db.onboardingSubmission.findMany({
      where: status ? { status } : undefined,
      orderBy: { createdAt: 'desc' },
      include: { formData: { select: { department: true, status: true } } },
    });
    res.json(submissions);
  } catch (e) { next(e); }
});

// Get single submission
onboardingRouter.get('/:id', async (req, res, next) => {
  try {
    const submission = await db.onboardingSubmission.findUnique({
      where: { id: req.params.id },
      include: {
        formData: { orderBy: { department: 'asc' } },
        auditHistory: { orderBy: { createdAt: 'desc' }, take: 50 },
        candidate: { select: { fullName: true, cvFileName: true, overallScore: true, verdict: true } },
      },
    });
    if (!submission) return res.status(404).json({ error: 'Not found' });
    res.json(submission);
  } catch (e) { next(e); }
});

// Create submission
onboardingRouter.post('/', async (req, res, next) => {
  try {
    const { candidateId, fullName, designation, email, startDate, sendWelcomeEmail, personalData } = req.body;
    if (!designation) return res.status(400).json({ error: 'designation is required' });

    const actorEmail = req.session.user.email;
    const submission = await db.onboardingSubmission.create({
      data: {
        candidateId: candidateId || null,
        fullName: fullName || null,
        designation: designation || null,
        email: email || null,
        startDate: startDate ? new Date(startDate) : null,
        sendWelcomeEmail: sendWelcomeEmail ?? false,
        personalData: personalData || null,
        createdBy: actorEmail,
      },
    });

    await initDeptRows(submission.id);

    await db.onboardingAudit.create({
      data: { submissionId: submission.id, action: 'CREATED', createdBy: actorEmail },
    });

    res.status(201).json(submission);
  } catch (e) { next(e); }
});

// Update personal data
onboardingRouter.patch('/:id/personal', async (req, res, next) => {
  try {
    const { personalData } = req.body;
    const data = { personalData };
    // Sync name_surname → fullName so the dashboard stays up to date
    if (personalData?.name_surname) data.fullName = personalData.name_surname;
    // Sync work_email → submission.email (used by welcome email + Info IT/Marketing forms)
    if (personalData?.work_email) data.email = personalData.work_email;
    const submission = await db.onboardingSubmission.update({
      where: { id: req.params.id },
      data,
    });

    await db.onboardingAudit.create({
      data: {
        submissionId: req.params.id,
        action: 'FORM_UPDATED',
        createdBy: req.session.user.email,
      },
    });

    res.json(submission);
  } catch (e) { next(e); }
});

// Default email template for the compose modal
// GET /:id/email-template/:type   (type: welcome | job-offer | dept-notification?deptLabel=IT)
onboardingRouter.get('/:id/email-template/:type', async (req, res, next) => {
  try {
    const s = await db.onboardingSubmission.findUnique({ where: { id: req.params.id } });
    if (!s) return res.status(404).json({ error: 'Not found' });
    const { type } = req.params;
    const base = { fullName: s.fullName, designation: s.designation, startDate: s.startDate };
    let subject, bodyText;
    if (type === 'welcome') {
      subject = `Welcome to VCF${s.fullName ? `, ${s.fullName}` : ''}!`;
      bodyText = welcomeEmailText(base);
    } else if (type === 'job-offer') {
      subject = `Your Job Offer: ${s.designation || 'Position at VCF'}`;
      bodyText = jobOfferEmailText(base);
    } else if (type === 'contract') {
      subject = `Your Employment Contract: ${s.designation || 'Position at VCF'}`;
      bodyText = contractEmailText(base);
    } else if (type === 'dept-notification') {
      subject = `New Hire Onboarding: ${s.fullName || s.designation}`;
      bodyText = deptNotificationEmailText({ ...base, deptLabel: req.query.deptLabel || 'Department' });
    } else {
      return res.status(400).json({ error: 'Unknown template type' });
    }
    res.json({ subject, bodyText });
  } catch (e) { next(e); }
});

// Send welcome email to work email (editable subject/body + attachments)
onboardingRouter.post('/:id/send-welcome', msAuth, async (req, res, next) => {
  try {
    const { toEmail: bodyTo, subject, bodyText, attachmentIds } = req.body;
    const s = await db.onboardingSubmission.findUnique({ where: { id: req.params.id } });
    if (!s) return res.status(404).json({ error: 'Not found' });
    const toEmail = bodyTo || s.email;
    if (!toEmail) return res.status(400).json({ error: 'No email address provided' });
    if (!req.session.msAccessToken) return res.status(401).json({ error: 'Microsoft account not connected — please re-authenticate to send emails' });

    const html = textToHtml(bodyText || welcomeEmailText({ fullName: s.fullName, designation: s.designation, startDate: s.startDate }));
    const attachments = await loadAttachments(req.session.msAccessToken, attachmentIds);
    await sendEmailViaMicrosoft(req.session.msAccessToken, {
      to: toEmail, toName: s.fullName || undefined,
      subject: subject || `Welcome to VCF${s.fullName ? `, ${s.fullName}` : ''}!`,
      html, attachments,
    });
    await db.onboardingSubmission.update({ where: { id: s.id }, data: { welcomeEmailSentAt: new Date() } });
    await db.onboardingAudit.create({ data: { submissionId: s.id, action: 'EMAIL_SENT', createdBy: req.session.user.email } });
    res.json({ ok: true });
  } catch (e) { next(e); }
});

// Send job offer email to private email — embeds Accept/Decline buttons
onboardingRouter.post('/:id/send-job-offer', msAuth, async (req, res, next) => {
  try {
    const { privateEmail, subject, bodyText, attachmentIds } = req.body;
    const s = await db.onboardingSubmission.findUnique({ where: { id: req.params.id } });
    if (!s) return res.status(404).json({ error: 'Not found' });
    const toEmail = privateEmail || s.personalData?.private_email;
    if (!toEmail) return res.status(400).json({ error: 'No private email provided' });
    if (!req.session.msAccessToken) return res.status(401).json({ error: 'Microsoft account not connected — please re-authenticate to send emails' });

    // One-time response token; store sender's refresh token so we can notify HR later
    const token = crypto.randomBytes(24).toString('base64url');
    await db.onboardingSubmission.update({
      where: { id: s.id },
      data: {
        offerStatus: 'PENDING',
        offerToken: token,
        offerRespondedAt: null,
        offerSenderEmail: req.session.user.email,
        offerSenderRefreshToken: req.session.msRefreshToken || null,
      },
    });

    const acceptUrl = `${config.backendUrl}/public/offer/${token}/accept`;
    const rejectUrl = `${config.backendUrl}/public/offer/${token}/reject`;
    const html =
      textToHtml(bodyText || jobOfferEmailText({ fullName: s.fullName, designation: s.designation })) +
      offerButtonsHtml({ acceptUrl, rejectUrl });
    const attachments = await loadAttachments(req.session.msAccessToken, attachmentIds);

    await sendEmailViaMicrosoft(req.session.msAccessToken, {
      to: toEmail, toName: s.fullName || undefined,
      subject: subject || `Your Job Offer: ${s.designation || 'Position at VCF'}`,
      html, attachments,
    });
    await db.onboardingAudit.create({ data: { submissionId: s.id, action: 'EMAIL_SENT', createdBy: req.session.user.email } });
    res.json({ ok: true, offerStatus: 'PENDING' });
  } catch (e) { next(e); }
});

// Send contract-signing email to private email (editable subject/body + attachments)
onboardingRouter.post('/:id/send-contract', msAuth, async (req, res, next) => {
  try {
    const { privateEmail, subject, bodyText, attachmentIds } = req.body;
    const s = await db.onboardingSubmission.findUnique({ where: { id: req.params.id } });
    if (!s) return res.status(404).json({ error: 'Not found' });
    const toEmail = privateEmail || s.personalData?.private_email;
    if (!toEmail) return res.status(400).json({ error: 'No private email provided' });
    if (!req.session.msAccessToken) return res.status(401).json({ error: 'Microsoft account not connected — please re-authenticate to send emails' });

    const html = textToHtml(bodyText || contractEmailText({ fullName: s.fullName, designation: s.designation }));
    const attachments = await loadAttachments(req.session.msAccessToken, attachmentIds);
    await sendEmailViaMicrosoft(req.session.msAccessToken, {
      to: toEmail, toName: s.fullName || undefined,
      subject: subject || `Your Employment Contract: ${s.designation || 'Position at VCF'}`,
      html, attachments,
    });
    await db.onboardingSubmission.update({ where: { id: s.id }, data: { contractEmailSentAt: new Date() } });
    await db.onboardingAudit.create({ data: { submissionId: s.id, action: 'EMAIL_SENT', createdBy: req.session.user.email } });
    res.json({ ok: true });
  } catch (e) { next(e); }
});

// Send dept notification email (editable subject/body + attachments)
onboardingRouter.post('/:id/send-dept-notification', msAuth, async (req, res, next) => {
  try {
    const { contactId, deptLabel, subject, bodyText, attachmentIds } = req.body;
    const s = await db.onboardingSubmission.findUnique({ where: { id: req.params.id } });
    const contact = await db.deptContact.findUnique({ where: { id: contactId } });
    if (!s || !contact) return res.status(404).json({ error: 'Not found' });
    if (!req.session.msAccessToken) return res.status(401).json({ error: 'Microsoft account not connected — please re-authenticate to send emails' });

    // The compose modal sends one shared body with a {department} placeholder;
    // swap it for this contact's actual department name.
    const resolvedBody = (bodyText || deptNotificationEmailText({ fullName: s.fullName, designation: s.designation, startDate: s.startDate, deptLabel }))
      .replaceAll('{department}', deptLabel || contact.department);
    const resolvedSubject = (subject || `New Hire Onboarding: ${s.fullName || s.designation}`)
      .replaceAll('{department}', deptLabel || contact.department);

    const deptUrl = `${config.frontendUrl}/onboarding/${s.id}?dept=${contact.department}`;
    const html =
      textToHtml(resolvedBody) +
      deptLinkHtml({ url: deptUrl, deptLabel: deptLabel || contact.department });
    const attachments = await loadAttachments(req.session.msAccessToken, attachmentIds);
    await sendEmailViaMicrosoft(req.session.msAccessToken, {
      to: contact.email, toName: contact.name || undefined,
      subject: resolvedSubject,
      html, attachments,
    });
    await db.onboardingAudit.create({ data: { submissionId: s.id, action: 'EMAIL_SENT', department: contact.department, createdBy: req.session.user.email } });
    res.json({ ok: true });
  } catch (e) { next(e); }
});

// ── Documents ──────────────────────────────────────────────────────────────

// List documents for a submission.
// Best-effort sync: rows whose file was deleted from SharePoint are pruned.
onboardingRouter.get('/:id/documents', async (req, res, next) => {
  try {
    let docs = await db.onboardingDocument.findMany({
      where: { submissionId: req.params.id },
      orderBy: { createdAt: 'desc' },
    });

    const token = req.session.msAccessToken;
    if (token && docs.length) {
      const stillThere = [];
      for (const doc of docs) {
        if (!doc.driveId || !doc.driveItemId) { stillThere.push(doc); continue; }
        try {
          const r = await fetch(
            `https://graph.microsoft.com/v1.0/drives/${doc.driveId}/items/${doc.driveItemId}?$select=id`,
            { headers: { Authorization: `Bearer ${token}` } }
          );
          if (r.status === 404 || r.status === 410) {
            await db.onboardingDocument.delete({ where: { id: doc.id } });
          } else {
            stillThere.push(doc);
          }
        } catch {
          stillThere.push(doc); // network hiccup — keep the row
        }
      }
      docs = stillThere;
    }

    res.json(docs);
  } catch (e) { next(e); }
});

// Upload a PDF from the user's computer → SharePoint + DB
// Body: { fileName, contentBase64 }
onboardingRouter.post('/:id/documents', msAuth, async (req, res, next) => {
  try {
    const { fileName, contentBase64, docType } = req.body;
    if (!fileName || !contentBase64) return res.status(400).json({ error: 'fileName and contentBase64 required' });
    const s = await db.onboardingSubmission.findUnique({ where: { id: req.params.id } });
    if (!s) return res.status(404).json({ error: 'Not found' });
    if (!req.session.msAccessToken) return res.status(401).json({ error: 'Microsoft account not connected' });

    const buffer = Buffer.from(contentBase64, 'base64');
    if (buffer.length > 8 * 1024 * 1024) return res.status(400).json({ error: 'Max file size 8 MB' });

    const { driveId, itemId, webUrl } = await uploadToSharePoint(req.session.msAccessToken, {
      folderName: spFolder(s), fileName, buffer,
    });

    const doc = await db.onboardingDocument.create({
      data: {
        submissionId: s.id, fileName, docType: docType || 'OTHER', source: 'UPLOADED',
        webUrl, driveId, driveItemId: itemId, sizeBytes: buffer.length,
        createdBy: req.session.user.email,
      },
    });
    await db.onboardingAudit.create({ data: { submissionId: s.id, action: 'DOCUMENT_ADDED', createdBy: req.session.user.email } });
    res.status(201).json(doc);
  } catch (e) { next(e); }
});

// Term field definitions for the generate-document UI
onboardingRouter.get('/:id/document-fields', async (req, res, next) => {
  try {
    const s = await db.onboardingSubmission.findUnique({
      where: { id: req.params.id },
      include: { formData: { where: { department: 'HRM' }, select: { data: true } } },
    });
    if (!s) return res.status(404).json({ error: 'Not found' });
    const pd = s.personalData ?? {};
    res.json({
      termFields: TERM_FIELDS,
      defaults: {
        recipient: { name: s.fullName || '', street: pd.street_number || '', postal: pd.postal_number || '' },
        terms: {
          start_date: s.startDate ? new Date(s.startDate).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : '',
        },
      },
    });
  } catch (e) { next(e); }
});

// Generate a Job Offer / Contract PDF → SharePoint + DB
// Body: { docType: 'JOB_OFFER'|'CONTRACT', bodyText, terms: {}, recipient: {} }
onboardingRouter.post('/:id/generate-document', msAuth, async (req, res, next) => {
  try {
    const { docType, bodyText, terms, recipient } = req.body;
    if (!['JOB_OFFER', 'CONTRACT'].includes(docType)) return res.status(400).json({ error: 'docType must be JOB_OFFER or CONTRACT' });
    const s = await db.onboardingSubmission.findUnique({ where: { id: req.params.id } });
    if (!s) return res.status(404).json({ error: 'Not found' });
    if (!req.session.msAccessToken) return res.status(401).json({ error: 'Microsoft account not connected' });

    const title = docType === 'JOB_OFFER'
      ? `Job Offer: ${s.designation || 'Position'}`
      : `Employment Contract: ${s.designation || 'Position'}`;

    const buffer = await generateLetterPdf({
      title,
      recipient: recipient ?? { name: s.fullName || '' },
      bodyText: bodyText || '',
      terms: terms ?? {},
      signerName: req.session.user.name || req.session.user.email,
    });

    const fileName = `${docType === 'JOB_OFFER' ? 'Job Offer' : 'Contract'} - ${s.fullName || s.id}.pdf`;
    const { driveId, itemId, webUrl } = await uploadToSharePoint(req.session.msAccessToken, {
      folderName: spFolder(s), fileName, buffer,
    });

    const doc = await db.onboardingDocument.create({
      data: {
        submissionId: s.id, fileName, docType, source: 'GENERATED',
        webUrl, driveId, driveItemId: itemId, sizeBytes: buffer.length,
        createdBy: req.session.user.email,
      },
    });
    await db.onboardingAudit.create({ data: { submissionId: s.id, action: 'DOCUMENT_GENERATED', createdBy: req.session.user.email } });
    res.status(201).json(doc);
  } catch (e) { next(e); }
});

// Update Info IT form data
onboardingRouter.patch('/:id/info-it', async (req, res, next) => {
  try {
    const { infoIT } = req.body;
    const submission = await db.onboardingSubmission.update({
      where: { id: req.params.id },
      data: { infoIT },
    });
    await db.onboardingAudit.create({
      data: { submissionId: req.params.id, action: 'FORM_UPDATED', department: 'IT', createdBy: req.session.user.email },
    });
    res.json(submission);
  } catch (e) { next(e); }
});

// Update Info Marketing form data
onboardingRouter.patch('/:id/info-marketing', async (req, res, next) => {
  try {
    const { infoMarketing } = req.body;
    const submission = await db.onboardingSubmission.update({
      where: { id: req.params.id },
      data: { infoMarketing },
    });
    await db.onboardingAudit.create({
      data: { submissionId: req.params.id, action: 'FORM_UPDATED', department: 'MARKETING', createdBy: req.session.user.email },
    });
    res.json(submission);
  } catch (e) { next(e); }
});

// Update dept form data + status
onboardingRouter.patch('/:id/dept/:dept', async (req, res, next) => {
  try {
    const { id, dept } = req.params;
    const { status, data } = req.body;
    const actorEmail = req.session.user.email;

    // HRM drives the workflow — it can never be marked not-needed
    if (dept === 'HRM' && status === 'NOT_NEEDED')
      return res.status(400).json({ error: 'HRM cannot be marked as not needed' });

    const existing = await db.onboardingFormData.findUnique({
      where: { submissionId_department: { submissionId: id, department: dept } },
    });
    if (!existing) return res.status(404).json({ error: 'Dept row not found' });

    const updated = await db.onboardingFormData.update({
      where: { submissionId_department: { submissionId: id, department: dept } },
      data: {
        ...(status && { status }),
        ...(data !== undefined && { data }),
        ...(status === 'COMPLETED' && { completedAt: new Date(), completedBy: actorEmail }),
      },
    });

    // Audit
    if (status && status !== existing.status) {
      await db.onboardingAudit.create({
        data: {
          submissionId: id,
          department: dept,
          action: 'STATUS_CHANGED',
          fromStatus: existing.status,
          toStatus: status,
          createdBy: actorEmail,
        },
      });
    } else if (data !== undefined) {
      await db.onboardingAudit.create({
        data: { submissionId: id, department: dept, action: 'FORM_UPDATED', createdBy: actorEmail },
      });
    }

    await syncSubmissionStatus(id);

    res.json(updated);
  } catch (e) { next(e); }
});
