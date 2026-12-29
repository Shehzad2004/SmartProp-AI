import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  Clock,
  MapPin,
  Phone,
  User as UserIcon,
  Video,
  Building2,
  X,
  AlertCircle,
  Loader2,
  ArrowRight,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { subscribeAvailableAgents } from '../services/agentService';
import {
  VISIT_TIME_SLOTS,
  createPropertyVisitRequest,
  formatVisitDateDisplay,
  getUpcomingVisitDates,
  isTimeSlotInPast,
  subscribePropertyOccupiedSlots,
} from '../services/visitService';
import {
  AgentProfile,
  Property,
  PropertyVisit,
  PropertyVisitSlot,
  VisitType,
} from '../types';

interface VisitBookingModalProps {
  property: Property;
  isOpen: boolean;
  onClose: () => void;
  onBooked?: (visit: PropertyVisit) => void;
}

export default function VisitBookingModal({
  property,
  isOpen,
  onClose,
  onBooked,
}: VisitBookingModalProps) {
  const { user, profile } = useAuth();
  const upcomingDates = useMemo(() => getUpcomingVisitDates(14), []);

  const [occupiedSlots, setOccupiedSlots] = useState<PropertyVisitSlot[]>([]);
  const [agents, setAgents] = useState<AgentProfile[]>([]);

  const isShowcaseHost = !property.agentId && /^u\d+$/.test(property.ownerId || '');
  const fixedSellerId = property.agentId || property.ownerId || 'u1';

  const [selectedSellerId, setSelectedSellerId] = useState<string>(fixedSellerId);
  const [selectedDate, setSelectedDate] = useState<string>(upcomingDates[0]?.dateStr || '');
  const [selectedTime, setSelectedTime] = useState<string>('');
  const [visitType, setVisitType] = useState<VisitType>('in_person');

  const [buyerName, setBuyerName] = useState(
    profile?.displayName || user?.displayName || 'Prospective Buyer'
  );
  const [buyerEmail, setBuyerEmail] = useState(
    profile?.email || user?.email || 'buyer@smartprop.ai'
  );
  const [buyerPhone, setBuyerPhone] = useState(profile?.phoneNumber || '+92 300 1234567');
  const [notes, setNotes] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [createdVisit, setCreatedVisit] = useState<PropertyVisit | null>(null);

  useEffect(() => {
    setSelectedSellerId(fixedSellerId);
  }, [fixedSellerId, property.id]);

  useEffect(() => {
    if (profile?.displayName) setBuyerName(profile.displayName);
    else if (user?.displayName) setBuyerName(user.displayName);

    if (profile?.email) setBuyerEmail(profile.email);
    else if (user?.email) setBuyerEmail(user.email);

    if (profile?.phoneNumber) setBuyerPhone(profile.phoneNumber);
  }, [profile?.displayName, profile?.email, profile?.phoneNumber, user?.displayName, user?.email]);

  useEffect(() => {
    if (!isOpen || !user) return;

    setCreatedVisit(null);
    setErrorMsg(null);

    const unsubSlots = subscribePropertyOccupiedSlots(
      property.id,
      (slots) => setOccupiedSlots(slots),
      (err) => {
        console.warn('Could not fetch property slots:', err);
        setOccupiedSlots([]);
      }
    );

    let unsubAgents: (() => void) | null = null;
    if (isShowcaseHost) {
      unsubAgents = subscribeAvailableAgents(
        (list) => {
          const otherAgents = list.filter((a) => a.uid !== user.uid);
          setAgents(otherAgents);
        },
        () => setAgents([])
      );
    }

    return () => {
      unsubSlots();
      if (unsubAgents) unsubAgents();
    };
  }, [isOpen, property.id, user?.uid, isShowcaseHost]);

  // Compute occupied slot lookup for quick availability checks
  const occupiedKeys = useMemo(() => {
    const map = new Set<string>();
    occupiedSlots.forEach((slot) => {
      map.add(`${slot.visitDate}__${slot.visitTime}`);
    });
    return map;
  }, [occupiedSlots]);

  const isSlotUnavailable = (dateStr: string, slot: string) =>
    isTimeSlotInPast(dateStr, slot) || occupiedKeys.has(`${dateStr}__${slot}`);

  // Auto-select the first available slot whenever date or occupied slots change
  useEffect(() => {
    if (!selectedDate) return;
    if (selectedTime && !isSlotUnavailable(selectedDate, selectedTime)) return;
    const firstOpen = VISIT_TIME_SLOTS.find((slot) => !isSlotUnavailable(selectedDate, slot));
    setSelectedTime(firstOpen || '');
  }, [selectedDate, occupiedKeys]);

  if (!isOpen) return null;

  const isOwnListing = Boolean(user && user.uid === selectedSellerId);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      setErrorMsg('Please sign in to schedule a property visit.');
      return;
    }
    if (isOwnListing) {
      setErrorMsg('You cannot request a visit on your own property listing.');
      return;
    }
    if (!selectedDate || !selectedTime) {
      setErrorMsg('Please select an available date and time slot.');
      return;
    }
    if (isSlotUnavailable(selectedDate, selectedTime)) {
      setErrorMsg('That time slot is no longer available. Please choose another time.');
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);

    try {
      const created = await createPropertyVisitRequest({
        property,
        buyerId: user.uid,
        buyerName,
        buyerEmail,
        buyerPhone,
        sellerId: selectedSellerId,
        visitDate: selectedDate,
        visitTime: selectedTime,
        visitType,
        notes,
      });
      setCreatedVisit(created);
      onBooked?.(created);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Unable to send visit request. Please check your details and try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center p-4">
      <div
        className="fixed inset-0 bg-slate-950/60"
        onClick={() => !submitting && onClose()}
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="visit-modal-title"
        className="relative z-10 w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-white rounded-3xl border border-slate-200 shadow-2xl"
      >
        {/* Header */}
        <div className="px-6 py-5 border-b border-slate-100 flex items-start justify-between gap-4">
          <div>
            <h3 id="visit-modal-title" className="text-xl font-bold text-slate-950">
              Schedule Property Visit
            </h3>
            <p className="text-xs text-slate-500 mt-1 flex items-center gap-1.5">
              <MapPin className="h-3.5 w-3.5 text-indigo-600 shrink-0" />
              <span className="truncate">
                {property.title} · {property.location}, {property.city}
              </span>
            </p>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Close visit booking dialog"
            className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {createdVisit ? (
          <div className="p-8 text-center space-y-5">
            <div className="w-16 h-16 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto border border-emerald-200">
              <CheckCircle2 className="h-8 w-8" />
            </div>
            <div>
              <h4 className="text-2xl font-bold text-slate-950">Appointment Request Sent</h4>
              <p className="text-sm text-slate-600 mt-2 max-w-md mx-auto">
                Your visit request for{' '}
                <strong className="text-slate-900">{createdVisit.propertyTitle}</strong> has been
                submitted and is awaiting seller confirmation.
              </p>
            </div>

            <div className="max-w-md mx-auto bg-slate-50 border border-slate-200 rounded-2xl p-4 text-left space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500">Appointment Date</span>
                <span className="font-semibold text-slate-900 tabular-nums">
                  {formatVisitDateDisplay(createdVisit.visitDate)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Time Slot</span>
                <span className="font-semibold text-slate-900 tabular-nums">
                  {createdVisit.visitTime}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Visit Mode</span>
                <span className="font-semibold text-slate-900">
                  {createdVisit.visitType === 'virtual'
                    ? 'Live Video Walkthrough'
                    : 'In-Person Viewing'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Status</span>
                <span className="font-semibold text-amber-700">Pending Confirmation</span>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-3 justify-center pt-2">
              <Link
                to="/buyer-dashboard?tab=visits"
                onClick={onClose}
                className="px-5 py-3 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700 transition inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
              >
                <span>Track Appointment Status</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
              <button
                type="button"
                onClick={onClose}
                className="px-5 py-3 rounded-xl border border-slate-200 text-slate-700 text-xs font-bold hover:bg-slate-50 transition cursor-pointer whitespace-nowrap shrink-0"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-6 space-y-6">
            {isOwnListing && (
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-medium flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>
                  This listing belongs to your account. Manage incoming visits from My Listings or
                  the Agent Desk.
                </span>
              </div>
            )}

            {/* 1. Visit Mode */}
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-700">
                1. Visit Format
              </label>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setVisitType('in_person')}
                  className={`px-4 py-3 rounded-xl border text-left transition cursor-pointer flex items-center gap-3 ${
                    visitType === 'in_person'
                      ? 'border-indigo-600 bg-indigo-50/70 text-indigo-950'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <Building2
                    className={`h-4 w-4 shrink-0 ${
                      visitType === 'in_person' ? 'text-indigo-600' : 'text-slate-400'
                    }`}
                  />
                  <div>
                    <p className="text-xs font-bold">In-Person Visit</p>
                    <p className="text-[11px] text-slate-500">Guided site walkthrough</p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setVisitType('virtual')}
                  className={`px-4 py-3 rounded-xl border text-left transition cursor-pointer flex items-center gap-3 ${
                    visitType === 'virtual'
                      ? 'border-indigo-600 bg-indigo-50/70 text-indigo-950'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <Video
                    className={`h-4 w-4 shrink-0 ${
                      visitType === 'virtual' ? 'text-indigo-600' : 'text-slate-400'
                    }`}
                  />
                  <div>
                    <p className="text-xs font-bold">Live Video Tour</p>
                    <p className="text-[11px] text-slate-500">Remote agent video call</p>
                  </div>
                </button>
              </div>
            </div>

            {/* 2. Date Picker */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                  <Calendar className="h-3.5 w-3.5 text-indigo-600" />
                  <span>2. Select Available Date</span>
                </label>
                <span className="text-[11px] text-slate-500 tabular-nums">
                  Next 14 days
                </span>
              </div>

              <div className="flex gap-2 overflow-x-auto pb-1">
                {upcomingDates.map((d) => {
                  const openCount = VISIT_TIME_SLOTS.filter(
                    (slot) => !isSlotUnavailable(d.dateStr, slot)
                  ).length;
                  const isSelected = selectedDate === d.dateStr;
                  const noSlots = openCount === 0;

                  return (
                    <button
                      key={d.dateStr}
                      type="button"
                      disabled={noSlots}
                      onClick={() => setSelectedDate(d.dateStr)}
                      className={`min-w-[74px] px-3 py-2.5 rounded-xl border text-center transition shrink-0 ${
                        noSlots
                          ? 'border-slate-100 bg-slate-50 text-slate-300 cursor-not-allowed'
                          : isSelected
                          ? 'border-indigo-600 bg-indigo-600 text-white cursor-pointer'
                          : 'border-slate-200 bg-white text-slate-800 hover:border-indigo-400 cursor-pointer'
                      }`}
                    >
                      <p
                        className={`text-[10px] font-medium ${
                          isSelected ? 'text-indigo-100' : 'text-slate-500'
                        }`}
                      >
                        {d.isToday ? 'Today' : d.weekday}
                      </p>
                      <p className="text-base font-bold tabular-nums leading-tight mt-0.5">
                        {d.dayNumber}
                      </p>
                      <p
                        className={`text-[10px] ${
                          isSelected ? 'text-indigo-100' : 'text-slate-400'
                        }`}
                      >
                        {d.monthLabel} · {openCount} open
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 3. Time Slots */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 text-indigo-600" />
                  <span>3. Select Available Time Slot</span>
                </label>
                <span className="text-[11px] text-slate-500">
                  {formatVisitDateDisplay(selectedDate)}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {VISIT_TIME_SLOTS.map((slot) => {
                  const isPast = isTimeSlotInPast(selectedDate, slot);
                  const isBooked = occupiedKeys.has(`${selectedDate}__${slot}`);
                  const disabled = isPast || isBooked;
                  const isSelected = selectedTime === slot && !disabled;

                  return (
                    <button
                      key={slot}
                      type="button"
                      disabled={disabled}
                      onClick={() => setSelectedTime(slot)}
                      className={`px-3 py-2.5 rounded-xl border text-left transition flex items-center justify-between ${
                        disabled
                          ? 'border-slate-100 bg-slate-50 text-slate-400 cursor-not-allowed'
                          : isSelected
                          ? 'border-indigo-600 bg-indigo-50 text-indigo-950 font-semibold cursor-pointer'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-indigo-400 cursor-pointer'
                      }`}
                    >
                      <span className="text-xs tabular-nums font-semibold">{slot}</span>
                      <span
                        className={`text-[10px] font-medium ${
                          isBooked
                            ? 'text-rose-600'
                            : isPast
                            ? 'text-slate-400'
                            : isSelected
                            ? 'text-indigo-700'
                            : 'text-emerald-700'
                        }`}
                      >
                        {isBooked ? 'Booked' : isPast ? 'Passed' : 'Open'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Optional Representative picker when viewing a catalog showcase property */}
            {isShowcaseHost && agents.length > 0 && (
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  Assigned Property Representative
                </label>
                <select
                  value={selectedSellerId}
                  onChange={(e) => setSelectedSellerId(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-800 focus:border-indigo-600 focus:bg-white outline-none"
                >
                  <option value={fixedSellerId}>Property Owner / Showcase Desk</option>
                  {agents.map((agent) => (
                    <option key={agent.uid} value={agent.uid}>
                      {agent.displayName} — {agent.agencyName} ({agent.city})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* 4. Visitor Details */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-2 border-t border-slate-100">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Your Name
                </label>
                <div className="relative">
                  <UserIcon className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                  <input
                    type="text"
                    required
                    maxLength={100}
                    value={buyerName}
                    onChange={(e) => setBuyerName(e.target.value)}
                    className="w-full pl-9 pr-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-900 focus:border-indigo-600 focus:bg-white outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Contact Phone
                </label>
                <div className="relative">
                  <Phone className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                  <input
                    type="tel"
                    required
                    minLength={5}
                    maxLength={32}
                    placeholder="+92 300 1234567"
                    value={buyerPhone}
                    onChange={(e) => setBuyerPhone(e.target.value)}
                    className="w-full pl-9 pr-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-900 tabular-nums focus:border-indigo-600 focus:bg-white outline-none"
                  />
                </div>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Notes for Seller / Agent (Optional)
                </label>
                <textarea
                  rows={2}
                  maxLength={500}
                  placeholder="Questions to discuss during the walkthrough, parking instructions, or family attendees..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-900 focus:border-indigo-600 focus:bg-white outline-none"
                />
              </div>
            </div>

            {errorMsg && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-100">
              <button
                type="button"
                disabled={submitting}
                onClick={onClose}
                className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-600 text-xs font-semibold hover:bg-slate-50 transition cursor-pointer whitespace-nowrap shrink-0"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || !selectedDate || !selectedTime || isOwnListing}
                className="px-5 py-2.5 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700 transition flex items-center gap-2 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Sending Request...</span>
                  </>
                ) : (
                  <>
                    <Calendar className="h-4 w-4" />
                    <span>Send Visit Request</span>
                  </>
                )}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
