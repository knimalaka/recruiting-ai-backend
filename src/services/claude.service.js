import fetch from 'node-fetch';
import { config } from '../config.js';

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

  const cvsText = candidates
    .map((c, i) => `--- CANDIDATE ${i + 1} id:${c.id} name:${c.fullName} ---\n${c.cvText}`)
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
      model: 'claude-sonnet-4-20250514',
      max_tokens: 4000,
      messages: [{ role: 'user', content: prompt }],
    }),
  });

  if (!res.ok) throw new Error(`Claude API: ${await res.text()}`);
  const data = await res.json();
  const raw = data.content.filter(b => b.type === 'text').map(b => b.text).join('');
  return JSON.parse(raw.replace(/```json|```/g, '').trim());
}
