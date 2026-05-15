import { Router } from 'express';
import { createHash } from 'crypto';
import { db } from '../db/client.js';

export const candidatesRouter = Router();

candidatesRouter.post('/', async (req, res, next) => {
  try {
    const { jobId, fullName, cvFileName, cvText, linkedinProfile } = req.body;
    if (!jobId || !fullName || !cvText) return res.status(400).json({ error: 'jobId, fullName, cvText required' });
    const sanitizedCvText = cvText.replace(/\x00/g, '');
    const cvHash = createHash('sha256').update(sanitizedCvText).digest('hex');

    const c = await db.candidate.upsert({
      where: { jobId_cvHash: { jobId, cvHash } },
      update: {},
      create: { jobId, fullName, cvFileName: cvFileName || 'cv.pdf', cvText: sanitizedCvText, cvHash, linkedinProfile },
    });

    const crossRoleMatches = await db.candidate.findMany({
      where: { cvHash, jobId: { not: jobId } },
      select: { jobId: true, job: { select: { title: true } } },
      distinct: ['jobId'],
    });

    res.status(200).json({
      ...c,
      duplicateOf: crossRoleMatches.map(d => ({ jobId: d.jobId, jobTitle: d.job.title })),
    });
  } catch (e) { next(e); }
});

candidatesRouter.get('/', async (req, res, next) => {
  try {
    if (!req.query.jobId) return res.status(400).json({ error: 'jobId required' });
    const cs = await db.candidate.findMany({
      where: { jobId: req.query.jobId },
      include: { interviews: true },
      orderBy: { overallScore: 'desc' },
    });
    res.json(cs);
  } catch (e) { next(e); }
});

const PATCHABLE = ['interviewMark', 'interviewRemark'];
candidatesRouter.patch('/:id', async (req, res, next) => {
  try {
    const data = Object.fromEntries(
      Object.entries(req.body).filter(([k]) => PATCHABLE.includes(k))
    );
    const c = await db.candidate.update({ where: { id: req.params.id }, data });
    res.json(c);
  } catch (e) { next(e); }
});
