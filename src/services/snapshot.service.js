import fetch from 'node-fetch';
import { config } from '../config.js';

/**
 * Ask Claude Vision to pick the best frame and return the face bounding box.
 * Returns { bestIndex, face: {x, y, w, h} } where face coords are 0-1 fractions.
 * Falls back to { bestIndex: 0, face: null } on any error.
 */
export async function evaluateBestFrame(frames) {
  if (frames.length === 1) return { bestIndex: 0, face: null };
  if (!config.anthropicApiKey) return { bestIndex: 0, face: null };

  const imageContent = frames.map(f => ({
    type: 'image',
    source: { type: 'base64', media_type: 'image/jpeg', data: f },
  }));

  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': config.anthropicApiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: 'claude-sonnet-4-20250514',
      max_tokens: 30,
      messages: [{
        role: 'user',
        content: [
          ...imageContent,
          {
            type: 'text',
            text: `These are ${frames.length} frames from a video interview. ` +
              `Pick the best frame (clearest face, no blur, no hands blocking). ` +
              `Find the face bounding box in that frame. ` +
              `Reply with ONLY 5 space-separated decimals: INDEX LEFT TOP WIDTH HEIGHT ` +
              `where INDEX is the zero-based frame number and LEFT TOP WIDTH HEIGHT are ` +
              `the face position as fractions of the image (0 to 1). ` +
              `Example: 2 0.31 0.09 0.38 0.44`,
          },
        ],
      }],
    }),
  });

  if (!res.ok) return { bestIndex: 0, face: null };

  const data = await res.json();
  const text = data.content?.[0]?.text?.trim() ?? '';

  const parts = text.split(/\s+/).map(Number);
  if (parts.length >= 5 && parts.every(n => !Number.isNaN(n))) {
    const [i, x, y, w, h] = parts;
    return {
      bestIndex: Math.min(Math.round(i), frames.length - 1),
      face: { x, y, w, h },
    };
  }

  // Fallback: just a plain index number
  const idx = parseInt(text, 10);
  return { bestIndex: Number.isNaN(idx) ? 0 : Math.min(idx, frames.length - 1), face: null };
}

