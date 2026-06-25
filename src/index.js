import express from 'express';
import cors from 'cors';
import session from 'express-session';
import connectPg from 'connect-pg-simple';
import pg from 'pg';
import { config } from './config.js';
import { jobsRouter } from './routes/jobs.js';
import { candidatesRouter } from './routes/candidates.js';
import { shortlistRouter } from './routes/shortlist.js';
import { authRouter } from './routes/auth.js';
import { interviewsRouter } from './routes/interviews.js';
import { gmailRouter } from './routes/gmail.js';
import { snapshotsRouter } from './routes/snapshots.js';
import { chatRouter } from './routes/chat.js';
import { usersRouter } from './routes/users.js';
import { onboardingRouter } from './routes/onboarding.js';
import { deptContactsRouter } from './routes/dept-contacts.js';
import { publicRouter } from './routes/public.js';
import { userGuard } from './middleware/userGuard.js';

const app = express();
app.set('trust proxy', 1);

const PgSession = connectPg(session);
const pgPool = new pg.Pool({ connectionString: config.databaseUrl });

// Create the session table if it doesn't exist (connect-pg-simple requires it)
pgPool.query(`
  CREATE TABLE IF NOT EXISTS "session" (
    "sid" varchar NOT NULL COLLATE "default",
    "sess" json NOT NULL,
    "expire" timestamp(6) NOT NULL,
    CONSTRAINT "session_pkey" PRIMARY KEY ("sid")
  );
  CREATE INDEX IF NOT EXISTS "IDX_session_expire" ON "session" ("expire");
`).catch(err => console.error('[session table]', err.message));

app.use(cors({ origin: config.frontendUrl, credentials: true }));
app.use(express.json({ limit: '10mb' }));
app.use(session({
  store: new PgSession({
    pool: pgPool,
    tableName: 'session',
    pruneSessionInterval: 60 * 60,
  }),
  secret: config.sessionSecret,
  resave: false,
  saveUninitialized: false,
  cookie: {
    secure: true,
    sameSite: 'none',
    maxAge: 7 * 86_400_000,
  },
}));

app.get('/health', (_, res) => res.json({ ok: true, service: 'hr-backend' }));
app.use('/public', publicRouter);
app.use('/auth', authRouter);
app.use('/jobs', userGuard, jobsRouter);
app.use('/candidates', userGuard, candidatesRouter);
app.use('/shortlist', userGuard, shortlistRouter);
app.use('/interviews', userGuard, interviewsRouter);
app.use('/gmail', userGuard, gmailRouter);
app.use('/snapshots', userGuard, snapshotsRouter);
app.use('/chat', userGuard, chatRouter);
app.use('/users', usersRouter);
app.use('/onboarding', onboardingRouter);
app.use('/dept-contacts', deptContactsRouter);

// Global error handler — catches unhandled errors in async route handlers
app.use((err, req, res, _next) => {
  console.error('[unhandled]', err);
  res.status(500).json({ error: err.message || 'Internal server error' });
});

// Keep the process alive on unhandled rejections instead of crashing
process.on('unhandledRejection', (reason) => {
  console.error('[unhandledRejection]', reason);
});

app.listen(config.port, () =>
  console.log(`hr-backend on http://localhost:${config.port}`)
);
