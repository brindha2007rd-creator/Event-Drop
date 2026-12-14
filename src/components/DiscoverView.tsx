import { useMemo, useState } from 'react';
import { Search, RotateCcw } from 'lucide-react';
import {
  AcademicYear,
  CampusCategory,
  Department,
  EVENT_CATEGORIES,
  EventCategory,
  EventItem,
} from '../types';
import { EventCard } from './EventCard';

interface DiscoverViewProps {
  events: EventItem[];
  departments: Department[];
  istDate: string;
  initialCategory?: EventCategory;
  initialSearch?: string;
  onSelectEvent: (eventId: string) => void;
}

export function DiscoverView({
  events,
  departments,
  istDate,
  initialCategory,
  initialSearch,
  onSelectEvent,
}: DiscoverViewProps) {
  const [search, setSearch] = useState(initialSearch || '');
  const [campusFilter, setCampusFilter] = useState<'All' | CampusCategory>('All');
  const [departmentFilter, setDepartmentFilter] = useState('All');
  const [yearFilter, setYearFilter] = useState<'All' | AcademicYear>('All');
  const [dateMode, setDateMode] = useState<'all' | 'today' | 'week' | 'month' | 'custom'>('all');
  const [customDate, setCustomDate] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'All' | EventCategory>(
    initialCategory || 'All'
  );

  const availableDepartments = useMemo(() => {
    if (campusFilter === 'All') return departments;
    return departments.filter((d) => d.campusCategory === campusFilter);
  }, [departments, campusFilter]);

  const filteredEvents = useMemo(() => {
    const q = search.trim().toLowerCase();
    const base = new Date(`${istDate}T00:00:00Z`);
    const weekEnd = new Date(base.getTime() + 7 * 86400000).toISOString().slice(0, 10);
    const monthEnd = new Date(base.getTime() + 30 * 86400000).toISOString().slice(0, 10);

    return events.filter((ev) => {
      if (q) {
        const hay = `${ev.title} ${ev.organizingCommunity} ${ev.venue} ${ev.department} ${ev.category} ${ev.description}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }

      if (campusFilter !== 'All') {
        if (
          ev.campusCategory !== campusFilter &&
          ev.campusCategory !== 'All Campuses' &&
          !ev.allowCrossCampus
        ) {
          return false;
        }
      }

      if (departmentFilter !== 'All') {
        if (ev.department !== departmentFilter && !ev.allowCrossDepartment) {
          return false;
        }
      }

      if (yearFilter !== 'All' && !ev.eligibleYears.includes(yearFilter)) {
        return false;
      }

      if (categoryFilter !== 'All' && ev.category !== categoryFilter) {
        return false;
      }

      if (dateMode === 'today' && ev.eventDate !== istDate) return false;
      if (dateMode === 'week' && (ev.eventDate < istDate || ev.eventDate > weekEnd)) return false;
      if (dateMode === 'month' && (ev.eventDate < istDate || ev.eventDate > monthEnd)) return false;
      if (dateMode === 'custom' && customDate && ev.eventDate !== customDate) return false;

      return true;
    });
  }, [
    events,
    search,
    campusFilter,
    departmentFilter,
    yearFilter,
    categoryFilter,
    dateMode,
    customDate,
    istDate,
  ]);

  function resetFilters() {
    setSearch('');
    setCampusFilter('All');
    setDepartmentFilter('All');
    setYearFilter('All');
    setDateMode('all');
    setCustomDate('');
    setCategoryFilter('All');
  }

  return (
    <div className="space-y-6">
      <div className="rounded-3xl bg-[#F5F6F0] border border-[#2E3D28]/12 p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight">
              Discover Campus Events
            </h1>
            <p className="text-xs text-[#2E3D28]/70 mt-0.5">
              Cross-department events are shown automatically when organizers welcome all branches.
            </p>
          </div>
          <button
            type="button"
            onClick={resetFilters}
            className="self-start min-h-[40px] px-3.5 py-1.5 rounded-xl bg-white border border-[#2E3D28]/15 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-[#E8E9DF]"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Reset Filters</span>
          </button>
        </div>

        {/* Search Input */}
        <div className="relative">
          <Search
            className="h-4 w-4 text-[#2E3D28]/55 absolute left-3.5 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by event name, club, venue, or keyword..."
            className="w-full min-h-[44px] rounded-xl bg-white border border-[#2E3D28]/15 pl-10 pr-4 text-sm focus:outline-none focus:ring-2 focus:ring-[#2E3D28]"
          />
        </div>

        {/* 5 Filter Controls */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {/* 1. Campus Category */}
          <div>
            <label className="block text-xs font-medium mb-1">1. Campus Category</label>
            <select
              value={campusFilter}
              onChange={(e) => {
                setCampusFilter(e.target.value as 'All' | CampusCategory);
                setDepartmentFilter('All');
              }}
              className="w-full min-h-[44px] rounded-xl bg-white border border-[#2E3D28]/15 px-3 text-sm"
            >
              <option value="All">All Campuses</option>
              <option value="Intellect Engineering">Intellect Engineering</option>
              <option value="Normal Engineering">Normal Engineering</option>
            </select>
          </div>

          {/* 2. Department */}
          <div>
            <label className="block text-xs font-medium mb-1">2. Department</label>
            <select
              value={departmentFilter}
              onChange={(e) => setDepartmentFilter(e.target.value)}
              className="w-full min-h-[44px] rounded-xl bg-white border border-[#2E3D28]/15 px-3 text-sm"
            >
              <option value="All">All Departments</option>
              {availableDepartments.map((d) => (
                <option key={d.id} value={d.name}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>

          {/* 3. Academic Year */}
          <div>
            <label className="block text-xs font-medium mb-1">3. Academic Year</label>
            <select
              value={yearFilter}
              onChange={(e) => setYearFilter(e.target.value as 'All' | AcademicYear)}
              className="w-full min-h-[44px] rounded-xl bg-white border border-[#2E3D28]/15 px-3 text-sm"
            >
              <option value="All">All Years (1st–4th)</option>
              <option value="1st">1st Year</option>
              <option value="2nd">2nd Year</option>
              <option value="3rd">3rd Year</option>
              <option value="4th">4th Year</option>
            </select>
          </div>

          {/* 4. Date */}
          <div>
            <label className="block text-xs font-medium mb-1">4. Date</label>
            <div className="flex gap-2">
              <select
                value={dateMode}
                onChange={(e) => setDateMode(e.target.value as any)}
                className="flex-1 min-h-[44px] rounded-xl bg-white border border-[#2E3D28]/15 px-3 text-sm"
              >
                <option value="all">Any Date</option>
                <option value="today">Today</option>
                <option value="week">This Week</option>
                <option value="month">This Month</option>
                <option value="custom">Pick Date</option>
              </select>
              {dateMode === 'custom' && (
                <input
                  type="date"
                  value={customDate}
                  onChange={(e) => setCustomDate(e.target.value)}
                  className="min-h-[44px] rounded-xl bg-white border border-[#2E3D28]/15 px-2.5 text-sm font-mono"
                />
              )}
            </div>
          </div>
        </div>

        {/* 5. Event Category Segmented Filter */}
        <div>
          <p className="text-xs font-medium mb-2">5. Event Category</p>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setCategoryFilter('All')}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                categoryFilter === 'All'
                  ? 'bg-[#2E3D28] text-[#E8E9DF]'
                  : 'bg-white border border-[#2E3D28]/15 text-[#2E3D28]/80 hover:bg-[#E8E9DF]'
              }`}
            >
              All Categories
            </button>
            {EVENT_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                  categoryFilter === cat
                    ? 'bg-[#2E3D28] text-[#E8E9DF]'
                    : 'bg-white border border-[#2E3D28]/15 text-[#2E3D28]/80 hover:bg-[#E8E9DF]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Results Header */}
      <div className="flex items-center justify-between text-sm text-[#2E3D28]/75">
        <span className="font-mono tabular-nums">
          Showing {filteredEvents.length} {filteredEvents.length === 1 ? 'event' : 'events'}
        </span>
      </div>

      {filteredEvents.length === 0 ? (
        <div className="rounded-3xl bg-[#F5F6F0] border border-[#2E3D28]/12 p-10 text-center">
          <p className="font-display text-lg font-semibold">No matching events found</p>
          <p className="mt-1 text-sm text-[#2E3D28]/70">
            Try widening your campus, department, date, or category filters.
          </p>
          <button
            type="button"
            onClick={resetFilters}
            className="mt-4 min-h-[44px] px-5 py-2 rounded-xl bg-[#2E3D28] text-[#E8E9DF] text-sm font-medium"
          >
            Show All Events
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredEvents.map((ev) => (
            <EventCard key={ev.id} event={ev} onSelect={onSelectEvent} />
          ))}
        </div>
      )}
    </div>
  );
}
