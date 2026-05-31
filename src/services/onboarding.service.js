import { db } from '../db/client.js';

const ALL_DEPTS = ['HRM', 'HR_BP', 'HR_LD', 'HR_FLEET', 'IT', 'MARKETING', 'PURCHASING', 'OWN_DEPT', 'FINANCE', 'SALES'];

// Ensure all 10 dept rows exist for a submission (called on create)
// HRM starts IN_PROGRESS as it is the initiating department
export async function initDeptRows(submissionId) {
  for (const dept of ALL_DEPTS) {
    await db.onboardingFormData.upsert({
      where: { submissionId_department: { submissionId, department: dept } },
      update: {},
      create: { submissionId, department: dept, status: dept === 'HRM' ? 'IN_PROGRESS' : 'NOT_STARTED' },
    });
  }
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
