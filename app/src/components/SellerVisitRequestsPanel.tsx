import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Ban,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  Loader2,
  Mail,
  MapPin,
  Phone,
  Video,
  XCircle,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { PropertyVisit, VisitStatus } from '../types';
import {
  formatVisitDateDisplay,
  updateVisitStatusBySeller,
} from '../services/visitService';

interface SellerVisitRequestsPanelProps {
  visits: PropertyVisit[];
  loading?: boolean;
  title?: string;
  subtitle?: string;
}

export default function SellerVisitRequestsPanel({
  visits,
  loading = false,
  title = 'Incoming Property Visit Requests',
  subtitle = 'Review buyer visit appointments, confirm viewing times, or decline with a note',
}: SellerVisitRequestsPanelProps) {
  const [statusFilter, setStatusFilter] = useState<'all' | VisitStatus>('all');
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [busyVisitId, setBusyVisitId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const pendingCount = useMemo(
    () => visits.filter((v) => v.status === VisitStatus.PENDING).length,
    [visits]
  );

  const filteredVisits = useMemo(() => {
    if (statusFilter === 'all') return visits;
    return visits.filter((v) => v.status === statusFilter);
  }, [visits, statusFilter]);

  const handleDecision = async (
    visitId: string,
    decision: VisitStatus.ACCEPTED | VisitStatus.REJECTED
  ) => {
    setBusyVisitId(visitId);
    setActionError(null);
    try {
      await updateVisitStatusBySeller(visitId, decision, noteDrafts[visitId]);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to update visit request status.'
      );
    } finally {
      setBusyVisitId(null);
    }
  };

  return (
    <section className="bg-white rounded-[2.5rem] border border-slate-200 shadow-sm p-6 sm:p-8 space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h2 className="text-xl font-black text-slate-950 tracking-tight">{title}</h2>
            <span className="text-xs font-bold text-amber-700 tabular-nums">
              {pendingCount} pending
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1">{subtitle}</p>
        </div>

        <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg overflow-x-auto">
          {[
            { id: 'all' as const, label: `All (${visits.length})` },
            { id: VisitStatus.PENDING, label: 'Pending' },
            { id: VisitStatus.ACCEPTED, label: 'Accepted' },
            { id: VisitStatus.REJECTED, label: 'Rejected' },
          ].map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setStatusFilter(f.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition cursor-pointer whitespace-nowrap shrink-0 ${
                statusFilter === f.id
                  ? 'bg-white text-slate-950 shadow-sm'
                  : 'text-slate-600 hover:text-slate-950'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {actionError && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{actionError}</span>
        </div>
      )}

      {loading ? (
        <div className="py-12 text-center">
          <Loader2 className="h-7 w-7 text-indigo-600 animate-spin mx-auto mb-3" />
          <p className="text-xs font-semibold text-slate-500">Loading visit requests...</p>
        </div>
      ) : filteredVisits.length === 0 ? (
        <div className="py-12 text-center space-y-2 border border-dashed border-slate-200 rounded-2xl">
          <Calendar className="h-8 w-8 text-slate-300 mx-auto" />
          <p className="text-sm font-bold text-slate-800">
            {statusFilter === 'all'
              ? 'No property visit requests yet'
              : `No ${statusFilter} visit requests`}
          </p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            When buyers schedule a visit date and time on one of your listings, you can accept or
            reject the request here.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-slate-100">
          {filteredVisits.map((visit) => {
            const isBusy = busyVisitId === visit.id;
            const canDecide = visit.status === VisitStatus.PENDING;

            return (
              <div key={visit.id} className="py-5 first:pt-0 last:pb-0 space-y-4">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="flex items-start gap-4 min-w-0">
                    <div className="w-16 h-16 rounded-xl overflow-hidden bg-slate-100 border border-slate-200 shrink-0">
                      {visit.propertyImage ? (
                        <img
                          src={visit.propertyImage}
                          alt={visit.propertyTitle}
                          className="w-full h-full object-cover"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-slate-400">
                          <Building2 className="h-6 w-6" />
                        </div>
                      )}
                    </div>

                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="font-bold text-slate-900 tabular-nums">
                          {formatVisitDateDisplay(visit.visitDate)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-bold text-indigo-700 tabular-nums">
                          {visit.visitTime}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1">
                          {visit.visitType === 'virtual' ? (
                            <>
                              <Video className="h-3.5 w-3.5 text-indigo-600" />
                              Live Video Tour
                            </>
                          ) : (
                            <>
                              <Building2 className="h-3.5 w-3.5 text-indigo-600" />
                              In-Person Visit
                            </>
                          )}
                        </span>
                      </div>

                      <Link
                        to={`/property/${visit.propertyId}`}
                        className="text-base font-bold text-slate-950 hover:text-indigo-600 transition block truncate"
                      >
                        {visit.propertyTitle}
                      </Link>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                        <span className="font-semibold text-slate-900">{visit.buyerName}</span>
                        <span className="inline-flex items-center gap-1 tabular-nums">
                          <Phone className="h-3 w-3 text-slate-400" />
                          {visit.buyerPhone}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Mail className="h-3 w-3 text-slate-400" />
                          {visit.buyerEmail}
                        </span>
                        <span className="inline-flex items-center gap-1 text-slate-500">
                          <MapPin className="h-3 w-3 text-slate-400" />
                          {visit.propertyLocation}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Status Readout */}
                  <div className="shrink-0">
                    {visit.status === VisitStatus.PENDING && (
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-700">
                        <Clock className="h-4 w-4 shrink-0" />
                        Pending Decision
                      </span>
                    )}
                    {visit.status === VisitStatus.ACCEPTED && (
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700">
                        <CheckCircle2 className="h-4 w-4 shrink-0" />
                        Accepted
                      </span>
                    )}
                    {visit.status === VisitStatus.REJECTED && (
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-rose-700">
                        <XCircle className="h-4 w-4 shrink-0" />
                        Rejected
                      </span>
                    )}
                    {visit.status === VisitStatus.CANCELLED && (
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-500">
                        <Ban className="h-4 w-4 shrink-0" />
                        Cancelled by Buyer
                      </span>
                    )}
                  </div>
                </div>

                {visit.notes && (
                  <p className="text-xs text-slate-600 bg-slate-50 rounded-xl px-4 py-2.5">
                    <strong className="text-slate-800">Buyer notes:</strong> {visit.notes}
                  </p>
                )}

                {visit.sellerNote && !canDecide && (
                  <p className="text-xs text-indigo-900 bg-indigo-50/70 rounded-xl px-4 py-2.5">
                    <strong className="text-indigo-700">Your response note:</strong>{' '}
                    {visit.sellerNote}
                  </p>
                )}

                {canDecide && (
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 pt-1">
                    <input
                      type="text"
                      maxLength={500}
                      placeholder="Optional response note (e.g., Gate access details or alternate slot)..."
                      value={noteDrafts[visit.id] || ''}
                      onChange={(e) =>
                        setNoteDrafts((prev) => ({ ...prev, [visit.id]: e.target.value }))
                      }
                      className="flex-grow px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-900 focus:border-indigo-600 focus:bg-white outline-none"
                    />
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleDecision(visit.id, VisitStatus.ACCEPTED)}
                        className="px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 transition inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>{isBusy ? 'Saving...' : 'Accept Visit'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleDecision(visit.id, VisitStatus.REJECTED)}
                        className="px-4 py-2.5 rounded-xl border border-rose-200 text-rose-700 text-xs font-bold hover:bg-rose-50 transition inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        <span>Reject</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
