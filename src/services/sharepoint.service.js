import fetch from 'node-fetch';

const GRAPH = 'https://graph.microsoft.com/v1.0';

// SharePoint target: https://raketman.sharepoint.com/sites/EmployeeOnboarding
//   → document library "Shared Documents", folder "HR AI Tool Documents"
const SP_HOSTNAME  = process.env.SHAREPOINT_HOSTNAME  || 'raketman.sharepoint.com';
const SP_SITE_PATH = process.env.SHAREPOINT_SITE_PATH || '/sites/EmployeeOnboarding';
const SP_FOLDER    = process.env.SHAREPOINT_FOLDER    || 'HR AI Tool Documents';

let cachedDriveId = null;

async function graphFetch(token, url, opts = {}) {
  const res = await fetch(url, {
    ...opts,
    headers: { Authorization: `Bearer ${token}`, ...(opts.headers ?? {}) },
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: { message: res.statusText } }));
    throw new Error(`SharePoint: ${err.error?.message ?? res.statusText}`);
  }
  return res;
}

// Resolve the default document library drive of the EmployeeOnboarding site (cached)
async function getDriveId(token) {
  if (cachedDriveId) return cachedDriveId;
  const siteRes = await graphFetch(token, `${GRAPH}/sites/${SP_HOSTNAME}:${SP_SITE_PATH}`);
  const site = await siteRes.json();
  const driveRes = await graphFetch(token, `${GRAPH}/sites/${site.id}/drive`);
  const drive = await driveRes.json();
  cachedDriveId = drive.id;
  return cachedDriveId;
}

function sanitize(name) {
  return name.replace(/[\\/:*?"<>|#%]/g, '_').slice(0, 120);
}

// Upload a Buffer to {SP_FOLDER}/{candidateFolder}/{fileName}. Returns { driveId, itemId, webUrl }.
export async function uploadToSharePoint(token, { folderName, fileName, buffer, contentType = 'application/pdf' }) {
  const driveId = await getDriveId(token);
  const path = `${SP_FOLDER}/${sanitize(folderName)}/${sanitize(fileName)}`;
  const res = await graphFetch(
    token,
    `${GRAPH}/drives/${driveId}/root:/${encodeURIComponent(path).replace(/%2F/g, '/')}:/content`,
    { method: 'PUT', headers: { 'Content-Type': contentType }, body: buffer }
  );
  const item = await res.json();
  return { driveId, itemId: item.id, webUrl: item.webUrl };
}

// Download a previously uploaded file as a Buffer (for email attachment)
export async function downloadFromSharePoint(token, { driveId, itemId }) {
  const res = await graphFetch(token, `${GRAPH}/drives/${driveId}/items/${itemId}/content`);
  return Buffer.from(await res.arrayBuffer());
}
