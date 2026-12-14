import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  Building2,
  CheckCircle2,
  Coins,
  ImagePlus,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
} from 'lucide-react';
import { apiRequest, fileToOptimizedDataUrl, formatCoins } from '../lib/api';
import {
  AcademicYear,
  CampusCategory,
  DEFAULT_EVENT_ROLES,
  Department,
  EVENT_CATEGORIES,
  EventCategory,
  EventItem,
  EventRegistration,
  ExtractedPosterData,
  PublicUserProfile,
  UserRole,
} from '../types';

interface OrganizerDashboardProps {
  user: PublicUserProfile;
  events: EventItem[];
  departments: Department[];
  istDate: string;
  onRefreshAll: () => Promise<void>;
  onOpenEvent: (eventId: string) => void;
}

interface DraftRole {
  localId: string;
  name: string;
  description: string;
  requiredCount: number;
  isDefault: boolean;
}

export function OrganizerDashboard({
  user,
  events,
  departments,
  istDate,
  onRefreshAll,
  onOpenEvent,
}: OrganizerDashboardProps) {
  const isAdmin = user.role === 'College Administrator';
  const isReviewer = isAdmin || user.role === 'Faculty Coordinator';
  const isOrganizer =
    isReviewer ||
    user.role === 'Student Community Head' ||
    user.role === 'Event Manager';

  const [tab, setTab] = useState<'create' | 'manage' | 'approvals' | 'admin'>('manage');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  // Create Event State
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [organizingCommunity, setOrganizingCommunity] = useState('');
  const [category, setCategory] = useState<EventCategory>('Cultural');
  const [campusCategory, setCampusCategory] = useState<CampusCategory | 'All Campuses'>('All Campuses');
  const [department, setDepartment] = useState(user.department);
  const [allowCrossDepartment, setAllowCrossDepartment] = useState(true);
  const [allowCrossCampus, setAllowCrossCampus] = useState(true);
  const [eligibleYears, setEligibleYears] = useState<AcademicYear[]>(['1st', '2nd', '3rd', '4th']);
  const [eligibilityText, setEligibilityText] = useState('Open to students across all departments.');
  const [rulesAndGuidelines, setRulesAndGuidelines] = useState(
    '1. Carry your college ID.\n2. Report 15 minutes before the start time.'
  );
  const [eventDate, setEventDate] = useState(istDate);
  const [startTime, setStartTime] = useState('10:00');
  const [endTime, setEndTime] = useState('16:00');
  const [venue, setVenue] = useState('');
  const [capacity, setCapacity] = useState(100);
  const [registrationDeadline, setRegistrationDeadline] = useState(`${istDate}T09:00`);
  const [participationCoins, setParticipationCoins] = useState(60000);
  const [winnerCoins, setWinnerCoins] = useState(100000);
  const [posterDataUrl, setPosterDataUrl] = useState('');
  const [rolesDraft, setRolesDraft] = useState<DraftRole[]>(() =>
    DEFAULT_EVENT_ROLES.map((r, i) => ({
      localId: `def-${i}`,
      name: r.name,
      description: r.description,
      requiredCount: r.requiredCount,
      isDefault: true,
    }))
  );
  const [customRoleName, setCustomRoleName] = useState('');
  const [customRoleDesc, setCustomRoleDesc] = useState('');
  const [customRoleCount, setCustomRoleCount] = useState(2);

  // AI Poster Reader
  const [ocrLoading, setOcrLoading] = useState(false);
  const [extractedPreview, setExtractedPreview] = useState<ExtractedPosterData | null>(null);
  const posterInputRef = useRef<HTMLInputElement | null>(null);

  // Manage Event State
  const managedEvents = useMemo(
    () =>
      events.filter(
        (e) =>
          isReviewer ||
          e.organizerId === user.id ||
          (user.role === 'Student Community Head' && e.isSample) ||
          (e.myAssignedRoles || []).some((r) =>
            r.roleName.toLowerCase().includes('event manager')
          )
      ),
    [events, isReviewer, user.id, user.role]
  );

  const [selectedManageId, setSelectedManageId] = useState<string>(
    () => managedEvents[0]?.id || ''
  );
  const activeManagedEvent =
    managedEvents.find((e) => e.id === selectedManageId) || managedEvents[0] || null;

  const [participants, setParticipants] = useState<EventRegistration[]>([]);
  const [editVenue, setEditVenue] = useState('');
  const [editCapacity, setEditCapacity] = useState(100);
  const [editDeadline, setEditDeadline] = useState('');

  // Admin state
  const [allUsers, setAllUsers] = useState<PublicUserProfile[]>([]);
  const [newDeptCampus, setNewDeptCampus] = useState<CampusCategory>('Intellect Engineering');
  const [newDeptName, setNewDeptName] = useState('');
  const [newDeptCode, setNewDeptCode] = useState('');

  useEffect(() => {
    if (activeManagedEvent) {
      setEditVenue(activeManagedEvent.venue);
      setEditCapacity(activeManagedEvent.capacity);
      setEditDeadline(activeManagedEvent.registrationDeadline);
      loadParticipants(activeManagedEvent.id);
    }
  }, [activeManagedEvent?.id]);

  useEffect(() => {
    if (isOrganizer && (tab === 'admin' || tab === 'manage')) {
      loadUsers();
    }
  }, [tab, isOrganizer]);

  async function loadParticipants(eventId: string) {
    try {
      const res = await apiRequest<{ participants: EventRegistration[] }>(
        `/api/events/${eventId}/participants`
      );
      setParticipants(res.participants);
    } catch {
      setParticipants([]);
    }
  }

  async function loadUsers() {
    try {
      const res = await apiRequest<{ users: PublicUserProfile[] }>('/api/admin/users');
      setAllUsers(res.users);
    } catch {
      // ignore if restricted
    }
  }

  async function handlePosterFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    try {
      const optimized = await fileToOptimizedDataUrl(file, 1280);
      setPosterDataUrl(optimized);
      setExtractedPreview(null);
    } catch (err: any) {
      setError(err.message || 'Could not load poster.');
    }
  }

  async function handleRunAiPosterReader() {
    if (!posterDataUrl) return;
    setOcrLoading(true);
    setError('');
    try {
      const res = await apiRequest<{ extracted: ExtractedPosterData }>('/api/ai/poster-read', {
        method: 'POST',
        body: { dataUrl: posterDataUrl },
      });
      setExtractedPreview(res.extracted);
    } catch (err: any) {
      setError(err.message || 'AI Poster Reader failed.');
    } finally {
      setOcrLoading(false);
    }
  }

  function applyExtractedPoster() {
    if (!extractedPreview) return;
    if (extractedPreview.eventName) setTitle(extractedPreview.eventName);
    if (extractedPreview.date && /^\d{4}-\d{2}-\d{2}$/.test(extractedPreview.date)) {
      setEventDate(extractedPreview.date);
    }
    if (extractedPreview.time && /^\d{2}:\d{2}/.test(extractedPreview.time)) {
      setStartTime(extractedPreview.time.slice(0, 5));
    }
    if (extractedPreview.venue) setVenue(extractedPreview.venue);
    if (extractedPreview.eligibility) setEligibilityText(extractedPreview.eligibility);
    if (extractedPreview.registrationDeadline) {
      setRegistrationDeadline(extractedPreview.registrationDeadline.slice(0, 16));
    }
    if (extractedPreview.category) setCategory(extractedPreview.category);
    if (extractedPreview.description) setDescription(extractedPreview.description);
    setNotice('Verified poster details applied to the event form.');
    setExtractedPreview(null);
  }

  function handleAddDraftRole() {
    if (!customRoleName.trim()) return;
    setRolesDraft((prev) => [
      ...prev,
      {
        localId: `custom-${Date.now()}`,
        name: customRoleName.trim(),
        description: customRoleDesc.trim(),
        requiredCount: Math.max(1, customRoleCount),
        isDefault: false,
      },
    ]);
    setCustomRoleName('');
    setCustomRoleDesc('');
    setCustomRoleCount(2);
  }

  async function handleCreateEvent(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError('');
    setNotice('');
    try {
      const res = await apiRequest<{ event: EventItem }>('/api/events', {
        method: 'POST',
        body: {
          title,
          description,
          organizingCommunity,
          category,
          campusCategory,
          department,
          allowCrossDepartment,
          allowCrossCampus,
          eligibleYears,
          eligibilityText,
          rulesAndGuidelines,
          eventDate,
          startTime,
          endTime,
          venue,
          capacity,
          registrationDeadline,
          participationCoins,
          winnerCoins,
          posterDataUrl,
          roles: rolesDraft.map((r) => ({
            name: r.name,
            description: r.description,
            requiredCount: r.requiredCount,
            isDefault: r.isDefault,
          })),
        },
      });
      setNotice(
        res.event.approvalStatus === 'approved'
          ? `"${res.event.title}" published live on EVENT DROP!`
          : `"${res.event.title}" submitted for College Administrator approval.`
      );
      setTitle('');
      setDescription('');
      setVenue('');
      setPosterDataUrl('');
      setSelectedManageId(res.event.id);
      setTab('manage');
      await onRefreshAll();
    } catch (err: any) {
      setError(err.message || 'Could not create event.');
    } finally {
      setLoading(false);
    }
  }

  async function handleUpdateManagedEvent(payload: Record<string, unknown>, successMsg: string) {
    if (!activeManagedEvent) return;
    setError('');
    setNotice('');
    try {
      await apiRequest(`/api/events/${activeManagedEvent.id}`, {
        method: 'PATCH',
        body: payload,
      });
      setNotice(successMsg);
      await onRefreshAll();
    } catch (err: any) {
      setError(err.message || 'Update failed.');
    }
  }

  async function handleVerifyParticipation(userIds: string[]) {
    if (!activeManagedEvent || userIds.length === 0) return;
    setError('');
    try {
      await apiRequest(`/api/events/${activeManagedEvent.id}/verify-participation`, {
        method: 'POST',
        body: { userIds },
      });
      setNotice('Participation verified and Event Drop Coins credited automatically.');
      await loadParticipants(activeManagedEvent.id);
      await onRefreshAll();
    } catch (err: any) {
      setError(err.message || 'Verification failed.');
    }
  }

  async function handleAwardWinner(userId: string) {
    if (!activeManagedEvent) return;
    setError('');
    try {
      await apiRequest(`/api/events/${activeManagedEvent.id}/award-coins`, {
        method: 'POST',
        body: { userId, type: 'winner' },
      });
      setNotice(
        `Winner recognition (${formatCoins(activeManagedEvent.winnerCoins)} Event Drop Coins) awarded!`
      );
      await loadParticipants(activeManagedEvent.id);
      await onRefreshAll();
    } catch (err: any) {
      setError(err.message || 'Could not award coins.');
    }
  }

  async function handleApprovalDecision(eventId: string, decision: 'approved' | 'rejected') {
    setError('');
    try {
      await apiRequest(`/api/events/${eventId}/approval`, {
        method: 'POST',
        body: { decision },
      });
      setNotice(`Event ${decision === 'approved' ? 'approved and published' : 'rejected'}.`);
      await onRefreshAll();
    } catch (err: any) {
      setError(err.message || 'Approval update failed.');
    }
  }

  async function handleAddDepartment(e: React.FormEvent) {
    e.preventDefault();
    if (!newDeptName.trim()) return;
    try {
      await apiRequest('/api/admin/departments', {
        method: 'POST',
        body: {
          campusCategory: newDeptCampus,
          name: newDeptName.trim(),
          code: newDeptCode.trim(),
        },
      });
      setNewDeptName('');
      setNewDeptCode('');
      setNotice('Department added.');
      await onRefreshAll();
    } catch (err: any) {
      setError(err.message || 'Could not add department.');
    }
  }

  async function handleDeleteDepartment(deptId: string) {
    try {
      await apiRequest(`/api/admin/departments/${deptId}`, { method: 'DELETE' });
      await onRefreshAll();
    } catch (err: any) {
      setError(err.message || 'Could not remove department.');
    }
  }

  async function handleUpdateUserRole(targetUserId: string, role: UserRole) {
    try {
      await apiRequest(`/api/admin/users/${targetUserId}/role`, {
        method: 'PATCH',
        body: { role },
      });
      setNotice(`Updated account role to ${role}.`);
      await loadUsers();
    } catch (err: any) {
      setError(err.message || 'Role update failed.');
    }
  }

  if (!isOrganizer) {
    return (
      <div className="rounded-3xl bg-[#F5F6F0] border border-[#2E3D28]/12 p-8 text-center max-w-2xl mx-auto">
        <ShieldCheck className="h-8 w-8 mx-auto text-[#2E3D28]" aria-hidden="true" />
        <h2 className="mt-3 font-display text-xl font-semibold">
          Organizer Dashboard Access
        </h2>
        <p className="mt-2 text-sm text-[#2E3D28]/75">
          Only authorized Student Community Heads, Event Managers, Faculty Coordinators, and College Administrators can create and publish official events. You can request organizer access from your Profile tab.
        </p>
      </div>
    );
  }

  const pendingEvents = events.filter((e) => e.approvalStatus === 'pending_approval');

  return (
    <div className="space-y-6">
      {/* Header & Tabs */}
      <div className="rounded-3xl bg-[#F5F6F0] border border-[#2E3D28]/12 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#2E3D28]/65">{user.role}</p>
          <h1 className="font-display text-2xl font-bold tracking-tight">
            Organizer & Admin Workspace
          </h1>
        </div>

        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setTab('manage')}
            className={`min-h-[40px] px-4 py-1.5 rounded-xl text-xs font-medium whitespace-nowrap ${
              tab === 'manage'
                ? 'bg-[#2E3D28] text-[#E8E9DF]'
                : 'bg-white border border-[#2E3D28]/15'
            }`}
          >
            Manage Events ({managedEvents.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('create')}
            className={`min-h-[40px] px-4 py-1.5 rounded-xl text-xs font-medium whitespace-nowrap inline-flex items-center gap-1.5 ${
              tab === 'create'
                ? 'bg-[#2E3D28] text-[#E8E9DF]'
                : 'bg-white border border-[#2E3D28]/15'
            }`}
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Create Event</span>
          </button>
          {isReviewer && (
            <button
              type="button"
              onClick={() => setTab('approvals')}
              className={`min-h-[40px] px-4 py-1.5 rounded-xl text-xs font-medium whitespace-nowrap ${
                tab === 'approvals'
                  ? 'bg-[#2E3D28] text-[#E8E9DF]'
                  : 'bg-white border border-[#2E3D28]/15'
              }`}
            >
              Approval Queue ({pendingEvents.length})
            </button>
          )}
          {isAdmin && (
            <button
              type="button"
              onClick={() => setTab('admin')}
              className={`min-h-[40px] px-4 py-1.5 rounded-xl text-xs font-medium whitespace-nowrap ${
                tab === 'admin'
                  ? 'bg-[#2E3D28] text-[#E8E9DF]'
                  : 'bg-white border border-[#2E3D28]/15'
              }`}
            >
              Departments & Roles
            </button>
          )}
        </div>
      </div>

      {notice && (
        <div className="rounded-xl bg-[#A9B887]/35 border border-[#2E3D28]/20 px-4 py-3 text-sm flex justify-between">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice('')} className="text-xs underline">
            Dismiss
          </button>
        </div>
      )}
      {error && (
        <div className="rounded-xl bg-red-900/10 border border-red-900/25 px-4 py-3 text-sm text-red-950">
          {error}
        </div>
      )}

      {/* CREATE EVENT TAB */}
      {tab === 'create' && (
        <form onSubmit={handleCreateEvent} className="space-y-6">
          {/* Poster Upload + AI Poster Reader */}
          <section className="rounded-3xl bg-[#F5F6F0] border border-[#2E3D28]/12 p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-semibold">
                  1. Event Poster & AI Poster Reader
                </h2>
                <p className="text-xs text-[#2E3D28]/70">
                  Upload an event poster and extract event name, date, time, venue, eligibility, and deadline automatically.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => posterInputRef.current?.click()}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-white border border-[#2E3D28]/15 text-xs font-medium inline-flex items-center gap-2"
                >
                  <ImagePlus className="h-4 w-4" aria-hidden="true" />
                  <span>{posterDataUrl ? 'Change Poster' : 'Upload Poster'}</span>
                </button>
                {posterDataUrl && (
                  <button
                    type="button"
                    onClick={handleRunAiPosterReader}
                    disabled={ocrLoading}
                    className="min-h-[42px] px-4 py-2 rounded-xl bg-[#2E3D28] text-[#E8E9DF] text-xs font-medium inline-flex items-center gap-2 disabled:opacity-60"
                  >
                    <Sparkles className="h-4 w-4 text-[#A9B887]" aria-hidden="true" />
                    <span>{ocrLoading ? 'Reading Poster...' : 'Read Poster with AI'}</span>
                  </button>
                )}
                <input
                  ref={posterInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handlePosterFileChange}
                  className="hidden"
                />
              </div>
            </div>

            {posterDataUrl && (
              <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
                <img
                  src={posterDataUrl}
                  alt="Uploaded poster preview"
                  className="md:col-span-4 rounded-2xl aspect-[4/3] object-cover border border-[#2E3D28]/15"
                />
                {extractedPreview && (
                  <div className="md:col-span-8 rounded-2xl bg-white border border-[#2E3D28]/15 p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <p className="font-display text-sm font-semibold">
                        Verify Extracted Poster Details
                      </p>
                      <button
                        type="button"
                        onClick={applyExtractedPoster}
                        className="min-h-[38px] px-3.5 rounded-xl bg-[#2E3D28] text-[#E8E9DF] text-xs font-medium"
                      >
                        Apply to Event Form
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                      <p>
                        <span className="text-[#2E3D28]/60">Event:</span>{' '}
                        {extractedPreview.eventName || 'Not detected'}
                      </p>
                      <p>
                        <span className="text-[#2E3D28]/60">Category:</span>{' '}
                        {extractedPreview.category}
                      </p>
                      <p>
                        <span className="text-[#2E3D28]/60">Date:</span>{' '}
                        {extractedPreview.date || 'Not detected'}
                      </p>
                      <p>
                        <span className="text-[#2E3D28]/60">Time:</span>{' '}
                        {extractedPreview.time || 'Not detected'}
                      </p>
                      <p>
                        <span className="text-[#2E3D28]/60">Venue:</span>{' '}
                        {extractedPreview.venue || 'Not detected'}
                      </p>
                      <p>
                        <span className="text-[#2E3D28]/60">Deadline:</span>{' '}
                        {extractedPreview.registrationDeadline || 'Not detected'}
                      </p>
                      <p className="sm:col-span-2">
                        <span className="text-[#2E3D28]/60">Eligibility:</span>{' '}
                        {extractedPreview.eligibility || 'Not detected'}
                      </p>
                      {extractedPreview.registrationLink && (
                        <p className="sm:col-span-2">
                          <span className="text-[#2E3D28]/60">Link:</span>{' '}
                          {extractedPreview.registrationLink}
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Event Details */}
          <section className="rounded-3xl bg-[#F5F6F0] border border-[#2E3D28]/12 p-5 sm:p-6 space-y-4">
            <h2 className="font-display text-lg font-semibold">2. Event Details & Eligibility</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium mb-1">Event Name</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Horizon Cultural Night"
                  className="w-full min-h-[44px] rounded-xl bg-white border border-[#2E3D28]/15 px-3.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Organizing Community</label>
                <input
                  type="text"
                  required
                  value={organizingCommunity}
                  onChange={(e) => setOrganizingCommunity(e.target.value)}
                  placeholder="e.g. Mudra Performing Arts"
                  className="w-full min-h-[44px] rounded-xl bg-white border border-[#2E3D28]/15 px-3.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Event Category</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as EventCategory)}
                  className="w-full min-h-[44px] rounded-xl bg-white border border-[#2E3D28]/15 px-3 text-sm"
                >
                  {EVENT_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Venue</label>
                <input
                  type="text"
                  required
                  value={venue}
                  onChange={(e) => setVenue(e.target.value)}
                  placeholder="e.g. Main Auditorium"
                  className="w-full min-h-[44px] rounded-xl bg-white border border-[#2E3D28]/15 px-3.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Event Date (IST)</label>
                <input
                  type="date"
                  required
                  value={eventDate}
                  onChange={(e) => setEventDate(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl bg-white border border-[#2E3D28]/15 px-3 text-sm font-mono"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-medium mb-1">Start Time</label>
                  <input
                    type="time"
                    required
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl bg-white border border-[#2E3D28]/15 px-3 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">End Time</label>
                  <input
                    type="time"
                    required
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl bg-white border border-[#2E3D28]/15 px-3 text-sm font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Registration Deadline (IST)</label>
                <input
                  type="datetime-local"
                  required
                  value={registrationDeadline}
                  onChange={(e) => setRegistrationDeadline(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl bg-white border border-[#2E3D28]/15 px-3 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Participant Capacity</label>
                <input
                  type="number"
                  min={1}
                  max={5000}
                  required
                  value={capacity}
                  onChange={(e) => setCapacity(Number(e.target.value))}
                  className="w-full min-h-[44px] rounded-xl bg-white border border-[#2E3D28]/15 px-3 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Campus Category</label>
                <select
                  value={campusCategory}
                  onChange={(e) => setCampusCategory(e.target.value as any)}
                  className="w-full min-h-[44px] rounded-xl bg-white border border-[#2E3D28]/15 px-3 text-sm"
                >
                  <option value="All Campuses">All Campuses</option>
                  <option value="Intellect Engineering">Intellect Engineering</option>
                  <option value="Normal Engineering">Normal Engineering</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Host Department</label>
                <select
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl bg-white border border-[#2E3D28]/15 px-3 text-sm"
                >
                  {departments.map((d) => (
                    <option key={d.id} value={d.name}>
                      {d.name} ({d.campusCategory})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Participation Coins</label>
                <input
                  type="number"
                  min={0}
                  step={1000}
                  value={participationCoins}
                  onChange={(e) => setParticipationCoins(Number(e.target.value))}
                  className="w-full min-h-[44px] rounded-xl bg-white border border-[#2E3D28]/15 px-3 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Winner Coins</label>
                <input
                  type="number"
                  min={0}
                  step={1000}
                  value={winnerCoins}
                  onChange={(e) => setWinnerCoins(Number(e.target.value))}
                  className="w-full min-h-[44px] rounded-xl bg-white border border-[#2E3D28]/15 px-3 text-sm font-mono"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">Description</label>
              <textarea
                rows={3}
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe what students will experience..."
                className="w-full rounded-xl bg-white border border-[#2E3D28]/15 p-3 text-sm"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium mb-1">Eligibility Summary</label>
                <input
                  type="text"
                  value={eligibilityText}
                  onChange={(e) => setEligibilityText(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl bg-white border border-[#2E3D28]/15 px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Eligible Academic Years</label>
                <div className="flex gap-1.5">
                  {(['1st', '2nd', '3rd', '4th'] as AcademicYear[]).map((yr) => (
                    <button
                      key={yr}
                      type="button"
                      onClick={() =>
                        setEligibleYears((prev) =>
                          prev.includes(yr) ? prev.filter((y) => y !== yr) : [...prev, yr]
                        )
                      }
                      className={`flex-1 min-h-[44px] rounded-xl text-xs font-medium border ${
                        eligibleYears.includes(yr)
                          ? 'bg-[#2E3D28] text-[#E8E9DF] border-[#2E3D28]'
                          : 'bg-white border-[#2E3D28]/15'
                      }`}
                    >
                      {yr}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">Rules & Guidelines</label>
              <textarea
                rows={2}
                value={rulesAndGuidelines}
                onChange={(e) => setRulesAndGuidelines(e.target.value)}
                className="w-full rounded-xl bg-white border border-[#2E3D28]/15 p-3 text-sm"
              />
            </div>

            <div className="flex flex-wrap gap-6 pt-1">
              <label className="flex items-center gap-2 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={allowCrossDepartment}
                  onChange={(e) => setAllowCrossDepartment(e.target.checked)}
                  className="h-4 w-4 accent-[#2E3D28]"
                />
                <span>Allow students from other departments</span>
              </label>
              <label className="flex items-center gap-2 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={allowCrossCampus}
                  onChange={(e) => setAllowCrossCampus(e.target.checked)}
                  className="h-4 w-4 accent-[#2E3D28]"
                />
                <span>Allow both Intellect & Normal Engineering campuses</span>
              </label>
            </div>
          </section>

          {/* Event Roles & Responsibilities (Customizable, Not Fixed or Compulsory) */}
          <section className="rounded-3xl bg-[#F5F6F0] border border-[#2E3D28]/12 p-5 sm:p-6 space-y-4">
            <div>
              <h2 className="font-display text-lg font-semibold">
                3. Event Roles and Responsibilities
              </h2>
              <p className="text-xs text-[#2E3D28]/70">
                Customize roles for this event. Rename, remove, adjust counts, or add your own custom roles.
              </p>
            </div>

            <div className="space-y-2.5">
              {rolesDraft.map((role) => (
                <div
                  key={role.localId}
                  className="rounded-2xl bg-white border border-[#2E3D28]/12 p-3 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center"
                >
                  <input
                    type="text"
                    value={role.name}
                    onChange={(e) =>
                      setRolesDraft((prev) =>
                        prev.map((r) =>
                          r.localId === role.localId ? { ...r, name: e.target.value } : r
                        )
                      )
                    }
                    className="sm:col-span-4 min-h-[40px] rounded-xl bg-[#F5F6F0] border border-[#2E3D28]/10 px-3 text-sm font-medium"
                  />
                  <input
                    type="text"
                    value={role.description}
                    onChange={(e) =>
                      setRolesDraft((prev) =>
                        prev.map((r) =>
                          r.localId === role.localId ? { ...r, description: e.target.value } : r
                        )
                      )
                    }
                    className="sm:col-span-5 min-h-[40px] rounded-xl bg-[#F5F6F0] border border-[#2E3D28]/10 px-3 text-xs"
                  />
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={role.requiredCount}
                    onChange={(e) =>
                      setRolesDraft((prev) =>
                        prev.map((r) =>
                          r.localId === role.localId
                            ? { ...r, requiredCount: Math.max(1, Number(e.target.value)) }
                            : r
                        )
                      )
                    }
                    className="sm:col-span-2 min-h-[40px] rounded-xl bg-[#F5F6F0] border border-[#2E3D28]/10 px-2 text-sm font-mono text-center"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setRolesDraft((prev) => prev.filter((r) => r.localId !== role.localId))
                    }
                    aria-label={`Remove ${role.name}`}
                    className="sm:col-span-1 min-h-[40px] rounded-xl border border-red-900/20 text-red-900 flex items-center justify-center"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>

            <div className="pt-2 border-t border-[#2E3D28]/10 grid grid-cols-1 sm:grid-cols-12 gap-2.5">
              <input
                type="text"
                value={customRoleName}
                onChange={(e) => setCustomRoleName(e.target.value)}
                placeholder="Add custom role (e.g. Judge, Referee)"
                className="sm:col-span-4 min-h-[42px] rounded-xl bg-white border border-[#2E3D28]/15 px-3 text-sm"
              />
              <input
                type="text"
                value={customRoleDesc}
                onChange={(e) => setCustomRoleDesc(e.target.value)}
                placeholder="Role responsibilities"
                className="sm:col-span-5 min-h-[42px] rounded-xl bg-white border border-[#2E3D28]/15 px-3 text-sm"
              />
              <input
                type="number"
                min={1}
                value={customRoleCount}
                onChange={(e) => setCustomRoleCount(Number(e.target.value))}
                className="sm:col-span-1 min-h-[42px] rounded-xl bg-white border border-[#2E3D28]/15 px-2 text-sm font-mono text-center"
              />
              <button
                type="button"
                onClick={handleAddDraftRole}
                className="sm:col-span-2 min-h-[42px] rounded-xl bg-[#A9B887]/45 border border-[#2E3D28]/20 text-xs font-medium"
              >
                + Custom Role
              </button>
            </div>
          </section>

          <button
            type="submit"
            disabled={loading}
            className="w-full sm:w-auto min-h-[48px] px-8 py-3 rounded-xl bg-[#2E3D28] text-[#E8E9DF] font-semibold text-sm hover:bg-[#2E3D28]/90 disabled:opacity-60"
          >
            {loading
              ? 'Submitting...'
              : isReviewer
                ? 'Publish Official Event'
                : 'Submit Event for Admin Approval'}
          </button>
        </form>
      )}

      {/* MANAGE EVENTS TAB */}
      {tab === 'manage' && (
        <div className="space-y-6">
          {managedEvents.length === 0 ? (
            <div className="rounded-3xl bg-[#F5F6F0] border border-[#2E3D28]/12 p-8 text-center">
              <p className="font-display text-lg font-semibold">No Managed Events Yet</p>
              <p className="mt-1 text-sm text-[#2E3D28]/70">
                Create a new event to manage registrations, team roles, participation verification, and Event Drop Coins.
              </p>
              <button
                type="button"
                onClick={() => setTab('create')}
                className="mt-4 min-h-[44px] px-5 rounded-xl bg-[#2E3D28] text-[#E8E9DF] text-sm font-medium"
              >
                Create Your First Event
              </button>
            </div>
          ) : (
            <>
              <div className="rounded-3xl bg-[#F5F6F0] border border-[#2E3D28]/12 p-5">
                <label className="block text-xs font-medium mb-1.5">Select Event to Manage</label>
                <div className="flex flex-col sm:flex-row gap-3">
                  <select
                    value={activeManagedEvent?.id || ''}
                    onChange={(e) => setSelectedManageId(e.target.value)}
                    className="flex-1 min-h-[44px] rounded-xl bg-white border border-[#2E3D28]/15 px-3 text-sm font-medium"
                  >
                    {managedEvents.map((ev) => (
                      <option key={ev.id} value={ev.id}>
                        {ev.title} ({ev.approvalStatus} · {ev.eventStatus})
                      </option>
                    ))}
                  </select>
                  {activeManagedEvent && (
                    <button
                      type="button"
                      onClick={() => onOpenEvent(activeManagedEvent.id)}
                      className="min-h-[44px] px-4 rounded-xl bg-[#2E3D28] text-[#E8E9DF] text-xs font-medium whitespace-nowrap"
                    >
                      Open Roles & Details
                    </button>
                  )}
                </div>
              </div>

              {activeManagedEvent && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                  {/* Quick Event Controls */}
                  <div className="lg:col-span-5 rounded-3xl bg-[#F5F6F0] border border-[#2E3D28]/12 p-5 space-y-4">
                    <h3 className="font-display text-base font-semibold">
                      Event Status & Controls
                    </h3>
                    <div className="text-xs space-y-1 text-[#2E3D28]/75">
                      <p>
                        Approval: <strong className="text-[#2E3D28]">{activeManagedEvent.approvalStatus}</strong>
                      </p>
                      <p>
                        Status: <strong className="text-[#2E3D28]">{activeManagedEvent.eventStatus}</strong>
                      </p>
                      <p className="font-mono tabular-nums">
                        Registrations: {activeManagedEvent.registeredCount}/{activeManagedEvent.capacity}
                      </p>
                    </div>

                    <div className="space-y-3 pt-2 border-t border-[#2E3D28]/10">
                      <div>
                        <label className="block text-xs font-medium mb-1">
                          Venue (changing notifies participants)
                        </label>
                        <input
                          type="text"
                          value={editVenue}
                          onChange={(e) => setEditVenue(e.target.value)}
                          className="w-full min-h-[40px] rounded-xl bg-white border border-[#2E3D28]/15 px-3 text-sm"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-xs font-medium mb-1">Capacity</label>
                          <input
                            type="number"
                            value={editCapacity}
                            onChange={(e) => setEditCapacity(Number(e.target.value))}
                            className="w-full min-h-[40px] rounded-xl bg-white border border-[#2E3D28]/15 px-3 text-sm font-mono"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium mb-1">Deadline</label>
                          <input
                            type="datetime-local"
                            value={editDeadline}
                            onChange={(e) => setEditDeadline(e.target.value)}
                            className="w-full min-h-[40px] rounded-xl bg-white border border-[#2E3D28]/15 px-2 text-xs font-mono"
                          />
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          handleUpdateManagedEvent(
                            {
                              venue: editVenue,
                              capacity: editCapacity,
                              registrationDeadline: editDeadline,
                            },
                            'Event details updated.'
                          )
                        }
                        className="w-full min-h-[42px] rounded-xl bg-[#2E3D28] text-[#E8E9DF] text-xs font-medium"
                      >
                        Save Venue & Capacity Updates
                      </button>
                    </div>

                    <div className="pt-3 border-t border-[#2E3D28]/10 grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          handleUpdateManagedEvent(
                            {
                              registrationManuallyClosed:
                                !activeManagedEvent.registrationManuallyClosed,
                            },
                            activeManagedEvent.registrationManuallyClosed
                              ? 'Registration reopened.'
                              : 'Registration closed.'
                          )
                        }
                        className="min-h-[40px] px-3 rounded-xl bg-white border border-[#2E3D28]/15 text-xs font-medium"
                      >
                        {activeManagedEvent.registrationManuallyClosed
                          ? 'Reopen Registration'
                          : 'Close Registration'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleUpdateManagedEvent(
                            { eventStatus: 'completed' },
                            'Event marked as completed.'
                          )
                        }
                        className="min-h-[40px] px-3 rounded-xl bg-[#A9B887]/40 border border-[#2E3D28]/15 text-xs font-medium"
                      >
                        Mark Completed
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleUpdateManagedEvent(
                            { eventStatus: 'cancelled' },
                            'Event cancelled and all participants notified.'
                          )
                        }
                        className="col-span-2 min-h-[40px] px-3 rounded-xl bg-red-900/10 border border-red-900/20 text-xs font-medium text-red-950"
                      >
                        Cancel Event (Send Critical Alert)
                      </button>
                    </div>
                  </div>

                  {/* Participant Verification & Event Drop Coins Awarding */}
                  <div className="lg:col-span-7 rounded-3xl bg-[#F5F6F0] border border-[#2E3D28]/12 p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h3 className="font-display text-base font-semibold inline-flex items-center gap-2">
                          <Users className="h-4 w-4" aria-hidden="true" />
                          <span>Participants, Verification & Coins</span>
                        </h3>
                        <p className="text-xs text-[#2E3D28]/70">
                          Verify attendance to update profile counts and award{' '}
                          {formatCoins(activeManagedEvent.participationCoins)} participation coins.
                        </p>
                      </div>
                      {participants.some((p) => !p.participationVerified) && (
                        <button
                          type="button"
                          onClick={() =>
                            handleVerifyParticipation(
                              participants
                                .filter((p) => !p.participationVerified)
                                .map((p) => p.userId)
                            )
                          }
                          className="min-h-[40px] px-3.5 rounded-xl bg-[#2E3D28] text-[#E8E9DF] text-xs font-medium inline-flex items-center gap-1.5"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Verify All Remaining</span>
                        </button>
                      )}
                    </div>

                    {participants.length === 0 ? (
                      <p className="text-sm text-[#2E3D28]/70 py-4">
                        No registered participants yet.
                      </p>
                    ) : (
                      <div className="divide-y divide-[#2E3D28]/10">
                        {participants.map((p) => (
                          <div
                            key={p.id}
                            className="py-3 flex flex-wrap items-center justify-between gap-3"
                          >
                            <div>
                              <p className="text-sm font-semibold">
                                {p.userName}{' '}
                                <span className="font-mono text-xs text-[#2E3D28]/70">
                                  ({p.userRegisterNumber})
                                </span>
                              </p>
                              <p className="text-xs text-[#2E3D28]/70">
                                {p.userDepartment} · {p.userYear} Year ·{' '}
                                {p.participationVerified ? 'Verified' : 'Registered'}
                                {p.winnerAwarded ? ' · Winner Awarded' : ''}
                              </p>
                            </div>
                            <div className="flex flex-wrap gap-2">
                              {!p.participationVerified && (
                                <button
                                  type="button"
                                  onClick={() => handleVerifyParticipation([p.userId])}
                                  className="min-h-[36px] px-3 rounded-lg bg-[#2E3D28] text-[#E8E9DF] text-xs font-medium inline-flex items-center gap-1"
                                >
                                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                                  <span>Verify + {formatCoins(activeManagedEvent.participationCoins)}</span>
                                </button>
                              )}
                              {!p.winnerAwarded && (
                                <button
                                  type="button"
                                  onClick={() => handleAwardWinner(p.userId)}
                                  className="min-h-[36px] px-3 rounded-lg bg-[#A9B887]/45 border border-[#2E3D28]/20 text-xs font-medium inline-flex items-center gap-1"
                                >
                                  <Award className="h-3.5 w-3.5" aria-hidden="true" />
                                  <span>Award Winner ({formatCoins(activeManagedEvent.winnerCoins)})</span>
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* APPROVAL QUEUE TAB */}
      {tab === 'approvals' && isReviewer && (
        <section className="rounded-3xl bg-[#F5F6F0] border border-[#2E3D28]/12 p-5 sm:p-6 space-y-4">
          <h2 className="font-display text-lg font-semibold">
            Event Publication Approval Queue
          </h2>
          {pendingEvents.length === 0 ? (
            <p className="text-sm text-[#2E3D28]/70">
              All submitted events have been reviewed.
            </p>
          ) : (
            <div className="space-y-3">
              {pendingEvents.map((ev) => (
                <div
                  key={ev.id}
                  className="rounded-2xl bg-white border border-[#2E3D28]/12 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div>
                    <p className="text-xs text-[#2E3D28]/65">
                      {ev.category} · Submitted by {ev.organizerName} ({ev.organizingCommunity})
                    </p>
                    <h3 className="font-display font-semibold text-base mt-0.5">{ev.title}</h3>
                    <p className="text-xs font-mono text-[#2E3D28]/75 mt-1">
                      {ev.eventDate} · {ev.venue} · Capacity {ev.capacity}
                    </p>
                  </div>
                  <div className="flex gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleApprovalDecision(ev.id, 'approved')}
                      className="min-h-[40px] px-4 rounded-xl bg-[#2E3D28] text-[#E8E9DF] text-xs font-medium"
                    >
                      Approve & Publish
                    </button>
                    <button
                      type="button"
                      onClick={() => handleApprovalDecision(ev.id, 'rejected')}
                      className="min-h-[40px] px-4 rounded-xl bg-red-900/10 text-red-950 text-xs font-medium"
                    >
                      Reject
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* ADMIN DEPARTMENTS & ROLES TAB */}
      {tab === 'admin' && isAdmin && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Manage Campus Departments */}
          <section className="rounded-3xl bg-[#F5F6F0] border border-[#2E3D28]/12 p-5 sm:p-6 space-y-4">
            <h2 className="font-display text-lg font-semibold inline-flex items-center gap-2">
              <Building2 className="h-5 w-5" aria-hidden="true" />
              <span>Campus Categories & Departments</span>
            </h2>
            <form onSubmit={handleAddDepartment} className="space-y-2.5">
              <select
                value={newDeptCampus}
                onChange={(e) => setNewDeptCampus(e.target.value as CampusCategory)}
                className="w-full min-h-[42px] rounded-xl bg-white border border-[#2E3D28]/15 px-3 text-sm"
              >
                <option value="Intellect Engineering">Intellect Engineering</option>
                <option value="Normal Engineering">Normal Engineering</option>
              </select>
              <div className="flex gap-2">
                <input
                  type="text"
                  required
                  value={newDeptName}
                  onChange={(e) => setNewDeptName(e.target.value)}
                  placeholder="Department name"
                  className="flex-1 min-h-[42px] rounded-xl bg-white border border-[#2E3D28]/15 px-3 text-sm"
                />
                <input
                  type="text"
                  value={newDeptCode}
                  onChange={(e) => setNewDeptCode(e.target.value)}
                  placeholder="Code"
                  className="w-24 min-h-[42px] rounded-xl bg-white border border-[#2E3D28]/15 px-3 text-sm font-mono"
                />
                <button
                  type="submit"
                  className="min-h-[42px] px-4 rounded-xl bg-[#2E3D28] text-[#E8E9DF] text-xs font-medium"
                >
                  Add
                </button>
              </div>
            </form>

            <div className="divide-y divide-[#2E3D28]/10 max-h-96 overflow-y-auto">
              {departments.map((d) => (
                <div key={d.id} className="py-2.5 flex items-center justify-between gap-2 text-sm">
                  <div>
                    <p className="font-medium">
                      {d.name}{' '}
                      <span className="font-mono text-xs text-[#2E3D28]/65">({d.code})</span>
                    </p>
                    <p className="text-xs text-[#2E3D28]/65">{d.campusCategory}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteDepartment(d.id)}
                    aria-label={`Delete ${d.name}`}
                    className="p-2 text-red-900 hover:bg-red-50 rounded-lg"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          </section>

          {/* Manage User Account Roles */}
          <section className="rounded-3xl bg-[#F5F6F0] border border-[#2E3D28]/12 p-5 sm:p-6 space-y-4">
            <h2 className="font-display text-lg font-semibold inline-flex items-center gap-2">
              <Coins className="h-5 w-5" aria-hidden="true" />
              <span>User Roles & Organizer Permissions</span>
            </h2>
            {allUsers.length === 0 ? (
              <p className="text-sm text-[#2E3D28]/70">No other registered users yet.</p>
            ) : (
              <div className="divide-y divide-[#2E3D28]/10 max-h-[460px] overflow-y-auto">
                {allUsers.map((u) => (
                  <div
                    key={u.id}
                    className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold truncate">
                        {u.name}{' '}
                        {u.organizerRequestPending ? '· Requested Organizer Access' : ''}
                      </p>
                      <p className="text-xs text-[#2E3D28]/70 truncate">
                        {u.department} · {u.registerNumber}
                      </p>
                      {u.organizerRequestNote && (
                        <p className="text-xs text-[#2E3D28]/80 italic">
                          &ldquo;{u.organizerRequestNote}&rdquo;
                        </p>
                      )}
                    </div>
                    <select
                      value={u.role}
                      onChange={(e) => handleUpdateUserRole(u.id, e.target.value as UserRole)}
                      className="min-h-[38px] rounded-lg bg-white border border-[#2E3D28]/15 px-2.5 text-xs font-medium"
                    >
                      <option value="Student">Student</option>
                      <option value="Event Manager">Event Manager</option>
                      <option value="Student Community Head">Student Community Head</option>
                      <option value="Faculty Coordinator">Faculty Coordinator</option>
                      <option value="College Administrator">College Administrator</option>
                    </select>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
