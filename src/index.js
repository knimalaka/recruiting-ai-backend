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

const app = express();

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
    secure: false,
    maxAge: 7 * 86_400_000,
  },
}));

app.get('/health', (_, res) => res.json({ ok: true, service: 'hr-backend' }));
app.use('/auth', authRouter);
app.use('/jobs', jobsRouter);
app.use('/candidates', candidatesRouter);
app.use('/shortlist', shortlistRouter);
app.use('/interviews', interviewsRouter);
app.use('/gmail', gmailRouter);
app.use('/snapshots', snapshotsRouter);
app.use('/chat', chatRouter);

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
