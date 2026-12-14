import React, { useEffect, useState } from 'react';
import {
  Calendar,
  Clock,
  Coins,
  MapPin,
  MessageSquare,
  Plus,
  Trash2,
  UserCheck,
  UserMinus,
  Users,
  X,
} from 'lucide-react';
import { apiRequest, formatCoins } from '../lib/api';
import { EventItem, PublicUserProfile } from '../types';
import { EventPoster, UserAvatar } from './EventPoster';

interface EventDetailModalProps {
  eventId: string;
  user: PublicUserProfile;
  onClose: () => void;
  onEventUpdated: () => Promise<void>;
  onOpenGroupByEvent: (eventId: string) => void;
}

export function EventDetailModal({
  eventId,
  user,
  onClose,
  onEventUpdated,
  onOpenGroupByEvent,
}: EventDetailModalProps) {
  const [event, setEvent] = useState<EventItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [activeTab, setActiveTab] = useState<'details' | 'roles'>('details');

  // Role management state for organizers / event managers
  const [assignableUsers, setAssignableUsers] = useState<PublicUserProfile[]>([]);
  const [newRoleName, setNewRoleName] = useState('');
  const [newRoleDesc, setNewRoleDesc] = useState('');
  const [newRoleCount, setNewRoleCount] = useState(2);
  const [selectedAssigneeByRole, setSelectedAssigneeByRole] = useState<Record<string, string>>({});
  const [editingRoleId, setEditingRoleId] = useState<string | null>(null);
  const [editingRoleName, setEditingRoleName] = useState('');

  const canManageRoles =
    user.role === 'College Administrator' ||
    user.role === 'Faculty Coordinator' ||
    (event && event.organizerId === user.id) ||
    (event?.myAssignedRoles?.some((r) => r.roleName.toLowerCase().includes('event manager')) ??
      false) ||
    (user.role === 'Student Community Head' && event?.isSample);

  async function loadDetail() {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest<{ event: EventItem }>(`/api/events/${eventId}`);
      setEvent(res.event);
    } catch (err: any) {
      setError(err.message || 'Could not load event.');
    } finally {
      setLoading(false);
    }
  }

  async function loadAssignableUsers() {
    try {
      const res = await apiRequest<{ users: PublicUserProfile[] }>('/api/admin/users');
      setAssignableUsers(res.users);
    } catch {
      // Non-organizers do not need full user list
    }
  }

  useEffect(() => {
    loadDetail();
  }, [eventId]);

  useEffect(() => {
    if (canManageRoles) {
      loadAssignableUsers();
    }
  }, [canManageRoles, event?.id]);

  async function handleRegister() {
    if (!event) return;
    setActionLoading(true);
    setError('');
    setConfirmation('');
    try {
      const res = await apiRequest<{ event: EventItem; message: string }>(
        `/api/events/${event.id}/register`,
        { method: 'POST' }
      );
      setEvent(res.event);
      setConfirmation(
        `${res.message} Your saved profile (${user.name} · ${user.registerNumber} · ${user.department}) was used automatically.`
      );
      await onEventUpdated();
    } catch (err: any) {
      setError(err.message || 'Could not complete registration.');
    } finally {
      setActionLoading(false);
    }
  }

  async function handleCancelRegistration() {
    if (!event) return;
    setActionLoading(true);
    setError('');
    try {
      const res = await apiRequest<{ event: EventItem }>(
        `/api/events/${event.id}/cancel-registration`,
        { method: 'POST' }
      );
      setEvent(res.event);
      setConfirmation('Your registration was cancelled and the seat has been released.');
      await onEventUpdated();
    } catch (err: any) {
      setError(err.message || 'Could not cancel registration.');
    } finally {
      setActionLoading(false);
    }
  }

  async function handleAddRole(e: React.FormEvent) {
    e.preventDefault();
    if (!event || !newRoleName.trim()) return;
    setActionLoading(true);
    setError('');
    try {
      const res = await apiRequest<{ event: EventItem }>(`/api/events/${event.id}/roles`, {
        method: 'POST',
        body: {
          name: newRoleName.trim(),
          description: newRoleDesc.trim(),
          requiredCount: newRoleCount,
        },
      });
      setEvent(res.event);
      setNewRoleName('');
      setNewRoleDesc('');
      setNewRoleCount(2);
      await onEventUpdated();
    } catch (err: any) {
      setError(err.message || 'Failed to add role.');
    } finally {
      setActionLoading(false);
    }
  }

  async function handleUpdateRole(roleId: string, name: string, requiredCount: number, description: string) {
    if (!event) return;
    try {
      const res = await apiRequest<{ event: EventItem }>(
        `/api/events/${event.id}/roles/${roleId}`,
        {
          method: 'PATCH',
          body: { name, requiredCount, description },
        }
      );
      setEvent(res.event);
      await onEventUpdated();
    } catch (err: any) {
      setError(err.message || 'Failed to update role.');
    }
  }

  async function handleDeleteRole(roleId: string) {
    if (!event) return;
    try {
      const res = await apiRequest<{ event: EventItem }>(
        `/api/events/${event.id}/roles/${roleId}`,
        { method: 'DELETE' }
      );
      setEvent(res.event);
      await onEventUpdated();
    } catch (err: any) {
      setError(err.message || 'Failed to remove role.');
    }
  }

  async function handleAssignStudent(roleId: string) {
    if (!event) return;
    const targetUserId = selectedAssigneeByRole[roleId];
    if (!targetUserId) return;
    setError('');
    try {
      const res = await apiRequest<{ event: EventItem }>(
        `/api/events/${event.id}/roles/${roleId}/assign`,
        {
          method: 'POST',
          body: { userId: targetUserId },
        }
      );
      setEvent(res.event);
      await onEventUpdated();
    } catch (err: any) {
      setError(err.message || 'Could not assign student.');
    }
  }

  async function handleUnassignStudent(roleId: string, targetUserId: string) {
    if (!event) return;
    try {
      const res = await apiRequest<{ event: EventItem }>(
        `/api/events/${event.id}/roles/${roleId}/assign/${targetUserId}`,
        { method: 'DELETE' }
      );
      setEvent(res.event);
      await onEventUpdated();
    } catch (err: any) {
      setError(err.message || 'Could not remove assignment.');
    }
  }

  const isClosed =
    event?.registrationStatus === 'Registration Closed' ||
    event?.registrationStatus === 'Event Full';

  return (
    <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-6">
      <div className="w-full max-w-4xl max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[#E8E9DF] text-[#2E3D28] border border-[#2E3D28]/15 shadow-2xl">
        {/* Sticky Modal Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between gap-4 bg-[#E8E9DF]/95 backdrop-blur-md px-5 py-3.5 border-b border-[#2E3D28]/12">
          <div className="min-w-0">
            <p className="text-xs text-[#2E3D28]/65 truncate">
              {event ? `${event.category} · ${event.organizingCommunity}` : 'Event Details'}
            </p>
            <h2 className="font-display text-base font-bold truncate">
              {event?.title || 'Loading event...'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close event details"
            className="min-h-[44px] min-w-[44px] rounded-full bg-[#F5F6F0] border border-[#2E3D28]/12 flex items-center justify-center hover:bg-[#A9B887]/35"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {loading && !event ? (
          <div className="p-8 text-sm text-[#2E3D28]/70">Loading event details...</div>
        ) : !event ? (
          <div className="p-8 text-sm text-red-900">{error || 'Event unavailable.'}</div>
        ) : (
          <div className="p-5 sm:p-7 space-y-6">
            {/* Poster & Core Overview */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-stretch">
              <div className="md:col-span-5 rounded-2xl overflow-hidden bg-[#2E3D28]/10 aspect-[4/3] md:aspect-auto">
                <EventPoster
                  src={event.posterUrl}
                  title={event.title}
                  category={event.category}
                  className="h-full w-full"
                />
              </div>

              <div className="md:col-span-7 rounded-2xl bg-[#F5F6F0] border border-[#2E3D28]/12 p-5 flex flex-col justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#2E3D28]/75">
                    <span className="font-semibold text-[#2E3D28]">
                      {event.registrationStatus}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{event.isSample ? 'Sample Event' : 'Official Campus Event'}</span>
                    <span aria-hidden="true">·</span>
                    <span>{event.campusCategory}</span>
                  </div>

                  <h1 className="mt-2 font-display text-2xl font-bold leading-tight text-balance">
                    {event.title}
                  </h1>
                  <p className="mt-2 text-sm text-[#2E3D28]/80 leading-relaxed">
                    {event.description}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3 pt-3 border-t border-[#2E3D28]/10 text-xs">
                  <div className="flex items-start gap-2">
                    <Calendar className="h-4 w-4 shrink-0 mt-0.5 text-[#2E3D28]/70" />
                    <div>
                      <p className="text-[#2E3D28]/60">Date & Time (IST)</p>
                      <p className="font-mono font-medium tabular-nums">
                        {event.eventDate} · {event.startTime}–{event.endTime}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-start gap-2">
                    <MapPin className="h-4 w-4 shrink-0 mt-0.5 text-[#2E3D28]/70" />
                    <div>
                      <p className="text-[#2E3D28]/60">Venue</p>
                      <p className="font-medium">{event.venue}</p>
                    </div>
                  </div>
                  <div className="flex items-start gap-2">
                    <Users className="h-4 w-4 shrink-0 mt-0.5 text-[#2E3D28]/70" />
                    <div>
                      <p className="text-[#2E3D28]/60">Seats</p>
                      <p className="font-mono font-medium tabular-nums">
                        {event.registeredCount}/{event.capacity} registered ·{' '}
                        {event.availableSeats} left
                      </p>
                    </div>
                  </div>
                  <div className="flex items-start gap-2">
                    <Clock className="h-4 w-4 shrink-0 mt-0.5 text-[#2E3D28]/70" />
                    <div>
                      <p className="text-[#2E3D28]/60">Registration Deadline</p>
                      <p className="font-mono font-medium tabular-nums">
                        {event.registrationDeadline.replace('T', ' ')} IST
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Assigned Student Role Banner */}
            {event.myAssignedRoles && event.myAssignedRoles.length > 0 && (
              <div className="rounded-2xl bg-[#A9B887]/35 border border-[#2E3D28]/20 p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-[#2E3D28]/75">
                  Your Assigned Team Role
                </p>
                <div className="mt-1.5 space-y-1">
                  {event.myAssignedRoles.map((r) => (
                    <div key={r.roleId} className="text-sm">
                      <span className="font-semibold">{r.roleName}</span>
                      {r.description && (
                        <span className="text-[#2E3D28]/80"> — {r.description}</span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {confirmation && (
              <div className="rounded-2xl bg-[#A9B887]/35 border border-[#2E3D28]/25 px-4 py-3 text-sm text-[#2E3D28]">
                {confirmation}
              </div>
            )}
            {error && (
              <div className="rounded-2xl bg-red-900/10 border border-red-900/25 px-4 py-3 text-sm text-red-950">
                {error}
              </div>
            )}

            {/* Primary Registration Action Strip */}
            <div className="rounded-2xl bg-[#F5F6F0] border border-[#2E3D28]/12 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              {event.isRegisteredByMe ? (
                <>
                  <div>
                    <p className="text-sm font-semibold">
                      You are registered as {user.name} ({user.registerNumber})
                    </p>
                    <p className="text-xs text-[#2E3D28]/70 mt-0.5">
                      {event.myRegistration?.participationVerified
                        ? 'Participation verified and Event Drop Coins credited.'
                        : 'You are enrolled in the automatic event group and 3-stage reminders.'}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenGroupByEvent(event.id)}
                      className="min-h-[44px] px-4 py-2 rounded-xl bg-[#2E3D28] text-[#E8E9DF] text-sm font-medium inline-flex items-center gap-2"
                    >
                      <MessageSquare className="h-4 w-4" aria-hidden="true" />
                      <span>Open Event Group</span>
                    </button>
                    {!event.myRegistration?.participationVerified && (
                      <button
                        type="button"
                        onClick={handleCancelRegistration}
                        disabled={actionLoading}
                        className="min-h-[44px] px-4 py-2 rounded-xl bg-white border border-[#2E3D28]/20 text-sm font-medium"
                      >
                        Cancel Registration
                      </button>
                    )}
                  </div>
                </>
              ) : isClosed ? (
                <div className="w-full text-center sm:text-left">
                  <p className="text-sm font-semibold text-red-950">
                    Sorry! Registration for this event has been closed.
                  </p>
                  <p className="text-xs text-[#2E3D28]/70 mt-0.5">
                    {event.registrationStatus === 'Event Full'
                      ? 'All available seats have been filled.'
                      : 'The registration deadline has passed or registration was closed by the organizer.'}
                  </p>
                </div>
              ) : (
                <>
                  <div>
                    <p className="text-sm font-semibold">
                      Instant Registration · {user.name} ({user.registerNumber})
                    </p>
                    <p className="text-xs text-[#2E3D28]/70 mt-0.5">
                      Uses your saved {user.department} ({user.academicYear} Year) profile automatically.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleRegister}
                    disabled={actionLoading}
                    className="min-h-[48px] px-6 py-2.5 rounded-xl bg-[#2E3D28] text-[#E8E9DF] text-sm font-semibold hover:bg-[#2E3D28]/90 whitespace-nowrap disabled:opacity-60"
                  >
                    {actionLoading ? 'Registering...' : 'Register Now'}
                  </button>
                </>
              )}
            </div>

            {/* Detail / Role Management Sub-Tabs */}
            <div className="flex items-center gap-1 p-1 rounded-xl bg-[#F5F6F0] border border-[#2E3D28]/12 w-fit">
              <button
                type="button"
                onClick={() => setActiveTab('details')}
                className={`min-h-[40px] px-4 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                  activeTab === 'details'
                    ? 'bg-[#2E3D28] text-[#E8E9DF]'
                    : 'text-[#2E3D28]/75 hover:text-[#2E3D28]'
                }`}
              >
                Guidelines & Organizer
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('roles')}
                className={`min-h-[40px] px-4 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                  activeTab === 'roles'
                    ? 'bg-[#2E3D28] text-[#E8E9DF]'
                    : 'text-[#2E3D28]/75 hover:text-[#2E3D28]'
                }`}
              >
                Event Roles & Team ({event.roles?.length || 0})
              </button>
            </div>

            {activeTab === 'details' ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="rounded-2xl bg-[#F5F6F0] border border-[#2E3D28]/12 p-5 space-y-4">
                  <div>
                    <h3 className="font-display text-base font-semibold">Eligibility</h3>
                    <p className="mt-1 text-sm text-[#2E3D28]/80">{event.eligibilityText}</p>
                    <p className="mt-1.5 text-xs text-[#2E3D28]/70">
                      Years: {event.eligibleYears.join(', ')} ·{' '}
                      {event.allowCrossDepartment
                        ? 'Cross-department participation open'
                        : `${event.department} only`}
                    </p>
                  </div>
                  <div className="pt-4 border-t border-[#2E3D28]/10">
                    <h3 className="font-display text-base font-semibold">
                      Rules and Guidelines
                    </h3>
                    <p className="mt-1.5 text-sm text-[#2E3D28]/80 whitespace-pre-line leading-relaxed">
                      {event.rulesAndGuidelines}
                    </p>
                  </div>
                </div>

                <div className="rounded-2xl bg-[#F5F6F0] border border-[#2E3D28]/12 p-5 space-y-4">
                  <div>
                    <h3 className="font-display text-base font-semibold">Organizer Details</h3>
                    <p className="mt-1 text-sm font-medium">{event.organizingCommunity}</p>
                    <p className="text-sm text-[#2E3D28]/80">{event.organizerName}</p>
                    <p className="text-xs font-mono text-[#2E3D28]/70 mt-0.5">
                      {event.organizerContact || 'Campus Event Coordinator'}
                    </p>
                  </div>
                  <div className="pt-4 border-t border-[#2E3D28]/10">
                    <h3 className="font-display text-base font-semibold inline-flex items-center gap-1.5">
                      <Coins className="h-4 w-4" aria-hidden="true" />
                      <span>Event Drop Coins Recognition</span>
                    </h3>
                    <div className="mt-2 grid grid-cols-2 gap-3 text-sm">
                      <div className="rounded-xl bg-[#E8E9DF] p-3">
                        <p className="text-xs text-[#2E3D28]/65">Participation</p>
                        <p className="font-mono font-semibold tabular-nums mt-0.5">
                          +{formatCoins(event.participationCoins)}
                        </p>
                      </div>
                      <div className="rounded-xl bg-[#E8E9DF] p-3">
                        <p className="text-xs text-[#2E3D28]/65">Winner Award</p>
                        <p className="font-mono font-semibold tabular-nums mt-0.5">
                          +{formatCoins(event.winnerCoins)}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              /* Role Management Dashboard */
              <div className="space-y-4">
                <div className="rounded-2xl bg-[#F5F6F0] border border-[#2E3D28]/12 p-5">
                  <h3 className="font-display text-base font-semibold">
                    Role Management Dashboard
                  </h3>
                  <p className="text-xs text-[#2E3D28]/70 mt-0.5">
                    Every event defines its own flexible team roles, vacancies, and responsibilities.
                  </p>

                  {canManageRoles && (
                    <form
                      onSubmit={handleAddRole}
                      className="mt-4 pt-4 border-t border-[#2E3D28]/10 grid grid-cols-1 sm:grid-cols-12 gap-2.5"
                    >
                      <input
                        type="text"
                        required
                        value={newRoleName}
                        onChange={(e) => setNewRoleName(e.target.value)}
                        placeholder="Custom role (e.g. Judge, Referee)"
                        className="sm:col-span-4 min-h-[42px] rounded-xl bg-white border border-[#2E3D28]/15 px-3 text-sm"
                      />
                      <input
                        type="text"
                        value={newRoleDesc}
                        onChange={(e) => setNewRoleDesc(e.target.value)}
                        placeholder="Role responsibilities..."
                        className="sm:col-span-5 min-h-[42px] rounded-xl bg-white border border-[#2E3D28]/15 px-3 text-sm"
                      />
                      <input
                        type="number"
                        min={1}
                        max={100}
                        value={newRoleCount}
                        onChange={(e) => setNewRoleCount(Number(e.target.value))}
                        className="sm:col-span-1 min-h-[42px] rounded-xl bg-white border border-[#2E3D28]/15 px-2 text-sm font-mono text-center"
                      />
                      <button
                        type="submit"
                        disabled={actionLoading}
                        className="sm:col-span-2 min-h-[42px] rounded-xl bg-[#2E3D28] text-[#E8E9DF] text-xs font-medium inline-flex items-center justify-center gap-1"
                      >
                        <Plus className="h-4 w-4" aria-hidden="true" />
                        <span>Add Role</span>
                      </button>
                    </form>
                  )}
                </div>

                {(!event.roles || event.roles.length === 0) ? (
                  <p className="text-sm text-[#2E3D28]/70">No team roles configured for this event.</p>
                ) : (
                  <div className="space-y-3">
                    {event.roles.map((role) => {
                      const assignedCount = role.assignments.length;
                      const vacancies = Math.max(0, role.requiredCount - assignedCount);
                      return (
                        <div
                          key={role.id}
                          className="rounded-2xl bg-[#F5F6F0] border border-[#2E3D28]/12 p-4 sm:p-5 space-y-3"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="flex-1 min-w-[200px]">
                              {editingRoleId === role.id ? (
                                <form
                                  onSubmit={(e) => {
                                    e.preventDefault();
                                    if (editingRoleName.trim()) {
                                      handleUpdateRole(
                                        role.id,
                                        editingRoleName.trim(),
                                        role.requiredCount,
                                        role.description
                                      );
                                      setEditingRoleId(null);
                                    }
                                  }}
                                  className="flex flex-wrap items-center gap-2"
                                >
                                  <input
                                    type="text"
                                    value={editingRoleName}
                                    onChange={(e) => setEditingRoleName(e.target.value)}
                                    className="min-h-[36px] rounded-lg bg-white border border-[#2E3D28]/25 px-2.5 text-sm font-medium"
                                    autoFocus
                                  />
                                  <button
                                    type="submit"
                                    className="min-h-[36px] px-3 rounded-lg bg-[#2E3D28] text-[#E8E9DF] text-xs font-medium"
                                  >
                                    Save
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingRoleId(null)}
                                    className="min-h-[36px] px-2.5 rounded-lg bg-white border border-[#2E3D28]/15 text-xs"
                                  >
                                    Cancel
                                  </button>
                                </form>
                              ) : (
                                <div className="flex flex-wrap items-center gap-2">
                                  <h4 className="font-display font-semibold text-base">
                                    {role.name}
                                  </h4>
                                  <span className="text-xs font-mono tabular-nums text-[#2E3D28]/75">
                                    {assignedCount}/{role.requiredCount} assigned · {vacancies}{' '}
                                    {vacancies === 1 ? 'vacancy' : 'vacancies'}
                                  </span>
                                </div>
                              )}
                              <p className="mt-1 text-sm text-[#2E3D28]/75">
                                {role.description || 'Event team support role.'}
                              </p>
                            </div>

                            {canManageRoles && (
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingRoleId(role.id);
                                    setEditingRoleName(role.name);
                                  }}
                                  className="min-h-[36px] px-2.5 rounded-lg bg-white border border-[#2E3D28]/15 text-xs font-medium"
                                >
                                  Rename
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleUpdateRole(
                                      role.id,
                                      role.name,
                                      role.requiredCount + 1,
                                      role.description
                                    )
                                  }
                                  className="min-h-[36px] px-2.5 rounded-lg bg-white border border-[#2E3D28]/15 text-xs font-mono"
                                  title="Increase required members"
                                >
                                  +1 Slot
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteRole(role.id)}
                                  aria-label={`Remove ${role.name}`}
                                  className="min-h-[36px] min-w-[36px] rounded-lg bg-white border border-red-900/20 text-red-900 flex items-center justify-center"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            )}
                          </div>

                          {/* Assigned Members */}
                          {role.assignments.length > 0 && (
                            <div className="flex flex-wrap gap-2 pt-2 border-t border-[#2E3D28]/10">
                              {role.assignments.map((a) => (
                                <div
                                  key={a.id}
                                  className="inline-flex items-center gap-2 rounded-xl bg-white border border-[#2E3D28]/12 px-2.5 py-1.5 text-xs"
                                >
                                  <UserAvatar
                                    src={a.userAvatar}
                                    name={a.userName || 'Member'}
                                    size="sm"
                                  />
                                  <span>
                                    {a.userName}{' '}
                                    {a.userDepartment ? `· ${a.userDepartment}` : ''}
                                  </span>
                                  {canManageRoles && (
                                    <button
                                      type="button"
                                      onClick={() => handleUnassignStudent(role.id, a.userId)}
                                      aria-label={`Unassign ${a.userName}`}
                                      className="p-1 text-red-900 hover:bg-red-50 rounded"
                                    >
                                      <UserMinus className="h-3.5 w-3.5" />
                                    </button>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}

                          {/* Assign Student Control for Organizers */}
                          {canManageRoles && assignableUsers.length > 0 && (
                            <div className="flex flex-wrap items-center gap-2 pt-2">
                              <select
                                value={selectedAssigneeByRole[role.id] || ''}
                                onChange={(e) =>
                                  setSelectedAssigneeByRole((prev) => ({
                                    ...prev,
                                    [role.id]: e.target.value,
                                  }))
                                }
                                className="flex-1 min-w-[200px] min-h-[40px] rounded-xl bg-white border border-[#2E3D28]/15 px-3 text-xs"
                              >
                                <option value="">Select student or team member to assign...</option>
                                {assignableUsers.map((u) => (
                                  <option key={u.id} value={u.id}>
                                    {u.name} · {u.department} ({u.academicYear})
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                onClick={() => handleAssignStudent(role.id)}
                                disabled={!selectedAssigneeByRole[role.id]}
                                className="min-h-[40px] px-3.5 rounded-xl bg-[#A9B887]/45 border border-[#2E3D28]/20 text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-50"
                              >
                                <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Assign Member</span>
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
