import { Router } from 'express';
import { db } from '../db/client.js';
import { userGuard } from '../middleware/userGuard.js';
import { msAuth } from '../middleware/msAuth.js';
import { initDeptRows, syncSubmissionStatus } from '../services/onboarding.service.js';
import { sendEmailViaMicrosoft, welcomeEmailHtml, jobOfferEmailHtml, deptNotificationEmailHtml } from '../services/email.service.js';

export const onboardingRouter = Router();
onboardingRouter.use(userGuard);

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

// Send welcome email to work email
onboardingRouter.post('/:id/send-welcome', msAuth, async (req, res, next) => {
  try {
    const s = await db.onboardingSubmission.findUnique({ where: { id: req.params.id } });
    if (!s) return res.status(404).json({ error: 'Not found' });
    const toEmail = req.body.toEmail || s.email;
    if (!toEmail) return res.status(400).json({ error: 'No email address provided' });
    if (!req.session.msAccessToken) return res.status(401).json({ error: 'Microsoft account not connected — please re-authenticate to send emails' });
    const html = welcomeEmailHtml({ fullName: s.fullName, designation: s.designation, startDate: s.startDate });
    await sendEmailViaMicrosoft(req.session.msAccessToken, {
      to: toEmail, toName: s.fullName || undefined,
      subject: `Welcome to Raketman${s.fullName ? `, ${s.fullName}` : ''}!`, html,
    });
    await db.onboardingAudit.create({ data: { submissionId: s.id, action: 'EMAIL_SENT', createdBy: req.session.user.email } });
    res.json({ ok: true });
  } catch (e) { next(e); }
});

// Send job offer email to private email
onboardingRouter.post('/:id/send-job-offer', msAuth, async (req, res, next) => {
  try {
    const { privateEmail } = req.body;
    const s = await db.onboardingSubmission.findUnique({ where: { id: req.params.id } });
    if (!s) return res.status(404).json({ error: 'Not found' });
    const toEmail = privateEmail || s.personalData?.private_email;
    if (!toEmail) return res.status(400).json({ error: 'No private email provided' });
    if (!req.session.msAccessToken) return res.status(401).json({ error: 'Microsoft account not connected — please re-authenticate to send emails' });
    const html = jobOfferEmailHtml({ fullName: s.fullName, designation: s.designation });
    await sendEmailViaMicrosoft(req.session.msAccessToken, {
      to: toEmail, toName: s.fullName || undefined,
      subject: `Your Job Offer — ${s.designation || 'Position at Raketman'}`, html,
    });
    await db.onboardingAudit.create({ data: { submissionId: s.id, action: 'EMAIL_SENT', createdBy: req.session.user.email } });
    res.json({ ok: true });
  } catch (e) { next(e); }
});

// Send dept notification email
onboardingRouter.post('/:id/send-dept-notification', msAuth, async (req, res, next) => {
  try {
    const { contactId, deptLabel } = req.body;
    const s = await db.onboardingSubmission.findUnique({ where: { id: req.params.id } });
    const contact = await db.deptContact.findUnique({ where: { id: contactId } });
    if (!s || !contact) return res.status(404).json({ error: 'Not found' });
    if (!req.session.msAccessToken) return res.status(401).json({ error: 'Microsoft account not connected — please re-authenticate to send emails' });
    const html = deptNotificationEmailHtml({ fullName: s.fullName, designation: s.designation, startDate: s.startDate, deptLabel });
    await sendEmailViaMicrosoft(req.session.msAccessToken, {
      to: contact.email, toName: contact.name || undefined,
      subject: `New Hire Onboarding — ${s.fullName || s.designation}`, html,
    });
    await db.onboardingAudit.create({ data: { submissionId: s.id, action: 'EMAIL_SENT', department: contact.department, createdBy: req.session.user.email } });
    res.json({ ok: true });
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
