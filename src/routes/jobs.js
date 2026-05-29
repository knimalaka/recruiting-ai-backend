import { Router } from 'express';
import { db } from '../db/client.js';
import { postJobToLinkedIn, mockPostJob } from '../services/linkedin.service.js';
import { config } from '../config.js';

export const jobsRouter = Router();

jobsRouter.post('/', async (req, res) => {
  const { title, description, intake, postToLinkedIn } = req.body;
  if (!title || !description) return res.status(400).json({ error: 'title and description required' });

  let linkedinJobId = null, linkedinPostUrl = null;
  if (postToLinkedIn) {
    const useMock = !config.linkedin.clientId || req.query.mock === 'true';
    try {
      const r = useMock
        ? mockPostJob(title)
        : await postJobToLinkedIn(req.session.linkedinToken, { title, description });
      linkedinJobId = r.linkedinJobId;
      linkedinPostUrl = r.linkedinPostUrl;
    } catch (e) {
      return res.status(502).json({ error: e.message });
    }
  }

  const job = await db.job.create({
    data: {
      title, description, intake: intake ?? {}, linkedinJobId, linkedinPostUrl,
      status: postToLinkedIn ? 'POSTED' : 'DRAFT',
    },
  });
  res.status(201).json(job);
});

jobsRouter.get('/stats', async (_, res) => {
  const [open, total] = await Promise.all([
    db.job.count({ where: { status: { in: ['DRAFT', 'POSTED'] } } }),
    db.job.count({ where: { status: { not: 'DELETED' } } }),
  ]);
  res.json({ open, total });
});

jobsRouter.get('/', async (_, res) => {
  const jobs = await db.job.findMany({
    where: { status: { not: 'DELETED' } },
    orderBy: { createdAt: 'desc' },
  });
  res.json(jobs);
});

jobsRouter.patch('/:id', async (req, res) => {
  const { title, description, intake, postToLinkedIn } = req.body;
  let linkedinJobId = null, linkedinPostUrl = null, status = undefined;

  if (postToLinkedIn) {
    const useMock = !config.linkedin.clientId || req.query.mock === 'true';
    try {
      const r = useMock
        ? mockPostJob(title)
        : await postJobToLinkedIn(req.session.linkedinToken, { title, description });
      linkedinJobId = r.linkedinJobId;
      linkedinPostUrl = r.linkedinPostUrl;
      status = 'POSTED';
    } catch (e) {
      return res.status(502).json({ error: e.message });
    }
  }

  const data = {};
  if (title !== undefined)       data.title = title;
  if (description !== undefined) data.description = description;
  if (intake !== undefined)      data.intake = intake;
  if (status)                    data.status = status;
  if (linkedinJobId)             data.linkedinJobId = linkedinJobId;
  if (linkedinPostUrl)           data.linkedinPostUrl = linkedinPostUrl;

  const job = await db.job.update({ where: { id: req.params.id }, data });
  res.json(job);
});

jobsRouter.patch('/:id/status', async (req, res) => {
  const { status } = req.body;
  const allowed = ['DRAFT', 'POSTED', 'CLOSED', 'DELETED'];
  if (!allowed.includes(status)) return res.status(400).json({ error: 'Invalid status' });
  const job = await db.job.update({ where: { id: req.params.id }, data: { status } });
  res.json(job);
});

jobsRouter.get('/:id', async (req, res) => {
  const job = await db.job.findUnique({
    where: { id: req.params.id },
    include: { candidates: { include: { interviews: true } } },
  });
  if (!job) return res.status(404).json({ error: 'Not found' });
  res.json(job);
});
