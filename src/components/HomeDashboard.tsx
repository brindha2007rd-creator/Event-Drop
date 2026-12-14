import { useMemo, useState } from 'react';
import { Bell, Search, Sparkles, ArrowRight } from 'lucide-react';
import { apiRequest } from '../lib/api';
import {
  EVENT_CATEGORIES,
  EventCategory,
  EventItem,
  PublicUserProfile,
} from '../types';
import { EventCard } from './EventCard';

interface HomeDashboardProps {
  user: PublicUserProfile;
  events: EventItem[];
  istDate: string;
  unreadNotifications: number;
  onOpenEvent: (eventId: string) => void;
  onNavigateDiscover: (category?: EventCategory, search?: string) => void;
  onOpenNotifications: () => void;
}

export function HomeDashboard({
  user,
  events,
  istDate,
  unreadNotifications,
  onOpenEvent,
  onNavigateDiscover,
  onOpenNotifications,
}: HomeDashboardProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState('');
  const [aiReasons, setAiReasons] = useState<Record<string, string>>({});
  const [aiRecIds, setAiRecIds] = useState<string[] | null>(null);

  const upcomingEvents = useMemo(
    () =>
      events.filter(
        (e) => e.eventStatus !== 'cancelled' && e.eventStatus !== 'completed' && e.eventDate >= istDate
      ),
    [events, istDate]
  );

  const thisWeekEvents = useMemo(() => {
    const base = new Date(`${istDate}T00:00:00Z`);
    const weekEnd = new Date(base.getTime() + 7 * 86400000).toISOString().slice(0, 10);
    return upcomingEvents.filter((e) => e.eventDate >= istDate && e.eventDate <= weekEnd);
  }, [upcomingEvents, istDate]);

  const newlyAddedEvents = useMemo(
    () =>
      [...upcomingEvents]
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, 3),
    [upcomingEvents]
  );

  const myRegisteredEvents = useMemo(
    () => events.filter((e) => e.isRegisteredByMe),
    [events]
  );

  // Personalized fallback matching (cross-department allowed!) upgraded by Gemini on demand
  const recommendedEvents = useMemo(() => {
    if (aiRecIds && aiRecIds.length > 0) {
      return aiRecIds
        .map((id) => upcomingEvents.find((e) => e.id === id))
        .filter((e): e is EventItem => Boolean(e));
    }
    const scored = upcomingEvents.map((ev) => {
      let score = 0;
      if (user.interests.includes(ev.category)) score += 4;
      if (ev.department === user.department) score += 2;
      if (ev.allowCrossDepartment) score += 1;
      if (ev.eligibleYears.includes(user.academicYear)) score += 2;
      if (user.viewedEventIds.includes(ev.id)) score += 1;
      return { ev, score };
    });
    return scored
      .sort((a, b) => b.score - a.score)
      .slice(0, 3)
      .map((s) => s.ev);
  }, [upcomingEvents, user, aiRecIds]);

  const quickSearchMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return events.filter(
      (e) =>
        e.title.toLowerCase().includes(q) ||
        e.category.toLowerCase().includes(q) ||
        e.organizingCommunity.toLowerCase().includes(q) ||
        e.venue.toLowerCase().includes(q) ||
        e.department.toLowerCase().includes(q)
    );
  }, [events, searchQuery]);

  async function refreshAiRecommendations() {
    setAiLoading(true);
    setAiError('');
    try {
      const res = await apiRequest<{
        recommendations: { eventId: string; reason: string }[];
      }>('/api/ai/recommendations', { method: 'POST' });
      const map: Record<string, string> = {};
      const ids: string[] = [];
      for (const rec of res.recommendations) {
        map[rec.eventId] = rec.reason;
        ids.push(rec.eventId);
      }
      setAiReasons(map);
      setAiRecIds(ids);
    } catch (err: any) {
      setAiError(err.message || 'Could not load AI recommendations.');
    } finally {
      setAiLoading(false);
    }
  }

  return (
    <div className="space-y-10">
      {/* Greeting & Search Hero */}
      <section className="rounded-3xl bg-[#2E3D28] text-[#E8E9DF] p-6 sm:p-8">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="max-w-2xl">
            <p className="text-xs font-medium text-[#A9B887]">
              {user.campusCategory} · {user.department} · {user.academicYear} Year
            </p>
            <h1 className="mt-2 font-display text-2xl sm:text-3xl font-bold tracking-tight text-balance">
              Good to see you, {user.name}
            </h1>
            <p className="mt-2 text-sm text-[#E8E9DF]/80">
              Discover Events. Join Communities. Make Memories. Explore activities across all departments.
            </p>
          </div>

          <button
            type="button"
            onClick={onOpenNotifications}
            className="self-start lg:self-auto min-h-[44px] px-4 py-2.5 rounded-xl bg-[#E8E9DF]/10 border border-[#E8E9DF]/20 text-sm font-medium inline-flex items-center gap-2 hover:bg-[#E8E9DF]/15 whitespace-nowrap"
          >
            <Bell className="h-4 w-4 text-[#A9B887]" aria-hidden="true" />
            <span>Notifications</span>
            <span className="font-mono tabular-nums text-xs text-[#A9B887]">
              ({unreadNotifications})
            </span>
          </button>
        </div>

        {/* Search Bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onNavigateDiscover(undefined, searchQuery);
          }}
          className="mt-6 flex flex-col sm:flex-row gap-2.5"
        >
          <div className="relative flex-1">
            <Search
              className="h-4 w-4 text-[#2E3D28]/60 absolute left-3.5 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search events, clubs, venues, or departments..."
              className="w-full min-h-[46px] rounded-xl bg-[#F5F6F0] text-[#2E3D28] pl-10 pr-4 text-sm placeholder:text-[#2E3D28]/50 focus:outline-none focus:ring-2 focus:ring-[#A9B887]"
            />
          </div>
          <button
            type="submit"
            className="min-h-[46px] px-5 rounded-xl bg-[#A9B887] text-[#2E3D28] font-semibold text-sm inline-flex items-center justify-center gap-2 hover:bg-[#b8c699] whitespace-nowrap"
          >
            <span>Explore All</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </form>

        {/* Quick Access Event Categories */}
        <div className="mt-5 flex items-center gap-2 overflow-x-auto pb-1">
          {EVENT_CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => onNavigateDiscover(cat)}
              className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-[#E8E9DF]/10 hover:bg-[#A9B887] hover:text-[#2E3D28] text-xs font-medium whitespace-nowrap shrink-0 transition-colors"
            >
              {cat}
            </button>
          ))}
        </div>
      </section>

      {/* Instant Search Results if typing */}
      {searchQuery.trim() && (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-xl font-semibold">
              Search Results ({quickSearchMatches.length})
            </h2>
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="text-xs font-medium underline"
            >
              Clear search
            </button>
          </div>
          {quickSearchMatches.length === 0 ? (
            <p className="text-sm text-[#2E3D28]/70">
              No events match "{searchQuery}". Try another keyword or browse Discover.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {quickSearchMatches.map((ev) => (
                <EventCard key={ev.id} event={ev} onSelect={onOpenEvent} />
              ))}
            </div>
          )}
        </section>
      )}

      {/* Recommended Events */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-xl font-semibold">Recommended Events</h2>
            <p className="text-xs text-[#2E3D28]/70">
              Tailored to your interests, year, and open cross-department opportunities
            </p>
          </div>
          <button
            type="button"
            onClick={refreshAiRecommendations}
            disabled={aiLoading}
            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#F5F6F0] border border-[#2E3D28]/15 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-[#A9B887]/30 disabled:opacity-60"
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{aiLoading ? 'Personalizing...' : 'Personalize with AI'}</span>
          </button>
        </div>

        {aiError && (
          <div className="rounded-xl bg-amber-900/10 border border-amber-900/20 px-4 py-2.5 text-xs text-amber-950">
            {aiError}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {recommendedEvents.map((ev) => (
            <EventCard
              key={ev.id}
              event={ev}
              onSelect={onOpenEvent}
              recommendationReason={aiReasons[ev.id]}
            />
          ))}
        </div>
      </section>

      {/* Events Happening This Week */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display text-xl font-semibold">Events Happening This Week</h2>
            <p className="text-xs text-[#2E3D28]/70">Next 7 days in Asia/Kolkata</p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateDiscover()}
            className="text-xs font-medium underline"
          >
            See all
          </button>
        </div>
        {thisWeekEvents.length === 0 ? (
          <p className="text-sm text-[#2E3D28]/70">No events scheduled within the next 7 days.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {thisWeekEvents.map((ev) => (
              <EventCard key={ev.id} event={ev} onSelect={onOpenEvent} />
            ))}
          </div>
        )}
      </section>

      {/* My Registered Events */}
      <section className="space-y-4">
        <h2 className="font-display text-xl font-semibold">My Registered Events</h2>
        {myRegisteredEvents.length === 0 ? (
          <div className="rounded-2xl bg-[#F5F6F0] border border-[#2E3D28]/12 p-6 text-sm text-[#2E3D28]/75">
            You haven&apos;t registered for any events yet. Tap any event card to register in one tap and join its automatic event group.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {myRegisteredEvents.map((ev) => (
              <EventCard key={ev.id} event={ev} onSelect={onOpenEvent} />
            ))}
          </div>
        )}
      </section>

      {/* Newly Added Events */}
      <section className="space-y-4">
        <h2 className="font-display text-xl font-semibold">Newly Added Events</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {newlyAddedEvents.map((ev) => (
            <EventCard key={ev.id} event={ev} onSelect={onOpenEvent} />
          ))}
        </div>
      </section>

      {/* All Upcoming Events */}
      <section className="space-y-4">
        <h2 className="font-display text-xl font-semibold">Upcoming Events</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {upcomingEvents.map((ev) => (
            <EventCard key={ev.id} event={ev} onSelect={onOpenEvent} />
          ))}
        </div>
      </section>
    </div>
  );
}
