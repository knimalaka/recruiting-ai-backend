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

function encodeShareUrl(url) {
  return 'u!' + Buffer.from(url).toString('base64url');
}

/**
 * Upload a JPEG buffer to the configured SharePoint folder.
 * Returns the SharePoint webUrl of the uploaded file.
 */
export async function uploadToSharePoint(accessToken, imageBuffer, filename) {
  const shareId = encodeShareUrl(config.sharepoint.snapshotFolderUrl);

  const folderRes = await fetch(`${GRAPH}/shares/${shareId}/driveItem`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!folderRes.ok) {
    throw new Error(`SharePoint folder resolve failed: ${await folderRes.text()}`);
  }
  const folder = await folderRes.json();
  const driveId = folder.parentReference?.driveId;
  const folderId = folder.id;

  const uploadRes = await fetch(
    `${GRAPH}/drives/${driveId}/items/${folderId}:/${filename}:/content`,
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
