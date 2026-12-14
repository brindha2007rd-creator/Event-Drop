import { useMemo, useState } from 'react';
import { Award, Calendar, Coins } from 'lucide-react';
import { formatCoins } from '../lib/api';
import { CoinTransaction, EventItem, PublicUserProfile } from '../types';
import { EventCard } from './EventCard';

interface MyEventsAndCoinsViewProps {
  user: PublicUserProfile;
  events: EventItem[];
  istDate: string;
  coinTransactions: CoinTransaction[];
  onOpenEvent: (eventId: string) => void;
}

type MyEventSection =
  | 'upcoming'
  | 'registered'
  | 'participated'
  | 'organized'
  | 'volunteered'
  | 'past';

export function MyEventsAndCoinsView({
  user,
  events,
  istDate,
  coinTransactions,
  onOpenEvent,
}: MyEventsAndCoinsViewProps) {
  const [section, setSection] = useState<MyEventSection>('upcoming');

  const categorized = useMemo(() => {
    const upcoming = events.filter(
      (e) =>
        e.isRegisteredByMe &&
        e.eventStatus !== 'completed' &&
        e.eventStatus !== 'cancelled' &&
        e.eventDate >= istDate
    );
    const registered = events.filter((e) => e.isRegisteredByMe);
    const participated = events.filter(
      (e) => e.myRegistration?.participationVerified && e.eventStatus !== 'cancelled'
    );
    const organized = events.filter(
      (e) =>
        e.organizerId === user.id ||
        (e.myAssignedRoles || []).some((r) => r.roleName.toLowerCase().includes('event manager'))
    );
    const volunteered = events.filter((e) =>
      (e.myAssignedRoles || []).some((r) => r.roleName.toLowerCase().includes('volunteer'))
    );
    const past = events.filter(
      (e) =>
        (e.isRegisteredByMe || (e.myAssignedRoles && e.myAssignedRoles.length > 0)) &&
        (e.eventStatus === 'completed' || e.eventDate < istDate)
    );

    return { upcoming, registered, participated, organized, volunteered, past };
  }, [events, user.id, istDate]);

  const activeList = categorized[section];

  const eventWiseCoins = useMemo(() => {
    const map = new Map<string, { eventTitle: string; total: number; items: string[] }>();
    for (const tx of coinTransactions) {
      const existing = map.get(tx.eventId) || {
        eventTitle: tx.eventTitle,
        total: 0,
        items: [],
      };
      existing.total += tx.amount;
      existing.items.push(tx.reason);
      map.set(tx.eventId, existing);
    }
    return Array.from(map.entries()).map(([eventId, data]) => ({ eventId, ...data }));
  }, [coinTransactions]);

  const sectionTabs: { id: MyEventSection; label: string; count: number }[] = [
    { id: 'upcoming', label: 'Upcoming Events', count: categorized.upcoming.length },
    { id: 'registered', label: 'Registered Events', count: categorized.registered.length },
    { id: 'participated', label: 'Events I Participated In', count: categorized.participated.length },
    { id: 'organized', label: 'Events I Organized', count: categorized.organized.length },
    { id: 'volunteered', label: 'Events I Volunteered For', count: categorized.volunteered.length },
    { id: 'past', label: 'Past Events', count: categorized.past.length },
  ];

  return (
    <div className="space-y-8">
      {/* Event Drop Coins Wallet (Strictly Non-Competitive — No Leaderboards or Rankings) */}
      <section className="rounded-3xl bg-[#2E3D28] text-[#E8E9DF] p-6 sm:p-8">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div>
            <p className="text-xs font-semibold text-[#A9B887] inline-flex items-center gap-1.5">
              <Award className="h-4 w-4" aria-hidden="true" />
              <span>PERSONAL APPRECIATION & RECOGNITION</span>
            </p>
            <h2 className="mt-2 font-display text-2xl sm:text-3xl font-bold">
              Event Drop Coins
            </h2>
            <p className="mt-1.5 text-sm text-[#E8E9DF]/80 max-w-xl">
              Virtual recognition points celebrating your participation, creativity, and community spirit across campus.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-4 sm:gap-6">
            <div className="rounded-2xl bg-[#E8E9DF]/10 border border-[#E8E9DF]/15 p-4">
              <p className="text-xs text-[#A9B887]">Total Coin Balance</p>
              <p className="mt-1 font-mono text-2xl sm:text-3xl font-bold tabular-nums inline-flex items-center gap-2">
                <Coins className="h-5 w-5 text-[#A9B887]" aria-hidden="true" />
                <span>{formatCoins(user.coinsBalance)}</span>
              </p>
            </div>
            <div className="rounded-2xl bg-[#E8E9DF]/10 border border-[#E8E9DF]/15 p-4">
              <p className="text-xs text-[#A9B887]">Total Coins Earned</p>
              <p className="mt-1 font-mono text-2xl sm:text-3xl font-bold tabular-nums">
                {formatCoins(user.coinsEarned)}
              </p>
            </div>
          </div>
        </div>

        {/* Event-wise & Transaction History */}
        <div className="mt-6 pt-6 border-t border-[#E8E9DF]/15 grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div>
            <h3 className="font-display text-sm font-semibold text-[#A9B887]">
              Event-wise Coin History
            </h3>
            {eventWiseCoins.length === 0 ? (
              <p className="mt-2 text-xs text-[#E8E9DF]/70">
                Participate in campus events and get verified by organizers to earn Event Drop Coins.
              </p>
            ) : (
              <div className="mt-3 space-y-2">
                {eventWiseCoins.map((item) => (
                  <div
                    key={item.eventId}
                    className="rounded-xl bg-[#E8E9DF]/10 px-3.5 py-2.5 flex items-center justify-between gap-3 text-sm"
                  >
                    <div className="min-w-0">
                      <p className="font-medium truncate">{item.eventTitle}</p>
                      <p className="text-xs text-[#E8E9DF]/70 truncate">
                        {item.items.join(' · ')}
                      </p>
                    </div>
                    <span className="font-mono font-semibold text-[#A9B887] tabular-nums shrink-0">
                      +{formatCoins(item.total)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <h3 className="font-display text-sm font-semibold text-[#A9B887]">
              Transaction History
            </h3>
            {coinTransactions.length === 0 ? (
              <p className="mt-2 text-xs text-[#E8E9DF]/70">No coin transactions recorded yet.</p>
            ) : (
              <div className="mt-3 space-y-2 max-h-52 overflow-y-auto pr-1">
                {coinTransactions.map((tx) => (
                  <div
                    key={tx.id}
                    className="rounded-xl bg-[#E8E9DF]/10 px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-sm truncate">{tx.reason}</p>
                      <p className="text-[#E8E9DF]/70">
                        Awarded by {tx.awardedBy} ·{' '}
                        {new Date(tx.createdAt).toLocaleDateString('en-IN', {
                          timeZone: 'Asia/Kolkata',
                        })}
                      </p>
                    </div>
                    <span className="font-mono text-sm font-semibold text-[#A9B887] tabular-nums shrink-0">
                      +{formatCoins(tx.amount)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* My Events 6-Section History */}
      <section className="space-y-5">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight">My Events</h2>
          <p className="text-xs text-[#2E3D28]/70 mt-0.5">
            Track your upcoming schedule, assigned event roles, volunteering, and verified participation
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {sectionTabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSection(t.id)}
              className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-medium transition-colors whitespace-nowrap ${
                section === t.id
                  ? 'bg-[#2E3D28] text-[#E8E9DF]'
                  : 'bg-[#F5F6F0] border border-[#2E3D28]/12 text-[#2E3D28]/80 hover:bg-[#A9B887]/30'
              }`}
            >
              {t.label} ({t.count})
            </button>
          ))}
        </div>

        {activeList.length === 0 ? (
          <div className="rounded-3xl bg-[#F5F6F0] border border-[#2E3D28]/12 p-8 text-center">
            <Calendar className="h-7 w-7 mx-auto text-[#2E3D28]/50" aria-hidden="true" />
            <p className="mt-2 font-display text-base font-semibold">
              Nothing in {sectionTabs.find((t) => t.id === section)?.label} yet
            </p>
            <p className="mt-1 text-xs text-[#2E3D28]/70">
              Explore upcoming campus events to register or join an organizing role.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {activeList.map((ev) => (
              <div key={ev.id} className="flex flex-col gap-2">
                <EventCard event={ev} onSelect={onOpenEvent} />
                {ev.myAssignedRoles && ev.myAssignedRoles.length > 0 && (
                  <div className="rounded-2xl bg-[#A9B887]/35 border border-[#2E3D28]/15 px-4 py-2.5 text-xs text-[#2E3D28]">
                    <span className="font-semibold">Your Role:</span>{' '}
                    {ev.myAssignedRoles.map((r) => r.roleName).join(', ')}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
