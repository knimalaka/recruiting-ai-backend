import { Router } from 'express';
import { createHash } from 'crypto';
import { db } from '../db/client.js';
import { extractPersonalData, extractCandidateName } from '../services/claude.service.js';

export const candidatesRouter = Router();

// Returns true only when a string looks like a real human name (≥2 alpha-only words)
function looksLikeName(s) {
  const words = (s || '').trim().split(/\s+/).filter(w => /^[a-zA-Z'\-]{2,}$/.test(w));
  return words.length >= 2;
}

candidatesRouter.post('/', async (req, res, next) => {
  try {
    const { jobId, fullName, cvFileName, cvText, linkedinProfile } = req.body;
    if (!jobId || !fullName || !cvText) return res.status(400).json({ error: 'jobId, fullName, cvText required' });
    const sanitizedCvText = cvText.replace(/\x00/g, '');
    const cvHash = createHash('sha256').update(sanitizedCvText).digest('hex');

    // If the name the frontend sent looks like a numeric filename or other garbage,
    // ask Claude to read the CV header and extract the real name.
    let resolvedName = fullName;
    if (!looksLikeName(fullName)) {
      try {
        const aiName = await extractCandidateName(sanitizedCvText);
        if (aiName) resolvedName = aiName;
      } catch { /* keep original if Claude call fails */ }
    }

    const c = await db.candidate.upsert({
      where: { jobId_cvHash: { jobId, cvHash } },
      update: {},
      create: { jobId, fullName: resolvedName, cvFileName: cvFileName || 'cv.pdf', cvText: sanitizedCvText, cvHash, linkedinProfile },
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

// Extract personal data from a candidate's CV using Claude
candidatesRouter.get('/:id/extract-personal', async (req, res, next) => {
  try {
    const candidate = await db.candidate.findUnique({ where: { id: req.params.id } });
    if (!candidate) return res.status(404).json({ error: 'Candidate not found' });
    if (!candidate.cvText) return res.json({});
    const extracted = await extractPersonalData(candidate.cvText);
    // Remove empty string values so the frontend only gets populated fields
    const filtered = Object.fromEntries(Object.entries(extracted).filter(([, v]) => v && v.trim() !== ''));
    res.json(filtered);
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
