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

jobsRouter.get('/', async (_, res) => {
  const jobs = await db.job.findMany({ orderBy: { createdAt: 'desc' } });
  res.json(jobs);
});

jobsRouter.get('/:id', async (req, res) => {
  const job = await db.job.findUnique({
    where: { id: req.params.id },
    include: { candidates: { include: { interviews: true } } },
  });
  if (!job) return res.status(404).json({ error: 'Not found' });
  res.json(job);
});
