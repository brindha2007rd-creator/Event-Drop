import React, { useMemo, useRef, useState } from 'react';
import {
  Bell,
  Camera,
  Check,
  Coins,
  ImagePlus,
  LogOut,
  Shield,
  CalendarClock,
} from 'lucide-react';
import { apiRequest, fileToOptimizedDataUrl, formatCoins } from '../lib/api';
import {
  AcademicYear,
  CampusCategory,
  Department,
  EVENT_CATEGORIES,
  EventCategory,
  EventItem,
  EventReminder,
  NotificationItem,
  PublicUserProfile,
} from '../types';
import { UserAvatar } from './EventPoster';

interface ProfileAndAlertsViewProps {
  user: PublicUserProfile;
  departments: Department[];
  events: EventItem[];
  notifications: NotificationItem[];
  reminders: EventReminder[];
  onUserUpdated: (user: PublicUserProfile) => void;
  onRefreshData: () => Promise<void>;
  onOpenEvent: (eventId: string) => void;
  onLogout: () => void;
}

export function ProfileAndAlertsView({
  user,
  departments,
  events,
  notifications,
  reminders,
  onUserUpdated,
  onRefreshData,
  onOpenEvent,
  onLogout,
}: ProfileAndAlertsViewProps) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(user.name);
  const [campusCategory, setCampusCategory] = useState<CampusCategory>(user.campusCategory);
  const [department, setDepartment] = useState(user.department);
  const [academicYear, setAcademicYear] = useState<AcademicYear>(user.academicYear);
  const [interests, setInterests] = useState<EventCategory[]>(user.interests);
  const [reminderPref, setReminderPref] = useState(user.reminderNotificationsEnabled);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const [orgRequestNote, setOrgRequestNote] = useState('');

  const galleryRef = useRef<HTMLInputElement | null>(null);
  const cameraRef = useRef<HTMLInputElement | null>(null);

  const filteredDepts = useMemo(
    () => departments.filter((d) => d.campusCategory === campusCategory),
    [departments, campusCategory]
  );

  const activeDepartment = useMemo(() => {
    if (filteredDepts.some((d) => d.name === department)) return department;
    return filteredDepts[0]?.name || department;
  }, [filteredDepts, department]);

  const upcomingRegistered = useMemo(
    () =>
      events.filter(
        (e) =>
          e.isRegisteredByMe &&
          e.eventStatus !== 'completed' &&
          e.eventStatus !== 'cancelled'
      ),
    [events]
  );

  const pastParticipated = useMemo(
    () =>
      events.filter(
        (e) =>
          e.isRegisteredByMe &&
          (e.myRegistration?.participationVerified || e.eventStatus === 'completed') &&
          e.eventStatus !== 'cancelled'
      ),
    [events]
  );

  async function handleAvatarChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    try {
      const dataUrl = await fileToOptimizedDataUrl(file, 640);
      const res = await apiRequest<{ user: PublicUserProfile }>('/api/me', {
        method: 'PATCH',
        body: { avatarDataUrl: dataUrl },
      });
      onUserUpdated(res.user);
      setFeedback('Profile picture updated.');
    } catch (err: any) {
      setError(err.message || 'Could not update picture.');
    }
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError('');
    setFeedback('');
    try {
      const res = await apiRequest<{ user: PublicUserProfile }>('/api/me', {
        method: 'PATCH',
        body: {
          name,
          campusCategory,
          department: activeDepartment,
          academicYear,
          interests,
          reminderNotificationsEnabled: reminderPref,
        },
      });
      onUserUpdated(res.user);
      setEditing(false);
      setFeedback('Profile saved.');
    } catch (err: any) {
      setError(err.message || 'Could not save profile.');
    } finally {
      setSaving(false);
    }
  }

  async function handleRsvp(reminderId: string, response: 'YES! 🎉' | "CAN'T WAIT! 💚") {
    setError('');
    try {
      const res = await apiRequest<{ confirmation: string }>(
        `/api/reminders/${reminderId}/rsvp`,
        {
          method: 'POST',
          body: { response },
        }
      );
      setFeedback(res.confirmation);
      await onRefreshData();
    } catch (err: any) {
      setError(err.message || 'Could not save response.');
    }
  }

  async function handleDeliverPreview(reminderId: string) {
    try {
      await apiRequest(`/api/reminders/${reminderId}/deliver-preview`, {
        method: 'POST',
      });
      await onRefreshData();
    } catch (err: any) {
      setError(err.message || 'Could not trigger reminder.');
    }
  }

  async function handleMarkAllRead() {
    await apiRequest('/api/notifications/mark-read', { method: 'POST' });
    await onRefreshData();
  }

  async function handleRequestOrganizer() {
    try {
      const res = await apiRequest<{ user: PublicUserProfile }>(
        '/api/me/request-organizer',
        {
          method: 'POST',
          body: { note: orgRequestNote },
        }
      );
      onUserUpdated(res.user);
      setFeedback('Organizer access request sent to College Administrator.');
    } catch (err: any) {
      setError(err.message || 'Request failed.');
    }
  }

  return (
    <div className="space-y-8">
      {feedback && (
        <div className="rounded-xl bg-[#A9B887]/35 border border-[#2E3D28]/20 px-4 py-3 text-sm text-[#2E3D28] flex items-center justify-between">
          <span>{feedback}</span>
          <button
            type="button"
            onClick={() => setFeedback('')}
            className="text-xs font-medium underline"
          >
            Dismiss
          </button>
        </div>
      )}
      {error && (
        <div className="rounded-xl bg-red-900/10 border border-red-900/25 px-4 py-3 text-sm text-red-950">
          {error}
        </div>
      )}

      {/* Student Profile Header Card */}
      <section className="rounded-3xl bg-[#F5F6F0] border border-[#2E3D28]/12 p-6 sm:p-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
          <div className="flex items-center gap-5">
            <UserAvatar src={user.avatarUrl} name={user.name} size="xl" />
            <div>
              <p className="text-xs font-medium text-[#2E3D28]/65">
                {user.role} · {user.campusCategory}
              </p>
              <h2 className="mt-1 font-display text-2xl font-bold tracking-tight">
                {user.name}
              </h2>
              <p className="mt-1 text-sm text-[#2E3D28]/80">
                {user.department} · {user.academicYear} Year
              </p>
              <p className="mt-1 text-xs font-mono text-[#2E3D28]/70">
                {user.registerNumber} · {user.email}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => cameraRef.current?.click()}
                  className="min-h-[38px] px-3 py-1.5 rounded-lg bg-white border border-[#2E3D28]/15 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-[#E8E9DF]"
                >
                  <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Camera Photo</span>
                </button>
                <button
                  type="button"
                  onClick={() => galleryRef.current?.click()}
                  className="min-h-[38px] px-3 py-1.5 rounded-lg bg-white border border-[#2E3D28]/15 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-[#E8E9DF]"
                >
                  <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Change Picture</span>
                </button>
                <input
                  ref={galleryRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleAvatarChange}
                  className="hidden"
                />
                <input
                  ref={cameraRef}
                  type="file"
                  accept="image/*"
                  capture="user"
                  onChange={handleAvatarChange}
                  className="hidden"
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap sm:flex-col gap-2">
            <button
              type="button"
              onClick={() => setEditing((v) => !v)}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#2E3D28] text-[#E8E9DF] text-sm font-medium whitespace-nowrap"
            >
              {editing ? 'Cancel Edit' : 'Edit Profile'}
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-white border border-[#2E3D28]/15 text-sm font-medium inline-flex items-center justify-center gap-2 hover:bg-[#E8E9DF] whitespace-nowrap"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>

        {/* Summary Metrics Row */}
        <div className="mt-8 pt-6 border-t border-[#2E3D28]/10 grid grid-cols-2 lg:grid-cols-4 gap-6">
          <div>
            <p className="text-xs text-[#2E3D28]/65">Verified Events Participated</p>
            <p className="mt-1 font-mono text-2xl font-semibold tabular-nums">
              {user.totalEventsParticipated}
            </p>
          </div>
          <div>
            <p className="text-xs text-[#2E3D28]/65">Upcoming Registered</p>
            <p className="mt-1 font-mono text-2xl font-semibold tabular-nums">
              {upcomingRegistered.length}
            </p>
          </div>
          <div>
            <p className="text-xs text-[#2E3D28]/65">Past Participated</p>
            <p className="mt-1 font-mono text-2xl font-semibold tabular-nums">
              {pastParticipated.length}
            </p>
          </div>
          <div>
            <p className="text-xs text-[#2E3D28]/65">Event Drop Coins</p>
            <p className="mt-1 font-mono text-2xl font-semibold tabular-nums inline-flex items-center gap-1.5">
              <Coins className="h-5 w-5 text-[#2E3D28]" aria-hidden="true" />
              <span>{formatCoins(user.coinsBalance)}</span>
            </p>
          </div>
        </div>

        {/* Edit Permitted Info Form */}
        {editing && (
          <form
            onSubmit={handleSaveProfile}
            className="mt-6 pt-6 border-t border-[#2E3D28]/10 space-y-4"
          >
            <h3 className="font-display text-base font-semibold">Edit Permitted Information</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium mb-1">Student Name</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl bg-white border border-[#2E3D28]/15 px-3.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Campus Category</label>
                <select
                  value={campusCategory}
                  onChange={(e) => setCampusCategory(e.target.value as CampusCategory)}
                  className="w-full min-h-[44px] rounded-xl bg-white border border-[#2E3D28]/15 px-3.5 text-sm"
                >
                  <option value="Intellect Engineering">Intellect Engineering</option>
                  <option value="Normal Engineering">Normal Engineering</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Department</label>
                <select
                  value={activeDepartment}
                  onChange={(e) => setDepartment(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl bg-white border border-[#2E3D28]/15 px-3.5 text-sm"
                >
                  {filteredDepts.map((d) => (
                    <option key={d.id} value={d.name}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Academic Year</label>
                <select
                  value={academicYear}
                  onChange={(e) => setAcademicYear(e.target.value as AcademicYear)}
                  className="w-full min-h-[44px] rounded-xl bg-white border border-[#2E3D28]/15 px-3.5 text-sm"
                >
                  {(['1st', '2nd', '3rd', '4th'] as AcademicYear[]).map((yr) => (
                    <option key={yr} value={yr}>
                      {yr} Year
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1.5">Event Interests</label>
              <div className="flex flex-wrap gap-1.5">
                {EVENT_CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() =>
                      setInterests((prev) =>
                        prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
                      )
                    }
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium border ${
                      interests.includes(cat)
                        ? 'bg-[#A9B887]/45 border-[#2E3D28]'
                        : 'bg-white border-[#2E3D28]/15'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            <label className="flex items-center gap-2.5 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={reminderPref}
                onChange={(e) => setReminderPref(e.target.checked)}
                className="h-4 w-4 accent-[#2E3D28]"
              />
              <span>
                Receive 3-stage event reminders (critical venue & cancellation alerts are always delivered)
              </span>
            </label>

            <button
              type="submit"
              disabled={saving}
              className="min-h-[44px] px-5 py-2 rounded-xl bg-[#2E3D28] text-[#E8E9DF] text-sm font-medium inline-flex items-center gap-2"
            >
              <Check className="h-4 w-4" aria-hidden="true" />
              <span>{saving ? 'Saving...' : 'Save Changes'}</span>
            </button>
          </form>
        )}

        {/* Organizer Access Request for Students */}
        {user.role === 'Student' && (
          <div className="mt-6 pt-6 border-t border-[#2E3D28]/10">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-sm font-medium inline-flex items-center gap-1.5">
                  <Shield className="h-4 w-4" aria-hidden="true" />
                  <span>Lead a campus community or organize events?</span>
                </p>
                <p className="text-xs text-[#2E3D28]/70 mt-0.5">
                  {user.organizerRequestPending
                    ? 'Your request is pending College Administrator approval.'
                    : 'Request Community Head or Event Manager permissions from your College Administrator.'}
                </p>
              </div>
              {!user.organizerRequestPending && (
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={orgRequestNote}
                    onChange={(e) => setOrgRequestNote(e.target.value)}
                    placeholder="Community / club name"
                    className="min-h-[40px] rounded-lg bg-white border border-[#2E3D28]/15 px-3 text-xs"
                  />
                  <button
                    type="button"
                    onClick={handleRequestOrganizer}
                    className="min-h-[40px] px-3.5 rounded-lg bg-[#A9B887]/45 border border-[#2E3D28]/20 text-xs font-medium whitespace-nowrap"
                  >
                    Request Access
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Two-Column Reminders & Notifications */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        {/* Three-Stage Event Reminders */}
        <section className="rounded-3xl bg-[#F5F6F0] border border-[#2E3D28]/12 p-6">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-display text-lg font-semibold inline-flex items-center gap-2">
                <CalendarClock className="h-5 w-5" aria-hidden="true" />
                <span>3-Stage Event Reminders</span>
              </h3>
              <p className="text-xs text-[#2E3D28]/70 mt-0.5">
                Scheduled in Asia/Kolkata (7 days, 4 days, and 1 day before event)
              </p>
            </div>
          </div>

          {reminders.length === 0 ? (
            <p className="mt-6 text-sm text-[#2E3D28]/65">
              Register for any upcoming event to automatically schedule your 7-day, 4-day, and 1-day reminders.
            </p>
          ) : (
            <div className="mt-5 divide-y divide-[#2E3D28]/10">
              {reminders.map((rem) => (
                <div key={rem.id} className="py-4 first:pt-0 last:pb-0">
                  <div className="flex items-center justify-between gap-2 text-xs text-[#2E3D28]/65">
                    <span>
                      {rem.stage === '7_days'
                        ? '7 Days Before'
                        : rem.stage === '4_days'
                          ? '4 Days Before'
                          : '1 Day Before'}{' '}
                      · {rem.scheduledFor}
                    </span>
                    <span className="font-mono">
                      {rem.delivered ? 'Delivered' : 'Scheduled'}
                    </span>
                  </div>
                  <p className="mt-1 text-sm font-medium">{rem.eventTitle}</p>
                  <p className="mt-1 text-sm text-[#2E3D28]/80">{rem.message}</p>

                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    {!rem.delivered && (
                      <button
                        type="button"
                        onClick={() => handleDeliverPreview(rem.id)}
                        className="min-h-[36px] px-3 py-1.5 rounded-lg bg-white border border-[#2E3D28]/15 text-xs font-medium hover:bg-[#E8E9DF]"
                      >
                        Deliver Now
                      </button>
                    )}

                    {rem.stage === '1_day' && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleRsvp(rem.id, 'YES! 🎉')}
                          className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                            rem.rsvpResponse === 'YES! 🎉'
                              ? 'bg-[#2E3D28] text-[#E8E9DF] border-[#2E3D28]'
                              : 'bg-white border-[#2E3D28]/20 hover:bg-[#A9B887]/35'
                          }`}
                        >
                          YES! 🎉
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRsvp(rem.id, "CAN'T WAIT! 💚")}
                          className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                            rem.rsvpResponse === "CAN'T WAIT! 💚"
                              ? 'bg-[#2E3D28] text-[#E8E9DF] border-[#2E3D28]'
                              : 'bg-white border-[#2E3D28]/20 hover:bg-[#A9B887]/35'
                          }`}
                        >
                          CAN'T WAIT! 💚
                        </button>
                        {rem.rsvpResponse && (
                          <span className="text-xs text-[#2E3D28]/75">
                            Saved: {rem.rsvpResponse}
                          </span>
                        )}
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Notifications Inbox */}
        <section className="rounded-3xl bg-[#F5F6F0] border border-[#2E3D28]/12 p-6">
          <div className="flex items-center justify-between gap-4">
            <h3 className="font-display text-lg font-semibold inline-flex items-center gap-2">
              <Bell className="h-5 w-5" aria-hidden="true" />
              <span>Notifications</span>
            </h3>
            {notifications.some((n) => !n.read) && (
              <button
                type="button"
                onClick={handleMarkAllRead}
                className="min-h-[36px] px-3 py-1 rounded-lg bg-white border border-[#2E3D28]/15 text-xs font-medium"
              >
                Mark all read
              </button>
            )}
          </div>

          {notifications.length === 0 ? (
            <p className="mt-6 text-sm text-[#2E3D28]/65">No notifications yet.</p>
          ) : (
            <div className="mt-5 divide-y divide-[#2E3D28]/10 max-h-[460px] overflow-y-auto pr-1">
              {notifications.map((n) => (
                <div
                  key={n.id}
                  className={`py-3.5 first:pt-0 last:pb-0 ${n.read ? 'opacity-75' : ''}`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs text-[#2E3D28]/65">
                    <span>
                      {n.isCritical ? 'Important Alert' : n.type.replace('_', ' ')}
                      {!n.read ? ' · Unread' : ''}
                    </span>
                    <span className="font-mono">
                      {new Date(n.createdAt).toLocaleDateString('en-IN', {
                        timeZone: 'Asia/Kolkata',
                        day: '2-digit',
                        month: 'short',
                      })}
                    </span>
                  </div>
                  <p className="mt-1 text-sm font-semibold">{n.title}</p>
                  <p className="mt-0.5 text-sm text-[#2E3D28]/80">{n.message}</p>
                  {n.eventId && (
                    <button
                      type="button"
                      onClick={() => onOpenEvent(n.eventId!)}
                      className="mt-1.5 text-xs font-medium underline hover:opacity-80"
                    >
                      View Event
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
