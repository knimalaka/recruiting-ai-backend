import { Router } from 'express';
import { db } from '../db/client.js';
import { runShortlist } from '../services/claude.service.js';

export const shortlistRouter = Router();

shortlistRouter.post('/', async (req, res, next) => {
  try {
    const { jobId } = req.body;
    if (!jobId) return res.status(400).json({ error: 'jobId required' });

    const job = await db.job.findUnique({ where: { id: jobId }, include: { candidates: true } });
    if (!job) return res.status(404).json({ error: 'Job not found' });
    if (!job.candidates.length) return res.status(400).json({ error: 'No candidates for this job' });

    const intakeText = Object.entries(job.intake).map(([k, v]) => `${k}: ${v}`).join('\n');
    const { results } = await runShortlist({ intakeText, jd: job.description, candidates: job.candidates });

    await Promise.all(results.map(r =>
      db.candidate.update({
        where: { id: r.id },
        data: {
          overallScore:   r.overall_score,
          verdict:        r.verdict,
          criteriaScores: r.criteria,
          strengths:      r.strengths,
          gaps:           r.gaps,
          rationale:      r.rationale,
          suggestedQs:    r.suggested_questions,
        },
      })
    ));

    const updated = await db.candidate.findMany({ where: { jobId }, orderBy: { overallScore: 'desc' } });
    res.json(updated);
  } catch (e) { next(e); }
});
