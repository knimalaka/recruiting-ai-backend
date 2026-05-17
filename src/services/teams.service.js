import fetch from 'node-fetch';

const GRAPH = 'https://graph.microsoft.com/v1.0';

export async function scheduleTeamsMeeting(accessToken, { candidateName, candidateEmail, jobTitle, interviewerEmail, scheduledAt, durationMinutes }) {
  const start = new Date(scheduledAt).toISOString();
  const end   = new Date(new Date(scheduledAt).getTime() + durationMinutes * 60_000).toISOString();

  const attendees = [
    { emailAddress: { address: interviewerEmail }, type: 'required' },
    ...(candidateEmail ? [{ emailAddress: { address: candidateEmail }, type: 'required' }] : []),
  ];

  const res = await fetch(`${GRAPH}/me/events`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      subject: `Interview | ${jobTitle} | ${candidateName}`,
      isOnlineMeeting: true,
      onlineMeetingProvider: 'teamsForBusiness',
      start: { dateTime: start, timeZone: 'UTC' },
      end:   { dateTime: end,   timeZone: 'UTC' },
      attendees,
    }),
  });

  if (!res.ok) throw new Error(`Graph API: ${await res.text()}`);
  const event = await res.json();
  return { teamsMeetingUrl: event.onlineMeeting?.joinUrl ?? event.webLink, teamsEventId: event.id };
}

export function mockScheduleMeeting(candidateName, jobTitle) {
  const id = `mock-${Date.now()}`;
  return { teamsMeetingUrl: `https://teams.microsoft.com/l/meetup-join/mock/${id}`, teamsEventId: id, subject: `Interview | ${jobTitle} | ${candidateName}` };
}
