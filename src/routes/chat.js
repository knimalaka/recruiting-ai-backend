import { Router } from 'express';
import fetch from 'node-fetch';
import { db } from '../db/client.js';
import { config } from '../config.js';

export const chatRouter = Router();

// Build a plain-text snapshot of all recruiting + onboarding data for the system prompt
async function buildContext() {
  const [jobs, onboardings] = await Promise.all([
    db.job.findMany({
      where: { status: { not: 'DELETED' } },
      orderBy: { createdAt: 'asc' },
      include: {
        candidates: {
          orderBy: { overallScore: 'desc' },
          include: { interviews: { orderBy: { scheduledAt: 'asc' } } },
        },
      },
    }),
    db.onboardingSubmission.findMany({
      orderBy: { createdAt: 'desc' },
      include: { formData: { orderBy: { department: 'asc' } } },
    }),
  ]);

  const today = new Date().toISOString().split('T')[0];
  const lines = [`=== DATE: ${today} ===`, ''];

  // Jobs list
  lines.push('=== JOBS ===');
  jobs.forEach((j, i) => {
    lines.push(`${i + 1}. "${j.title}" | Status: ${j.status} | ID: ${j.id}`);
  });
  lines.push('');

  // Candidates per job
  lines.push('=== CANDIDATES ===');
  for (const job of jobs) {
    lines.push(`Job: "${job.title}" (${job.candidates.length} candidate${job.candidates.length !== 1 ? 's' : ''})`);
    if (job.candidates.length === 0) {
      lines.push('  (no candidates)');
    }
    for (const c of job.candidates) {
      lines.push(
        `  - ${c.fullName} | Score: ${c.overallScore ?? '?'}/100 | Verdict: ${c.verdict ?? 'not evaluated'} | CV: ${c.cvFileName}`
      );
      if (c.interviews.length > 0) {
        for (const iv of c.interviews) {
          const dt = new Date(iv.scheduledAt).toLocaleString('en-GB', {
            day: 'numeric', month: 'short', year: 'numeric',
            hour: '2-digit', minute: '2-digit',
          });
          lines.push(`    Interview: ${dt} (${iv.durationMinutes} min) — ${iv.status} | Interviewer: ${iv.interviewerEmail}`);
        }
      }
      if (c.rationale) lines.push(`    Rationale: ${c.rationale}`);
      if (Array.isArray(c.strengths) && c.strengths.length)
        lines.push(`    Strengths: ${c.strengths.join(', ')}`);
      if (Array.isArray(c.gaps) && c.gaps.length)
        lines.push(`    Gaps: ${c.gaps.join(', ')}`);
      if (c.interviewMark != null)
        lines.push(`    Interview mark: ${c.interviewMark}/100${c.interviewRemark ? ` — "${c.interviewRemark}"` : ''}`);
    }
    lines.push('');
  }

  // Cross-role applications (same cvHash, different jobs)
  const hashMap = {};
  for (const job of jobs) {
    for (const c of job.candidates) {
      if (!c.cvHash) continue;
      if (!hashMap[c.cvHash]) hashMap[c.cvHash] = [];
      hashMap[c.cvHash].push({ name: c.fullName, jobTitle: job.title });
    }
  }
  const crossRole = Object.values(hashMap).filter(entries => entries.length > 1);
  if (crossRole.length > 0) {
    lines.push('=== CROSS-ROLE APPLICATIONS ===');
    for (const entries of crossRole) {
      const name = entries[0].name;
      const roles = entries.map(e => `"${e.jobTitle}"`).join(', ');
      lines.push(`  - ${name} applied to: ${roles}`);
    }
    lines.push('');
  }

  // Onboarding submissions
  lines.push('=== ONBOARDING ===');
  if (onboardings.length === 0) {
    lines.push('No onboarding records.');
  } else {
    for (const s of onboardings) {
      const start = s.startDate ? new Date(s.startDate).toLocaleDateString('en-GB') : 'TBD';
      lines.push(`- ${s.fullName || '(no name)'} | ${s.designation} | Start: ${start} | Status: ${s.status}`);
      for (const f of s.formData) {
        lines.push(`    ${f.department}: ${f.status}`);
      }
    }
  }
  lines.push('');

  return lines.join('\n');
}

// POST /chat
// Body:  { messages: [{ role: 'user'|'assistant', content: string }] }
// Reply: { reply: string }
chatRouter.post('/', async (req, res, next) => {
  try {
    const { messages } = req.body;

    if (!Array.isArray(messages) || messages.length === 0)
      return res.status(400).json({ error: 'messages array required' });
    if (messages.length > 50)
      return res.status(400).json({ error: 'max 50 messages per session' });

    if (!config.anthropicApiKey)
      return res.status(503).json({ error: 'Anthropic API key not configured' });

    const context = await buildContext();
    const today = new Date().toISOString().split('T')[0];

    const systemPrompt =
      `You are a read-only HR assistant for VCF (Vandermarliere Cigar Family) covering both recruitment and onboarding. ` +
      `Answer ONLY questions about the data provided below. ` +
      `If asked anything outside recruitment or onboarding (coding help, general knowledge, opinions, etc.), ` +
      `politely decline and redirect the user to ask about the HR data. ` +
      `Never suggest, offer, or imply creating, updating, or deleting any data. ` +
      `Be concise and factual. Today is ${today}.\n\n` +
      `HR DATA:\n${context}`;

    const apiMessages = messages.map(m => ({
      role: m.role,
      content: String(m.content).slice(0, 2000),
    }));

    const apiRes = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': config.anthropicApiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: 'claude-sonnet-4-20250514',
        max_tokens: 1024,
        system: systemPrompt,
        messages: apiMessages,
      }),
    });

    if (!apiRes.ok) {
      const err = await apiRes.json().catch(() => ({}));
      throw new Error(err.error?.message ?? `Claude API error ${apiRes.status}`);
    }

    const data = await apiRes.json();
    const reply = data.content?.[0]?.text ?? '';
    res.json({ reply });
  } catch (e) { next(e); }
});
