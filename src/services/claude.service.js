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

export async function runShortlist({ intakeText, jd, candidates, anchorCandidates = [] }) {
  // Mock mode: return plausible data without hitting Claude API
  if (!config.anthropicApiKey) {
    return {
      results: candidates.map((c, i) => {
        // If anchors exist, pick a score that slots between them without contradiction
        const anchorScores = anchorCandidates.map(a => a.overallScore).filter(Boolean).sort((a, b) => b - a);
        const baseScore = anchorScores.length
          ? Math.max(30, anchorScores[anchorScores.length - 1] - 5 - i * 8)
          : Math.max(40, 90 - i * 12);
        return {
          id: c.id,
          name: c.fullName,
          overall_score: baseScore,
          must_haves_passed: i < 2,
          verdict: baseScore >= 75 ? 'Strong fit' : baseScore >= 55 ? 'Possible fit' : 'Reject',
          criteria: [
            { name: 'Technical Skills', score: Math.max(3, 9 - i * 2), evidence: 'Based on CV content' },
            { name: 'Experience',       score: Math.max(3, 8 - i * 2), evidence: 'Based on CV content' },
          ],
          strengths: ['Good technical background'],
          gaps: i > 0 ? ['Limited relevant experience'] : [],
          rationale: `Candidate ${c.fullName} was evaluated against the job requirements.`,
          suggested_questions: [
            'Walk me through your most impactful project.',
            'How do you handle on-call incidents?',
            'Describe a time you improved system reliability.',
          ],
        };
      }),
    };
  }

  const anchorsSection = anchorCandidates.length
    ? `REFERENCE CANDIDATES (already scored — use these as your calibration scale, do not re-score them):
${anchorCandidates.map(a => `- ${a.fullName}: ${a.overallScore}/100 (${a.verdict}) — ${a.rationale ?? ''}`).join('\n')}

Your scores for the new candidates below MUST be consistent with this scale. A new candidate scoring higher than ${Math.max(...anchorCandidates.map(a => a.overallScore))} must be demonstrably stronger than the top reference candidate.

`
    : '';

  // Truncate each CV — the scoring-relevant content (summary, skills, recent roles)
  // is always in the first 3500 chars. Sending full CVs causes 504 timeouts.
  const CV_CHAR_LIMIT = 3500;
  const cvsText = candidates
    .map((c, i) => `--- CANDIDATE ${i + 1} id:${c.id} name:${c.fullName} ---\n${c.cvText.slice(0, CV_CHAR_LIMIT)}`)
    .join('\n\n');

  const prompt = `You are a recruiting analyst for a tech company. Return ONLY valid JSON — no markdown fences, no prose.

HIRING BRIEF:
${intakeText}

JOB DESCRIPTION:
${jd}

${anchorsSection}NEW CANDIDATES TO SCORE:
${cvsText}

Return this exact JSON:
{
  "results": [
    {
      "id": "candidate id from the marker",
      "name": "string",
      "overall_score": 0-100,
      "must_haves_passed": true|false,
      "verdict": "Strong fit"|"Possible fit"|"Weak fit"|"Reject",
      "criteria": [{"name": "string", "score": 0-10, "evidence": "quoted/paraphrased from CV"}],
      "strengths": ["string"],
      "gaps": ["string"],
      "rationale": "2-3 sentences",
      "suggested_questions": ["string", "string", "string"]
    }
  ]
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
      max_tokens: 4096,
      messages: [{ role: 'user', content: prompt }],
    }),
  });

  if (!res.ok) throw new Error(`Claude API: ${await res.text()}`);
  const data = await res.json();
  const raw = data.content.filter(b => b.type === 'text').map(b => b.text).join('');
  return JSON.parse(raw.replace(/```json|```/g, '').trim());
}
