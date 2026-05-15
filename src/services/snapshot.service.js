import fetch from 'node-fetch';
import { config } from '../config.js';

const GRAPH = 'https://graph.microsoft.com/v1.0';

/**
 * Ask Claude Vision to pick the best frame from an array of base64 JPEGs.
 * Returns the zero-based index of the best frame.
 * Falls back to 0 if Claude is unavailable or returns a non-numeric answer.
 */
export async function evaluateBestFrame(frames) {
  if (frames.length === 1) return 0;
  if (!config.anthropicApiKey) return 0;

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
      max_tokens: 10,
      messages: [{
        role: 'user',
        content: [
          ...imageContent,
          {
            type: 'text',
            text: `These are ${frames.length} frames captured from a live video call interview. ` +
              `Select the frame that best shows the candidate: face clearly visible, ` +
              `no motion blur, no hands blocking the face, neutral or positive expression. ` +
              `Reply with ONLY the zero-based index number (0, 1, 2, ...) of the best frame. No other text.`,
          },
        ],
      }],
    }),
  });

  if (!res.ok) return 0;
  const data = await res.json();
  const text = data.content?.[0]?.text?.trim() ?? '';
  const idx = parseInt(text, 10);
  return Number.isNaN(idx) ? 0 : Math.min(idx, frames.length - 1);
}

/**
 * Upload a JPEG buffer to the configured SharePoint folder.
 * Uses the Graph site-path API — works with any SharePoint site URL.
 * Returns the SharePoint webUrl of the uploaded file.
 *
 * Requires env vars:
 *   SHAREPOINT_SITE        = "raketman.sharepoint.com:/sites/RaketmanDMS"
 *   SHAREPOINT_FOLDER_PATH = "HR/Candidate Photos"
 */
export async function uploadToSharePoint(accessToken, imageBuffer, filename) {
  const { site, folderPath } = config.sharepoint;
  if (!site || !folderPath) throw new Error('SHAREPOINT_SITE and SHAREPOINT_FOLDER_PATH env vars required');

  // Encode each path segment but keep slashes intact
  const encodedFolder = folderPath.split('/').map(s => encodeURIComponent(s)).join('/');

  const uploadRes = await fetch(
    `${GRAPH}/sites/${site}:/drive/root:/${encodedFolder}/${encodeURIComponent(filename)}:/content`,
    {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'image/jpeg',
      },
      body: imageBuffer,
    }
  );
  if (!uploadRes.ok) {
    throw new Error(`SharePoint upload failed: ${await uploadRes.text()}`);
  }
  const item = await uploadRes.json();
  return item.webUrl;
}
