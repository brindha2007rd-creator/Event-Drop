import 'dotenv/config';
import crypto from 'node:crypto';
import express, { NextFunction, Request, Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import {
  askEventAssistant,
  extractPosterDetails,
  getAiRecommendations,
} from './server/gemini.ts';
import {
  UPLOADS_DIR,
  createSessionToken,
  hashPassword,
  sanitizeImageUrl,
  saveBase64Media,
  verifyPassword,
  verifySessionToken,
} from './server/security.ts';
import {
  StoredUser,
  canManageEvent,
  canModerateGroup,
  deliverDueRemindersForUser,
  ensureGroupMember,
  getNowIstParts,
  hydrateEvent,
  loadDb,
  mapUserRoleToGroupRole,
  sanitizeUserProfile,
  saveDb,
  syncRemindersForRegistration,
} from './server/store.ts';
import {
  AcademicYear,
  CampusCategory,
  EVENT_CATEGORIES,
  EventCategory,
  EventItem,
  GroupMember,
  ModerationReport,
  UserRole,
} from './src/types.ts';

interface AuthRequest extends Request {
  authUser?: StoredUser;
}

const VALID_CAMPUSES: CampusCategory[] = ['Intellect Engineering', 'Normal Engineering'];
const VALID_YEARS: AcademicYear[] = ['1st', '2nd', '3rd', '4th'];
const VALID_ROLES: UserRole[] = [
  'Student',
  'Student Community Head',
  'Faculty Coordinator',
  'Event Manager',
  'College Administrator',
];

function extractBearerUser(req: Request): StoredUser | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  const uid = verifySessionToken(token);
  if (!uid) return null;
  const db = loadDb();
  return db.users.find((u) => u.id === uid) || null;
}

function optionalAuth(req: AuthRequest, _res: Response, next: NextFunction) {
  req.authUser = extractBearerUser(req) || undefined;
  next();
}

function requireAuth(req: AuthRequest, res: Response, next: NextFunction) {
  const user = extractBearerUser(req);
  if (!user) {
    return res.status(401).json({ error: 'Please sign in to continue.' });
  }
  req.authUser = user;
  next();
}

function requireOrganizer(req: AuthRequest, res: Response, next: NextFunction) {
  const user = req.authUser;
  if (!user) return res.status(401).json({ error: 'Unauthorized' });
  if (
    user.role === 'College Administrator' ||
    user.role === 'Faculty Coordinator' ||
    user.role === 'Student Community Head' ||
    user.role === 'Event Manager'
  ) {
    return next();
  }
  return res.status(403).json({
    error: 'Organizer permissions are required for this action.',
  });
}

function recalculateUserParticipation(userId: string) {
  const db = loadDb();
  const user = db.users.find((u) => u.id === userId);
  if (!user) return;
  const verifiedEventIds = new Set(
    db.registrations
      .filter((r) => {
        if (r.userId !== userId || r.status !== 'registered' || !r.participationVerified) {
          return false;
        }
        const ev = db.events.find((e) => e.id === r.eventId);
        return Boolean(ev && ev.eventStatus !== 'cancelled');
      })
      .map((r) => r.eventId)
  );
  user.totalEventsParticipated = verifiedEventIds.size;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '16mb' }));

  // Serve safely uploaded media
  app.get('/uploads/:filename', (req, res) => {
    const rawName = path.basename(req.params.filename || '');
    if (!rawName || !/^[a-zA-Z0-9._-]+$/.test(rawName)) {
      return res.status(400).send('Invalid filename');
    }
    const resolved = path.resolve(UPLOADS_DIR, rawName);
    if (!resolved.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(resolved)) {
      return res.status(404).send('Not found');
    }
    res.sendFile(resolved);
  });

  // Bootstrap endpoint
  app.get('/api/bootstrap', optionalAuth, (req: AuthRequest, res) => {
    const db = loadDb();
    const { readableIst, dateStr } = getNowIstParts();
    if (req.authUser) {
      deliverDueRemindersForUser(db, req.authUser);
    }
    const adminPasscodeConfigured = Boolean(
      process.env.EVENTDROP_ADMIN_PASSCODE && process.env.EVENTDROP_ADMIN_PASSCODE.trim().length > 0
    );

    res.json({
      adminClaimed: db.adminClaimed,
      adminPasscodeConfigured,
      departments: db.departments,
      istNow: readableIst,
      istDate: dateStr,
      user: req.authUser ? sanitizeUserProfile(req.authUser, true) : null,
      unreadNotifications: req.authUser
        ? db.notifications.filter((n) => n.userId === req.authUser!.id && !n.read).length
        : 0,
    });
  });

  // Student registration & onboarding
  app.post('/api/auth/register', (req, res) => {
    const db = loadDb();
    const {
      name,
      registerNumber,
      campusCategory,
      department,
      academicYear,
      email,
      password,
      avatarDataUrl,
      interests,
      requestOrganizerAccess,
      organizerRequestNote,
    } = req.body || {};

    if (typeof name !== 'string' || name.trim().length < 2) {
      return res.status(400).json({ error: 'Student name is required.' });
    }
    if (typeof registerNumber !== 'string' || registerNumber.trim().length < 3) {
      return res.status(400).json({ error: 'Valid register number is required.' });
    }
    if (!VALID_CAMPUSES.includes(campusCategory)) {
      return res.status(400).json({ error: 'Please select a valid campus category.' });
    }
    if (typeof department !== 'string' || !department.trim()) {
      return res.status(400).json({ error: 'Please select your department.' });
    }
    if (!VALID_YEARS.includes(academicYear)) {
      return res.status(400).json({ error: 'Please select your academic year (1st–4th).' });
    }
    if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      return res.status(400).json({ error: 'Valid college email is required.' });
    }
    if (typeof password !== 'string' || password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters.' });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const normalizedReg = registerNumber.trim().toUpperCase();
    if (
      db.users.some(
        (u) => u.email?.toLowerCase() === normalizedEmail || u.registerNumber === normalizedReg
      )
    ) {
      return res.status(409).json({
        error: 'An account with this college email or register number already exists.',
      });
    }

    let avatarUrl = '';
    if (typeof avatarDataUrl === 'string' && avatarDataUrl.startsWith('data:')) {
      try {
        avatarUrl = saveBase64Media(avatarDataUrl, ['image']).url;
      } catch (err: any) {
        return res.status(400).json({ error: err.message || 'Invalid profile picture.' });
      }
    }

    const cleanInterests = Array.isArray(interests)
      ? interests.filter((c): c is EventCategory => EVENT_CATEGORIES.includes(c))
      : [];

    const newUser: StoredUser = {
      id: crypto.randomUUID(),
      name: name.trim(),
      registerNumber: normalizedReg,
      campusCategory,
      department: department.trim(),
      academicYear,
      email: normalizedEmail,
      avatarUrl,
      role: 'Student',
      interests: cleanInterests,
      viewedEventIds: [],
      totalEventsParticipated: 0,
      coinsBalance: 0,
      coinsEarned: 0,
      reminderNotificationsEnabled: true,
      organizerRequestPending: Boolean(requestOrganizerAccess),
      organizerRequestNote:
        typeof organizerRequestNote === 'string' ? organizerRequestNote.trim().slice(0, 240) : '',
      createdAt: new Date().toISOString(),
      passwordHash: hashPassword(password),
    };

    db.users.push(newUser);
    db.notifications.unshift({
      id: crypto.randomUUID(),
      userId: newUser.id,
      type: 'registration',
      title: 'Welcome to EVENT DROP',
      message: `Hi ${newUser.name}! Your profile for ${newUser.department} (${newUser.campusCategory}) is saved and ready.`,
      isCritical: false,
      read: false,
      createdAt: new Date().toISOString(),
    });
    saveDb(db);

    const token = createSessionToken(newUser.id);
    res.status(201).json({ token, user: sanitizeUserProfile(newUser, true) });
  });

  // First-run College Administrator claim / setup (or env-passcode verified claim)
  app.post('/api/auth/claim-admin', (req, res) => {
    const db = loadDb();
    const {
      name,
      registerNumber,
      campusCategory,
      department,
      email,
      password,
      passcode,
      role,
    } = req.body || {};

    const configuredPasscode = process.env.EVENTDROP_ADMIN_PASSCODE?.trim() || '';
    if (configuredPasscode) {
      if (typeof passcode !== 'string' || passcode !== configuredPasscode) {
        return res.status(403).json({ error: 'Invalid administrator passcode.' });
      }
    } else if (db.adminClaimed) {
      return res.status(403).json({
        error:
          'College Administrator access has already been claimed. Sign in with the admin account or ask the administrator to grant roles.',
      });
    }

    if (typeof name !== 'string' || name.trim().length < 2) {
      return res.status(400).json({ error: 'Administrator name is required.' });
    }
    if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      return res.status(400).json({ error: 'Valid college email is required.' });
    }
    if (typeof password !== 'string' || password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters.' });
    }

    const normalizedEmail = email.trim().toLowerCase();
    if (db.users.some((u) => u.email?.toLowerCase() === normalizedEmail)) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const assignedRole: UserRole =
      role && VALID_ROLES.includes(role) ? role : 'College Administrator';
    const selectedCampus: CampusCategory = VALID_CAMPUSES.includes(campusCategory)
      ? campusCategory
      : 'Intellect Engineering';

    const adminUser: StoredUser = {
      id: crypto.randomUUID(),
      name: name.trim(),
      registerNumber:
        typeof registerNumber === 'string' && registerNumber.trim()
          ? registerNumber.trim().toUpperCase()
          : `ADM-${Math.floor(1000 + Math.random() * 9000)}`,
      campusCategory: selectedCampus,
      department:
        typeof department === 'string' && department.trim()
          ? department.trim()
          : 'Computer Science (Intellect Honours)',
      academicYear: '4th',
      email: normalizedEmail,
      avatarUrl: '',
      role: assignedRole,
      interests: ['Technical', 'Cultural', 'Hackathons'],
      viewedEventIds: [],
      totalEventsParticipated: 0,
      coinsBalance: 0,
      coinsEarned: 0,
      reminderNotificationsEnabled: true,
      createdAt: new Date().toISOString(),
      passwordHash: hashPassword(password),
    };

    db.users.push(adminUser);
    db.adminClaimed = true;
    saveDb(db);

    const token = createSessionToken(adminUser.id);
    res.status(201).json({ token, user: sanitizeUserProfile(adminUser, true) });
  });

  // Login
  app.post('/api/auth/login', (req, res) => {
    const db = loadDb();
    const { identifier, password } = req.body || {};
    if (typeof identifier !== 'string' || typeof password !== 'string') {
      return res.status(400).json({ error: 'Email/Register Number and password are required.' });
    }
    const cleanId = identifier.trim().toLowerCase();
    const user = db.users.find(
      (u) =>
        u.email?.toLowerCase() === cleanId ||
        u.registerNumber?.toLowerCase() === cleanId
    );
    if (!user || !verifyPassword(password, user.passwordHash)) {
      return res.status(401).json({ error: 'Invalid credentials. Please check and try again.' });
    }
    deliverDueRemindersForUser(db, user);
    const token = createSessionToken(user.id);
    res.json({ token, user: sanitizeUserProfile(user, true) });
  });

  // Current user profile & personal data
  app.get('/api/me', requireAuth, (req: AuthRequest, res) => {
    const db = loadDb();
    const user = req.authUser!;
    deliverDueRemindersForUser(db, user);
    recalculateUserParticipation(user.id);
    saveDb(db);

    const myNotifications = db.notifications
      .filter((n) => n.userId === user.id)
      .slice(0, 60);
    const myReminders = db.reminders.filter((r) => r.userId === user.id);
    const myTransactions = db.coinTransactions
      .filter((t) => t.userId === user.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    res.json({
      user: sanitizeUserProfile(user, true),
      notifications: myNotifications,
      reminders: myReminders,
      coinTransactions: myTransactions,
    });
  });

  app.patch('/api/me', requireAuth, (req: AuthRequest, res) => {
    const db = loadDb();
    const user = db.users.find((u) => u.id === req.authUser!.id)!;
    const {
      name,
      campusCategory,
      department,
      academicYear,
      avatarDataUrl,
      interests,
      reminderNotificationsEnabled,
    } = req.body || {};

    if (typeof name === 'string' && name.trim().length >= 2) {
      user.name = name.trim();
    }
    if (VALID_CAMPUSES.includes(campusCategory)) {
      user.campusCategory = campusCategory;
    }
    if (typeof department === 'string' && department.trim()) {
      user.department = department.trim();
    }
    if (VALID_YEARS.includes(academicYear)) {
      user.academicYear = academicYear;
    }
    if (typeof reminderNotificationsEnabled === 'boolean') {
      user.reminderNotificationsEnabled = reminderNotificationsEnabled;
    }
    if (Array.isArray(interests)) {
      user.interests = interests.filter((c): c is EventCategory =>
        EVENT_CATEGORIES.includes(c)
      );
    }
    if (typeof avatarDataUrl === 'string' && avatarDataUrl.startsWith('data:')) {
      try {
        user.avatarUrl = saveBase64Media(avatarDataUrl, ['image']).url;
      } catch (err: any) {
        return res.status(400).json({ error: err.message || 'Invalid image.' });
      }
    }

    // Also update authorAvatar in recent messages if changed
    saveDb(db);
    res.json({ user: sanitizeUserProfile(user, true) });
  });

  app.post('/api/me/request-organizer', requireAuth, (req: AuthRequest, res) => {
    const db = loadDb();
    const user = db.users.find((u) => u.id === req.authUser!.id)!;
    const { note } = req.body || {};
    user.organizerRequestPending = true;
    user.organizerRequestNote =
      typeof note === 'string' ? note.trim().slice(0, 300) : 'Requesting organizer access';
    saveDb(db);
    res.json({ user: sanitizeUserProfile(user, true) });
  });

  // Upload image/video helper
  app.post('/api/uploads', requireAuth, (req: AuthRequest, res) => {
    const { dataUrl, allowedTypes } = req.body || {};
    try {
      const types: ('image' | 'video')[] = Array.isArray(allowedTypes)
        ? allowedTypes.filter((t) => t === 'image' || t === 'video')
        : ['image'];
      const result = saveBase64Media(dataUrl, types.length ? types : ['image']);
      res.status(201).json(result);
    } catch (err: any) {
      res.status(400).json({ error: err.message || 'Upload failed.' });
    }
  });

  // Departments CRUD
  app.get('/api/departments', (_req, res) => {
    const db = loadDb();
    res.json({ departments: db.departments });
  });

  app.post('/api/admin/departments', requireAuth, (req: AuthRequest, res) => {
    if (req.authUser!.role !== 'College Administrator') {
      return res.status(403).json({ error: 'Only College Administrators can manage departments.' });
    }
    const { campusCategory, name, code } = req.body || {};
    if (!VALID_CAMPUSES.includes(campusCategory)) {
      return res.status(400).json({ error: 'Invalid campus category.' });
    }
    if (typeof name !== 'string' || name.trim().length < 2) {
      return res.status(400).json({ error: 'Department name is required.' });
    }
    const db = loadDb();
    const dept = {
      id: crypto.randomUUID(),
      campusCategory,
      name: name.trim(),
      code:
        typeof code === 'string' && code.trim()
          ? code.trim().toUpperCase().slice(0, 10)
          : name.trim().slice(0, 4).toUpperCase(),
      createdAt: new Date().toISOString(),
    };
    db.departments.push(dept);
    saveDb(db);
    res.status(201).json({ department: dept, departments: db.departments });
  });

  app.delete('/api/admin/departments/:id', requireAuth, (req: AuthRequest, res) => {
    if (req.authUser!.role !== 'College Administrator') {
      return res.status(403).json({ error: 'Only College Administrators can remove departments.' });
    }
    const db = loadDb();
    db.departments = db.departments.filter((d) => d.id !== req.params.id);
    saveDb(db);
    res.json({ departments: db.departments });
  });

  // Admin / Organizer directory for role assignment & promotions
  app.get('/api/admin/users', requireAuth, requireOrganizer, (req: AuthRequest, res) => {
    const db = loadDb();
    const isAdminOrFaculty =
      req.authUser!.role === 'College Administrator' ||
      req.authUser!.role === 'Faculty Coordinator';
    const users = db.users.map((u) => sanitizeUserProfile(u, isAdminOrFaculty));
    res.json({ users });
  });

  app.patch('/api/admin/users/:userId/role', requireAuth, (req: AuthRequest, res) => {
    if (req.authUser!.role !== 'College Administrator') {
      return res.status(403).json({ error: 'Only College Administrators can assign user roles.' });
    }
    const { role } = req.body || {};
    if (!VALID_ROLES.includes(role)) {
      return res.status(400).json({ error: 'Invalid user role.' });
    }
    const db = loadDb();
    const target = db.users.find((u) => u.id === req.params.userId);
    if (!target) return res.status(404).json({ error: 'User not found.' });
    target.role = role;
    target.organizerRequestPending = false;

    db.notifications.unshift({
      id: crypto.randomUUID(),
      userId: target.id,
      type: 'role_assigned',
      title: 'Account Role Updated',
      message: `Your EVENT DROP account role is now ${role}.`,
      isCritical: false,
      read: false,
      createdAt: new Date().toISOString(),
    });
    saveDb(db);
    res.json({ user: sanitizeUserProfile(target, true) });
  });

  // Events list
  app.get('/api/events', optionalAuth, (req: AuthRequest, res) => {
    const db = loadDb();
    const viewer = req.authUser || null;
    const isReviewer =
      viewer?.role === 'College Administrator' || viewer?.role === 'Faculty Coordinator';

    const visibleEvents = db.events.filter((ev) => {
      if (ev.approvalStatus === 'approved') return true;
      if (isReviewer) return true;
      if (viewer && ev.organizerId === viewer.id) return true;
      return false;
    });

    const hydrated = visibleEvents
      .map((ev) => hydrateEvent(db, ev, viewer))
      .sort((a, b) => a.eventDate.localeCompare(b.eventDate));

    res.json({ events: hydrated });
  });

  // Single event detail (records view for recommendations)
  app.get('/api/events/:id', optionalAuth, (req: AuthRequest, res) => {
    const db = loadDb();
    const ev = db.events.find((e) => e.id === req.params.id);
    if (!ev) return res.status(404).json({ error: 'Event not found.' });

    const viewer = req.authUser || null;
    const isReviewer =
      viewer?.role === 'College Administrator' || viewer?.role === 'Faculty Coordinator';
    if (
      ev.approvalStatus !== 'approved' &&
      !isReviewer &&
      (!viewer || ev.organizerId !== viewer.id)
    ) {
      return res.status(403).json({ error: 'This event is awaiting administrator approval.' });
    }

    if (viewer) {
      const dbUser = db.users.find((u) => u.id === viewer.id);
      if (dbUser) {
        const nextViewed = [
          ...dbUser.viewedEventIds.filter((id) => id !== ev.id),
          ev.id,
        ].slice(-12);
        dbUser.viewedEventIds = nextViewed;
        saveDb(db);
      }
    }

    res.json({ event: hydrateEvent(db, ev, viewer) });
  });

  // Create event (organizers only)
  app.post('/api/events', requireAuth, requireOrganizer, (req: AuthRequest, res) => {
    const db = loadDb();
    const creator = req.authUser!;
    const body = req.body || {};

    const title = typeof body.title === 'string' ? body.title.trim() : '';
    const description = typeof body.description === 'string' ? body.description.trim() : '';
    const venue = typeof body.venue === 'string' ? body.venue.trim() : '';
    const eventDate = typeof body.eventDate === 'string' ? body.eventDate.trim() : '';
    const startTime = typeof body.startTime === 'string' ? body.startTime.trim() : '10:00';
    const endTime = typeof body.endTime === 'string' ? body.endTime.trim() : '16:00';
    const registrationDeadline =
      typeof body.registrationDeadline === 'string' && body.registrationDeadline.trim()
        ? body.registrationDeadline.trim()
        : `${eventDate}T09:00`;
    const capacity = Number(body.capacity);

    if (title.length < 3) return res.status(400).json({ error: 'Event name is required.' });
    if (!description) return res.status(400).json({ error: 'Event description is required.' });
    if (!venue) return res.status(400).json({ error: 'Venue is required.' });
    if (!/^\d{4}-\d{2}-\d{2}$/.test(eventDate)) {
      return res.status(400).json({ error: 'Valid event date (YYYY-MM-DD) is required.' });
    }
    if (!Number.isFinite(capacity) || capacity < 1 || capacity > 5000) {
      return res.status(400).json({ error: 'Capacity must be between 1 and 5000.' });
    }

    let posterUrl = sanitizeImageUrl(body.posterUrl, '');
    if (typeof body.posterDataUrl === 'string' && body.posterDataUrl.startsWith('data:')) {
      try {
        posterUrl = saveBase64Media(body.posterDataUrl, ['image']).url;
      } catch (err: any) {
        return res.status(400).json({ error: err.message || 'Invalid poster image.' });
      }
    }

    const category: EventCategory = EVENT_CATEGORIES.includes(body.category)
      ? body.category
      : 'Other';
    const campusCategory: CampusCategory | 'All Campuses' =
      body.campusCategory === 'All Campuses' || VALID_CAMPUSES.includes(body.campusCategory)
        ? body.campusCategory
        : creator.campusCategory;

    const eligibleYears: AcademicYear[] = Array.isArray(body.eligibleYears)
      ? body.eligibleYears.filter((y: AcademicYear) => VALID_YEARS.includes(y))
      : ['1st', '2nd', '3rd', '4th'];

    const canDirectPublish =
      creator.role === 'College Administrator' || creator.role === 'Faculty Coordinator';
    const approvalStatus = canDirectPublish ? 'approved' : 'pending_approval';
    const nowIso = new Date().toISOString();
    const eventId = `evt-${crypto.randomUUID().slice(0, 8)}`;

    const newEvent: EventItem = {
      id: eventId,
      title,
      description,
      posterUrl,
      organizingCommunity:
        typeof body.organizingCommunity === 'string' && body.organizingCommunity.trim()
          ? body.organizingCommunity.trim()
          : `${creator.department} Student Chapter`,
      organizerId: creator.id,
      organizerName: creator.name,
      organizerContact: creator.email || '',
      campusCategory,
      department:
        typeof body.department === 'string' && body.department.trim()
          ? body.department.trim()
          : creator.department,
      allowCrossDepartment: body.allowCrossDepartment !== false,
      allowCrossCampus: body.allowCrossCampus !== false,
      eligibleYears: eligibleYears.length ? eligibleYears : ['1st', '2nd', '3rd', '4th'],
      eligibilityText:
        typeof body.eligibilityText === 'string' && body.eligibilityText.trim()
          ? body.eligibilityText.trim()
          : 'Open to eligible students across departments.',
      rulesAndGuidelines:
        typeof body.rulesAndGuidelines === 'string' && body.rulesAndGuidelines.trim()
          ? body.rulesAndGuidelines.trim()
          : 'Carry your college ID card and arrive 15 minutes before the scheduled start time.',
      category,
      eventDate,
      startTime,
      endTime,
      timezone: 'Asia/Kolkata',
      venue,
      capacity: Math.floor(capacity),
      registrationDeadline,
      registrationManuallyClosed: false,
      approvalStatus,
      eventStatus: 'upcoming',
      participationCoins: Math.max(0, Number(body.participationCoins) || 60000),
      winnerCoins: Math.max(0, Number(body.winnerCoins) || 100000),
      isSample: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    db.events.unshift(newEvent);

    // Roles: custom list sent by organizer or default roles
    const incomingRoles = Array.isArray(body.roles) ? body.roles : [];
    for (const r of incomingRoles) {
      if (typeof r?.name === 'string' && r.name.trim()) {
        db.roles.push({
          id: crypto.randomUUID(),
          eventId,
          name: r.name.trim(),
          description: typeof r.description === 'string' ? r.description.trim() : '',
          requiredCount: Math.max(1, Number(r.requiredCount) || 1),
          isDefault: Boolean(r.isDefault),
          createdAt: nowIso,
        });
      }
    }

    // Automatic Event Groups
    const participantsGroupId = crypto.randomUUID();
    const organizingGroupId = crypto.randomUUID();
    db.groups.push(
      {
        id: participantsGroupId,
        eventId,
        eventTitle: newEvent.title,
        name: `Participants of ${newEvent.title}`,
        groupType: 'participants',
        posterUrl: newEvent.posterUrl,
        createdAt: nowIso,
      },
      {
        id: organizingGroupId,
        eventId,
        eventTitle: newEvent.title,
        name: `Organizing Team of ${newEvent.title}`,
        groupType: 'organizing_team',
        posterUrl: newEvent.posterUrl,
        createdAt: nowIso,
      }
    );

    ensureGroupMember(db, organizingGroupId, creator, mapUserRoleToGroupRole(creator.role));
    ensureGroupMember(db, participantsGroupId, creator, mapUserRoleToGroupRole(creator.role));

    db.groupMessages.push({
      id: crypto.randomUUID(),
      groupId: participantsGroupId,
      userId: creator.id,
      authorName: creator.name,
      authorAvatar: creator.avatarUrl,
      authorRole: mapUserRoleToGroupRole(creator.role),
      kind: 'announcement',
      content: `Group created for ${newEvent.title}! Stay tuned here for preparation updates, polls, and venue details.`,
      deleted: false,
      createdAt: nowIso,
    });

    if (approvalStatus === 'pending_approval') {
      for (const admin of db.users.filter(
        (u) => u.role === 'College Administrator' || u.role === 'Faculty Coordinator'
      )) {
        db.notifications.unshift({
          id: crypto.randomUUID(),
          userId: admin.id,
          eventId,
          type: 'approval',
          title: 'Event Awaiting Approval',
          message: `${creator.name} submitted "${newEvent.title}" for publication review.`,
          isCritical: false,
          read: false,
          createdAt: nowIso,
        });
      }
    }

    saveDb(db);
    res.status(201).json({ event: hydrateEvent(db, newEvent, creator) });
  });

  // Update event (including venue change, cancellation, close registration, status)
  app.patch('/api/events/:id', requireAuth, (req: AuthRequest, res) => {
    const db = loadDb();
    const user = req.authUser!;
    const ev = db.events.find((e) => e.id === req.params.id);
    if (!ev) return res.status(404).json({ error: 'Event not found.' });
    if (!canManageEvent(user, ev, db)) {
      return res.status(403).json({ error: 'You do not have permission to edit this event.' });
    }

    const body = req.body || {};
    const previousVenue = ev.venue;
    const previousStatus = ev.eventStatus;

    if (typeof body.title === 'string' && body.title.trim()) ev.title = body.title.trim();
    if (typeof body.description === 'string' && body.description.trim()) {
      ev.description = body.description.trim();
    }
    if (typeof body.venue === 'string' && body.venue.trim()) ev.venue = body.venue.trim();
    if (typeof body.eventDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.eventDate)) {
      ev.eventDate = body.eventDate;
    }
    if (typeof body.startTime === 'string' && body.startTime.trim()) {
      ev.startTime = body.startTime.trim();
    }
    if (typeof body.endTime === 'string' && body.endTime.trim()) {
      ev.endTime = body.endTime.trim();
    }
    if (typeof body.registrationDeadline === 'string' && body.registrationDeadline.trim()) {
      ev.registrationDeadline = body.registrationDeadline.trim();
    }
    if (typeof body.capacity === 'number' && body.capacity >= 1) {
      ev.capacity = Math.floor(body.capacity);
    }
    if (typeof body.registrationManuallyClosed === 'boolean') {
      ev.registrationManuallyClosed = body.registrationManuallyClosed;
    }
    if (
      body.eventStatus === 'upcoming' ||
      body.eventStatus === 'ongoing' ||
      body.eventStatus === 'completed' ||
      body.eventStatus === 'cancelled'
    ) {
      ev.eventStatus = body.eventStatus;
    }
    if (typeof body.participationCoins === 'number') {
      ev.participationCoins = Math.max(0, body.participationCoins);
    }
    if (typeof body.winnerCoins === 'number') {
      ev.winnerCoins = Math.max(0, body.winnerCoins);
    }
    if (typeof body.allowCrossDepartment === 'boolean') {
      ev.allowCrossDepartment = body.allowCrossDepartment;
    }
    if (typeof body.allowCrossCampus === 'boolean') {
      ev.allowCrossCampus = body.allowCrossCampus;
    }
    if (typeof body.eligibilityText === 'string') ev.eligibilityText = body.eligibilityText.trim();
    if (typeof body.rulesAndGuidelines === 'string') {
      ev.rulesAndGuidelines = body.rulesAndGuidelines.trim();
    }
    if (typeof body.posterDataUrl === 'string' && body.posterDataUrl.startsWith('data:')) {
      try {
        ev.posterUrl = saveBase64Media(body.posterDataUrl, ['image']).url;
      } catch (err: any) {
        return res.status(400).json({ error: err.message });
      }
    }

    ev.updatedAt = new Date().toISOString();

    // Sync group names/posters if title/poster changed
    for (const grp of db.groups.filter((g) => g.eventId === ev.id)) {
      grp.eventTitle = ev.title;
      grp.posterUrl = ev.posterUrl;
    }

    // Critical notifications ALWAYS delivered even if reminder notifications are turned off
    const activeRegs = db.registrations.filter(
      (r) => r.eventId === ev.id && r.status === 'registered'
    );

    if (previousVenue !== ev.venue) {
      for (const reg of activeRegs) {
        db.notifications.unshift({
          id: crypto.randomUUID(),
          userId: reg.userId,
          eventId: ev.id,
          type: 'venue_change',
          title: `Venue Update: ${ev.title}`,
          message: `Important venue update: ${ev.title} has moved from "${previousVenue}" to "${ev.venue}".`,
          isCritical: true,
          read: false,
          createdAt: new Date().toISOString(),
        });
      }
      const pGroup = db.groups.find(
        (g) => g.eventId === ev.id && g.groupType === 'participants'
      );
      if (pGroup) {
        db.groupMessages.push({
          id: crypto.randomUUID(),
          groupId: pGroup.id,
          userId: user.id,
          authorName: user.name,
          authorAvatar: user.avatarUrl,
          authorRole: mapUserRoleToGroupRole(user.role),
          kind: 'venue_update',
          content: `Venue Update: Please assemble at "${ev.venue}" instead of "${previousVenue}".`,
          deleted: false,
          createdAt: new Date().toISOString(),
        });
      }
    }

    if (previousStatus !== 'cancelled' && ev.eventStatus === 'cancelled') {
      for (const reg of activeRegs) {
        db.notifications.unshift({
          id: crypto.randomUUID(),
          userId: reg.userId,
          eventId: ev.id,
          type: 'cancellation',
          title: `Event Cancelled: ${ev.title}`,
          message: `Important notice: "${ev.title}" scheduled for ${ev.eventDate} has been cancelled by the organizer.`,
          isCritical: true,
          read: false,
          createdAt: new Date().toISOString(),
        });
      }
    }

    saveDb(db);
    res.json({ event: hydrateEvent(db, ev, user) });
  });

  // Admin / Faculty approval workflow
  app.post('/api/events/:id/approval', requireAuth, (req: AuthRequest, res) => {
    const user = req.authUser!;
    if (user.role !== 'College Administrator' && user.role !== 'Faculty Coordinator') {
      return res.status(403).json({
        error: 'Only College Administrators or Faculty Coordinators can approve events.',
      });
    }
    const db = loadDb();
    const ev = db.events.find((e) => e.id === req.params.id);
    if (!ev) return res.status(404).json({ error: 'Event not found.' });

    const { decision, note } = req.body || {};
    if (decision !== 'approved' && decision !== 'rejected') {
      return res.status(400).json({ error: 'Decision must be approved or rejected.' });
    }
    ev.approvalStatus = decision;
    ev.approvalNote = typeof note === 'string' ? note.trim() : '';
    ev.updatedAt = new Date().toISOString();

    db.notifications.unshift({
      id: crypto.randomUUID(),
      userId: ev.organizerId,
      eventId: ev.id,
      type: 'approval',
      title: `Event ${decision === 'approved' ? 'Approved & Published' : 'Needs Changes'}`,
      message:
        decision === 'approved'
          ? `Your event "${ev.title}" was approved by ${user.name} and is now live on EVENT DROP.`
          : `Your event "${ev.title}" was not approved${ev.approvalNote ? `: ${ev.approvalNote}` : '.'}`,
      isCritical: true,
      read: false,
      createdAt: new Date().toISOString(),
    });

    saveDb(db);
    res.json({ event: hydrateEvent(db, ev, user) });
  });

  // Register for event (uses saved profile automatically)
  app.post('/api/events/:id/register', requireAuth, (req: AuthRequest, res) => {
    const db = loadDb();
    const user = db.users.find((u) => u.id === req.authUser!.id)!;
    const ev = db.events.find((e) => e.id === req.params.id);
    if (!ev) return res.status(404).json({ error: 'Event not found.' });
    if (ev.approvalStatus !== 'approved') {
      return res.status(400).json({ error: 'Event is not open for registration yet.' });
    }

    const hydrated = hydrateEvent(db, ev, user);
    if (
      hydrated.registrationStatus === 'Registration Closed' ||
      hydrated.registrationStatus === 'Event Full'
    ) {
      return res.status(400).json({
        error: 'Sorry! Registration for this event has been closed.',
      });
    }

    const existing = db.registrations.find(
      (r) => r.eventId === ev.id && r.userId === user.id && r.status === 'registered'
    );
    if (existing) {
      return res.status(409).json({ error: 'You are already registered for this event.' });
    }

    // Check academic year eligibility
    if (!ev.eligibleYears.includes(user.academicYear)) {
      return res.status(403).json({
        error: `This event is open to ${ev.eligibleYears.join(', ')} year students.`,
      });
    }

    // Check cross-campus / cross-department restriction if organizer disabled them
    if (
      !ev.allowCrossCampus &&
      ev.campusCategory !== 'All Campuses' &&
      ev.campusCategory !== user.campusCategory
    ) {
      return res.status(403).json({
        error: `This event is restricted to ${ev.campusCategory} students.`,
      });
    }
    if (!ev.allowCrossDepartment && ev.department !== user.department) {
      return res.status(403).json({
        error: `This event is restricted to the ${ev.department} department.`,
      });
    }

    // Re-check cancelled record to avoid duplicate rows
    const prevCancelled = db.registrations.find(
      (r) => r.eventId === ev.id && r.userId === user.id && r.status === 'cancelled'
    );
    const nowIso = new Date().toISOString();
    if (prevCancelled) {
      prevCancelled.status = 'registered';
      prevCancelled.registeredAt = nowIso;
      prevCancelled.participationVerified = false;
      prevCancelled.winnerAwarded = false;
    } else {
      db.registrations.push({
        id: crypto.randomUUID(),
        eventId: ev.id,
        userId: user.id,
        status: 'registered',
        participationVerified: false,
        winnerAwarded: false,
        registeredAt: nowIso,
      });
    }

    // Automatic Event Group enrollment: Participants of [Event Name]
    let pGroup = db.groups.find(
      (g) => g.eventId === ev.id && g.groupType === 'participants'
    );
    if (!pGroup) {
      pGroup = {
        id: crypto.randomUUID(),
        eventId: ev.id,
        eventTitle: ev.title,
        name: `Participants of ${ev.title}`,
        groupType: 'participants',
        posterUrl: ev.posterUrl,
        createdAt: nowIso,
      };
      db.groups.push(pGroup);
    }
    ensureGroupMember(db, pGroup.id, user);

    // Automatic 3-stage reminders
    syncRemindersForRegistration(db, user, ev);

    // Registration confirmation notification
    db.notifications.unshift({
      id: crypto.randomUUID(),
      userId: user.id,
      eventId: ev.id,
      type: 'registration',
      title: `Registered: ${ev.title}`,
      message: `You are confirmed for ${ev.title} on ${ev.eventDate} at ${ev.venue}. You have been added to Participants of ${ev.title}.`,
      isCritical: false,
      read: false,
      createdAt: nowIso,
    });

    saveDb(db);
    res.status(201).json({
      event: hydrateEvent(db, ev, user),
      groupId: pGroup.id,
      message: `Successfully registered for ${ev.title}!`,
    });
  });

  app.post('/api/events/:id/cancel-registration', requireAuth, (req: AuthRequest, res) => {
    const db = loadDb();
    const user = db.users.find((u) => u.id === req.authUser!.id)!;
    const ev = db.events.find((e) => e.id === req.params.id);
    if (!ev) return res.status(404).json({ error: 'Event not found.' });

    const reg = db.registrations.find(
      (r) => r.eventId === ev.id && r.userId === user.id && r.status === 'registered'
    );
    if (!reg) return res.status(404).json({ error: 'No active registration found.' });
    if (reg.participationVerified) {
      return res.status(400).json({ error: 'Verified participation cannot be cancelled.' });
    }

    reg.status = 'cancelled';
    recalculateUserParticipation(user.id);
    saveDb(db);
    res.json({ event: hydrateEvent(db, ev, user) });
  });

  // Organizer participant list
  app.get('/api/events/:id/participants', requireAuth, (req: AuthRequest, res) => {
    const db = loadDb();
    const user = req.authUser!;
    const ev = db.events.find((e) => e.id === req.params.id);
    if (!ev) return res.status(404).json({ error: 'Event not found.' });
    if (!canManageEvent(user, ev, db)) {
      return res.status(403).json({ error: 'Organizer access required.' });
    }

    const regs = db.registrations
      .filter((r) => r.eventId === ev.id && r.status === 'registered')
      .map((r) => {
        const u = db.users.find((usr) => usr.id === r.userId);
        return {
          ...r,
          userName: u?.name || 'Unknown',
          userRegisterNumber: u?.registerNumber,
          userDepartment: u?.department,
          userCampusCategory: u?.campusCategory,
          userYear: u?.academicYear,
          userAvatar: u?.avatarUrl || '',
        };
      });

    res.json({ participants: regs });
  });

  // Verify participation & award participation coins automatically
  app.post('/api/events/:id/verify-participation', requireAuth, (req: AuthRequest, res) => {
    const db = loadDb();
    const verifier = req.authUser!;
    const ev = db.events.find((e) => e.id === req.params.id);
    if (!ev) return res.status(404).json({ error: 'Event not found.' });
    if (!canManageEvent(verifier, ev, db)) {
      return res.status(403).json({ error: 'Only authorized organizers can verify participation.' });
    }

    const { userIds } = req.body || {};
    const targetIds: string[] = Array.isArray(userIds)
      ? userIds.filter((id): id is string => typeof id === 'string')
      : [];
    if (targetIds.length === 0) {
      return res.status(400).json({ error: 'Select at least one registered participant.' });
    }

    const nowIso = new Date().toISOString();
    let verifiedCount = 0;

    for (const uid of targetIds) {
      const reg = db.registrations.find(
        (r) => r.eventId === ev.id && r.userId === uid && r.status === 'registered'
      );
      const student = db.users.find((u) => u.id === uid);
      if (!reg || !student) continue;

      if (!reg.participationVerified) {
        reg.participationVerified = true;
        reg.verifiedAt = nowIso;
        reg.verifiedBy = verifier.id;
        verifiedCount++;
      }

      recalculateUserParticipation(student.id);

      // Award participation coins once per event per student
      const alreadyRewarded = db.coinTransactions.some(
        (t) => t.eventId === ev.id && t.userId === student.id && t.type === 'participation'
      );
      if (!alreadyRewarded && ev.participationCoins > 0) {
        student.coinsBalance += ev.participationCoins;
        student.coinsEarned += ev.participationCoins;
        db.coinTransactions.unshift({
          id: crypto.randomUUID(),
          userId: student.id,
          eventId: ev.id,
          eventTitle: ev.title,
          amount: ev.participationCoins,
          type: 'participation',
          reason: `Verified participation in ${ev.title}`,
          awardedBy: verifier.name,
          createdAt: nowIso,
        });
        db.notifications.unshift({
          id: crypto.randomUUID(),
          userId: student.id,
          eventId: ev.id,
          type: 'coins',
          title: `+${ev.participationCoins.toLocaleString('en-IN')} Event Drop Coins`,
          message: `Your participation in "${ev.title}" was verified! You earned ${ev.participationCoins.toLocaleString('en-IN')} Event Drop Coins.`,
          isCritical: false,
          read: false,
          createdAt: nowIso,
        });
      }
    }

    saveDb(db);
    res.json({ verifiedCount, event: hydrateEvent(db, ev, verifier) });
  });

  // Award Winner / Recognition Coins
  app.post('/api/events/:id/award-coins', requireAuth, (req: AuthRequest, res) => {
    const db = loadDb();
    const verifier = req.authUser!;
    const ev = db.events.find((e) => e.id === req.params.id);
    if (!ev) return res.status(404).json({ error: 'Event not found.' });
    if (!canManageEvent(verifier, ev, db)) {
      return res.status(403).json({ error: 'Organizer permission required.' });
    }

    const { userId, type, customAmount, reason } = req.body || {};
    const student = db.users.find((u) => u.id === userId);
    if (!student) return res.status(404).json({ error: 'Student not found.' });

    const reg = db.registrations.find(
      (r) => r.eventId === ev.id && r.userId === student.id && r.status === 'registered'
    );
    if (!reg) {
      return res.status(400).json({ error: 'Student is not registered in this event.' });
    }

    const txType: 'winner' | 'organizer_bonus' =
      type === 'winner' ? 'winner' : 'organizer_bonus';
    const amount =
      txType === 'winner'
        ? ev.winnerCoins
        : Math.max(100, Math.min(500000, Number(customAmount) || 10000));

    if (txType === 'winner') {
      const alreadyWinner = db.coinTransactions.some(
        (t) => t.eventId === ev.id && t.userId === student.id && t.type === 'winner'
      );
      if (alreadyWinner) {
        return res.status(409).json({ error: 'Winner coins already awarded to this student.' });
      }
      reg.winnerAwarded = true;
      if (!reg.participationVerified) {
        reg.participationVerified = true;
        reg.verifiedAt = new Date().toISOString();
        reg.verifiedBy = verifier.id;
        recalculateUserParticipation(student.id);
      }
    }

    const nowIso = new Date().toISOString();
    student.coinsBalance += amount;
    student.coinsEarned += amount;
    db.coinTransactions.unshift({
      id: crypto.randomUUID(),
      userId: student.id,
      eventId: ev.id,
      eventTitle: ev.title,
      amount,
      type: txType,
      reason:
        typeof reason === 'string' && reason.trim()
          ? reason.trim()
          : txType === 'winner'
            ? `Winner recognition for ${ev.title}`
            : `Special contribution in ${ev.title}`,
      awardedBy: verifier.name,
      createdAt: nowIso,
    });
    db.notifications.unshift({
      id: crypto.randomUUID(),
      userId: student.id,
      eventId: ev.id,
      type: 'coins',
      title: `+${amount.toLocaleString('en-IN')} Event Drop Coins`,
      message: `Congratulations ${student.name}! You received ${amount.toLocaleString('en-IN')} coins for ${ev.title}.`,
      isCritical: false,
      read: false,
      createdAt: nowIso,
    });

    saveDb(db);
    res.json({ success: true });
  });

  // Event Roles & Team Management
  app.post('/api/events/:id/roles', requireAuth, (req: AuthRequest, res) => {
    const db = loadDb();
    const user = req.authUser!;
    const ev = db.events.find((e) => e.id === req.params.id);
    if (!ev) return res.status(404).json({ error: 'Event not found.' });
    if (!canManageEvent(user, ev, db)) {
      return res.status(403).json({ error: 'Organizer permission required.' });
    }
    const { name, description, requiredCount } = req.body || {};
    if (typeof name !== 'string' || !name.trim()) {
      return res.status(400).json({ error: 'Role name is required.' });
    }
    db.roles.push({
      id: crypto.randomUUID(),
      eventId: ev.id,
      name: name.trim(),
      description: typeof description === 'string' ? description.trim() : '',
      requiredCount: Math.max(1, Number(requiredCount) || 1),
      isDefault: false,
      createdAt: new Date().toISOString(),
    });
    saveDb(db);
    res.status(201).json({ event: hydrateEvent(db, ev, user) });
  });

  app.patch('/api/events/:id/roles/:roleId', requireAuth, (req: AuthRequest, res) => {
    const db = loadDb();
    const user = req.authUser!;
    const ev = db.events.find((e) => e.id === req.params.id);
    if (!ev) return res.status(404).json({ error: 'Event not found.' });
    if (!canManageEvent(user, ev, db)) {
      return res.status(403).json({ error: 'Organizer permission required.' });
    }
    const role = db.roles.find((r) => r.id === req.params.roleId && r.eventId === ev.id);
    if (!role) return res.status(404).json({ error: 'Role not found.' });

    const { name, description, requiredCount } = req.body || {};
    if (typeof name === 'string' && name.trim()) role.name = name.trim();
    if (typeof description === 'string') role.description = description.trim();
    if (typeof requiredCount === 'number' && requiredCount >= 1) {
      role.requiredCount = Math.floor(requiredCount);
    }
    saveDb(db);
    res.json({ event: hydrateEvent(db, ev, user) });
  });

  app.delete('/api/events/:id/roles/:roleId', requireAuth, (req: AuthRequest, res) => {
    const db = loadDb();
    const user = req.authUser!;
    const ev = db.events.find((e) => e.id === req.params.id);
    if (!ev) return res.status(404).json({ error: 'Event not found.' });
    if (!canManageEvent(user, ev, db)) {
      return res.status(403).json({ error: 'Organizer permission required.' });
    }
    db.roles = db.roles.filter((r) => !(r.id === req.params.roleId && r.eventId === ev.id));
    db.roleAssignments = db.roleAssignments.filter(
      (a) => !(a.roleId === req.params.roleId && a.eventId === ev.id)
    );
    saveDb(db);
    res.json({ event: hydrateEvent(db, ev, user) });
  });

  app.post('/api/events/:id/roles/:roleId/assign', requireAuth, (req: AuthRequest, res) => {
    const db = loadDb();
    const actor = req.authUser!;
    const ev = db.events.find((e) => e.id === req.params.id);
    if (!ev) return res.status(404).json({ error: 'Event not found.' });
    if (!canManageEvent(actor, ev, db)) {
      return res.status(403).json({ error: 'Organizer permission required.' });
    }
    const role = db.roles.find((r) => r.id === req.params.roleId && r.eventId === ev.id);
    if (!role) return res.status(404).json({ error: 'Role not found.' });

    const { userId } = req.body || {};
    const targetUser = db.users.find((u) => u.id === userId);
    if (!targetUser) return res.status(404).json({ error: 'Student not found.' });

    const alreadyAssigned = db.roleAssignments.some(
      (a) => a.roleId === role.id && a.userId === targetUser.id
    );
    if (alreadyAssigned) {
      return res.status(409).json({ error: 'Student is already assigned to this role.' });
    }

    const nowIso = new Date().toISOString();
    db.roleAssignments.push({
      id: crypto.randomUUID(),
      eventId: ev.id,
      roleId: role.id,
      userId: targetUser.id,
      assignedBy: actor.id,
      assignedAt: nowIso,
    });

    // Automatically add assigned team member to Organizing Team group and role-specific group
    let orgGroup = db.groups.find(
      (g) => g.eventId === ev.id && g.groupType === 'organizing_team'
    );
    if (!orgGroup) {
      orgGroup = {
        id: crypto.randomUUID(),
        eventId: ev.id,
        eventTitle: ev.title,
        name: `Organizing Team of ${ev.title}`,
        groupType: 'organizing_team',
        posterUrl: ev.posterUrl,
        createdAt: nowIso,
      };
      db.groups.push(orgGroup);
    }
    const assignedGroupRole = role.name.toLowerCase().includes('event manager')
      ? 'Event Manager'
      : mapUserRoleToGroupRole(targetUser.role);
    ensureGroupMember(db, orgGroup.id, targetUser, assignedGroupRole);

    // Role-specific group (e.g., Volunteers of [Event], Dancers of [Event])
    const roleGroupName = `${role.name} of ${ev.title}`;
    let roleGroup = db.groups.find(
      (g) => g.eventId === ev.id && g.groupType === 'role_team' && g.roleName === role.name
    );
    if (!roleGroup) {
      roleGroup = {
        id: crypto.randomUUID(),
        eventId: ev.id,
        eventTitle: ev.title,
        name: roleGroupName,
        groupType: 'role_team',
        roleName: role.name,
        posterUrl: ev.posterUrl,
        createdAt: nowIso,
      };
      db.groups.push(roleGroup);
    }
    ensureGroupMember(db, roleGroup.id, targetUser, assignedGroupRole);

    // Also add to participants group so they see general event announcements
    const pGroup = db.groups.find(
      (g) => g.eventId === ev.id && g.groupType === 'participants'
    );
    if (pGroup) {
      ensureGroupMember(db, pGroup.id, targetUser, assignedGroupRole);
    }

    db.notifications.unshift({
      id: crypto.randomUUID(),
      userId: targetUser.id,
      eventId: ev.id,
      type: 'role_assigned',
      title: `Role Assigned: ${role.name}`,
      message: `You have been assigned as ${role.name} for "${ev.title}". Responsibilities: ${role.description}`,
      isCritical: false,
      read: false,
      createdAt: nowIso,
    });

    saveDb(db);
    res.status(201).json({ event: hydrateEvent(db, ev, actor) });
  });

  app.delete('/api/events/:id/roles/:roleId/assign/:userId', requireAuth, (req: AuthRequest, res) => {
    const db = loadDb();
    const actor = req.authUser!;
    const ev = db.events.find((e) => e.id === req.params.id);
    if (!ev) return res.status(404).json({ error: 'Event not found.' });
    if (!canManageEvent(actor, ev, db)) {
      return res.status(403).json({ error: 'Organizer permission required.' });
    }
    db.roleAssignments = db.roleAssignments.filter(
      (a) =>
        !(
          a.eventId === ev.id &&
          a.roleId === req.params.roleId &&
          a.userId === req.params.userId
        )
    );
    saveDb(db);
    res.json({ event: hydrateEvent(db, ev, actor) });
  });

  // Event Groups & Community Spaces
  app.get('/api/groups', requireAuth, (req: AuthRequest, res) => {
    const db = loadDb();
    const user = req.authUser!;
    const isAdminOrFaculty =
      user.role === 'College Administrator' || user.role === 'Faculty Coordinator';

    const myMembershipGroupIds = new Set(
      db.groupMembers.filter((m) => m.userId === user.id).map((m) => m.groupId)
    );

    const accessibleGroups = db.groups
      .filter((g) => {
        if (isAdminOrFaculty) return true;
        if (myMembershipGroupIds.has(g.id)) return true;
        const ev = db.events.find((e) => e.id === g.eventId);
        return Boolean(ev && ev.organizerId === user.id);
      })
      .map((g) => {
        const memberCount = db.groupMembers.filter((m) => m.groupId === g.id).length;
        const myMembership = db.groupMembers.find(
          (m) => m.groupId === g.id && m.userId === user.id
        );
        return {
          ...g,
          memberCount,
          myGroupRole: myMembership?.groupRole || mapUserRoleToGroupRole(user.role),
        };
      });

    res.json({ groups: accessibleGroups });
  });

  app.get('/api/groups/:groupId', requireAuth, (req: AuthRequest, res) => {
    const db = loadDb();
    const user = req.authUser!;
    const group = db.groups.find((g) => g.id === req.params.groupId);
    if (!group) return res.status(404).json({ error: 'Group not found.' });

    const isMember = db.groupMembers.some(
      (m) => m.groupId === group.id && m.userId === user.id
    );
    const canMod = canModerateGroup(user, group, db);
    if (!isMember && !canMod) {
      return res.status(403).json({
        error: 'Join this event first to access its automatic event group.',
      });
    }

    const members: GroupMember[] = db.groupMembers
      .filter((m) => m.groupId === group.id)
      .map((m) => {
        const u = db.users.find((usr) => usr.id === m.userId);
        const assignedEventRoles = db.roleAssignments
          .filter((a) => a.eventId === group.eventId && a.userId === m.userId)
          .map((a) => db.roles.find((r) => r.id === a.roleId)?.name || '')
          .filter(Boolean);
        return {
          id: m.id,
          groupId: m.groupId,
          userId: m.userId,
          name: u?.name || 'Member',
          department: u?.department || '',
          academicYear: u?.academicYear || '1st',
          avatarUrl: u?.avatarUrl || '',
          groupRole: m.groupRole,
          assignedEventRoles,
          muted: m.muted,
          joinedAt: m.joinedAt,
        };
      });

    const messages = db.groupMessages
      .filter((msg) => msg.groupId === group.id && !msg.deleted)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

    const media = db.groupMedia
      .filter((m) => m.groupId === group.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const polls = db.polls
      .filter((p) => p.groupId === group.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const reports: ModerationReport[] = canMod
      ? db.moderationReports
          .filter((r) => r.groupId === group.id)
          .map((r) => {
            const msg = db.groupMessages.find((m) => m.id === r.messageId);
            const reporter = db.users.find((u) => u.id === r.reportedBy);
            return {
              id: r.id,
              groupId: r.groupId,
              messageId: r.messageId,
              messageContent: msg?.content || '[Deleted message]',
              messageAuthor: msg?.authorName || 'Unknown',
              reportedBy: r.reportedBy,
              reporterName: reporter?.name || 'Student',
              reason: r.reason,
              status: r.status,
              createdAt: r.createdAt,
            };
          })
      : [];

    res.json({
      group: {
        ...group,
        memberCount: members.length,
        myGroupRole:
          members.find((m) => m.userId === user.id)?.groupRole ||
          mapUserRoleToGroupRole(user.role),
      },
      canModerate: canMod,
      members,
      messages,
      media,
      polls,
      reports,
    });
  });

  app.post('/api/groups/:groupId/messages', requireAuth, (req: AuthRequest, res) => {
    const db = loadDb();
    const user = req.authUser!;
    const group = db.groups.find((g) => g.id === req.params.groupId);
    if (!group) return res.status(404).json({ error: 'Group not found.' });

    const membership = db.groupMembers.find(
      (m) => m.groupId === group.id && m.userId === user.id
    );
    const canMod = canModerateGroup(user, group, db);
    if (!membership && !canMod) {
      return res.status(403).json({ error: 'You must be a group member to send messages.' });
    }
    if (membership?.muted && !canMod) {
      return res.status(403).json({ error: 'You are currently muted in this group.' });
    }

    const { content, kind } = req.body || {};
    if (typeof content !== 'string' || !content.trim()) {
      return res.status(400).json({ error: 'Message content cannot be empty.' });
    }

    const msgKind =
      (kind === 'announcement' || kind === 'venue_update') && canMod ? kind : 'text';
    const nowIso = new Date().toISOString();

    const newMsg = {
      id: crypto.randomUUID(),
      groupId: group.id,
      userId: user.id,
      authorName: user.name,
      authorAvatar: user.avatarUrl,
      authorRole: membership?.groupRole || mapUserRoleToGroupRole(user.role),
      kind: msgKind,
      content: content.trim().slice(0, 1200),
      deleted: false,
      createdAt: nowIso,
    } as const;

    db.groupMessages.push({ ...newMsg });

    // Deliver announcement notifications to group members
    if (msgKind === 'announcement' || msgKind === 'venue_update') {
      const memberIds = db.groupMembers
        .filter((m) => m.groupId === group.id && m.userId !== user.id)
        .map((m) => m.userId);
      for (const uid of memberIds) {
        db.notifications.unshift({
          id: crypto.randomUUID(),
          userId: uid,
          eventId: group.eventId,
          type: msgKind === 'venue_update' ? 'venue_change' : 'announcement',
          title: `${group.name}`,
          message: newMsg.content,
          isCritical: msgKind === 'venue_update',
          read: false,
          createdAt: nowIso,
        });
      }
    }

    saveDb(db);
    res.status(201).json({ message: newMsg });
  });

  app.post('/api/groups/:groupId/media', requireAuth, (req: AuthRequest, res) => {
    const db = loadDb();
    const user = req.authUser!;
    const group = db.groups.find((g) => g.id === req.params.groupId);
    if (!group) return res.status(404).json({ error: 'Group not found.' });

    const membership = db.groupMembers.find(
      (m) => m.groupId === group.id && m.userId === user.id
    );
    const canMod = canModerateGroup(user, group, db);
    if (!membership && !canMod) {
      return res.status(403).json({ error: 'Join the group to share media.' });
    }
    if (membership?.muted && !canMod) {
      return res.status(403).json({ error: 'You are muted in this group.' });
    }

    const { dataUrl, caption } = req.body || {};
    try {
      const saved = saveBase64Media(dataUrl, ['image', 'video']);
      const mediaItem = {
        id: crypto.randomUUID(),
        groupId: group.id,
        userId: user.id,
        authorName: user.name,
        mediaType: saved.mediaType,
        url: saved.url,
        caption: typeof caption === 'string' ? caption.trim().slice(0, 200) : '',
        createdAt: new Date().toISOString(),
      };
      db.groupMedia.unshift(mediaItem);
      saveDb(db);
      res.status(201).json({ media: mediaItem });
    } catch (err: any) {
      res.status(400).json({ error: err.message || 'Media upload failed.' });
    }
  });

  app.post('/api/groups/:groupId/polls', requireAuth, (req: AuthRequest, res) => {
    const db = loadDb();
    const user = req.authUser!;
    const group = db.groups.find((g) => g.id === req.params.groupId);
    if (!group) return res.status(404).json({ error: 'Group not found.' });
    if (!canModerateGroup(user, group, db)) {
      return res.status(403).json({ error: 'Only authorized organizers can create polls.' });
    }

    const { question, options } = req.body || {};
    if (typeof question !== 'string' || !question.trim()) {
      return res.status(400).json({ error: 'Poll question is required.' });
    }
    const cleanOptions: string[] = Array.isArray(options)
      ? options.map((o: unknown) => (typeof o === 'string' ? o.trim() : '')).filter(Boolean)
      : [];
    if (cleanOptions.length < 2) {
      return res.status(400).json({ error: 'Provide at least 2 poll options.' });
    }

    const poll = {
      id: crypto.randomUUID(),
      groupId: group.id,
      eventId: group.eventId,
      createdBy: user.id,
      authorName: user.name,
      question: question.trim(),
      options: cleanOptions.slice(0, 6).map((label) => ({
        id: crypto.randomUUID(),
        label,
        voteUserIds: [],
      })),
      createdAt: new Date().toISOString(),
    };
    db.polls.unshift(poll);
    saveDb(db);
    res.status(201).json({ poll });
  });

  app.post('/api/groups/:groupId/polls/:pollId/vote', requireAuth, (req: AuthRequest, res) => {
    const db = loadDb();
    const user = req.authUser!;
    const group = db.groups.find((g) => g.id === req.params.groupId);
    if (!group) return res.status(404).json({ error: 'Group not found.' });

    const isMember =
      db.groupMembers.some((m) => m.groupId === group.id && m.userId === user.id) ||
      canModerateGroup(user, group, db);
    if (!isMember) {
      return res.status(403).json({ error: 'Join this group to vote.' });
    }

    const poll = db.polls.find((p) => p.id === req.params.pollId && p.groupId === group.id);
    if (!poll) return res.status(404).json({ error: 'Poll not found.' });

    const { optionId } = req.body || {};
    const targetOption = poll.options.find((o) => o.id === optionId);
    if (!targetOption) return res.status(400).json({ error: 'Invalid poll option.' });

    for (const opt of poll.options) {
      opt.voteUserIds = opt.voteUserIds.filter((id) => id !== user.id);
    }
    targetOption.voteUserIds.push(user.id);
    saveDb(db);
    res.json({ poll });
  });

  app.post('/api/groups/:groupId/messages/:messageId/report', requireAuth, (req: AuthRequest, res) => {
    const db = loadDb();
    const user = req.authUser!;
    const group = db.groups.find((g) => g.id === req.params.groupId);
    if (!group) return res.status(404).json({ error: 'Group not found.' });

    const msg = db.groupMessages.find(
      (m) => m.id === req.params.messageId && m.groupId === group.id
    );
    if (!msg) return res.status(404).json({ error: 'Message not found.' });

    const { reason } = req.body || {};
    db.moderationReports.unshift({
      id: crypto.randomUUID(),
      groupId: group.id,
      messageId: msg.id,
      reportedBy: user.id,
      reason:
        typeof reason === 'string' && reason.trim()
          ? reason.trim().slice(0, 240)
          : 'Inappropriate content',
      status: 'open',
      createdAt: new Date().toISOString(),
    });
    saveDb(db);
    res.status(201).json({ success: true });
  });

  app.post('/api/groups/:groupId/moderation', requireAuth, (req: AuthRequest, res) => {
    const db = loadDb();
    const user = req.authUser!;
    const group = db.groups.find((g) => g.id === req.params.groupId);
    if (!group) return res.status(404).json({ error: 'Group not found.' });
    if (!canModerateGroup(user, group, db)) {
      return res.status(403).json({ error: 'Moderator permission required.' });
    }

    const { action, messageId, reportId, targetUserId } = req.body || {};
    if (action === 'delete_message' && messageId) {
      const msg = db.groupMessages.find((m) => m.id === messageId && m.groupId === group.id);
      if (msg) msg.deleted = true;
      for (const rep of db.moderationReports.filter((r) => r.messageId === messageId)) {
        rep.status = 'resolved';
      }
    } else if (action === 'dismiss_report' && reportId) {
      const rep = db.moderationReports.find((r) => r.id === reportId && r.groupId === group.id);
      if (rep) rep.status = 'dismissed';
    } else if (action === 'toggle_mute' && targetUserId) {
      const member = db.groupMembers.find(
        (m) => m.groupId === group.id && m.userId === targetUserId
      );
      if (member) member.muted = !member.muted;
    } else if (action === 'remove_member' && targetUserId) {
      db.groupMembers = db.groupMembers.filter(
        (m) => !(m.groupId === group.id && m.userId === targetUserId)
      );
    }

    saveDb(db);
    res.json({ success: true });
  });

  // Reminders & Notifications
  app.get('/api/reminders', requireAuth, (req: AuthRequest, res) => {
    const db = loadDb();
    deliverDueRemindersForUser(db, req.authUser!);
    const reminders = db.reminders.filter((r) => r.userId === req.authUser!.id);
    res.json({ reminders });
  });

  app.post('/api/reminders/:id/deliver-preview', requireAuth, (req: AuthRequest, res) => {
    const db = loadDb();
    const rem = db.reminders.find(
      (r) => r.id === req.params.id && r.userId === req.authUser!.id
    );
    if (!rem) return res.status(404).json({ error: 'Reminder not found.' });
    if (!rem.delivered) {
      rem.delivered = true;
      rem.deliveredAt = new Date().toISOString();
      db.notifications.unshift({
        id: crypto.randomUUID(),
        userId: req.authUser!.id,
        eventId: rem.eventId,
        type: 'reminder',
        title: `Reminder: ${rem.eventTitle}`,
        message: rem.message,
        isCritical: false,
        read: false,
        createdAt: new Date().toISOString(),
      });
      saveDb(db);
    }
    res.json({ reminder: rem });
  });

  app.post('/api/reminders/:id/rsvp', requireAuth, (req: AuthRequest, res) => {
    const db = loadDb();
    const rem = db.reminders.find(
      (r) => r.id === req.params.id && r.userId === req.authUser!.id
    );
    if (!rem) return res.status(404).json({ error: 'Reminder not found.' });
    const { response } = req.body || {};
    if (response !== 'YES! 🎉' && response !== "CAN'T WAIT! 💚") {
      return res.status(400).json({ error: 'Invalid response option.' });
    }
    rem.rsvpResponse = response;
    rem.rsvpAt = new Date().toISOString();
    rem.delivered = true;
    saveDb(db);
    res.json({
      reminder: rem,
      confirmation: `Response saved (${response})! See you at ${rem.eventTitle}.`,
    });
  });

  app.post('/api/notifications/mark-read', requireAuth, (req: AuthRequest, res) => {
    const db = loadDb();
    for (const n of db.notifications) {
      if (n.userId === req.authUser!.id) n.read = true;
    }
    saveDb(db);
    res.json({ success: true });
  });

  // Coins ledger (non-competitive, strictly no leaderboard/ranking)
  app.get('/api/coins', requireAuth, (req: AuthRequest, res) => {
    const db = loadDb();
    const user = db.users.find((u) => u.id === req.authUser!.id)!;
    const transactions = db.coinTransactions
      .filter((t) => t.userId === user.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const eventWiseMap = new Map<
      string,
      { eventId: string; eventTitle: string; totalCoins: number; awards: string[] }
    >();
    for (const tx of transactions) {
      const existing = eventWiseMap.get(tx.eventId) || {
        eventId: tx.eventId,
        eventTitle: tx.eventTitle,
        totalCoins: 0,
        awards: [],
      };
      existing.totalCoins += tx.amount;
      existing.awards.push(tx.reason);
      eventWiseMap.set(tx.eventId, existing);
    }

    res.json({
      coinsBalance: user.coinsBalance,
      coinsEarned: user.coinsEarned,
      eventWiseHistory: Array.from(eventWiseMap.values()),
      transactions,
    });
  });

  // AI-Powered Features (Gemini server-side)
  app.post('/api/ai/poster-read', requireAuth, requireOrganizer, async (req: AuthRequest, res) => {
    const { dataUrl } = req.body || {};
    if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
      return res.status(400).json({ error: 'Please upload a poster image first.' });
    }
    try {
      const extracted = await extractPosterDetails(dataUrl);
      res.json({ extracted });
    } catch (err: any) {
      console.error('AI Poster Reader error:', err);
      res.status(502).json({
        error: err.message || 'Unable to read poster details right now.',
      });
    }
  });

  app.post('/api/ai/recommendations', requireAuth, async (req: AuthRequest, res) => {
    const db = loadDb();
    const user = db.users.find((u) => u.id === req.authUser!.id)!;
    const approvedUpcoming = db.events
      .filter((e) => e.approvalStatus === 'approved' && e.eventStatus === 'upcoming')
      .map((e) => hydrateEvent(db, e, user));

    try {
      const recommendations = await getAiRecommendations(
        sanitizeUserProfile(user, true),
        approvedUpcoming
      );
      res.json({ recommendations, source: 'gemini' });
    } catch (err: any) {
      console.error('AI Recommendations error:', err);
      res.status(502).json({
        error: err.message || 'Unable to generate AI recommendations right now.',
      });
    }
  });

  app.post('/api/ai/assistant', requireAuth, async (req: AuthRequest, res) => {
    const { question } = req.body || {};
    if (typeof question !== 'string' || !question.trim()) {
      return res.status(400).json({ error: 'Please ask a question about campus events.' });
    }

    const db = loadDb();
    const user = db.users.find((u) => u.id === req.authUser!.id)!;
    const { readableIst } = getNowIstParts();

    const approvedEvents = db.events
      .filter((e) => e.approvalStatus === 'approved')
      .map((e) => hydrateEvent(db, e, user));

    const myRegisteredEvents = approvedEvents
      .filter((e) => e.isRegisteredByMe)
      .map((e) => ({
        eventId: e.id,
        title: e.title,
        eventDate: e.eventDate,
        startTime: e.startTime,
        venue: e.venue,
        roles: (e.myAssignedRoles || []).map((r) => r.roleName),
      }));

    try {
      const answer = await askEventAssistant(
        question.trim().slice(0, 600),
        sanitizeUserProfile(user, true),
        approvedEvents,
        myRegisteredEvents,
        readableIst
      );
      res.json({ answer });
    } catch (err: any) {
      console.error('AI Event Assistant error:', err);
      res.status(502).json({
        error: err.message || 'AI Event Assistant is currently unavailable.',
      });
    }
  });

  // Vite or static production build
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`EVENT DROP server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start EVENT DROP server:', err);
  process.exit(1);
});
