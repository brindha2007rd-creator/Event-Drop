import { useCallback, useEffect, useState } from 'react';
import {
  Calendar,
  Compass,
  Home,
  LayoutDashboard,
  MessageSquare,
  User,
} from 'lucide-react';
import { AiAssistantDrawer } from './components/AiAssistantDrawer';
import { DiscoverView } from './components/DiscoverView';
import { EventDetailModal } from './components/EventDetailModal';
import { GroupsView } from './components/GroupsView';
import { HomeDashboard } from './components/HomeDashboard';
import { MyEventsAndCoinsView } from './components/MyEventsAndCoinsView';
import { OnboardingAuth } from './components/OnboardingAuth';
import { OrganizerDashboard } from './components/OrganizerDashboard';
import { ProfileAndAlertsView } from './components/ProfileAndAlertsView';
import { apiRequest, setAuthToken } from './lib/api';
import {
  CoinTransaction,
  Department,
  EventCategory,
  EventGroup,
  EventItem,
  EventReminder,
  NotificationItem,
  PublicUserProfile,
} from './types';

type AppTab = 'home' | 'discover' | 'groups' | 'my-events' | 'organizer' | 'profile';

interface BootstrapResponse {
  adminClaimed: boolean;
  adminPasscodeConfigured: boolean;
  departments: Department[];
  istNow: string;
  istDate: string;
  user: PublicUserProfile | null;
  unreadNotifications: number;
}

export default function App() {
  const [bootstrapping, setBootstrapping] = useState(true);
  const [bootstrapError, setBootstrapError] = useState('');
  const [adminClaimed, setAdminClaimed] = useState(false);
  const [adminPasscodeConfigured, setAdminPasscodeConfigured] = useState(false);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [istDate, setIstDate] = useState('2026-12-09');

  const [user, setUser] = useState<PublicUserProfile | null>(null);
  const [events, setEvents] = useState<EventItem[]>([]);
  const [groups, setGroups] = useState<EventGroup[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [reminders, setReminders] = useState<EventReminder[]>([]);
  const [coinTransactions, setCoinTransactions] = useState<CoinTransaction[]>([]);

  const [activeTab, setActiveTab] = useState<AppTab>('home');
  const [discoverInitCategory, setDiscoverInitCategory] = useState<EventCategory | undefined>(
    undefined
  );
  const [discoverInitSearch, setDiscoverInitSearch] = useState<string | undefined>(undefined);
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);

  const loadBootstrap = useCallback(async () => {
    try {
      const data = await apiRequest<BootstrapResponse>('/api/bootstrap');
      setAdminClaimed(data.adminClaimed);
      setAdminPasscodeConfigured(data.adminPasscodeConfigured);
      setDepartments(data.departments);
      setIstDate(data.istDate);
      if (data.user) {
        setUser(data.user);
      }
      setBootstrapError('');
    } catch (err: any) {
      setBootstrapError(err.message || 'Unable to connect to EVENT DROP.');
    } finally {
      setBootstrapping(false);
    }
  }, []);

  const refreshAuthenticatedData = useCallback(async () => {
    try {
      const [boot, me, evRes, grpRes] = await Promise.all([
        apiRequest<BootstrapResponse>('/api/bootstrap'),
        apiRequest<{
          user: PublicUserProfile;
          notifications: NotificationItem[];
          reminders: EventReminder[];
          coinTransactions: CoinTransaction[];
        }>('/api/me'),
        apiRequest<{ events: EventItem[] }>('/api/events'),
        apiRequest<{ groups: EventGroup[] }>('/api/groups'),
      ]);
      setAdminClaimed(boot.adminClaimed);
      setDepartments(boot.departments);
      setIstDate(boot.istDate);
      setUser(me.user);
      setNotifications(me.notifications);
      setReminders(me.reminders);
      setCoinTransactions(me.coinTransactions);
      setEvents(evRes.events);
      setGroups(grpRes.groups);
    } catch {
      // keep existing UI state on transient error
    }
  }, []);

  useEffect(() => {
    loadBootstrap();
  }, [loadBootstrap]);

  useEffect(() => {
    if (user) {
      refreshAuthenticatedData();
    }
  }, [user?.id, refreshAuthenticatedData]);

  function handleLogout() {
    setAuthToken(null);
    setUser(null);
    setEvents([]);
    setGroups([]);
    setNotifications([]);
    setReminders([]);
    setCoinTransactions([]);
    setActiveTab('home');
    loadBootstrap();
  }

  function handleNavigateDiscover(category?: EventCategory, search?: string) {
    setDiscoverInitCategory(category);
    setDiscoverInitSearch(search);
    setActiveTab('discover');
  }

  function handleOpenGroupByEvent(eventId: string) {
    const match =
      groups.find((g) => g.eventId === eventId && g.groupType === 'participants') ||
      groups.find((g) => g.eventId === eventId);
    if (match) {
      setSelectedGroupId(match.id);
    }
    setSelectedEventId(null);
    setActiveTab('groups');
  }

  if (bootstrapping) {
    return (
      <div className="min-h-screen bg-[#E8E9DF] text-[#2E3D28] flex items-center justify-center p-6">
        <div className="text-center">
          <p className="font-display text-2xl font-bold tracking-tight">EVENT DROP</p>
          <p className="mt-1 text-sm text-[#2E3D28]/70">
            Discover Events. Join Communities. Make Memories.
          </p>
        </div>
      </div>
    );
  }

  if (bootstrapError) {
    return (
      <div className="min-h-screen bg-[#E8E9DF] text-[#2E3D28] flex items-center justify-center p-6">
        <div className="rounded-3xl bg-[#F5F6F0] border border-[#2E3D28]/15 p-8 max-w-md text-center space-y-4">
          <h1 className="font-display text-xl font-bold">EVENT DROP</h1>
          <p className="text-sm text-red-900">{bootstrapError}</p>
          <button
            type="button"
            onClick={loadBootstrap}
            className="min-h-[44px] px-5 rounded-xl bg-[#2E3D28] text-[#E8E9DF] text-sm font-medium"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <OnboardingAuth
        departments={departments}
        adminClaimed={adminClaimed}
        adminPasscodeConfigured={adminPasscodeConfigured}
        onAuthenticated={(loggedInUser) => {
          setUser(loggedInUser);
          setActiveTab('home');
        }}
      />
    );
  }

  const unreadCount = notifications.filter((n) => !n.read).length;
  const isOrganizerRole =
    user.role === 'College Administrator' ||
    user.role === 'Faculty Coordinator' ||
    user.role === 'Student Community Head' ||
    user.role === 'Event Manager';

  const navItems: { id: AppTab; label: string; icon: typeof Home }[] = [
    { id: 'home', label: 'Home', icon: Home },
    { id: 'discover', label: 'Discover', icon: Compass },
    { id: 'groups', label: 'Groups', icon: MessageSquare },
    { id: 'my-events', label: 'My Events', icon: Calendar },
    ...(isOrganizerRole
      ? [{ id: 'organizer' as AppTab, label: 'Organizer', icon: LayoutDashboard }]
      : []),
  ];

  return (
    <div className="min-h-screen bg-[#E8E9DF] text-[#2E3D28] pb-20 md:pb-12">
      {/* Desktop & Mobile Top Navigation (Strict 3-Zone Contract) */}
      <header className="sticky top-0 z-30 bg-[#E8E9DF]/95 backdrop-blur-md border-b border-[#2E3D28]/12">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 h-14 md:h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('home')}
            className="font-display text-lg font-extrabold tracking-tight text-[#2E3D28] whitespace-nowrap shrink-0"
          >
            EVENT DROP
          </button>

          {/* Zone 2: Concise Single-Line Desktop Nav Links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`py-1 whitespace-nowrap shrink-0 transition-colors border-b-2 ${
                  activeTab === item.id
                    ? 'text-[#2E3D28] border-[#2E3D28] font-semibold'
                    : 'text-[#2E3D28]/70 border-transparent hover:text-[#2E3D28]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab('profile')}
              className="min-h-[40px] px-4 py-1.5 rounded-xl bg-[#2E3D28] text-[#E8E9DF] text-xs font-medium whitespace-nowrap shrink-0 hover:bg-[#2E3D28]/90"
            >
              {user.name.split(' ')[0]} · Profile
              {unreadCount > 0 ? ` (${unreadCount})` : ''}
            </button>
          </div>
        </div>
      </header>

      {/* Main Viewport Content */}
      <main className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 pt-6 sm:pt-8">
        {activeTab === 'home' && (
          <HomeDashboard
            user={user}
            events={events}
            istDate={istDate}
            unreadNotifications={unreadCount}
            onOpenEvent={(id) => setSelectedEventId(id)}
            onNavigateDiscover={handleNavigateDiscover}
            onOpenNotifications={() => setActiveTab('profile')}
          />
        )}

        {activeTab === 'discover' && (
          <DiscoverView
            key={`${discoverInitCategory || 'all'}-${discoverInitSearch || ''}`}
            events={events}
            departments={departments}
            istDate={istDate}
            initialCategory={discoverInitCategory}
            initialSearch={discoverInitSearch}
            onSelectEvent={(id) => setSelectedEventId(id)}
          />
        )}

        {activeTab === 'groups' && (
          <GroupsView
            user={user}
            groups={groups}
            selectedGroupId={selectedGroupId}
            onSelectGroup={(id) => setSelectedGroupId(id)}
            onRefreshGroups={refreshAuthenticatedData}
          />
        )}

        {activeTab === 'my-events' && (
          <MyEventsAndCoinsView
            user={user}
            events={events}
            istDate={istDate}
            coinTransactions={coinTransactions}
            onOpenEvent={(id) => setSelectedEventId(id)}
          />
        )}

        {activeTab === 'organizer' && (
          <OrganizerDashboard
            user={user}
            events={events}
            departments={departments}
            istDate={istDate}
            onRefreshAll={refreshAuthenticatedData}
            onOpenEvent={(id) => setSelectedEventId(id)}
          />
        )}

        {activeTab === 'profile' && (
          <ProfileAndAlertsView
            user={user}
            departments={departments}
            events={events}
            notifications={notifications}
            reminders={reminders}
            onUserUpdated={(updated) => setUser(updated)}
            onRefreshData={refreshAuthenticatedData}
            onOpenEvent={(id) => setSelectedEventId(id)}
            onLogout={handleLogout}
          />
        )}
      </main>

      {/* Mobile Bottom Tab Bar (Thumb-Zone Ergonomics, <= 15% Viewport Height) */}
      <nav
        aria-label="Mobile Navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#F5F6F0]/95 backdrop-blur-md border-t border-[#2E3D28]/12"
      >
        <div
          className={`grid ${
            isOrganizerRole ? 'grid-cols-5' : 'grid-cols-5'
          } items-center h-16`}
        >
          {navItems.slice(0, 4).map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
                  active ? 'text-[#2E3D28] font-semibold' : 'text-[#2E3D28]/60'
                }`}
              >
                <Icon className="h-5 w-5" aria-hidden="true" />
                <span className="truncate max-w-full px-1">{item.label}</span>
              </button>
            );
          })}
          {isOrganizerRole ? (
            <button
              type="button"
              onClick={() => setActiveTab('organizer')}
              className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
                activeTab === 'organizer'
                  ? 'text-[#2E3D28] font-semibold'
                  : 'text-[#2E3D28]/60'
              }`}
            >
              <LayoutDashboard className="h-5 w-5" aria-hidden="true" />
              <span className="truncate max-w-full px-1">Organizer</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setActiveTab('profile')}
              className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
                activeTab === 'profile'
                  ? 'text-[#2E3D28] font-semibold'
                  : 'text-[#2E3D28]/60'
              }`}
            >
              <User className="h-5 w-5" aria-hidden="true" />
              <span className="truncate max-w-full px-1">Profile</span>
            </button>
          )}
        </div>
      </nav>

      {/* Event Details Modal */}
      {selectedEventId && (
        <EventDetailModal
          eventId={selectedEventId}
          user={user}
          onClose={() => setSelectedEventId(null)}
          onEventUpdated={refreshAuthenticatedData}
          onOpenGroupByEvent={handleOpenGroupByEvent}
        />
      )}

      {/* Grounded AI Event Assistant */}
      <AiAssistantDrawer />
    </div>
  );
}
