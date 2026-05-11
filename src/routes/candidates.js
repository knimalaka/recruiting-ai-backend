import { Router } from 'express';
import { db } from '../db/client.js';

export const candidatesRouter = Router();

candidatesRouter.post('/', async (req, res) => {
  const { jobId, fullName, cvFileName, cvText, linkedinProfile } = req.body;
  if (!jobId || !fullName || !cvText) return res.status(400).json({ error: 'jobId, fullName, cvText required' });
  const c = await db.candidate.create({
    data: { jobId, fullName, cvFileName: cvFileName || 'cv.pdf', cvText, linkedinProfile },
  });
  res.status(201).json(c);
});

candidatesRouter.get('/', async (req, res) => {
  if (!req.query.jobId) return res.status(400).json({ error: 'jobId required' });
  const cs = await db.candidate.findMany({
    where: { jobId: req.query.jobId },
    include: { interviews: true },
    orderBy: { overallScore: 'desc' },
  });
  res.json(cs);
});

const PATCHABLE = ['interviewMark', 'interviewRemark'];
candidatesRouter.patch('/:id', async (req, res) => {
  const data = Object.fromEntries(
    Object.entries(req.body).filter(([k]) => PATCHABLE.includes(k))
  );
  const c = await db.candidate.update({ where: { id: req.params.id }, data });
  res.json(c);
});
