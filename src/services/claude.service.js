import fetch from 'node-fetch';
import { config } from '../config.js';

// Lightweight name extraction — reads only the first ~800 chars of the CV header.
// Uses Haiku (cheapest model) with max_tokens=50 since the task is trivial.
export async function extractCandidateName(cvText) {
  if (!config.anthropicApiKey) return null;

  const excerpt = cvText.slice(0, 800);
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': config.anthropicApiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 50,
      messages: [{
        role: 'user',
        content: `Extract the full name of the person from the top of this CV. Reply with ONLY the name, nothing else — no punctuation, no labels. If you cannot determine the name, reply with "Unknown".\n\nCV:\n${excerpt}`,
      }],
    }),
  });

  if (!res.ok) return null;
  const data = await res.json();
  const name = data.content?.[0]?.text?.trim() ?? '';
  if (!name || name === 'Unknown' || name.length < 3 || name.length > 80) return null;
  return name;
}

export async function extractPersonalData(cvText) {
  if (!config.anthropicApiKey) {
    // Mock: return only the name parsed naively
    const emailMatch = cvText.match(/[\w.+-]+@[\w-]+\.[a-z]{2,}/i);
    const phoneMatch = cvText.match(/[\+\d][\d\s\-().]{7,}/);
    return {
      private_email: emailMatch?.[0] ?? '',
      telephone_number: phoneMatch?.[0]?.trim() ?? '',
    };
  }

  const prompt = `Extract personal data from the following CV text. Return ONLY valid JSON — no markdown, no prose.

CV TEXT:
${cvText}

Return this exact JSON (use empty string "" for any field not found):
{
  "name_surname": "",
  "private_email": "",
  "telephone_number": "",
  "cell_phone": "",
  "street_number": "",
  "postal_number": "",
  "birthplace": "",
  "date_of_birth": "",
  "nationality": "",
  "passport_ni_number": "",
  "marital_status": "",
  "study_certificate": "",
  "date_finished_school": "",
  "emergency_contact": ""
}`;

  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': config.anthropicApiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: 'claude-sonnet-4-6',
      max_tokens: 800,
      messages: [{ role: 'user', content: prompt }],
    }),
  });

  if (!res.ok) throw new Error(`Claude API: ${await res.text()}`);
  const data = await res.json();
  const raw = data.content.filter(b => b.type === 'text').map(b => b.text).join('');
  return JSON.parse(raw.replace(/```json|```/g, '').trim());
}

// Score a SINGLE candidate — keeps each Claude call small so all candidates
// can be scored in parallel without hitting serverless function timeouts.
export async function scoreOneCandidate({ intakeText, jd, candidate, anchorCandidates = [] }) {
  if (!config.anthropicApiKey) {
    const anchorScores = anchorCandidates.map(a => a.overallScore).filter(Boolean).sort((a, b) => b - a);
    const baseScore = anchorScores.length ? Math.max(30, anchorScores[anchorScores.length - 1] - 10) : 65;
    return {
      id: candidate.id, name: candidate.fullName,
      overall_score: baseScore, must_haves_passed: baseScore >= 60,
      verdict: baseScore >= 75 ? 'Strong fit' : baseScore >= 55 ? 'Possible fit' : 'Reject',
      criteria: [{ name: 'Technical Skills', score: 7, evidence: 'Based on CV content' }],
      strengths: ['Good technical background'], gaps: [],
      rationale: `${candidate.fullName} was evaluated against the job requirements.`,
      suggested_questions: ['Walk me through your most impactful project.'],
    };
  }

  const anchorsSection = anchorCandidates.length
    ? `ANCHOR CANDIDATES (already scored — use for calibration only, do not re-score):\n` +
      anchorCandidates.map(a => `- ${a.fullName}: ${a.overallScore}/100 (${a.verdict}) — ${a.rationale ?? ''}`).join('\n') + '\n\n'
    : '';

  const excerpt = candidate.cvText.slice(0, 2500);

  const prompt = `You are a recruiting analyst. Score this ONE candidate against the job. Return ONLY valid JSON — no markdown, no prose.

HIRING BRIEF:
${intakeText}

JOB DESCRIPTION:
${jd}

${anchorsSection}CANDIDATE:
id:${candidate.id} name:${candidate.fullName}
${excerpt}

Keep the response compact to fit the limit: at most 5 criteria, at most 4
strengths, at most 4 gaps, each evidence/string under 25 words, rationale
2-3 sentences, and exactly 3 short suggested questions.

Return this exact JSON:
{
  "id": "candidate id from above",
  "name": "string",
  "overall_score": 0-100,
  "must_haves_passed": true|false,
  "verdict": "Strong fit"|"Possible fit"|"Weak fit"|"Reject",
  "criteria": [{"name": "string", "score": 0-10, "evidence": "quoted/paraphrased from CV"}],
  "strengths": ["string"],
  "gaps": ["string"],
  "rationale": "2-3 sentences",
  "suggested_questions": ["string", "string", "string"]
}`;

  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': config.anthropicApiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: 'claude-sonnet-4-6',
      max_tokens: 2048,
      messages: [{ role: 'user', content: prompt }],
    }),
  });

  if (!res.ok) throw new Error(`Claude API: ${await res.text()}`);
  const data = await res.json();

  // If Claude ran out of tokens, the JSON is truncated — fail with a clear
  // message instead of a cryptic "Unterminated string" parse error.
  if (data.stop_reason === 'max_tokens') {
    throw new Error(`Scoring response truncated for ${candidate.fullName} (max_tokens hit)`);
  }

  const raw = data.content.filter(b => b.type === 'text').map(b => b.text).join('');
  const cleaned = raw.replace(/```json|```/g, '').trim();
  try {
    return JSON.parse(cleaned);
  } catch (err) {
    throw new Error(`Could not parse scoring JSON for ${candidate.fullName}: ${err.message}`);
  }
}
