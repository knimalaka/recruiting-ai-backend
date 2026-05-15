import { Router } from 'express';
import { db } from '../db/client.js';
import { evaluateBestFrame } from '../services/snapshot.service.js';

export const snapshotsRouter = Router();

// POST /snapshots/evaluate
// Body: { frames: string[] }  — array of base64 JPEG strings (max 10)
// Response: { bestIndex: number, bestFrame: string }
snapshotsRouter.post('/evaluate', async (req, res, next) => {
  try {
    const { frames } = req.body;
    if (!Array.isArray(frames) || frames.length === 0)
      return res.status(400).json({ error: 'frames array required' });
    if (frames.length > 10)
      return res.status(400).json({ error: 'max 10 frames' });

    const { bestIndex, face } = await evaluateBestFrame(frames);
    res.json({ bestIndex, bestFrame: frames[bestIndex], face });
  } catch (e) { next(e); }
});

// POST /snapshots/save
// Body: { candidateId: string, frame: string }  — single base64 JPEG
// Uploads to SharePoint (best-effort), stores data URL in DB.
// Response: { snapshotUrl: string }
snapshotsRouter.post('/save', async (req, res, next) => {
  try {
    const { candidateId, frame } = req.body;
    if (!candidateId || !frame)
      return res.status(400).json({ error: 'candidateId and frame required' });

    const candidate = await db.candidate.findUnique({ where: { id: candidateId } });
    if (!candidate) return res.status(404).json({ error: 'Candidate not found' });

    const snapshotUrl = `data:image/jpeg;base64,${frame}`;

    await db.candidate.update({
      where: { id: candidateId },
      data: { snapshotUrl },
    });

    res.json({ snapshotUrl });
  } catch (e) { next(e); }
});
