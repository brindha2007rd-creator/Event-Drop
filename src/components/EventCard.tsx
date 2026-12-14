import { Calendar, Clock, MapPin, Users } from 'lucide-react';
import { EventItem } from '../types';
import { EventPoster } from './EventPoster';

interface EventCardProps {
  event: EventItem;
  onSelect: (eventId: string) => void;
  recommendationReason?: string;
}

export function EventCard({ event, onSelect, recommendationReason }: EventCardProps) {
  const registered = event.registeredCount ?? 0;
  const available = event.availableSeats ?? Math.max(0, event.capacity - registered);
  const status = event.registrationStatus || 'Registration Open';

  const statusTone =
    status === 'Registration Open'
      ? 'text-[#2E3D28]'
      : status === 'Filling Fast'
        ? 'text-amber-900'
        : 'text-red-900';

  return (
    <button
      type="button"
      onClick={() => onSelect(event.id)}
      className="group text-left rounded-3xl bg-[#F5F6F0] border border-[#2E3D28]/12 overflow-hidden flex flex-col hover:border-[#2E3D28]/35 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2E3D28]"
    >
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#2E3D28]/10">
        <EventPoster
          src={event.posterUrl}
          title={event.title}
          category={event.category}
          className="h-full w-full group-hover:scale-[1.02] transition-transform duration-200"
        />
      </div>

      <div className="p-5 flex-1 flex flex-col justify-between gap-4">
        <div>
          {/* Unboxed clean metadata kicker (Zero-Pill Discipline) */}
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#2E3D28]/70">
            <span className="font-medium text-[#2E3D28]">{event.category}</span>
            <span aria-hidden="true">·</span>
            <span>{event.isSample ? 'Sample Campus Event' : 'Official Event'}</span>
            {event.isRegisteredByMe && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-semibold text-[#2E3D28]">Registered</span>
              </>
            )}
          </div>

          <h3 className="mt-1.5 font-display text-lg font-semibold leading-snug text-[#2E3D28] text-balance">
            {event.title}
          </h3>
          <p className="mt-1 text-xs text-[#2E3D28]/75 truncate">
            {event.organizingCommunity} · {event.campusCategory}
          </p>

          {recommendationReason && (
            <p className="mt-2.5 text-xs text-[#2E3D28]/85 bg-[#A9B887]/25 rounded-xl px-3 py-2">
              {recommendationReason}
            </p>
          )}
        </div>

        <div className="space-y-2 pt-3 border-t border-[#2E3D28]/10 text-xs text-[#2E3D28]/80">
          <div className="flex items-center gap-2">
            <Calendar className="h-3.5 w-3.5 shrink-0 text-[#2E3D28]/65" aria-hidden="true" />
            <span className="font-mono tabular-nums">
              {event.eventDate} · {event.startTime}–{event.endTime} IST
            </span>
          </div>
          <div className="flex items-center gap-2">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-[#2E3D28]/65" aria-hidden="true" />
            <span className="truncate">{event.venue}</span>
          </div>
          <div className="flex items-center gap-2">
            <Clock className="h-3.5 w-3.5 shrink-0 text-[#2E3D28]/65" aria-hidden="true" />
            <span className="font-mono tabular-nums">
              Deadline: {event.registrationDeadline.replace('T', ' ')}
            </span>
          </div>

          <div className="pt-2 flex items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-mono tabular-nums text-[#2E3D28]/85">
              <Users className="h-3.5 w-3.5 text-[#2E3D28]/65" aria-hidden="true" />
              {registered}/{event.capacity} · {available} left
            </span>
            <span className={`font-semibold whitespace-nowrap ${statusTone}`}>{status}</span>
          </div>
        </div>
      </div>
    </button>
  );
}
