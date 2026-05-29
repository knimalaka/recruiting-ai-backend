import { db } from '../db/client.js';

const ALL_DEPTS = ['HRM', 'HR_BP', 'HR_LD', 'HR_FLEET', 'IT', 'MARKETING', 'PURCHASING', 'OWN_DEPT', 'FINANCE', 'SALES'];
const PARALLEL_DEPTS = ALL_DEPTS.filter(d => d !== 'HRM');

// Ensure all 10 dept rows exist for a submission (called on create)
export async function initDeptRows(submissionId) {
  for (const dept of ALL_DEPTS) {
    await db.onboardingFormData.upsert({
      where: { submissionId_department: { submissionId, department: dept } },
      update: {},
      create: { submissionId, department: dept, status: 'NOT_STARTED' },
    });
  }
}

// When HRM marks COMPLETED, unlock all parallel depts
export async function cascadeUnlock(submissionId, actorEmail) {
  const updates = PARALLEL_DEPTS.map(dept =>
    db.onboardingFormData.updateMany({
      where: { submissionId, department: dept, status: 'NOT_STARTED' },
      data: { status: 'IN_PROGRESS' },
    })
  );
  await Promise.all(updates);

  // Audit each unlocked dept
  const audits = PARALLEL_DEPTS.map(dept =>
    db.onboardingAudit.create({
      data: {
        submissionId,
        department: dept,
        action: 'STATUS_CHANGED',
        fromStatus: 'NOT_STARTED',
        toStatus: 'IN_PROGRESS',
        createdBy: actorEmail,
      },
    })
  );
  await Promise.all(audits);
}

// Recompute top-level submission status: COMPLETED if all depts are COMPLETED or NOT_NEEDED
export async function syncSubmissionStatus(submissionId) {
  const rows = await db.onboardingFormData.findMany({ where: { submissionId } });
  const allDone = rows.every(r => r.status === 'COMPLETED' || r.status === 'NOT_NEEDED');
  await db.onboardingSubmission.update({
    where: { id: submissionId },
    data: { status: allDone ? 'COMPLETED' : 'IN_PROGRESS' },
  });
}
