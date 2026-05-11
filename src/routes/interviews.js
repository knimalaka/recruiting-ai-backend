import { Router } from 'express';
import { db } from '../db/client.js';
import { scheduleTeamsMeeting, mockScheduleMeeting } from '../services/teams.service.js';
import { config } from '../config.js';
import { msAuth } from '../middleware/msAuth.js';

export const interviewsRouter = Router();

interviewsRouter.use((req, res, next) => {
  if (req.query.mock === 'true') return next();
  return msAuth(req, res, next);
});

interviewsRouter.post('/', async (req, res) => {
  const { candidateId, scheduledAt, durationMinutes = 45, interviewerEmail } = req.body;
  if (!candidateId || !scheduledAt || !interviewerEmail)
    return res.status(400).json({ error: 'candidateId, scheduledAt, interviewerEmail required' });

  const candidate = await db.candidate.findUnique({ where: { id: candidateId } });
  if (!candidate) return res.status(404).json({ error: 'Candidate not found' });

  const useMock = !config.microsoft.clientId || req.query.mock === 'true';
  let meeting;
  try {
    meeting = useMock
      ? mockScheduleMeeting(candidate.fullName)
      : await scheduleTeamsMeeting(req.session.msAccessToken, {
          candidateName: candidate.fullName, interviewerEmail, scheduledAt, durationMinutes,
        });
  } catch (e) {
    return res.status(502).json({ error: e.message });
  }

  const interview = await db.interview.create({
    data: {
      candidateId, scheduledAt: new Date(scheduledAt), durationMinutes, interviewerEmail,
      teamsMeetingUrl: meeting.teamsMeetingUrl, teamsEventId: meeting.teamsEventId,
    },
  });
  res.status(201).json(interview);
});

interviewsRouter.get('/', async (req, res) => {
  const where = req.query.candidateId ? { candidateId: req.query.candidateId } : {};
  res.json(await db.interview.findMany({ where, orderBy: { scheduledAt: 'asc' } }));
});

interviewsRouter.patch('/:id/status', async (req, res) => {
  const { status } = req.body;
  if (!['SCHEDULED', 'COMPLETED', 'CANCELLED'].includes(status))
    return res.status(400).json({ error: 'Invalid status' });
  res.json(await db.interview.update({ where: { id: req.params.id }, data: { status } }));
});
