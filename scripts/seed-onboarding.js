import { db } from '../src/db/client.js';

const ALL_DEPTS = ['HRM','HR_BP','HR_LD','HR_FLEET','IT','MARKETING','PURCHASING','OWN_DEPT','FINANCE','SALES'];
const PARALLEL = ALL_DEPTS.filter(d => d !== 'HRM');

async function main() {
  // Clear existing
  await db.onboardingAudit.deleteMany({});
  await db.onboardingFormData.deleteMany({});
  await db.onboardingSubmission.deleteMany({});

  // ── 1. QA Engineer – Dilan Fernando – IN PROGRESS (mixed dept statuses) ──
  const s1 = await db.onboardingSubmission.create({
    data: {
      candidateId: 'cmp2g21ze000mzhcm3orkmd21',
      fullName: 'Dilan Fernando',
      designation: 'QA Engineer',
      email: 'dilan.fernando@raketman.io',
      startDate: new Date('2026-06-01'),
      sendWelcomeEmail: true,
      status: 'IN_PROGRESS',
      createdBy: 'kavinda.ni@raketman.io',
      personalData: {
        name_surname: 'Dilan Fernando',
        street_number: '45 Galle Road',
        postal_number: '10000 Colombo',
        telephone_number: '+94 11 234 5678',
        cell_phone: '+94 77 123 4567',
        private_email: 'dilan.f@gmail.com',
        date_of_birth: '15/03/1995',
        birthplace: 'Colombo',
        marital_status: 'Not married',
        nationality: 'Sri Lankan',
        passport_ni_number: 'N1234567',
        bank_account_holder: 'Dilan Fernando',
        bank_account_number: 'BE68 5390 0754 7034',
        bic_code: 'TRIOBEBB',
        emergency_contact: 'Nimal Fernando +94 77 999 0001',
        monizze_card: 'Yes',
        home_work_km: '12',
        study_certificate: 'BSc Computer Science',
        date_finished_school: '01/06/2017',
        introduce_yourself: 'Passionate QA engineer with 5 years in automation testing.'
      }
    }
  });

  const deptData1 = {
    HRM:       { status: 'COMPLETED',   data: { contract_type: 'Permanent', salary: 'LKR 450,000', start_date: '2026-06-01', probation_period: '3 months' } },
    HR_BP:     { status: 'COMPLETED',   data: { benefits_enrolled: 'Yes', health_insurance: 'Cigna Premium', transport_allowance: 'Yes' } },
    HR_LD:     { status: 'IN_PROGRESS', data: { onboarding_training: 'Scheduled 2026-06-03', buddy_assigned: 'Kasun Perera' } },
    HR_FLEET:  { status: 'NOT_NEEDED',  data: { reason: 'No company vehicle required' } },
    IT:        { status: 'IN_PROGRESS', data: { laptop_ordered: 'MacBook Pro 14', ad_account: 'dilan.fernando@raketman.io', slack_added: 'Yes', vpn_setup: 'Pending' } },
    MARKETING: { status: 'NOT_STARTED', data: {} },
    PURCHASING:{ status: 'IN_PROGRESS', data: { equipment_ordered: 'Monitor, keyboard, mouse', po_number: 'PO-2026-0412' } },
    OWN_DEPT:  { status: 'IN_PROGRESS', data: { team_intro_scheduled: '2026-06-01', desk_assigned: 'Floor 3 Desk 14', access_card: 'Requested' } },
    FINANCE:   { status: 'NOT_STARTED', data: {} },
    SALES:     { status: 'NOT_NEEDED',  data: { reason: 'Not a sales role' } },
  };

  for (const [dept, { status, data }] of Object.entries(deptData1)) {
    await db.onboardingFormData.create({
      data: {
        submissionId: s1.id,
        department: dept,
        status,
        data,
        ...(status === 'COMPLETED' ? { completedAt: new Date('2026-05-22'), completedBy: 'kavinda.ni@raketman.io' } : {})
      }
    });
  }

  // ── 2. Business Analyst – Anne-Sophie Martens – COMPLETED ──
  const s2 = await db.onboardingSubmission.create({
    data: {
      fullName: 'Anne-Sophie Martens',
      designation: 'Business Analyst',
      email: 'anne-sophie.martens@raketman.io',
      startDate: new Date('2026-04-01'),
      sendWelcomeEmail: true,
      status: 'COMPLETED',
      createdBy: 'kavinda.ni@raketman.io',
      personalData: {
        name_surname: 'Anne-Sophie Martens',
        street_number: 'Koningslaan 12',
        postal_number: '2000 Antwerp',
        telephone_number: '+32 3 456 7890',
        cell_phone: '+32 478 123 456',
        private_email: 'anne.martens@gmail.com',
        date_of_birth: '22/09/1990',
        birthplace: 'Antwerp',
        marital_status: 'Married: date of marriage: 14/06/2018',
        nationality: 'Belgian',
        passport_ni_number: 'BE-AB-12345',
        name_partner: 'Jonas Martens',
        birth_date_partner: '05/11/1988',
        profession_partner: 'Architect',
        kids: 'Emma Martens (12/04/2020)',
        bank_account_holder: 'Anne-Sophie Martens',
        bank_account_number: 'BE71 0961 2345 6769',
        bic_code: 'NICABEBB',
        emergency_contact: 'Jonas Martens +32 478 999 001',
        monizze_card: 'Yes',
        home_work_km: '8',
        study_certificate: 'Master Business Engineering',
        date_finished_school: '30/06/2013',
        introduce_yourself: 'Business analyst with 10 years in process optimisation and digital transformation.'
      }
    }
  });

  for (const dept of ALL_DEPTS) {
    const notNeeded = ['HR_FLEET','SALES'].includes(dept);
    await db.onboardingFormData.create({
      data: {
        submissionId: s2.id,
        department: dept,
        status: notNeeded ? 'NOT_NEEDED' : 'COMPLETED',
        data: notNeeded ? { reason: 'Not applicable for this role' } : { note: 'Completed during onboarding week' },
        completedAt: new Date('2026-04-15'),
        completedBy: 'kavinda.ni@raketman.io'
      }
    });
  }

  // ── 3. AI Specialist – Giulia Gonzalez – IN PROGRESS (just kicked off) ──
  const s3 = await db.onboardingSubmission.create({
    data: {
      candidateId: 'cmpqk9j0g0001cr5itlroj6bh',
      fullName: 'Giulia Gonzalez',
      designation: 'AI Specialist',
      email: 'giulia.gonzalez@raketman.io',
      startDate: new Date('2026-06-15'),
      sendWelcomeEmail: false,
      status: 'IN_PROGRESS',
      createdBy: 'kavinda.ni@raketman.io',
      personalData: {
        name_surname: 'Giulia Gonzalez',
        street_number: 'Via Roma 88',
        postal_number: '20121 Milan',
        telephone_number: '+39 02 1234567',
        cell_phone: '+39 333 123 4567',
        private_email: 'giulia.g@gmail.com',
        date_of_birth: '08/07/1998',
        birthplace: 'Milan',
        nationality: 'Italian',
        bank_account_holder: 'Giulia Gonzalez',
        emergency_contact: 'Maria Gonzalez +39 333 000 111',
        monizze_card: 'No',
        home_work_km: '5',
        study_certificate: 'MSc Artificial Intelligence',
        date_finished_school: '15/07/2022',
        introduce_yourself: 'AI engineer passionate about LLMs, computer vision and MLOps.'
      }
    }
  });

  await db.onboardingFormData.create({
    data: {
      submissionId: s3.id, department: 'HRM', status: 'COMPLETED',
      completedAt: new Date('2026-05-28'), completedBy: 'kavinda.ni@raketman.io',
      data: { contract_type: 'Permanent', salary: 'LKR 550,000', start_date: '2026-06-15' }
    }
  });

  const s3Statuses = { HR_BP: 'IN_PROGRESS', HR_LD: 'IN_PROGRESS', HR_FLEET: 'NOT_NEEDED', IT: 'IN_PROGRESS', MARKETING: 'NOT_STARTED', PURCHASING: 'IN_PROGRESS', OWN_DEPT: 'NOT_STARTED', FINANCE: 'IN_PROGRESS', SALES: 'NOT_NEEDED' };
  for (const [dept, status] of Object.entries(s3Statuses)) {
    await db.onboardingFormData.create({ data: { submissionId: s3.id, department: dept, status, data: {} } });
  }

  console.log('Seeded 3 onboarding records:', s1.id, s2.id, s3.id);
  await db.$disconnect();
}

main().catch(e => { console.error(e); process.exit(1); });
