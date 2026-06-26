import { Router } from 'express';
import { db } from '../db/client.js';
import { scoreOneCandidate } from '../services/claude.service.js';

export const shortlistRouter = Router();

shortlistRouter.post('/', async (req, res, next) => {
  try {
    const { jobId } = req.body;
    if (!jobId) return res.status(400).json({ error: 'jobId required' });

    const job = await db.job.findUnique({ where: { id: jobId }, include: { candidates: true } });
    if (!job) return res.status(404).json({ error: 'Job not found' });
    if (!job.candidates.length) return res.status(400).json({ error: 'No candidates for this job' });

    // Split into already-scored anchors and new candidates needing scoring
    const anchorCandidates = job.candidates.filter(c => c.overallScore !== null);
    const newCandidates    = job.candidates.filter(c => c.overallScore === null);

    if (!newCandidates.length) {
      // Nothing new to score — return existing ranked list
      const existing = await db.candidate.findMany({ where: { jobId }, orderBy: { overallScore: 'desc' } });
      return res.json(existing);
    }

    // Return the IDs the client should score, one at a time, via /shortlist/candidate.
    // Scoring is NOT done here — looping over many CVs in one request would time out.
    res.json({
      toScore: newCandidates.map(c => c.id),
      alreadyScored: anchorCandidates.length,
    });
  } catch (e) { next(e); }
});

// Score ONE candidate. The client calls this sequentially for each pending
// candidate, so every request is small (~3-5s) and never hits the serverless
// function timeout — no matter how many CVs were uploaded.
shortlistRouter.post('/candidate', async (req, res, next) => {
  try {
    const { jobId, candidateId } = req.body;
    if (!jobId || !candidateId) return res.status(400).json({ error: 'jobId and candidateId required' });

    const job = await db.job.findUnique({ where: { id: jobId }, include: { candidates: true } });
    if (!job) return res.status(404).json({ error: 'Job not found' });

    const candidate = job.candidates.find(c => c.id === candidateId);
    if (!candidate) return res.status(404).json({ error: 'Candidate not found' });

    // Already scored — return as-is (lets the client safely retry/skip)
    if (candidate.overallScore !== null) return res.json(candidate);

    const anchorCandidates = job.candidates.filter(c => c.overallScore !== null);
    const intakeText = Object.entries(job.intake).map(([k, v]) => `${k}: ${v}`).join('\n');

    const r = await scoreOneCandidate({
      intakeText, jd: job.description, candidate, anchorCandidates,
    });

    const updated = await db.candidate.update({
      where: { id: candidateId },
      data: {
        overallScore:   r.overall_score,
        verdict:        r.verdict,
        criteriaScores: r.criteria,
        strengths:      r.strengths,
        gaps:           r.gaps,
        rationale:      r.rationale,
        suggestedQs:    r.suggested_questions,
      },
    });
    res.json(updated);
  } catch (e) { next(e); }
});
