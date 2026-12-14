import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  AcademicYear,
  CampusCategory,
  CoinTransaction,
  DEFAULT_EVENT_ROLES,
  Department,
  EventGroup,
  EventItem,
  EventRegistration,
  EventReminder,
  EventRole,
  GroupMedia,
  GroupMember,
  GroupMessage,
  GroupPermissionRole,
  ModerationReport,
  NotificationItem,
  Poll,
  PublicUserProfile,
  RegistrationStatusLabel,
  RoleAssignment,
  UserRole,
} from '../src/types.ts';

export interface StoredUser extends PublicUserProfile {
  passwordHash: string;
}

export interface StoredGroupMember {
  id: string;
  groupId: string;
  userId: string;
  groupRole: GroupPermissionRole;
  muted: boolean;
  joinedAt: string;
}

export interface StoredModerationReport {
  id: string;
  groupId: string;
  messageId: string;
  reportedBy: string;
  reason: string;
  status: 'open' | 'resolved' | 'dismissed';
  createdAt: string;
}

export interface EventDropDatabase {
  adminClaimed: boolean;
  departments: Department[];
  users: StoredUser[];
  events: EventItem[];
  registrations: EventRegistration[];
  roles: EventRole[];
  roleAssignments: RoleAssignment[];
  groups: EventGroup[];
  groupMembers: StoredGroupMember[];
  groupMessages: GroupMessage[];
  groupMedia: GroupMedia[];
  polls: Poll[];
  moderationReports: StoredModerationReport[];
  notifications: NotificationItem[];
  reminders: EventReminder[];
  coinTransactions: CoinTransaction[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.resolve(DATA_DIR, 'eventdrop-store.json');

export function getNowIstParts(): {
  dateStr: string;
  dateTimeStr: string;
  readableIst: string;
} {
  const now = new Date();
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = fmt.formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value || '00';
  const y = get('year');
  const m = get('month');
  const d = get('day');
  const hr = get('hour') === '24' ? '00' : get('hour');
  const min = get('minute');
  return {
    dateStr: `${y}-${m}-${d}`,
    dateTimeStr: `${y}-${m}-${d}T${hr}:${min}`,
    readableIst: `${y}-${m}-${d} ${hr}:${min} IST`,
  };
}

export function addDaysToDateStr(baseDateStr: string, days: number): string {
  const [y, m, d] = baseDateStr.split('-').map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d + days));
  return utc.toISOString().slice(0, 10);
}

export function getWeekdayName(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
}

export function getNextSundayDateStr(fromDateStr: string, minDaysAhead = 1): string {
  for (let i = minDaysAhead; i <= 14; i++) {
    const candidate = addDaysToDateStr(fromDateStr, i);
    if (getWeekdayName(candidate) === 'Sunday') {
      return candidate;
    }
  }
  return addDaysToDateStr(fromDateStr, 7);
}

function createSeedDatabase(): EventDropDatabase {
  const { dateStr: todayIst } = getNowIstParts();
  const nextSun = getNextSundayDateStr(todayIst, 1);
  const in2Days = addDaysToDateStr(todayIst, 2);
  const in4Days = addDaysToDateStr(todayIst, 4);
  const in9Days = addDaysToDateStr(todayIst, 9);
  const in12Days = addDaysToDateStr(todayIst, 12);
  const twoDaysAgo = addDaysToDateStr(todayIst, -2);
  const nowIso = new Date().toISOString();

  const departments: Department[] = [
    { id: 'dept-ie-ai', campusCategory: 'Intellect Engineering', name: 'Artificial Intelligence & Data Science', code: 'AI&DS', createdAt: nowIso },
    { id: 'dept-ie-cse', campusCategory: 'Intellect Engineering', name: 'Computer Science (Intellect Honours)', code: 'CSE-I', createdAt: nowIso },
    { id: 'dept-ie-rob', campusCategory: 'Intellect Engineering', name: 'Robotics & Autonomous Systems', code: 'RAS', createdAt: nowIso },
    { id: 'dept-ie-cyb', campusCategory: 'Intellect Engineering', name: 'Cybersecurity & IoT Engineering', code: 'CYB', createdAt: nowIso },
    { id: 'dept-ne-cse', campusCategory: 'Normal Engineering', name: 'Computer Science & Engineering', code: 'CSE', createdAt: nowIso },
    { id: 'dept-ne-ece', campusCategory: 'Normal Engineering', name: 'Electronics & Communication', code: 'ECE', createdAt: nowIso },
    { id: 'dept-ne-mech', campusCategory: 'Normal Engineering', name: 'Mechanical Engineering', code: 'MECH', createdAt: nowIso },
    { id: 'dept-ne-civil', campusCategory: 'Normal Engineering', name: 'Civil Engineering', code: 'CIVIL', createdAt: nowIso },
    { id: 'dept-ne-it', campusCategory: 'Normal Engineering', name: 'Information Technology', code: 'IT', createdAt: nowIso },
  ];

  const events: EventItem[] = [
    {
      id: 'evt-sample-dance',
      title: 'Rhythm Courtyard: Contemporary Dance Showcase',
      description:
        'An open-air twilight choreography festival celebrating contemporary, folk fusion, and freestyle ensembles from across both campuses. Join as a performer, stage crew, or cheering audience.',
      posterUrl: '/src/assets/images/poster_cultural_dance_1796820012558.jpg',
      organizingCommunity: 'Mudra Performing Arts Collective',
      organizerId: 'system-sample',
      organizerName: 'Ananya Krishnan (Cultural Head)',
      organizerContact: 'mudra.arts@college.edu',
      campusCategory: 'All Campuses',
      department: 'Computer Science & Engineering',
      allowCrossDepartment: true,
      allowCrossCampus: true,
      eligibleYears: ['1st', '2nd', '3rd', '4th'],
      eligibilityText: 'Open to all 1st–4th year students from Intellect & Normal Engineering.',
      rulesAndGuidelines:
        '1. Arrive 45 minutes early for stage blocking.\n2. Footwear suitable for stone amphitheater floor.\n3. Submit audio tracks 24 hours prior in the event group.',
      category: 'Dance',
      eventDate: nextSun,
      startTime: '17:00',
      endTime: '20:30',
      timezone: 'Asia/Kolkata',
      venue: 'Stone Amphitheater Courtyard',
      capacity: 120,
      registrationDeadline: `${addDaysToDateStr(nextSun, -1)}T21:00`,
      registrationManuallyClosed: false,
      approvalStatus: 'approved',
      eventStatus: 'upcoming',
      participationCoins: 60000,
      winnerCoins: 100000,
      isSample: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'evt-sample-hackathon',
      title: 'BuildSprint 24H: Campus Innovation Hackathon',
      description:
        'Design and ship practical campus sustainability, student wellness, or smart lab tools in 24 collaborative hours. Mentorship tables, midnight acoustic breaks, and hardware kits provided.',
      posterUrl: '/src/assets/images/poster_tech_hackathon_1796820012892.jpg',
      organizingCommunity: 'Intellect Makers & Code Guild',
      organizerId: 'system-sample',
      organizerName: 'Rohan Deshmukh (Community Head)',
      organizerContact: 'codeguild@college.edu',
      campusCategory: 'Intellect Engineering',
      department: 'Artificial Intelligence & Data Science',
      allowCrossDepartment: true,
      allowCrossCampus: true,
      eligibleYears: ['1st', '2nd', '3rd', '4th'],
      eligibilityText: 'Open across all departments; beginners welcome with team matching.',
      rulesAndGuidelines:
        '1. Teams of 2–4 members (cross-department encouraged).\n2. Bring your college ID and laptop.\n3. All code must be written during the sprint window.',
      category: 'Hackathons',
      eventDate: in4Days,
      startTime: '09:00',
      endTime: '18:00',
      timezone: 'Asia/Kolkata',
      venue: 'STEM Innovation Glass Studio, Block B',
      capacity: 80,
      registrationDeadline: `${addDaysToDateStr(in4Days, -1)}T23:59`,
      registrationManuallyClosed: false,
      approvalStatus: 'approved',
      eventStatus: 'upcoming',
      participationCoins: 60000,
      winnerCoins: 100000,
      isSample: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'evt-sample-music',
      title: 'Unplugged on the Lawn: Acoustic Evening',
      description:
        'Unwind with friends under warm courtyard string lights featuring student acoustic duos, indie bands, poetry recitals, and chill percussion circles.',
      posterUrl: '/src/assets/images/poster_music_night_1796820012990.jpg',
      organizingCommunity: 'Octave Acoustic Society',
      organizerId: 'system-sample',
      organizerName: 'Meera Nair (Music Coordinator)',
      organizerContact: 'octave@college.edu',
      campusCategory: 'Normal Engineering',
      department: 'Electronics & Communication',
      allowCrossDepartment: true,
      allowCrossCampus: true,
      eligibleYears: ['1st', '2nd', '3rd', '4th'],
      eligibilityText: 'All students welcome to listen, jam, or volunteer.',
      rulesAndGuidelines:
        '1. Acoustic instruments only after 7:30 PM.\n2. Bring picnic mats if desired; refreshments provided.\n3. Respect quiet courtyard zones.',
      category: 'Music',
      eventDate: in2Days,
      startTime: '18:00',
      endTime: '21:00',
      timezone: 'Asia/Kolkata',
      venue: 'Central Heritage Lawn',
      capacity: 150,
      registrationDeadline: `${in2Days}T16:00`,
      registrationManuallyClosed: false,
      approvalStatus: 'approved',
      eventStatus: 'upcoming',
      participationCoins: 60000,
      winnerCoins: 100000,
      isSample: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'evt-sample-robotics',
      title: 'Autonomous Drone & LiDAR Hands-On Workshop',
      description:
        'Beginner-friendly weekend hardware lab covering quadcopter airframes, PID tuning, sensor calibration, and safe indoor flight testing.',
      posterUrl: '/src/assets/images/poster_robotics_workshop_1796820012813.jpg',
      organizingCommunity: 'AeroBotics Lab',
      organizerId: 'system-sample',
      organizerName: 'Dr. Kavitha Rao (Faculty Coordinator)',
      organizerContact: 'aerobotics@college.edu',
      campusCategory: 'Intellect Engineering',
      department: 'Robotics & Autonomous Systems',
      allowCrossDepartment: true,
      allowCrossCampus: true,
      eligibleYears: ['1st', '2nd', '3rd'],
      eligibilityText: 'Beginner-friendly workshop open to 1st–3rd year students across all branches.',
      rulesAndGuidelines:
        '1. Safety goggles provided at lab entrance.\n2. Kits shared in pairs.\n3. No prior soldering experience required.',
      category: 'Workshops',
      eventDate: in9Days,
      startTime: '10:00',
      endTime: '15:30',
      timezone: 'Asia/Kolkata',
      venue: 'Mechatronics Makerspace 204',
      capacity: 40,
      registrationDeadline: `${addDaysToDateStr(in9Days, -1)}T20:00`,
      registrationManuallyClosed: false,
      approvalStatus: 'approved',
      eventStatus: 'upcoming',
      participationCoins: 60000,
      winnerCoins: 100000,
      isSample: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'evt-sample-sports',
      title: 'Inter-Department Badminton Championship',
      description:
        'Friendly singles and mixed-doubles campus badminton tournament welcoming both Intellect and Normal Engineering squads, plus court referees and scorekeepers.',
      posterUrl: '/src/assets/images/poster_sports_meet_1796820014219.jpg',
      organizingCommunity: 'Campus Athletics Council',
      organizerId: 'system-sample',
      organizerName: 'Vikram Singh (Sports Lead)',
      organizerContact: 'athletics@college.edu',
      campusCategory: 'All Campuses',
      department: 'Mechanical Engineering',
      allowCrossDepartment: true,
      allowCrossCampus: true,
      eligibleYears: ['1st', '2nd', '3rd', '4th'],
      eligibilityText: 'Open to all students; non-marking court shoes required.',
      rulesAndGuidelines:
        '1. Standard 21-point rally scoring.\n2. Report to Court Desk 15 minutes before fixtures.\n3. Shuttlecocks provided by Athletics Council.',
      category: 'Sports',
      eventDate: in12Days,
      startTime: '08:30',
      endTime: '17:00',
      timezone: 'Asia/Kolkata',
      venue: 'Timber Indoor Sports Arena',
      capacity: 64,
      registrationDeadline: `${addDaysToDateStr(in12Days, -2)}T18:00`,
      registrationManuallyClosed: false,
      approvalStatus: 'approved',
      eventStatus: 'upcoming',
      participationCoins: 60000,
      winnerCoins: 100000,
      isSample: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'evt-sample-volunteer',
      title: 'Green Canopy Campus Sapling Drive',
      description:
        'Join fellow students to pot native shade saplings, refresh campus botanical beds, and share morning refreshments in the courtyard.',
      posterUrl: '/src/assets/images/poster_volunteering_drive_1796820015424.jpg',
      organizingCommunity: 'EcoRoots Student Volunteers',
      organizerId: 'system-sample',
      organizerName: 'Priya Menon (EcoRoots Lead)',
      organizerContact: 'ecoroots@college.edu',
      campusCategory: 'All Campuses',
      department: 'Civil Engineering',
      allowCrossDepartment: true,
      allowCrossCampus: true,
      eligibleYears: ['1st', '2nd', '3rd', '4th'],
      eligibilityText: 'Open to all campus volunteers.',
      rulesAndGuidelines:
        '1. Gardening gloves and tools provided.\n2. Wear comfortable outdoor attire.\n3. Participation verified on-site.',
      category: 'Volunteering',
      eventDate: twoDaysAgo,
      startTime: '07:30',
      endTime: '11:00',
      timezone: 'Asia/Kolkata',
      venue: 'Botanical Courtyard',
      capacity: 50,
      registrationDeadline: `${addDaysToDateStr(twoDaysAgo, -1)}T18:00`,
      registrationManuallyClosed: true,
      approvalStatus: 'approved',
      eventStatus: 'completed',
      participationCoins: 60000,
      winnerCoins: 100000,
      isSample: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];

  // Create default roles + automatic participant & organizing groups + starter poll for each sample event
  const roles: EventRole[] = [];
  const groups: EventGroup[] = [];
  const groupMessages: GroupMessage[] = [];
  const polls: Poll[] = [];

  for (const ev of events) {
    const selectedTemplates =
      ev.category === 'Dance'
        ? DEFAULT_EVENT_ROLES
        : ev.category === 'Sports'
          ? [
              DEFAULT_EVENT_ROLES[0],
              DEFAULT_EVENT_ROLES[2],
              { name: 'Referees', description: 'Officiate badminton matches fairly.', requiredCount: 4 },
              { name: 'Scorekeepers', description: 'Track live set scores and court brackets.', requiredCount: 4 },
              DEFAULT_EVENT_ROLES[5],
            ]
          : ev.category === 'Hackathons' || ev.category === 'Workshops'
            ? [
                DEFAULT_EVENT_ROLES[0],
                { name: 'Judges & Mentors', description: 'Guide teams and review project demos.', requiredCount: 4 },
                DEFAULT_EVENT_ROLES[6],
                DEFAULT_EVENT_ROLES[2],
                DEFAULT_EVENT_ROLES[8],
              ]
            : DEFAULT_EVENT_ROLES.slice(0, 6);

    for (const tpl of selectedTemplates) {
      roles.push({
        id: `role-${ev.id}-${tpl.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
        eventId: ev.id,
        name: tpl.name,
        description: tpl.description,
        requiredCount: tpl.requiredCount,
        isDefault: true,
        createdAt: nowIso,
      });
    }

    const participantsGroupId = `grp-${ev.id}-participants`;
    const orgGroupId = `grp-${ev.id}-organizing`;

    groups.push(
      {
        id: participantsGroupId,
        eventId: ev.id,
        eventTitle: ev.title,
        name: `Participants of ${ev.title}`,
        groupType: 'participants',
        posterUrl: ev.posterUrl,
        createdAt: nowIso,
      },
      {
        id: orgGroupId,
        eventId: ev.id,
        eventTitle: ev.title,
        name: `Organizing Team of ${ev.title}`,
        groupType: 'organizing_team',
        posterUrl: ev.posterUrl,
        createdAt: nowIso,
      }
    );

    groupMessages.push({
      id: `msg-${ev.id}-welcome`,
      groupId: participantsGroupId,
      userId: 'system-sample',
      authorName: ev.organizerName,
      authorAvatar: '',
      authorRole: 'Community Head',
      kind: 'announcement',
      content: `Welcome to ${ev.title}! Everyone, please assemble near ${ev.venue} 20 minutes before ${ev.startTime} IST.`,
      deleted: false,
      createdAt: nowIso,
    });

    if (ev.id === 'evt-sample-dance') {
      polls.push({
        id: `poll-${ev.id}-dress`,
        groupId: participantsGroupId,
        eventId: ev.id,
        createdBy: 'system-sample',
        authorName: ev.organizerName,
        question: 'What colour dress should we wear?',
        options: [
          { id: 'opt-black', label: 'Black', voteUserIds: [] },
          { id: 'opt-white', label: 'White', voteUserIds: [] },
          { id: 'opt-green', label: 'Green', voteUserIds: [] },
          { id: 'opt-blue', label: 'Blue', voteUserIds: [] },
        ],
        createdAt: nowIso,
      });
    } else if (ev.id === 'evt-sample-hackathon') {
      polls.push({
        id: `poll-${ev.id}-snack`,
        groupId: participantsGroupId,
        eventId: ev.id,
        createdBy: 'system-sample',
        authorName: ev.organizerName,
        question: 'Preferred midnight break refreshment?',
        options: [
          { id: 'opt-chai', label: 'Masala Chai & Samosas', voteUserIds: [] },
          { id: 'opt-coffee', label: 'Filter Coffee & Sandwiches', voteUserIds: [] },
          { id: 'opt-fruit', label: 'Fresh Juice & Energy Bars', voteUserIds: [] },
        ],
        createdAt: nowIso,
      });
    }
  }

  return {
    adminClaimed: false,
    departments,
    users: [],
    events,
    registrations: [],
    roles,
    roleAssignments: [],
    groups,
    groupMembers: [],
    groupMessages,
    groupMedia: [],
    polls,
    moderationReports: [],
    notifications: [],
    reminders: [],
    coinTransactions: [],
  };
}

let cachedDb: EventDropDatabase | null = null;

export function loadDb(): EventDropDatabase {
  if (cachedDb) return cachedDb;
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(STORE_PATH)) {
    cachedDb = createSeedDatabase();
    saveDb(cachedDb);
    return cachedDb;
  }
  try {
    const raw = fs.readFileSync(STORE_PATH, 'utf8');
    cachedDb = JSON.parse(raw) as EventDropDatabase;
    return cachedDb;
  } catch {
    cachedDb = createSeedDatabase();
    saveDb(cachedDb);
    return cachedDb;
  }
}

export function saveDb(db: EventDropDatabase): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  cachedDb = db;
  const tmpPath = `${STORE_PATH}.${crypto.randomUUID()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmpPath, STORE_PATH);
}

export function sanitizeUserProfile(
  user: StoredUser,
  includePrivate: boolean
): PublicUserProfile {
  const base: PublicUserProfile = {
    id: user.id,
    name: user.name,
    campusCategory: user.campusCategory,
    department: user.department,
    academicYear: user.academicYear,
    avatarUrl: user.avatarUrl,
    role: user.role,
    interests: user.interests,
    viewedEventIds: user.viewedEventIds,
    totalEventsParticipated: user.totalEventsParticipated,
    coinsBalance: user.coinsBalance,
    coinsEarned: user.coinsEarned,
    reminderNotificationsEnabled: user.reminderNotificationsEnabled,
    organizerRequestPending: user.organizerRequestPending,
    organizerRequestNote: user.organizerRequestNote,
    createdAt: user.createdAt,
  };
  if (includePrivate) {
    base.registerNumber = user.registerNumber;
    base.email = user.email;
  }
  return base;
}

export function computeRegistrationStatus(
  event: EventItem,
  registeredCount: number,
  nowIstDateTime: string
): RegistrationStatusLabel {
  if (
    event.eventStatus === 'cancelled' ||
    event.eventStatus === 'completed' ||
    event.registrationManuallyClosed ||
    nowIstDateTime > event.registrationDeadline
  ) {
    return 'Registration Closed';
  }
  if (registeredCount >= event.capacity) {
    return 'Event Full';
  }
  if (event.capacity > 0 && registeredCount / event.capacity >= 0.75) {
    return 'Filling Fast';
  }
  return 'Registration Open';
}

export function hydrateEvent(
  db: EventDropDatabase,
  event: EventItem,
  viewerUser: StoredUser | null
): EventItem {
  const { dateTimeStr } = getNowIstParts();
  const activeRegs = db.registrations.filter(
    (r) => r.eventId === event.id && r.status === 'registered'
  );
  const registeredCount = activeRegs.length;
  const availableSeats = Math.max(0, event.capacity - registeredCount);
  const registrationStatus = computeRegistrationStatus(event, registeredCount, dateTimeStr);

  const myRegistration = viewerUser
    ? db.registrations.find(
        (r) => r.eventId === event.id && r.userId === viewerUser.id && r.status === 'registered'
      ) || null
    : null;

  const eventRoles = db.roles.filter((r) => r.eventId === event.id);
  const eventAssignments = db.roleAssignments.filter((a) => a.eventId === event.id);

  const hydratedRoles = eventRoles.map((role) => {
    const assignments = eventAssignments
      .filter((a) => a.roleId === role.id)
      .map((a) => {
        const assignee = db.users.find((u) => u.id === a.userId);
        return {
          ...a,
          userName: assignee?.name || 'Assigned Member',
          userDepartment: assignee?.department,
          userYear: assignee?.academicYear,
          userAvatar: assignee?.avatarUrl || '',
        };
      });
    return {
      ...role,
      assignments,
    };
  });

  const myAssignedRoles = viewerUser
    ? hydratedRoles
        .filter((r) => r.assignments.some((a) => a.userId === viewerUser.id))
        .map((r) => ({ roleId: r.id, roleName: r.name, description: r.description }))
    : [];

  return {
    ...event,
    registeredCount,
    availableSeats,
    registrationStatus,
    isRegisteredByMe: Boolean(myRegistration),
    myRegistration,
    myAssignedRoles,
    roles: hydratedRoles,
  };
}

export function mapUserRoleToGroupRole(role: UserRole): GroupPermissionRole {
  switch (role) {
    case 'College Administrator':
      return 'College Administrator';
    case 'Faculty Coordinator':
      return 'Faculty Coordinator';
    case 'Student Community Head':
      return 'Community Head';
    case 'Event Manager':
      return 'Event Manager';
    default:
      return 'Student Participant';
  }
}

export function ensureGroupMember(
  db: EventDropDatabase,
  groupId: string,
  user: StoredUser,
  overrideGroupRole?: GroupPermissionRole
): void {
  const existing = db.groupMembers.find(
    (m) => m.groupId === groupId && m.userId === user.id
  );
  const roleToAssign = overrideGroupRole || mapUserRoleToGroupRole(user.role);
  if (existing) {
    if (overrideGroupRole && existing.groupRole === 'Student Participant') {
      existing.groupRole = overrideGroupRole;
    }
    return;
  }
  db.groupMembers.push({
    id: crypto.randomUUID(),
    groupId,
    userId: user.id,
    groupRole: roleToAssign,
    muted: false,
    joinedAt: new Date().toISOString(),
  });
}

export function syncRemindersForRegistration(
  db: EventDropDatabase,
  user: StoredUser,
  event: EventItem
): void {
  if (event.eventStatus === 'cancelled' || event.eventStatus === 'completed') return;
  const { dateStr: todayIst } = getNowIstParts();
  const eventWeekday = getWeekdayName(event.eventDate);

  const stages: {
    stage: EventReminder['stage'];
    offsetDays: number;
    message: string;
  }[] = [
    {
      stage: '7_days',
      offsetDays: -7,
      message: `Hey ${user.name}! You have an upcoming event next ${eventWeekday}. Get ready!`,
    },
    {
      stage: '4_days',
      offsetDays: -4,
      message: `Hey ${user.name}! Your event is getting closer. Don't forget to prepare!`,
    },
    {
      stage: '1_day',
      offsetDays: -1,
      message: `Hey ${user.name}! The wait is almost over! Are you excited for tomorrow?`,
    },
  ];

  for (const s of stages) {
    const alreadyExists = db.reminders.some(
      (r) => r.userId === user.id && r.eventId === event.id && r.stage === s.stage
    );
    if (alreadyExists) continue;

    const scheduledFor = addDaysToDateStr(event.eventDate, s.offsetDays);
    const shouldDeliverNow =
      user.reminderNotificationsEnabled &&
      todayIst >= scheduledFor &&
      todayIst <= event.eventDate;

    db.reminders.push({
      id: crypto.randomUUID(),
      userId: user.id,
      eventId: event.id,
      eventTitle: event.title,
      eventDate: event.eventDate,
      stage: s.stage,
      scheduledFor,
      message: s.message,
      delivered: shouldDeliverNow,
      deliveredAt: shouldDeliverNow ? new Date().toISOString() : undefined,
      rsvpResponse: null,
    });

    if (shouldDeliverNow) {
      db.notifications.unshift({
        id: crypto.randomUUID(),
        userId: user.id,
        eventId: event.id,
        type: 'reminder',
        title: `Reminder: ${event.title}`,
        message: s.message,
        isCritical: false,
        read: false,
        createdAt: new Date().toISOString(),
      });
    }
  }
}

export function deliverDueRemindersForUser(
  db: EventDropDatabase,
  user: StoredUser
): void {
  if (!user.reminderNotificationsEnabled) return;
  const { dateStr: todayIst } = getNowIstParts();
  let changed = false;

  for (const rem of db.reminders) {
    if (rem.userId !== user.id || rem.delivered) continue;
    const ev = db.events.find((e) => e.id === rem.eventId);
    if (!ev || ev.eventStatus === 'cancelled' || ev.eventStatus === 'completed') continue;
    const activeReg = db.registrations.some(
      (r) => r.eventId === ev.id && r.userId === user.id && r.status === 'registered'
    );
    if (!activeReg) continue;

    if (todayIst >= rem.scheduledFor && todayIst <= rem.eventDate) {
      rem.delivered = true;
      rem.deliveredAt = new Date().toISOString();
      db.notifications.unshift({
        id: crypto.randomUUID(),
        userId: user.id,
        eventId: ev.id,
        type: 'reminder',
        title: `Reminder: ${ev.title}`,
        message: rem.message,
        isCritical: false,
        read: false,
        createdAt: new Date().toISOString(),
      });
      changed = true;
    }
  }
  if (changed) saveDb(db);
}

export function canManageEvent(user: StoredUser, event: EventItem, db: EventDropDatabase): boolean {
  if (user.role === 'College Administrator' || user.role === 'Faculty Coordinator') return true;
  if (event.organizerId === user.id) return true;
  if (user.role === 'Student Community Head' && event.isSample) return true;
  const isEventManagerAssigned = db.roleAssignments.some(
    (a) =>
      a.eventId === event.id &&
      a.userId === user.id &&
      db.roles.some((r) => r.id === a.roleId && r.name.toLowerCase().includes('event manager'))
  );
  return isEventManagerAssigned;
}

export function canModerateGroup(
  user: StoredUser,
  group: EventGroup,
  db: EventDropDatabase
): boolean {
  if (
    user.role === 'College Administrator' ||
    user.role === 'Faculty Coordinator' ||
    user.role === 'Student Community Head'
  ) {
    return true;
  }
  const event = db.events.find((e) => e.id === group.eventId);
  if (event && canManageEvent(user, event, db)) return true;
  const member = db.groupMembers.find(
    (m) => m.groupId === group.id && m.userId === user.id
  );
  return (
    member?.groupRole === 'Event Manager' ||
    member?.groupRole === 'Community Head' ||
    member?.groupRole === 'Faculty Coordinator' ||
    member?.groupRole === 'College Administrator'
  );
}
