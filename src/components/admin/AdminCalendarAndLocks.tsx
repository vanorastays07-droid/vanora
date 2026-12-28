import { useMemo, useState, type FormEvent } from 'react';
import { ChevronLeft, ChevronRight, Lock, Unlock } from 'lucide-react';
import { lockDatesByOwner, unlockDatesByOwner } from '../../lib/firestoreService';
import type {
  AvailabilitySlot,
  BlockedDate,
  BlockReasonType,
  Property,
} from '../../types/vanora';

interface Props {
  mode: 'calendar' | 'locks';
  properties: Property[];
  availability: AvailabilitySlot[];
  blockedDates: BlockedDate[];
  onRefresh: () => Promise<void>;
}

export function AdminCalendarAndLocks({
  mode,
  properties,
  availability,
  blockedDates,
  onRefresh,
}: Props) {
  const selectableProperties = properties.filter((p) => p.isActive);
  const displayProperties = selectableProperties.length > 0 ? selectableProperties : properties;

  const [selectedPropertyId, setSelectedPropertyId] = useState(displayProperties[0]?.id || 'vanora-dehradun');
  const [monthOffset, setMonthOffset] = useState(0);

  const activePropertyId = displayProperties.some((p) => p.id === selectedPropertyId)
    ? selectedPropertyId
    : displayProperties[0]?.id || 'vanora-dehradun';

  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [reasonType, setReasonType] = useState<BlockReasonType>('owner_personal');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');

  const viewDate = useMemo(() => {
    const d = new Date();
    d.setDate(1);
    d.setMonth(d.getMonth() + monthOffset);
    return d;
  }, [monthOffset]);

  const monthDays = useMemo(() => {
    const year = viewDate.getFullYear();
    const month = viewDate.getMonth();
    const firstWeekday = new Date(Date.UTC(year, month, 1)).getUTCDay();
    const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    const cells: ({ iso: string; day: number } | null)[] = [];
    for (let i = 0; i < firstWeekday; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      cells.push({ iso, day: d });
    }
    return cells;
  }, [viewDate]);

  function getStatusForDate(iso: string): string {
    const slot = availability.find((s) => s.propertyId === activePropertyId && s.date === iso);
    if (slot) {
      if (slot.status === 'pending' && slot.holdExpiresAt && slot.holdExpiresAt < Date.now()) {
        return 'available';
      }
      return slot.status;
    }
    const blk = blockedDates.find(
      (b) => b.propertyId === activePropertyId && iso >= b.startDate && iso < b.endDate
    );
    if (blk) {
      return blk.reasonType === 'maintenance' ? 'maintenance' : 'blocked';
    }
    return 'available';
  }

  async function handleLockSubmit(e: FormEvent) {
    e.preventDefault();
    setFeedback('');
    if (!startDate || !endDate || endDate <= startDate) {
      setFeedback('End date must be after start date.');
      return;
    }
    setBusy(true);
    try {
      await lockDatesByOwner({
        propertyId: activePropertyId,
        startDate,
        endDate,
        reasonType,
        note,
      });
      setStartDate('');
      setEndDate('');
      setNote('');
      setFeedback('Dates locked on property calendar.');
      await onRefresh();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Unable to lock dates.');
    } finally {
      setBusy(false);
    }
  }

  async function handleUnlock(block: BlockedDate) {
    setBusy(true);
    setFeedback('');
    try {
      await unlockDatesByOwner(block);
      setFeedback(`Unlocked ${block.startDate} to ${block.endDate}.`);
      await onRefresh();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Unable to unlock dates.');
    } finally {
      setBusy(false);
    }
  }

  const propBlocks = blockedDates.filter((b) => b.propertyId === activePropertyId);

  const statusLabel: Record<string, { text: string; cls: string }> = {
    available: { text: 'Available', cls: 'bg-white text-[#234232] border-[#E2DDD3]' },
    reserved: { text: 'Reserved', cls: 'bg-[#234232] text-white border-[#234232]' },
    pending: { text: 'Pending', cls: 'bg-[#EFECE6] text-[#8C6D46] border-[#8C6D46]/40' },
    blocked: { text: 'Blocked by Owner', cls: 'bg-[#1D231F] text-white border-[#1D231F]' },
    maintenance: { text: 'Maintenance', cls: 'bg-amber-50 text-amber-900 border-amber-300' },
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 bg-white border border-[#E2DDD3] rounded-xl p-4">
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label htmlFor="cal-prop" className="block text-xs font-medium text-[#525B54] mb-1">
              Property Calendar
            </label>
            <select
              id="cal-prop"
              value={activePropertyId}
              onChange={(e) => setSelectedPropertyId(e.target.value)}
              className="h-10 px-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg text-sm text-[#1D231F]"
            >
              {displayProperties.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {displayProperties.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setSelectedPropertyId(p.id)}
                className={`px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
                  activePropertyId === p.id
                    ? 'bg-[#234232] text-white'
                    : 'border border-[#E2DDD3] text-[#525B54] hover:bg-[#EFECE6]'
                }`}
              >
                {p.city || p.name}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs text-[#525B54]">
          <span>Available</span>
          <span>·</span>
          <span>Reserved</span>
          <span>·</span>
          <span>Pending</span>
          <span>·</span>
          <span>Blocked by Owner</span>
          <span>·</span>
          <span>Maintenance</span>
        </div>
      </div>

      {mode === 'calendar' && (
        <div className="bg-white border border-[#E2DDD3] rounded-xl p-6">
          <div className="flex items-center justify-between mb-6">
            <h2 className="font-serif-display text-2xl text-[#1D231F]">
              {viewDate.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}
            </h2>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setMonthOffset((m) => m - 1)}
                className="p-2 border border-[#E2DDD3] rounded-lg hover:bg-[#EFECE6]"
                aria-label="Previous month"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setMonthOffset(0)}
                className="px-3 py-1.5 text-xs border border-[#E2DDD3] rounded-lg hover:bg-[#EFECE6]"
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => setMonthOffset((m) => m + 1)}
                className="p-2 border border-[#E2DDD3] rounded-lg hover:bg-[#EFECE6]"
                aria-label="Next month"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-2 text-center text-xs font-medium text-[#525B54] mb-2">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
              <div key={d} className="py-1">
                {d}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-2">
            {monthDays.map((cell, idx) => {
              if (!cell) return <div key={`empty-${idx}`} className="h-20" />;
              const st = getStatusForDate(cell.iso);
              const meta = statusLabel[st] || statusLabel.available;
              return (
                <div
                  key={cell.iso}
                  className={`h-20 p-2 rounded-lg border flex flex-col justify-between text-left tabular-nums ${meta.cls}`}
                >
                  <span className="text-xs font-semibold">{cell.day}</span>
                  <span className="text-[10px] leading-tight">{meta.text}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Date Locking Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={handleLockSubmit}
          className="lg:col-span-5 bg-white border border-[#E2DDD3] rounded-xl p-6 space-y-4"
        >
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-[#234232]" aria-hidden="true" />
            <h3 className="font-serif-display text-2xl text-[#1D231F]">Lock Property Dates</h3>
          </div>
          <p className="text-xs text-[#525B54]">
            Block dates for personal stays, maintenance, or external bookings.
          </p>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-[#525B54] mb-1">Start Date</label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full h-10 px-2.5 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg text-xs tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs text-[#525B54] mb-1">End Date (Check-out)</label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full h-10 px-2.5 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg text-xs tabular-nums"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs text-[#525B54] mb-1">Lock Reason</label>
            <select
              value={reasonType}
              onChange={(e) => setReasonType(e.target.value as BlockReasonType)}
              className="w-full h-10 px-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg text-xs"
            >
              <option value="owner_personal">Owner Personal Use</option>
              <option value="maintenance">Maintenance / Repairs</option>
              <option value="external_airbnb">External Channel / Offline Booking</option>
            </select>
          </div>

          <div>
            <label className="block text-xs text-[#525B54] mb-1">Note (Optional)</label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. Owner personal stay or offline block ref"
              className="w-full h-10 px-3 bg-[#F7F6F2] border border-[#E2DDD3] rounded-lg text-xs"
            />
          </div>

          {feedback && <p className="text-xs text-[#234232] font-medium">{feedback}</p>}

          <button
            type="submit"
            disabled={busy}
            className="w-full py-2.5 bg-[#234232] text-white text-xs font-medium rounded-lg hover:bg-[#1A3326] disabled:opacity-50"
          >
            {busy ? 'Saving...' : 'Lock Dates'}
          </button>
        </form>

        <div className="lg:col-span-7 bg-white border border-[#E2DDD3] rounded-xl p-6">
          <h3 className="font-serif-display text-2xl text-[#1D231F] mb-4">Active Date Locks</h3>
          {propBlocks.length === 0 ? (
            <p className="text-sm text-[#525B54]">No owner locks set for this property.</p>
          ) : (
            <div className="space-y-3">
              {propBlocks.map((blk) => (
                <div
                  key={blk.id}
                  className="flex items-center justify-between gap-4 p-4 border border-[#E2DDD3] rounded-lg"
                >
                  <div>
                    <p className="text-sm font-medium text-[#1D231F] tabular-nums">
                      {blk.startDate} to {blk.endDate}
                    </p>
                    <p className="text-xs text-[#525B54] mt-0.5">
                      {blk.reasonType.replace('_', ' ')} {blk.note ? `· ${blk.note}` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleUnlock(blk)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-[#E2DDD3] rounded-lg text-xs font-medium hover:bg-[#EFECE6]"
                  >
                    <Unlock className="w-3.5 h-3.5" aria-hidden="true" />
                    Unlock
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
