// Fictional, process-local data for inspecting actual page components. No database.
import { syntheticCycleReport, syntheticReviewEvidence } from './synthetic-legibility.mjs';

const scenario = process.env.PREVIEW_SCENARIO;
export const cycle = { id: 'preview-cycle', name: 'Fall recruitment · Sample cycle', status: 'IN_PROCESS', hash_stage: 'GROUP_CASE', hash_quorum: 2, hash_presenting_application_id: null, opens_at: '2026-09-01T12:00:00Z', closes_at: '2026-11-01T03:59:00Z', created_at: '2026-09-01T12:00:00Z' };
const names = ['Alex Chen', 'Jordan Patel', 'Sam Rivera', 'Taylor Brooks', 'Casey Nguyen', 'Riley Morgan'];
const criteria = [{ id: 'collaboration', key: 'collaboration', name: 'Team Collaboration', description: 'Build on others’ ideas and use observed evidence.', weight: 75, required: true, position: 0 }, { id: 'communication', key: 'communication', name: 'Presentation & Communication', description: 'Explain a clear, supported recommendation.', weight: 25, required: false, position: 1 }];
const rubric = { id: 'preview-rubric', version: 1, minimum_observed_criteria: 1, rubric_criteria: criteria };
const rounds = [{ id: 'preview-speed', cycle_id: cycle.id, name: 'Speed Dating', kind: 'SPEED_DATING', status: 'ACTIVE', weight: 40, closes_at: '2026-11-01T00:00:00Z', rubrics: [rubric] }, { id: 'preview-group', cycle_id: cycle.id, name: 'Group Case', kind: 'GROUP_CASE', status: 'ACTIVE', weight: 60, closes_at: '2026-11-05T00:00:00Z', rubrics: [rubric] }];
const applications = names.map((name, i) => ({ id: `preview-app-${i + 1}`, cycle_id: cycle.id, pnm_id: `preview-person-${i + 1}`, status: ['SUBMITTED', 'ELIGIBLE', 'INVITED', 'GROUP_CASE', 'GROUP_CASE', 'FINAL_REVIEW'][i], submitted_at: '2026-10-15T15:00:00Z', resume_storage_path: i === 0 ? null : `synthetic/${i}/resume.pdf`, headshot_storage_path: null, answers: { motivation: 'I want to work through practical engineering problems with a thoughtful team.' }, pnms: { normalized_contact: `applicant${i + 1}@example.invalid`, id: `preview-person-${i + 1}`, name, contact: `applicant${i + 1}@example.invalid`, major: ['Mechanical Engineering', 'Computer Science', 'Industrial Engineering'][i % 3], class_year: 'JUNIOR', grad_term: 'Winter 2028', college: 'Engineering', phone: '', uniqname: `sample${i + 1}` }, evaluation_assignments: [] }));
const members = ['Morgan Member', 'Bailey Board', 'Parker Panelist', 'Olivia Owner'].map((name, i) => ({ id: `preview-membership-${i}`, user_id: i === 0 ? 'preview-user' : `preview-member-${i}`, cycle_id: cycle.id, role: ['MEMBER', 'BOARD', 'PANEL', 'OWNER'][i], active: true, profiles: { display_name: name, primary_email: `member${i}@example.invalid`, major: 'Engineering', grad_term: 'Winter 2028', bio: 'Fictional member for the local walkthrough.' } }));
const event = { id: 'preview-event', cycle_id: cycle.id, name: 'Group Case evening', status: 'PUBLISHED', starts_at: '2026-10-28T22:00:00Z', ends_at: '2026-10-29T00:00:00Z', location: 'GG Brown · Sample room', kind: 'GROUP_CASE', visibility: 'INVITE', checkin_opens_at: '2026-10-28T21:45:00Z', checkin_closes_at: '2026-10-29T00:00:00Z', checkins: [{ count: 4 }], event_slots: [{ capacity: 12, slot_rsvps: [{ id: 'rsvp-1' }, { id: 'rsvp-2' }] }] };
const assignments = applications.slice(3, 6).map((a, i) => ({ id: `preview-assignment-${i}`, evaluator_id: 'preview-user', round_id: 'preview-group', status: i === 0 ? 'SUBMITTED' : 'ASSIGNED', updated_at: '2026-10-16T16:00:00Z', applications: a, rounds: rounds[1], evaluations: [], application_id: a.id }));
const response = 'In a sample design project, I compared two prototype approaches, asked the team to test the uncertain assumptions, and changed the recommendation after reviewing their observations.';
const packets = applications.map((a, i) => ({ id: `preview-packet-${i}`, code: `MECG-${101 + i}`, applicantName: a.pnms.name, status: 'APPROVED', content: { responses: [{ question: 'Tell us about a problem you worked through with a team.', answer: response }] } }));
const applicationResponses = applications.flatMap(application => [
  { application_id: application.id, question_key: 'teamwork', question_text: 'Tell us about a problem you worked through with a team.', question_word_limit: 250, response_text: response + '\n\nWe disagreed about whether to optimize the first prototype or try a simpler design. I asked everyone to write down what evidence would change their recommendation. That gave us a shared test plan and helped us separate our preferences from the actual constraints.\n\nAfter testing, we chose the simpler approach. I documented the remaining tradeoffs so the next team could understand our reasoning. This is fictional sample text for reviewing the reading layout.' },
  { application_id: application.id, question_key: 'motivation', question_text: 'What would you like to contribute to MECG?', question_word_limit: 200, response_text: 'I would bring a habit of asking precise questions, documenting decisions, and involving teammates early. I enjoy translating a complicated problem into a few testable assumptions.\n\nI also want to learn how teams turn technical work into recommendations a client can act on. In this fictional application, I am particularly interested in projects where engineering constraints and business needs affect each other.' },
]);
// Fictional rush-link counts for /admin/links, dated relative to today so the 7-day column fills.
const previewDay = (daysAgo) => new Date(Date.now() - daysAgo * 86400000).toISOString().slice(0, 10);
const linkVisits = [['sample-diag-flyer', 1, 14], ['sample-diag-flyer', 9, 22], ['sample-ig-story', 0, 37], ['sample-mass-meeting', 3, 9]].map(([source, daysAgo, visits]) => ({ source, day: previewDay(daysAgo), visits }));
const interestSignups = [{ email: 'applicant1@example.invalid', how_heard: 'link:sample-diag-flyer' }, { email: 'applicant2@example.invalid', how_heard: 'A friend · link:sample-diag-flyer' }, { email: 'applicant3@example.invalid', how_heard: 'link:sample-ig-story' }, { email: 'walkup@example.invalid', how_heard: 'A friend' }, { email: 'applicant5@example.invalid', how_heard: 'Instagram' }];
const previewCheckins = [1, 2, 3, 5].map(i => ({ pnm_id: `preview-person-${i}`, pnms: { normalized_contact: `applicant${i}@example.invalid` }, events: { cycle_id: 'preview-cycle' } }));
const coffeeChats = [
  { id: 'chat-1', cycle_id: 'preview-cycle', name: 'Sample Student', email: 'student1@example.invalid', uniqname: 'sample1', major: 'Industrial and Operations Engineering', topics: 'What a semester project looks like and how much time it takes.', availability: 'Weekday afternoons', status: 'NEW', matched_with: null, created_at: '2026-12-01T15:00:00Z' },
  { id: 'chat-2', cycle_id: 'preview-cycle', name: 'Another Student', email: 'student2@example.invalid', uniqname: null, major: 'Computer Science', topics: null, availability: 'Tuesdays after 3', status: 'MATCHED', matched_with: 'Morgan Member', created_at: '2026-11-30T15:00:00Z' },
];
const previewProjects = [['preview-project-1', 'Fleet electrification study', 'Fall 2026'], ['preview-project-2', 'Plant layout review', 'Fall 2026'], ['preview-project-3', 'Battery supplier scan', 'Winter 2027']].map(([id, title, semester], i) => ({ id, slug: id, title, semester, client_label: '', industry: '', decision: '', context: '', handoff: '', methods: [], deliverables: [], constraints: [], member_work: [], is_public: false, sort_order: i }));
// Synthetic delivery states exercise the same trace and retry controls without
// exposing a provider or a writable endpoint. Use relative dates for live work.
const previewAt = Date.now();
const sampleTime = minutes => new Date(previewAt + minutes * 60_000).toISOString();
if (scenario === 'review-evidence') {
  applications[3].evaluation_assignments = syntheticReviewEvidence(rubric.id);
}
if (scenario === 'cycle-report') {
  cycle.name = 'Sample cycle · Synthetic report';
  cycle.status = 'CLOSED';
  cycle.hash_stage = null;
  rounds.forEach(round => { round.status = 'FINALIZED'; });
} else if (process.env.PREVIEW_ACTIVE_ROUNDS === '1') {
  event.starts_at = sampleTime(24 * 60);
  event.ends_at = sampleTime(26 * 60);
  event.checkin_opens_at = sampleTime(24 * 60 - 15);
  event.checkin_closes_at = event.ends_at;
  event.checkins = [{ count: 0 }];
  rounds.forEach((round, i) => { round.closes_at = sampleTime((i + 1) * 24 * 60); });
}
const outbox = [
  ['FAILED', 'PROVIDER_UNCONFIRMED', 5, 'DECISION_RELEASED'],
  ['FAILED', 'HTTP_422', 1, 'APPLICATION_RECEIVED'],
  ['PENDING', 'HTTP_429', 1, 'SPEED_DATING_INVITATION'],
  ['PROCESSING', null, 1, 'EVALUATION_ASSIGNED'],
  ['SENT', null, 1, 'EVENT_CANCELLED'],
].map(([status, error, attempts, template], i) => ({
  id: 'synthetic-email-' + (i + 1), cycle_id: cycle.id, status, recipient: 'applicant' + (i + 1) + '@example.invalid',
  last_error_category: error, attempt_count: attempts, max_attempts: 5, template_key: template,
  next_attempt_at: sampleTime(status === 'PROCESSING' ? 8 : -30), last_attempt_at: sampleTime(status === 'PROCESSING' ? -2 : -40),
  created_at: sampleTime(-180 - i), provider_message_id: status === 'SENT' ? 'synthetic-provider' : null,
  sent_at: status === 'SENT' ? sampleTime(-40) : null, uncertain_since: error === 'PROVIDER_UNCONFIRMED' ? sampleTime(-40) : null,
}));
const tableData = { projects: previewProjects, coffee_chat_requests: coffeeChats, checkins: previewCheckins, link_visits: linkVisits, interest_signups: interestSignups, application_responses: applicationResponses, rush_cycles: [cycle], rounds, applications, memberships: members, profiles: [{ id: 'preview-user', display_name: 'Morgan Member', primary_email: 'preview@example.invalid', grad_term: 'Winter 2028', major: 'Mechanical Engineering', position_title: 'Member', bio: 'Fictional preview profile.' }], evaluation_assignments: assignments, events: [event], event_slots: [{ id: 'preview-slot', event_id: event.id, starts_at: event.starts_at, ends_at: event.ends_at, capacity: 12, slot_rsvps: [{ id: 'rsvp-1' }], events: event }], messages: [{ id: 'preview-message', application_id: 'preview-app-4', cycle_id: cycle.id, kind: 'EMAIL', recipient: 'applicant4@example.invalid', subject: 'Your Group Case invitation', delivered: true, created_at: '2026-10-16T15:00:00Z' }], referrals: [], buddy_slots: [], decisions: [], hash_votes: [], event_impressions: [], conflict_declarations: [], notification_outbox: outbox, mutation_receipts: [{
  actor_id: 'preview-user', operation: 'BULK_MESSAGE', mutation_key: 'message:75d4137a-29f2-4aea-8d9e-677557263cf2',
  created_at: sampleTime(-45), result: { cycleId: cycle.id, total: 2, accepted: 1, recorded: 2 },
}], calibration_acknowledgements: [] };
const context = { cycleId: cycle.id, isScreeningReviewer: false, openScreeningCount: 3, openEvaluationCount: 2, openCalibrationCount: 0, openLiveEventCount: 0, openTaskCount: 2, hasGradingEvent: false, hasSpeedDatingRound: true, hasGroupCaseWork: true };
const delivery = (projectId, title, clientLabel, extra) => ({ projectId, title, clientLabel, semester: 'Fall 2026', closedAt: null, status: 'ACTIVE', leadId: 'preview-user', leadName: 'Morgan Member', leadStaffed: true, health: null, healthNote: '', healthSetAt: null, healthSetByName: null, lastContactOn: '', lastContactNote: '', milestones: [], risks: [], revision: 1, updatedAt: '2026-11-10T15:00:00Z', isLead: true, staff: [{ id: 'preview-user', name: 'Morgan Member' }, { id: 'preview-member-1', name: 'Bailey Board' }], ...extra });
const engagementTracker = { canManage: true, projects: [
  delivery('preview-project-1', 'Warehouse slotting study', 'Sample logistics client', { health: 'AT_RISK', healthNote: 'Order history export is a week late; analysis start slips unless it lands Friday.', healthSetAt: '2026-11-16T14:00:00Z', healthSetByName: 'Morgan Member', lastContactOn: '2026-11-14', lastContactNote: 'Weekly call. Client IT owns the export.', milestones: [{ id: 'm1', title: 'Kickoff and data request', due: '2026-10-20', done: '2026-10-20' }, { id: 'm2', title: 'Current-state baseline', due: '2026-11-12', done: '' }, { id: 'm3', title: 'Final recommendation deck', due: '2026-12-05', done: '' }], risks: [{ id: 'r1', kind: 'BLOCKER', text: 'Waiting on order history export', status: 'OPEN' }, { id: 'r2', kind: 'RISK', text: 'Two members out for exams the week of Dec 1', status: 'OPEN' }] }),
  delivery('preview-project-2', 'Clinic intake redesign', 'Sample health nonprofit', { status: 'SCOPING', leadId: null, leadName: null, leadStaffed: false, isLead: false, revision: 0, updatedAt: null }),
  delivery('preview-project-3', 'Battery supplier scan', 'Sample automotive startup', { status: 'FINAL', health: 'ON_TRACK', healthSetAt: '2026-11-03T14:00:00Z', healthSetByName: 'Morgan Member', lastContactOn: '2026-11-03', milestones: [{ id: 'm4', title: 'Supplier long list', due: '2026-10-15', done: '2026-10-14' }] }),
  delivery('preview-project-4', 'Campus dining demand model', 'Sample university office', { status: 'CLOSED', closedAt: '2026-11-07T20:00:00Z', lastContactOn: '2026-11-07', milestones: [{ id: 'm5', title: 'Final readout', due: '2026-11-07', done: '2026-11-07' }] }),
  delivery('preview-project-5', 'Retail loyalty teardown', 'Sample regional grocer', { status: 'CLOSED', closedAt: '2026-10-30T20:00:00Z', lastContactOn: '2026-10-30' }),
] };
const closeoutOverview = [
  { projectId: 'preview-project-5', cycleId: cycle.id, leadName: 'Morgan Member', state: 'RECEIVED', requestedAt: '2026-10-31T15:00:00Z', expiresAt: null, submittedAt: '2026-11-04T16:30:00Z', satisfaction: 4, wouldRehire: 'YES', quote: 'The team turned three years of loyalty data into two changes we could make before the holidays.', attribution: 'Marketing director', quotePermission: true, logoPermission: false, permissionScope: 'MECG website and recruiting slides. No paid ads.', evidenceCreated: true },
];
const standingMember = (userId, name, roles, eventsAttended, projects, onboardingDone, onboardingTotal) => ({ userId, name, roles, eventsAttended, eventsHeld: 6, projects, onboardingDone, onboardingTotal });
const memberStanding = { cycleId: cycle.id, thresholds: { minAttendancePct: 50, minProjects: 1, requireOnboarding: true, revision: 0, updatedAt: null, configured: false }, members: [
  standingMember('preview-user', 'Morgan Member', ['MEMBER'], 5, 1, 5, 5),
  standingMember('preview-member-1', 'Bailey Board', ['BOARD', 'MEMBER'], 6, 2, null, null),
  standingMember('preview-member-3', 'Olivia Owner', ['OWNER'], 4, 0, null, null),
  standingMember('preview-member-4', 'Casey Newcomer', ['MEMBER'], 2, 0, 3, 5),
  standingMember('preview-member-5', 'Riley Analyst', ['MEMBER'], 3, 1, 5, 5),
  standingMember('preview-member-6', 'Alexandra Montgomery-Vasquez', ['MEMBER', 'RECRUITMENT_COMMITTEE'], 1, 1, 5, 5),
] };
const decision = (id, decidedOn, title, category, outcome, extra) => ({ id, decidedOn, title, category, outcome, summary: '', votes: null, minutesUrl: '', revision: 1, createdAt: `${decidedOn}T23:00:00Z`, updatedAt: `${decidedOn}T23:00:00Z`, createdByName: 'Morgan Member', updatedByName: 'Morgan Member', ...extra });
const decisionLog = { decisions: [
  decision('preview-decision-1', '2026-11-12', 'Adopt the spring dues schedule', 'FINANCE', 'APPROVED', { summary: 'Dues stay at $40 for spring. Hardship waivers go to the treasurer and are not discussed at board.', votes: { for: 7, against: 1, abstain: 1 }, minutesUrl: 'https://docs.example.invalid/minutes/2026-11-12-board-meeting-with-a-long-shared-drive-path', revision: 2, updatedAt: '2026-11-13T15:00:00Z', updatedByName: 'Bailey Board' }),
  decision('preview-decision-2', '2026-11-05', 'Take on the clinic intake redesign', 'CLIENTS', 'DEFERRED', { summary: 'Waiting for the nonprofit to confirm scope and a data contact.', votes: { for: 4, against: 4, abstain: 1 } }),
  decision('preview-decision-3', '2026-10-01', 'Book the union ballroom for the fall mass meeting', 'RECRUITMENT', 'NOTED'),
] };
const handoffItem = (id, kind, label, detail, doneAt) => ({ id, kind, label, detail, done: !!doneAt, doneAt, doneByName: doneAt ? 'Bailey Board' : null });
const handoffs = { people: [{ id: '00000000-0000-4000-8000-000000000002', name: 'Bailey Board' }, { id: '00000000-0000-4000-8000-000000000006', name: 'Morgan Member' }, { id: '00000000-0000-4000-8000-000000000007', name: 'Riley Recruiter' }], handoffs: [
  { id: '00000000-0000-4000-8000-0000000000a1', roleTitle: 'Treasurer', outgoingId: '00000000-0000-4000-8000-000000000002', outgoingName: 'Bailey Board', incomingId: '00000000-0000-4000-8000-000000000006', incomingName: 'Morgan Member', dueOn: '2026-12-15', status: 'OPEN', notes: 'The bank needs both officers at the branch to change the signatory.', items: [
    handoffItem('00000000-0000-4000-8000-0000000000b1', 'ACCOUNT', 'Club bank account signatory', 'Branch appointment on Dec 9', null),
    handoffItem('00000000-0000-4000-8000-0000000000b2', 'ACCOUNT', 'Shared drive folders and documents owned by the outgoing officer', 'Finance folder ownership moved', '2026-11-16T18:00:00Z'),
    handoffItem('00000000-0000-4000-8000-0000000000b3', 'ACCESS', 'Cycle roles in Settings (Owner, Board, Recruitment committee)', '', null),
    handoffItem('00000000-0000-4000-8000-0000000000b4', 'ACCESS', 'Member-tool reviewer grants', '', null),
    handoffItem('00000000-0000-4000-8000-0000000000b5', 'OPEN_ITEM', 'Pending reimbursements and payments', 'Two receipts from the fall mass meeting', null),
  ], access: { outgoing: { roles: [{ cycleId: 'preview-cycle', cycleName: 'Fall 2026 recruitment', role: 'OWNER' }, { cycleId: 'preview-cycle', cycleName: 'Fall 2026 recruitment', role: 'BOARD' }], reviewerGrants: [{ cycleId: 'preview-cycle', cycleName: 'Fall 2026 recruitment', tool: 'evidence' }] }, incoming: { roles: [], reviewerGrants: [] } },
    revision: 3, completedAt: null, createdAt: '2026-11-14T15:00:00Z', updatedAt: '2026-11-16T18:00:00Z', createdByName: 'Bailey Board', updatedByName: 'Bailey Board' },
  { id: '00000000-0000-4000-8000-0000000000a2', roleTitle: 'Vice President of Recruitment', outgoingId: '00000000-0000-4000-8000-000000000009', outgoingName: 'Casey Graduate', incomingId: '00000000-0000-4000-8000-000000000007', incomingName: 'Riley Recruiter', dueOn: null, status: 'COMPLETE', notes: '', items: [
    handoffItem('00000000-0000-4000-8000-0000000000b6', 'ACCESS', 'Cycle roles in Settings (Owner, Board, Recruitment committee)', '', '2026-05-02T18:00:00Z'),
  ], access: { outgoing: { roles: [], reviewerGrants: [] }, incoming: { roles: [{ cycleId: 'preview-cycle', cycleName: 'Fall 2026 recruitment', role: 'RECRUITMENT_COMMITTEE' }], reviewerGrants: [] } },
    revision: 4, completedAt: '2026-05-02T18:05:00Z', createdAt: '2026-04-20T15:00:00Z', updatedAt: '2026-05-02T18:05:00Z', createdByName: 'Casey Graduate', updatedByName: 'Bailey Board' },
] };
const cycleRecordsStatus = process.env.PREVIEW_CYCLE_STATUS ?? 'CLOSED';
const cycleRecords = { cycle: { id: 'preview-cycle', name: 'Fall recruitment · Sample cycle', status: cycleRecordsStatus, archivedAt: cycleRecordsStatus === 'ARCHIVED' ? '2026-11-18T15:00:00Z' : null },
  tools: [{ kind: 'pipeline', records: 14, full: false }, { kind: 'evidence', records: 9, full: true }, { kind: 'lab', records: 3, full: false }], projects: 6,
  lastExportAt: '2026-11-18T14:00:00Z', exportedSinceClose: process.env.PREVIEW_NOT_EXPORTED ? null : '2026-11-18T14:00:00Z' };
const retentionReport = { generatedAt: '2026-11-18T16:00:00Z', categories: [
  { category: 'audit_events', keepMonths: null, revision: 1, updatedAt: '2026-11-18T00:00:00Z', eligible: null, byCycle: null },
  { category: 'member_tool_records', keepMonths: 36, revision: 2, updatedAt: '2026-11-18T00:00:00Z', eligible: 41, byCycle: [{ cycleId: 'fall-2022', cycleName: 'Fall 2022 recruitment', archivedAt: '2023-01-10T15:00:00Z', records: 29 }, { cycleId: 'winter-2023', cycleName: 'Winter 2023 recruitment', archivedAt: '2023-05-02T15:00:00Z', records: 12 }] },
] };
const budgetRequest = (id, title, extra) => ({ id, kind: 'REIMBURSEMENT', title, category: 'EVENTS', amountCents: 8450, spentOn: '2026-11-10', receiptUrl: '', notes: '', status: 'SUBMITTED', isMine: false, requesterName: 'Jordan Patel', decisionNote: '', decidedAt: null, decidedByName: null, paidOn: null, paymentNote: '', paidRecordedByName: null, revision: 1, createdAt: '2026-11-11T20:00:00Z', updatedAt: '2026-11-11T20:00:00Z', ...extra });
const budgetRequests = [
  budgetRequest('preview-budget-1', 'Pizza and drinks for the Thursday case workshop with the sophomore cohort', { receiptUrl: 'https://drive.example.invalid/receipts/2026-11-10-pizza-house-workshop-order-4471.pdf', notes: 'Paid on my own card at Pizza House. 18 people came; receipt includes tip.' }),
  budgetRequest('preview-budget-2', 'Printer paper and toner', { category: 'OPERATIONS', amountCents: 4299, isMine: true, requesterName: 'Morgan Member', createdAt: '2026-11-15T20:00:00Z' }),
  budgetRequest('preview-budget-3', 'Banner for the winter mass meeting', { kind: 'PURCHASE', category: 'MARKETING', amountCents: 12000, spentOn: null, status: 'APPROVED', decidedAt: '2026-11-12T20:00:00Z', decidedByName: 'Bailey Board', decisionNote: 'Use the vendor from last term.', revision: 2 }),
  budgetRequest('preview-budget-4', 'Coffee for interviewers', { category: 'RECRUITMENT', amountCents: 2500, status: 'PAID', decidedAt: '2026-11-12T20:00:00Z', decidedByName: 'Bailey Board', paidOn: '2026-11-14', paymentNote: 'Club Venmo', paidRecordedByName: 'Olivia Owner', revision: 3 }),
  budgetRequest('preview-budget-5', 'Team hoodies', { category: 'OTHER', amountCents: 64000, status: 'DENIED', decidedAt: '2026-11-12T20:00:00Z', decidedByName: 'Bailey Board', decisionNote: 'Not in this term’s budget. Bring it to the spring budget meeting.', revision: 2 }),
];
const placementRows = [
  ['Morgan Member', 'INTERNSHIP', 2026, 'Ford Motor Company', 'Strategy intern', 'dearborn-mi', true],
  ['Riley Chen', 'INTERNSHIP', 2026, 'Deloitte', 'Business analyst intern', 'chicago-il'],
  ['Avery Brooks', 'INTERNSHIP', 2026, 'Deloitte', '', 'chicago-il'],
  ['Kai Nguyen', 'INTERNSHIP', 2026, 'BCG', 'Associate intern', 'chicago-il'],
  ['Jordan Smith', 'INTERNSHIP', 2026, 'Goldman Sachs', 'Summer analyst', 'new-york-ny'],
  ['Priya Raman', 'INTERNSHIP', 2026, 'Capital One', 'Product intern', 'mclean-va'],
  ['Elena Park', 'INTERNSHIP', 2026, 'General Motors', 'Supply chain intern', 'detroit-mi'],
  ['Noah Kim', 'INTERNSHIP', 2026, 'General Motors', '', 'warren-mi'],
  ['Maya Lopez', 'INTERNSHIP', 2026, 'Tesla', 'Operations intern', 'austin-tx'],
  ['Leo Martin', 'INTERNSHIP', 2026, 'Microsoft', 'PM intern', 'redmond-wa'],
  ['Hana Ito', 'INTERNSHIP', 2026, 'Stellantis', '', 'auburn-hills-mi'],
  ['Sofia Rossi', 'INTERNSHIP', 2026, 'PwC', 'Advisory intern', 'new-york-ny'],
  ['Omar Haddad', 'INTERNSHIP', 2026, 'Palantir', '', 'san-francisco-ca'],
  ['Morgan Member', 'INTERNSHIP', 2025, 'Dana Corp', 'Finance intern', 'toledo-oh', true],
  ['Riley Chen', 'INTERNSHIP', 2025, 'Cummins', '', 'columbus-in'],
  ['Kai Nguyen', 'INTERNSHIP', 2025, 'KLA', '', 'ann-arbor-mi'],
  ['Elena Park', 'INTERNSHIP', 2025, 'Huntington Bank', '', 'columbus-oh'],
  ['Jordan Smith', 'INTERNSHIP', 2025, 'Ally', '', 'detroit-mi'],
  ['Leo Martin', 'INTERNSHIP', 2025, 'Lockheed Martin', '', 'bethesda-md'],
  ['Jamie Past', 'FULL_TIME', 2024, 'McKinsey & Company', 'Business analyst', 'chicago-il', false, true],
  ['Taylor Reed', 'FULL_TIME', 2025, 'BCG', 'Associate', 'boston-ma', false, true],
  ['Chris Wu', 'FULL_TIME', 2023, 'Bain & Company', 'Consultant', 'london', false, true],
  ['Dana Ortiz', 'FULL_TIME', 2024, 'Apple', 'Operations', 'san-jose-ca', false, true],
];
const placementEntries = placementRows.map(([name, kind, year, employer, role, cityKey, isMine = false, isBoardEntry = false], i) => ({ id: `00000000-0000-4000-8000-${String(900 + i).padStart(12, '0')}`, isMine, isBoardEntry, name, kind, year, employer, role, cityKey, revision: 1, updatedAt: '2026-12-01T12:00:00Z' }));
const placementAlumni = [
  { id: 'preview-alum-1', name: 'Alex Alum', employer: 'Deloitte', role: 'Consultant', location: 'Chicago, IL', gradTerm: 'Winter 2025' },
  { id: 'preview-alum-5', name: 'Sam Lee', employer: 'Accenture', role: '', location: 'Atlanta, Georgia', gradTerm: 'Fall 2023' },
  { id: 'preview-alum-6', name: 'Robin Fox', employer: 'Ford Motor Company', role: '', location: 'Remote', gradTerm: '' },
];
const alumniListing = (id, name, extra) => ({ id, isMine: false, name, gradTerm: '', major: '', employer: '', jobTitle: '', location: '', linkedinUrl: '', contactEmail: '', note: '', revision: 1, updatedAt: '2026-11-18T20:00:00Z', ...extra });
const alumniEntries = [
  alumniListing('preview-alum-1', 'Alex Alum', { gradTerm: 'Winter 2025', major: 'Mechanical Engineering', employer: 'Deloitte', jobTitle: 'Consultant', location: 'Chicago, IL', linkedinUrl: 'https://www.linkedin.com/in/alex-alum-example', note: 'Recruiting for strategy consulting, case prep, and moving to Chicago after graduation.' }),
  alumniListing('preview-alum-2', 'Jordan Patel', { gradTerm: 'Winter 2024', employer: 'Ford Motor Company', jobTitle: 'Manufacturing Engineering Supervisor, Electrified Propulsion', contactEmail: 'jordan.patel.longer-address@example.invalid' }),
  alumniListing('preview-alum-3', 'Morgan Member', { gradTerm: 'Winter 2027', major: 'Industrial and Operations Engineering', isMine: true }),
  alumniListing('preview-alum-4', 'Sam Lee', { gradTerm: 'Fall 2023' }),
];
function rpc(name) {
  switch (name) {
    case 'notification_delivery_summary': return {
      checkedAt: sampleTime(0), pending: 1, processing: 1, sent: 1, failed: 2, held: 1, due: 1, oldestDueAt: sampleTime(-30),
      worker: { startedAt: sampleTime(-40), finishedAt: sampleTime(-39), lastSuccessAt: sampleTime(-1480), outcome: 'DEGRADED' },
    };
    case 'workspace_context': return context;
    case 'placements_map': return process.env.PREVIEW_PLACEMENTS_EMPTY ? { canManageAll: false, entries: [], alumni: [] } : { canManageAll: true, entries: placementEntries, alumni: placementAlumni };
    case 'alumni_directory': return process.env.PREVIEW_ALUMNI_UNLISTED ? { canRemoveOthers: true, mine: null, defaults: { gradTerm: 'Winter 2027', major: 'Industrial and Operations Engineering' }, entries: alumniEntries.filter(entry => !entry.isMine) } : { canRemoveOthers: true, mine: alumniEntries[2], defaults: { gradTerm: 'Winter 2027', major: 'Industrial and Operations Engineering' }, entries: alumniEntries };
    case 'budget_request_log': return { requests: budgetRequests };
    case 'my_budget_requests': return { requests: budgetRequests.map(request => ({ ...request, isMine: true, requesterName: 'Morgan Member' })) };
    case 'cycle_records_overview': return cycleRecords;
    case 'retention_report': return retentionReport;
    case 'officer_handoffs': return handoffs;
    case 'board_decision_log': return decisionLog;
    case 'member_standing': return memberStanding;
    case 'member_standing_thresholds': return memberStanding.thresholds;
    case 'engagement_tracker': return engagementTracker;
    case 'engagement_leads_any': return true;
    case 'client_closeout_overview': return closeoutOverview;
    case 'client_feedback_form': return { projectTitle: 'Campus dining demand model', clientLabel: 'Sample university office', expiresAt: '2026-12-07T20:00:00Z' };
    case 'cycle_settings_snapshot': return {
      cycleId: cycle.id, status: cycle.status, opensAt: cycle.opens_at, closesAt: cycle.closes_at,
      questions: [{ key: 'motivation', prompt: 'Why are you interested in MECG?', inputType: 'long_text', options: [], required: true, maxWords: 200 }],
      windowRevision: '1'.repeat(64), questionsRevision: '2'.repeat(64), phaseRevision: '3'.repeat(64),
    };
    case 'is_active_screening_reviewer': return false;
    case 'my_round_calibrations': case 'my_grading_events': case 'my_calibration_states': case 'calibration_states': case 'hash_notes': case 'cycle_member_onboarding': case 'cycle_application_questions': return [];
    case 'is_decision_ready': case 'can_start_application': return false;
    case 'member_applicants': return applications.map(a => ({ id: a.id, name: a.pnms.name }));
    case 'cycle_directory': return members.map(m => ({ id: m.user_id, name: m.profiles.display_name, email: m.profiles.primary_email, major: 'Engineering', gradTerm: 'Winter 2028', position: m.role === 'BOARD' ? 'Recruitment' : 'Member', bio: '', roles: [m.role] }));
    case 'my_speed_dating_roster': return { roundId: 'preview-speed', roundName: 'Speed Dating', roundStatus: 'ACTIVE', criterion: { id: 'impression', name: 'Overall impression', description: 'Rate the conversation using observed evidence.' }, rubricReady: true, progress: { scored: 2, total: names.length }, applicants: names.map((name, i) => ({ applicationId: applications[i].id, name, score: i < 2 ? 4 : null, note: i === 0 ? 'Explained their reasoning clearly.' : '', session: i < 3 ? 1 : 2, savedAt: i < 2 ? '2026-10-16T15:00:00Z' : null })) };
    case 'group_case_roster_v2': case 'group_case_roster': return { roundId: 'preview-group', roundName: 'Group Case', roundStatus: 'ACTIVE', canSeeSpeedDating: false, criteria, progress: { scored: 1, total: 4 }, groups: [{ groupId: 'preview-team', groupName: 'Team A · Sample case', applicants: names.slice(0, 4).map((name, i) => ({ revision: null, applicationId: applications[i].id, name, scores: { collaboration: i === 0 ? 4 : null, communication: i === 0 ? 3 : null }, note: i === 0 ? 'Invited quieter teammates into the discussion.' : '', savedAt: i === 0 ? '2026-10-16T15:00:00Z' : null, quality: null, speedDating: null })) }] };
    case 'my_screening_queue': return packets.slice(0, 3).map((p, i) => ({ assignment_id: `preview-reading-${i}`, candidate_code: p.code, assignment_status: 'ASSIGNED' }));
    case 'screening_reviewer_context': return { total: 5, completed: 2, publishedAt: '2026-10-15T12:00:00Z', deadline: '2026-11-01T00:00:00Z' };
    case 'screening_assignment_detail': return { assignmentId: 'preview-reading-0', candidateCode: 'MECG-101', status: 'ASSIGNED', content: packets[0].content, hasResume: false, criteria, scores: [], draft: null };
    case 'screening_admin_overview': return { batchId: 'preview-screening', status: 'PUBLISHED', releasedAt: null, reviewsPerApplication: 3, assigned: 18, submitted: 7, reviewers: members.slice(0, 2).map(m => ({ id: m.user_id, name: m.profiles.display_name, capacity: 12, assigned: 9, submitted: 3 })), packets, results: [] };
    case 'group_case_results': return { roundId: 'preview-group', roundName: 'Group Case', roundStatus: 'ACTIVE', criteria, summary: { applicants: 6, graded: 0, graders: 0, evaluations: 0, saved: 0, savedEvaluations: 0 }, applicants: applications.map(a => ({ applicationId: a.id, name: a.pnms.name, status: a.status, groupName: 'Team A', count: 0, savedCount: 0, completionStatus: 'PENDING', mean: null, criterionMeans: {}, evaluations: [] })), graders: [] };
    case 'recruitment_dashboard_summary': {
      const nextEvent = Date.parse(event.starts_at) >= Date.now() ? event : null;
      return {
        rounds: rounds.map(({ id, name, kind, status }) => {
          const roundAssignments = assignments.filter(assignment => assignment.round_id === id);
          return {
            id, name, kind, status,
            total: roundAssignments.length,
            submitted: roundAssignments.filter(assignment => ['SUBMITTED', 'LOCKED'].includes(assignment.status)).length,
            open: roundAssignments.filter(assignment => ['ASSIGNED', 'IN_PROGRESS'].includes(assignment.status)).length,
          };
        }),
        next_event_id: nextEvent?.id ?? null,
        next_event_capacity: nextEvent?.event_slots.reduce((sum, slot) => sum + slot.capacity, 0) ?? 0,
        next_event_rsvps: nextEvent?.event_slots.reduce((sum, slot) => sum + slot.slot_rsvps.length, 0) ?? 0,
        referral_count: tableData.referrals.length,
      };
    }
    case 'recruitment_analytics': return scenario === 'cycle-report' ? syntheticCycleReport : { available: false, minimumCohort: 5 };
    case 'applicant_prior_cycles': return [];
    case 'intake_schema': return { open: true, cycleId: cycle.id, cycleName: cycle.name, questions: [{ key: 'motivation', prompt: 'Why MECG?', inputType: 'long_text', required: true, options: [], maxWords: 250 }, { key: 'problem', prompt: 'Tell us about a problem you worked through with a team.', inputType: 'long_text', required: true, options: [], maxWords: 250 }], draft: null };
    case 'is_applicant': return false;
    case 'my_headshot': return false;
    case 'speed_dating_results': return [];
    case 'hash_tally': return applications.filter(a => a.status === 'GROUP_CASE').map((a, i) => ({ application_id: a.id, yes_count: 0, no_count: 0, unsure_count: 0, total_votes: 3, quorum: 2, outcome: i === 0 ? 'BLIND' : 'SEALED' }));
    case 'admin_hash_live': return { stage: cycle.hash_stage, presentingId: cycle.hash_presenting_application_id, tally: rpc('hash_tally') };
    case 'member_hash_live': return { stage: cycle.hash_stage, presenting: null, applicationId: null, notes: [], openApplicationIds: ['preview-app-4'], sealedApplicationIds: ['preview-app-5'] };
    case 'hash_ballot': return applications.filter(a => a.status === 'GROUP_CASE').map(a => ({ id: a.id, application_id: a.id, name: a.pnms.name, major: a.pnms.major, class_year: 'JUNIOR', status: a.status }));
    // PREVIEW_APPLICANT_OUTCOME=OFFER|ACCEPTED|WAITLIST|REJECT previews the decision states.
    case 'applicant_dashboard': {
      const outcome = process.env.PREVIEW_APPLICANT_OUTCOME;
      const released = outcome === 'ACCEPTED' ? 'OFFER' : outcome || null;
      return [{ application_id: 'preview-app-4', applicant_name: 'Taylor Brooks', cycle_name: cycle.name, display_status: released ? 'DECIDED' : 'GROUP_CASE', released_outcome: released, offer_response: outcome === 'ACCEPTED' ? 'ACCEPTED' : null, survey_submitted: false, has_resume: true, responses: [{ key: 'motivation', prompt: 'Why MECG?', answer: response }] }];
    }
    case 'my_offer_deadlines': return process.env.PREVIEW_APPLICANT_OUTCOME === 'OFFER' ? { 'preview-app-4': new Date(Date.now() + 3 * 864e5).toISOString() } : {};
    case 'my_member_onboarding': return process.env.PREVIEW_APPLICANT_OUTCOME === 'ACCEPTED' ? ['CONTACT_CONFIRMATION', 'PROFILE_SETUP', 'ORIENTATION', 'COMMUNICATIONS_CHANNEL', 'BOARD_HANDOFF'].map((key, i) => ({ applicationId: 'preview-app-4', key, completedAt: i === 0 ? '2026-11-20T15:00:00Z' : null, ownerName: i > 1 ? 'Bailey Board' : null, contact: 'board@example.invalid', cycleName: cycle.name })) : [];
    case 'applicant_schedule': return { rsvps: [{ slotId: 'preview-slot', eventId: event.id, eventName: event.name, startsAt: event.starts_at, endsAt: event.ends_at, location: event.location }], openSlots: [], openBuddy: [], buddies: [] };
    // PREVIEW_RUSH_WEEK=1 shows rush-week mode: a fictional event later today and one in three days.
    case 'public_recruitment': return process.env.PREVIEW_RUSH_WEEK === '1'
      ? { cycle: { name: 'Sample rush', status: 'OPEN', opensAt: null, closesAt: new Date(Date.now() + 5 * 86400000 + 4 * 3600000).toISOString() }, events: [
        { id: 'preview-rush-1', name: 'Sample info night', kind: 'INFO_SESSION', startsAt: new Date(Date.now() + 3 * 3600000).toISOString(), endsAt: new Date(Date.now() + 4.5 * 3600000).toISOString(), location: 'GG Brown 1504', visibility: 'PUBLIC' },
        { id: 'preview-rush-2', name: 'Sample coffee chats', kind: 'SOCIAL', startsAt: new Date(Date.now() + 74 * 3600000).toISOString(), endsAt: null, location: 'Duderstadt Center', visibility: 'PUBLIC' },
      ] }
      : { cycle: { id: cycle.id, name: cycle.name, status: cycle.status }, events: [{ id: event.id, name: event.name, startsAt: event.starts_at, location: event.location }] };
    default: console.log(`Preview RPC without sample: ${name}`); return [];
  }
}
export function fixtureResponse(req, res) {
  res.setHeader('Content-Type', 'application/json');
  const url = new URL(req.url, 'http://localhost');
  const rpcName = url.pathname.match(/^\/rest\/v1\/rpc\/([^/]+)$/)?.[1];
  // POST is permitted only for known read-only RPC names in this dispatcher.
  if (rpcName && req.method === 'POST') { res.end(JSON.stringify(rpc(rpcName))); return; }
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); res.end(JSON.stringify({ message: 'Preview is read only' })); return; }
  const table = url.pathname.split('/').at(-1);
  let rows = [...(tableData[table] ?? [])];
  for (const [key, filter] of url.searchParams) {
    if (['select', 'order', 'limit', 'offset'].includes(key) || key.includes('.')) continue;
    if (filter.startsWith('eq.')) rows = rows.filter(row => !(key in row) || String(row[key]) === filter.slice(3));
    if (filter.startsWith('neq.')) rows = rows.filter(row => !(key in row) || String(row[key]) !== filter.slice(4));
    if (filter.startsWith('in.(')) rows = rows.filter(row => !(key in row) || filter.slice(4, -1).split(',').includes(String(row[key])));
    if (filter.startsWith('lte.')) rows = rows.filter(row => !(key in row) || row[key] <= filter.slice(4));
    if (filter === 'not.is.null') rows = rows.filter(row => row[key] != null);
  }
  res.setHeader('Content-Range', `0-${Math.max(0, rows.length - 1)}/${rows.length}`);
  if (req.method === 'HEAD') { res.end(); return; }
  if (url.searchParams.has('offset')) rows = rows.slice(Number(url.searchParams.get('offset')));
  if (url.searchParams.has('limit')) rows = rows.slice(0, Number(url.searchParams.get('limit')));
  const single = String(req.headers.accept).includes('application/vnd.pgrst.object+json');
  res.end(JSON.stringify(single ? rows[0] ?? null : rows));
}
