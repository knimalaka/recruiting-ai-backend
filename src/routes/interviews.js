import { Router } from 'express';
import { db } from '../db/client.js';
import { scheduleTeamsMeeting, mockScheduleMeeting } from '../services/teams.service.js';
import { config } from '../config.js';
import { msAuth } from '../middleware/msAuth.js';

export const interviewsRouter = Router();

interviewsRouter.post('/', (req, res, next) => {
  if (req.query.mock === 'true' || !config.microsoft.clientId) return next();
  return msAuth(req, res, next);
}, async (req, res, next) => {
  try {
    const { candidateId, scheduledAt, durationMinutes = 45, interviewerEmail, candidateEmail } = req.body;
    if (!candidateId || !scheduledAt || !interviewerEmail)
      return res.status(400).json({ error: 'candidateId, scheduledAt, interviewerEmail required' });

    const candidate = await db.candidate.findUnique({
      where: { id: candidateId },
      include: { job: { select: { title: true } } },
    });
    if (!candidate) return res.status(404).json({ error: 'Candidate not found' });

    const jobTitle = candidate.job?.title ?? 'Unknown Role';
    const useMock = !config.microsoft.clientId || req.query.mock === 'true';
    let meeting;
    try {
      meeting = useMock
        ? mockScheduleMeeting(candidate.fullName, jobTitle)
        : await scheduleTeamsMeeting(req.session.msAccessToken, {
            candidateName: candidate.fullName, candidateEmail: candidateEmail || null,
            jobTitle, interviewerEmail, scheduledAt, durationMinutes,
          });
    } catch (e) {
      return res.status(502).json({ error: e.message });
    }

    const interview = await db.interview.create({
      data: {
        candidateId, scheduledAt: new Date(scheduledAt), durationMinutes,
        interviewerEmail, candidateEmail: candidateEmail || null,
        teamsMeetingUrl: meeting.teamsMeetingUrl, teamsEventId: meeting.teamsEventId,
      },
    });
    res.status(201).json(interview);
  } catch (e) { next(e); }
});

interviewsRouter.get('/', async (req, res, next) => {
  try {
    let where = {};
    if (req.query.candidateId) {
      where = { candidateId: req.query.candidateId };
    } else if (req.query.jobId) {
      const candidates = await db.candidate.findMany({
        where: { jobId: req.query.jobId },
        select: { id: true },
      });
      where = { candidateId: { in: candidates.map(c => c.id) } };
    }

    const interviews = await db.interview.findMany({
      where,
      orderBy: { scheduledAt: 'asc' },
      include: {
        candidate: { select: { fullName: true, verdict: true } },
      },
    });

    // Auto-complete any SCHEDULED interviews whose end time has passed
    const now = new Date();
    const expired = interviews.filter(iv => {
      if (iv.status !== 'SCHEDULED') return false;
      const endTime = new Date(iv.scheduledAt.getTime() + iv.durationMinutes * 60 * 1000);
      return endTime < now;
    });

    if (expired.length > 0) {
      await db.interview.updateMany({
        where: { id: { in: expired.map(iv => iv.id) } },
        data: { status: 'COMPLETED' },
      });
      expired.forEach(iv => { iv.status = 'COMPLETED'; });
    }

    res.json(interviews);
  } catch (e) { next(e); }
});

interviewsRouter.patch('/:id/status', async (req, res, next) => {
  try {
    const { status } = req.body;
    if (!['SCHEDULED', 'COMPLETED', 'CANCELLED'].includes(status))
      return res.status(400).json({ error: 'Invalid status' });
    res.json(await db.interview.update({ where: { id: req.params.id }, data: { status } }));
  } catch (e) { next(e); }
});
