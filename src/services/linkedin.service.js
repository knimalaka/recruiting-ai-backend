import fetch from 'node-fetch';
import { config } from '../config.js';

const LI = 'https://api.linkedin.com/v2';

export async function postJobToLinkedIn(accessToken, { title, description }) {
  const res = await fetch(`${LI}/simpleJobPostings`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      'X-Restli-Protocol-Version': '2.0.0',
    },
    body: JSON.stringify({
      companyApplyUrl: null,
      description: { text: description },
      employmentStatus: 'FULL_TIME',
      externalJobPostingId: `rkt-${Date.now()}`,
      listedAt: Date.now(),
      jobPostingOperationType: 'CREATE',
      title,
      location: { country: 'LK' },
      company: `urn:li:organization:${config.linkedin.organizationId}`,
    }),
  });

  if (!res.ok) throw new Error(`LinkedIn: ${await res.text()}`);
  const data = await res.json();
  return {
    linkedinJobId: String(data.id),
    linkedinPostUrl: `https://www.linkedin.com/jobs/view/${data.id}`,
  };
}

export function mockPostJob(title) {
  const id = `mock-${Date.now()}`;
  return { linkedinJobId: id, linkedinPostUrl: `https://www.linkedin.com/jobs/view/${id}` };
}
