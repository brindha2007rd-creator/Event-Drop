export type CampusCategory = 'Intellect Engineering' | 'Normal Engineering';

export type AcademicYear = '1st' | '2nd' | '3rd' | '4th';

export type UserRole =
  | 'Student'
  | 'Student Community Head'
  | 'Faculty Coordinator'
  | 'Event Manager'
  | 'College Administrator';

export type EventCategory =
  | 'Dance'
  | 'Music'
  | 'Cultural'
  | 'Technical'
  | 'Non-technical'
  | 'Sports'
  | 'Hackathons'
  | 'Workshops'
  | 'Seminars'
  | 'Competitions'
  | 'Volunteering'
  | 'Other';

export type RegistrationStatusLabel =
  | 'Registration Open'
  | 'Filling Fast'
  | 'Registration Closed'
  | 'Event Full';

export interface Department {
  id: string;
  campusCategory: CampusCategory;
  name: string;
  code: string;
  createdAt: string;
}

export interface PublicUserProfile {
  id: string;
  name: string;
  registerNumber?: string;
  campusCategory: CampusCategory;
  department: string;
  academicYear: AcademicYear;
  email?: string;
  avatarUrl: string;
  role: UserRole;
  interests: EventCategory[];
  viewedEventIds: string[];
  totalEventsParticipated: number;
  coinsBalance: number;
  coinsEarned: number;
  reminderNotificationsEnabled: boolean;
  organizerRequestPending?: boolean;
  organizerRequestNote?: string;
  createdAt: string;
}

export interface EventRole {
  id: string;
  eventId: string;
  name: string;
  description: string;
  requiredCount: number;
  isDefault: boolean;
  createdAt: string;
}

export interface RoleAssignment {
  id: string;
  eventId: string;
  roleId: string;
  userId: string;
  userName?: string;
  userDepartment?: string;
  userYear?: AcademicYear;
  userAvatar?: string;
  assignedBy: string;
  assignedAt: string;
}

export interface EventRegistration {
  id: string;
  eventId: string;
  userId: string;
  userName?: string;
  userRegisterNumber?: string;
  userDepartment?: string;
  userCampusCategory?: CampusCategory;
  userYear?: AcademicYear;
  userAvatar?: string;
  status: 'registered' | 'cancelled';
  participationVerified: boolean;
  verifiedAt?: string;
  verifiedBy?: string;
  winnerAwarded: boolean;
  registeredAt: string;
}

export interface EventItem {
  id: string;
  title: string;
  description: string;
  posterUrl: string;
  organizingCommunity: string;
  organizerId: string;
  organizerName: string;
  organizerContact: string;
  campusCategory: CampusCategory | 'All Campuses';
  department: string;
  allowCrossDepartment: boolean;
  allowCrossCampus: boolean;
  eligibleYears: AcademicYear[];
  eligibilityText: string;
  rulesAndGuidelines: string;
  category: EventCategory;
  eventDate: string; // YYYY-MM-DD in Asia/Kolkata
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  timezone: 'Asia/Kolkata';
  venue: string;
  capacity: number;
  registrationDeadline: string; // YYYY-MM-DDTHH:mm
  registrationManuallyClosed: boolean;
  approvalStatus: 'pending_approval' | 'approved' | 'rejected';
  approvalNote?: string;
  eventStatus: 'upcoming' | 'ongoing' | 'completed' | 'cancelled';
  participationCoins: number;
  winnerCoins: number;
  isSample: boolean;
  createdAt: string;
  updatedAt: string;
  // Computed fields sent by API:
  registeredCount?: number;
  availableSeats?: number;
  registrationStatus?: RegistrationStatusLabel;
  isRegisteredByMe?: boolean;
  myRegistration?: EventRegistration | null;
  myAssignedRoles?: { roleId: string; roleName: string; description: string }[];
  roles?: (EventRole & { assignments: RoleAssignment[] })[];
}

export type GroupPermissionRole =
  | 'College Administrator'
  | 'Faculty Coordinator'
  | 'Community Head'
  | 'Event Manager'
  | 'Student Participant';

export interface EventGroup {
  id: string;
  eventId: string;
  eventTitle?: string;
  name: string;
  groupType: 'participants' | 'organizing_team' | 'role_team';
  roleName?: string;
  posterUrl: string;
  createdAt: string;
  memberCount?: number;
  myGroupRole?: GroupPermissionRole;
}

export interface GroupMember {
  id: string;
  groupId: string;
  userId: string;
  name: string;
  department: string;
  academicYear: AcademicYear;
  avatarUrl: string;
  groupRole: GroupPermissionRole;
  assignedEventRoles: string[];
  muted: boolean;
  joinedAt: string;
}

export interface GroupMessage {
  id: string;
  groupId: string;
  userId: string;
  authorName: string;
  authorAvatar: string;
  authorRole: GroupPermissionRole;
  kind: 'text' | 'announcement' | 'venue_update';
  content: string;
  deleted: boolean;
  createdAt: string;
}

export interface GroupMedia {
  id: string;
  groupId: string;
  userId: string;
  authorName: string;
  mediaType: 'image' | 'video';
  url: string;
  caption: string;
  createdAt: string;
}

export interface PollOption {
  id: string;
  label: string;
  voteUserIds: string[];
}

export interface Poll {
  id: string;
  groupId: string;
  eventId: string;
  createdBy: string;
  authorName: string;
  question: string;
  options: PollOption[];
  createdAt: string;
}

export interface ModerationReport {
  id: string;
  groupId: string;
  messageId: string;
  messageContent: string;
  messageAuthor: string;
  reportedBy: string;
  reporterName: string;
  reason: string;
  status: 'open' | 'resolved' | 'dismissed';
  createdAt: string;
}

export interface NotificationItem {
  id: string;
  userId: string;
  eventId?: string;
  type:
    | 'registration'
    | 'announcement'
    | 'cancellation'
    | 'venue_change'
    | 'role_assigned'
    | 'coins'
    | 'approval'
    | 'reminder';
  title: string;
  message: string;
  isCritical: boolean;
  read: boolean;
  createdAt: string;
}

export interface EventReminder {
  id: string;
  userId: string;
  eventId: string;
  eventTitle: string;
  eventDate: string;
  stage: '7_days' | '4_days' | '1_day';
  scheduledFor: string;
  message: string;
  delivered: boolean;
  deliveredAt?: string;
  rsvpResponse: 'YES! 🎉' | "CAN'T WAIT! 💚" | null;
  rsvpAt?: string;
}

export interface CoinTransaction {
  id: string;
  userId: string;
  eventId: string;
  eventTitle: string;
  amount: number;
  type: 'participation' | 'winner' | 'organizer_bonus';
  reason: string;
  awardedBy: string;
  createdAt: string;
}

export interface ExtractedPosterData {
  eventName: string;
  date: string;
  time: string;
  venue: string;
  eligibility: string;
  registrationDeadline: string;
  registrationLink: string;
  category: EventCategory;
  description: string;
}

export const EVENT_CATEGORIES: EventCategory[] = [
  'Dance',
  'Music',
  'Cultural',
  'Technical',
  'Non-technical',
  'Sports',
  'Hackathons',
  'Workshops',
  'Seminars',
  'Competitions',
  'Volunteering',
  'Other',
];

export const DEFAULT_EVENT_ROLES: { name: string; description: string; requiredCount: number }[] = [
  { name: 'Event Manager', description: 'Manages and coordinates the entire event.', requiredCount: 1 },
  { name: 'MC / Host', description: 'Hosts the event and communicates with the audience.', requiredCount: 2 },
  { name: 'Volunteers', description: 'Help with event arrangements and participant support.', requiredCount: 6 },
  { name: 'DJ', description: 'Handles music and audio.', requiredCount: 1 },
  { name: 'Dancers', description: 'Perform dance activities.', requiredCount: 8 },
  { name: 'Game Conductors', description: 'Organize and conduct games.', requiredCount: 3 },
  { name: 'Technical Team', description: 'Handles technical arrangements.', requiredCount: 3 },
  { name: 'Decoration Team', description: 'Manages decorations and event setup.', requiredCount: 4 },
  {
    name: 'Photography and Videography Team',
    description: 'Captures event moments.',
    requiredCount: 2,
  },
  {
    name: 'Stage Management Team',
    description: 'Coordinates stage activities.',
    requiredCount: 3,
  },
];
