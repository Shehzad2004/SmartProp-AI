import React, { useState, useEffect, useMemo } from 'react';
import { 
  Building, MapPin, DollarSign, Loader2, CheckCircle2, 
  XCircle, Clock, CreditCard, Download, FileText, Sparkles, 
  ShieldCheck, AlertCircle, Printer, ArrowUpRight, HelpCircle, FileCheck2, Plus,
  Calendar, Video, Building2, Ban
} from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import { db, auth } from '../lib/firebase';
import { onAuthStateChanged } from 'firebase/auth';
import { collection, query, where, updateDoc, doc, onSnapshot } from 'firebase/firestore';
import { Offer, OfferStatus, PropertyVisit, VisitStatus } from '../types';
import { analyzePurchaseDocument } from '../services/geminiService';
import {
  cancelVisitByBuyer,
  formatVisitDateDisplay,
  subscribeBuyerVisits,
} from '../services/visitService';

const defaultSeedOffers: Offer[] = [
  {
    id: 'OFFER-782914',
    propertyId: '1',
    propertyTitle: 'Modern Villa with Smart Features',
    propertyPrice: 45000000,
    propertyImage: 'https://images.unsplash.com/photo-1613490493576-7fde63acd811?auto=format&fit=crop&q=80&w=800',
    propertyLocation: 'Sector F-7, Islamabad',
    buyerId: 'demo-buyer',
    buyerName: 'Muhammad Hamza',
    buyerEmail: 'hamza@smartprop.ai',
    sellerId: 'u1',
    offeredPrice: 44000000,
    paymentMethod: 'cash',
    status: OfferStatus.ACCEPTED,
    tokenAmountPaid: 880000,
    notes: 'Subject to registry mutation copy verification at local revenue office.',
    createdAt: new Date(Date.now() - 86400000 * 2).toISOString(),
    updatedAt: new Date(Date.now() - 86400000).toISOString()
  },
  {
    id: 'OFFER-639102',
    propertyId: '2',
    propertyTitle: 'Luxury Apartment in Bahria Town',
    propertyPrice: 12000000,
    propertyImage: 'https://images.unsplash.com/photo-1545324418-cc1a3fa10c00?auto=format&fit=crop&q=80&w=800',
    propertyLocation: 'Phase 7, Rawalpindi',
    buyerId: 'demo-buyer',
    buyerName: 'Muhammad Hamza',
    buyerEmail: 'hamza@smartprop.ai',
    sellerId: 'u2',
    offeredPrice: 11500000,
    paymentMethod: 'mortgage',
    status: OfferStatus.COMPLETED,
    tokenAmountPaid: 230000,
    transactionId: 'TXN-94820194',
    digitalSignature: 'Muhammad Hamza (Authorized)',
    notes: 'Meezan Bank Home Finance preliminary approval letter attached.',
    createdAt: new Date(Date.now() - 86400000 * 5).toISOString(),
    updatedAt: new Date(Date.now() - 86400000 * 2).toISOString()
  }
];

export default function BuyerDashboard() {
  const [searchParams, setSearchParams] = useSearchParams();
  const urlTab = searchParams.get('tab');
  const [activeSection, setActiveSection] = useState<'all' | 'visits' | 'offers'>(
    urlTab === 'visits' ? 'visits' : urlTab === 'offers' ? 'offers' : 'all'
  );

  const [offers, setOffers] = useState<Offer[]>(defaultSeedOffers);
  const [loading, setLoading] = useState(false);

  const [visits, setVisits] = useState<PropertyVisit[]>([]);
  const [visitsLoading, setVisitsLoading] = useState(true);
  const [visitStatusFilter, setVisitStatusFilter] = useState<'all' | VisitStatus>('all');
  const [cancellingVisitId, setCancellingVisitId] = useState<string | null>(null);
  const [visitActionError, setVisitActionError] = useState<string | null>(null);

  useEffect(() => {
    if (urlTab === 'visits' || urlTab === 'offers' || urlTab === 'all') {
      setActiveSection(urlTab);
    }
  }, [urlTab]);

  const handleSwitchSection = (section: 'all' | 'visits' | 'offers') => {
    setActiveSection(section);
    setSearchParams(section === 'all' ? {} : { tab: section });
  };

  // Modal / Interaction states
  const [selectedOffer, setSelectedOffer] = useState<Offer | null>(null);
  const [isPaymentOpen, setIsPaymentOpen] = useState(false);
  const [isContractOpen, setIsContractOpen] = useState(false);

  // Payment Form state
  const [paymentMethod, setPaymentMethod] = useState<'bank' | 'jazzcash' | 'easypaisa'>('bank');
  const [cardNumber, setCardNumber] = useState('');
  const [accountHolder, setAccountHolder] = useState('');
  const [pin, setPin] = useState('');
  const [isPaying, setIsPaying] = useState(false);
  const [paymentSuccess, setPaymentSuccess] = useState(false);
  const [signature, setSignature] = useState('');

  // AI Legal Advisor states
  const [selectedDocType, setSelectedDocType] = useState('Fard-e-Malkiat');
  const [documentText, setDocumentText] = useState('Khasra No: 412/18, Khewat No: 94, Mauza F-7, Sub-Registrar Islamabad. Verified owner: Tariq Mehmood, Title: Freehold without encumbrances.');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [docAnalysisError, setDocAnalysisError] = useState<string | null>(null);
  const [aiAnalysisResult, setAiAnalysisResult] = useState<{
    legalityScore: number;
    status: string;
    analysis: string;
    recommendations: string[];
  } | null>(null);

  useEffect(() => {
    let unsubscribeSnapshot: (() => void) | null = null;
    let unsubscribeVisits: (() => void) | null = null;

    const unsubscribeAuth = onAuthStateChanged(auth, (currentUser) => {
      if (unsubscribeSnapshot) {
        unsubscribeSnapshot();
        unsubscribeSnapshot = null;
      }
      if (unsubscribeVisits) {
        unsubscribeVisits();
        unsubscribeVisits = null;
      }

      if (!currentUser) {
        setOffers(defaultSeedOffers);
        setVisits([]);
        setLoading(false);
        setVisitsLoading(false);
        return;
      }

      setLoading(true);
      setVisitsLoading(true);
      const q = query(collection(db, 'offers'), where('buyerId', '==', currentUser.uid));

      unsubscribeSnapshot = onSnapshot(q, (snapshot) => {
        const list: Offer[] = [];
        snapshot.forEach((docSnap) => {
          list.push({ id: docSnap.id, ...docSnap.data() } as Offer);
        });
        if (list.length > 0) {
          list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
          setOffers(list);
        } else {
          setOffers(defaultSeedOffers);
        }
        setLoading(false);
      }, (error) => {
        console.warn("Firestore onSnapshot using fallback seed offers:", error);
        setOffers(defaultSeedOffers);
        setLoading(false);
      });

      unsubscribeVisits = subscribeBuyerVisits(currentUser.uid, (list) => {
        setVisits(list);
        setVisitsLoading(false);
      });
    });

    return () => {
      unsubscribeAuth();
      if (unsubscribeSnapshot) {
        unsubscribeSnapshot();
      }
      if (unsubscribeVisits) {
        unsubscribeVisits();
      }
    };
  }, []);

  const handleCancelVisit = async (visitId: string) => {
    setCancellingVisitId(visitId);
    setVisitActionError(null);
    try {
      await cancelVisitByBuyer(visitId);
    } catch (err) {
      setVisitActionError(
        err instanceof Error ? err.message : 'Could not cancel visit appointment.'
      );
    } finally {
      setCancellingVisitId(null);
    }
  };

  const filteredVisits = useMemo(() => {
    if (visitStatusFilter === 'all') return visits;
    return visits.filter((v) => v.status === visitStatusFilter);
  }, [visits, visitStatusFilter]);

  const handleDocumentAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsAnalyzing(true);
    setDocAnalysisError(null);
    try {
      const result = await analyzePurchaseDocument(selectedDocType, documentText);
      setAiAnalysisResult(result);
    } catch (err) {
      console.error(err);
      setDocAnalysisError(err instanceof Error ? err.message : 'Unable to analyze document right now.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handlePayToken = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOffer) return;
    setIsPaying(true);
    const tokenAmount = Math.round(selectedOffer.offeredPrice * 0.02);
    const mockTxnId = 'TXN-' + Math.floor(10000000 + Math.random() * 90000000);

    setTimeout(async () => {
      try {
        if (auth.currentUser) {
          const offerRef = doc(db, 'offers', selectedOffer.id);
          await updateDoc(offerRef, {
            status: OfferStatus.COMPLETED,
            tokenAmountPaid: tokenAmount,
            transactionId: mockTxnId,
            digitalSignature: signature || auth.currentUser?.displayName || 'DIGITAL_ESCROW_AUTH',
            updatedAt: new Date().toISOString()
          });
        }
      } catch (err) {
        console.warn("Local update fallback:", err);
      }

      setOffers(prev => prev.map(o => o.id === selectedOffer.id ? {
        ...o,
        status: OfferStatus.COMPLETED,
        tokenAmountPaid: tokenAmount,
        transactionId: mockTxnId,
        digitalSignature: signature || 'DIGITAL_ESCROW_AUTH',
        updatedAt: new Date().toISOString()
      } : o));

      setPaymentSuccess(true);
      setTimeout(() => {
        setIsPaymentOpen(false);
        setPaymentSuccess(false);
        setSelectedOffer(null);
      }, 2000);
      setIsPaying(false);
    }, 1200);
  };

  const printContract = () => {
    window.print();
  };

  const pendingOffers = offers.filter(o => o.status === OfferStatus.PENDING).length;
  const acceptedOffers = offers.filter(o => o.status === OfferStatus.ACCEPTED).length;
  const completedDeals = offers.filter(o => o.status === OfferStatus.COMPLETED).length;
  const activeVisitsCount = visits.filter(
    v => v.status === VisitStatus.PENDING || v.status === VisitStatus.ACCEPTED
  ).length;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
      {/* Header section */}
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center mb-10 gap-8">
        <div>
          <div className="inline-flex items-center space-x-2 bg-indigo-50 text-indigo-700 px-4 py-1.5 rounded-full text-[10px] font-black tracking-[0.2em] uppercase mb-4 shadow-sm">
            <Building className="h-4 w-4" />
            <span>Buyer Portfolio Center</span>
          </div>
          <h1 className="text-4xl lg:text-6xl font-black text-slate-950 tracking-tight leading-[1.05]">
            My Visits &amp; <br/><span className="text-indigo-600">Proposals.</span>
          </h1>
          <p className="text-slate-500 font-medium mt-4 max-w-lg leading-relaxed">
            Track scheduled property visits, manage active land bids, execute formal biyana deposits, and consult AI legal guidelines.
          </p>
        </div>

        {/* Dynamic statistics */}
        <div className="flex flex-wrap gap-4 w-full lg:w-auto">
          <button
            type="button"
            onClick={() => handleSwitchSection('visits')}
            className="bg-white border border-slate-200 px-6 py-4 rounded-2xl shadow-sm flex items-center gap-4 text-left hover:border-indigo-400 transition cursor-pointer"
          >
            <div className="bg-indigo-50 p-3 rounded-xl text-indigo-600 font-black tabular-nums">
              {activeVisitsCount}
            </div>
            <div>
              <p className="text-[10px] font-bold text-slate-500">Scheduled Visits</p>
              <p className="text-sm font-bold text-slate-800 tabular-nums">{visits.length} total</p>
            </div>
          </button>
          <div className="bg-white border border-slate-100 px-6 py-4 rounded-2xl shadow-sm flex items-center gap-4">
            <div className="bg-indigo-50 p-3 rounded-xl text-indigo-600 font-black tabular-nums">
              {pendingOffers}
            </div>
            <div>
              <p className="text-[10px] font-bold text-slate-500">Pending Offers</p>
              <p className="text-sm font-bold text-slate-800">In review</p>
            </div>
          </div>
          <div className="bg-white border border-slate-100 px-6 py-4 rounded-2xl shadow-sm flex items-center gap-4">
            <div className="bg-amber-50 p-3 rounded-xl text-amber-600 font-black tabular-nums">
              {acceptedOffers}
            </div>
            <div>
              <p className="text-[10px] font-bold text-slate-500">Accepted</p>
              <p className="text-sm font-bold text-slate-800">Awaiting Deposit</p>
            </div>
          </div>
          <div className="bg-white border border-slate-100 px-6 py-4 rounded-2xl shadow-sm flex items-center gap-4">
            <div className="bg-emerald-50 p-3 rounded-xl text-emerald-600 font-black tabular-nums">
              {completedDeals}
            </div>
            <div>
              <p className="text-[10px] font-bold text-slate-500">Secured Deals</p>
              <p className="text-sm font-bold text-slate-800">Biyana completed</p>
            </div>
          </div>
        </div>
      </div>

      {/* Section Switcher */}
      <div className="mb-8 inline-flex items-center gap-1 p-1 bg-slate-100 rounded-xl border border-slate-200">
        {[
          { id: 'all' as const, label: 'All Activity' },
          { id: 'visits' as const, label: `Property Visits (${visits.length})` },
          { id: 'offers' as const, label: `Purchase Offers (${offers.length})` },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => handleSwitchSection(tab.id)}
            className={`px-4 py-2 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0 ${
              activeSection === tab.id
                ? 'bg-white text-slate-950 shadow-sm'
                : 'text-slate-600 hover:text-slate-950'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-12 items-start">
        {/* Left 2 Cols: Scheduled Property Visits + Offers List */}
        <div className="lg:col-span-2 space-y-8">
          {(activeSection === 'all' || activeSection === 'visits') && (
            <div className="bg-white rounded-[2.5rem] border border-slate-200 shadow-sm p-8">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
                <div>
                  <h3 className="text-xl font-black text-slate-900 tracking-tight">
                    Scheduled Property Visits
                  </h3>
                  <p className="text-xs text-slate-500 mt-1">
                    Track real-time confirmation status from property sellers and agents
                  </p>
                </div>

                <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg overflow-x-auto">
                  {[
                    { id: 'all' as const, label: 'All' },
                    { id: VisitStatus.PENDING, label: 'Pending' },
                    { id: VisitStatus.ACCEPTED, label: 'Accepted' },
                    { id: VisitStatus.REJECTED, label: 'Rejected' },
                    { id: VisitStatus.CANCELLED, label: 'Cancelled' },
                  ].map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setVisitStatusFilter(f.id)}
                      className={`px-3 py-1.5 rounded-md text-xs font-medium transition cursor-pointer whitespace-nowrap shrink-0 ${
                        visitStatusFilter === f.id
                          ? 'bg-white text-slate-950 shadow-sm'
                          : 'text-slate-600 hover:text-slate-950'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              {visitActionError && (
                <div className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{visitActionError}</span>
                </div>
              )}

              {visitsLoading ? (
                <div className="py-14 text-center">
                  <Loader2 className="h-8 w-8 text-indigo-600 animate-spin mx-auto mb-3" />
                  <p className="text-xs font-semibold text-slate-500">
                    Loading scheduled visits...
                  </p>
                </div>
              ) : filteredVisits.length === 0 ? (
                <div className="py-14 text-center space-y-3 border border-dashed border-slate-200 rounded-2xl">
                  <Calendar className="h-8 w-8 text-slate-300 mx-auto" />
                  <div>
                    <h4 className="text-sm font-bold text-slate-800">
                      {visitStatusFilter === 'all'
                        ? 'No property visits scheduled yet'
                        : `No ${visitStatusFilter} property visits`}
                    </h4>
                    <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
                      Open any listing and choose Schedule Property Visit to book an in-person or live video tour.
                    </p>
                  </div>
                  <Link
                    to="/search"
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700 transition"
                  >
                    Browse Properties
                  </Link>
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {filteredVisits.map((visit) => (
                    <div key={visit.id} className="py-5 first:pt-0 last:pb-0 space-y-3">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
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
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 text-xs text-slate-500">
                              <span className="tabular-nums font-medium">
                                {formatVisitDateDisplay(visit.visitDate)}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="tabular-nums font-semibold text-slate-700">
                                {visit.visitTime}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-1">
                                {visit.visitType === 'virtual' ? (
                                  <>
                                    <Video className="h-3 w-3 text-indigo-600" />
                                    Video Tour
                                  </>
                                ) : (
                                  <>
                                    <Building2 className="h-3 w-3 text-indigo-600" />
                                    In-Person
                                  </>
                                )}
                              </span>
                            </div>
                            <Link
                              to={`/property/${visit.propertyId}`}
                              className="font-bold text-slate-950 text-base hover:text-indigo-600 transition block truncate mt-0.5"
                            >
                              {visit.propertyTitle}
                            </Link>
                            <p className="text-xs text-slate-500 flex items-center gap-1 truncate mt-0.5">
                              <MapPin className="h-3.5 w-3.5 text-indigo-500 shrink-0" />
                              <span>{visit.propertyLocation}</span>
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2.5 shrink-0">
                          {visit.status === VisitStatus.PENDING && (
                            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-700">
                              <Clock className="h-4 w-4 shrink-0" />
                              Pending Seller Review
                            </span>
                          )}
                          {visit.status === VisitStatus.ACCEPTED && (
                            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700">
                              <CheckCircle2 className="h-4 w-4 shrink-0" />
                              Confirmed
                            </span>
                          )}
                          {visit.status === VisitStatus.REJECTED && (
                            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-rose-700">
                              <XCircle className="h-4 w-4 shrink-0" />
                              Declined by Seller
                            </span>
                          )}
                          {visit.status === VisitStatus.CANCELLED && (
                            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-500">
                              <Ban className="h-4 w-4 shrink-0" />
                              Cancelled
                            </span>
                          )}
                        </div>
                      </div>

                      {(visit.notes || visit.sellerNote) && (
                        <div className="bg-slate-50 rounded-xl px-4 py-3 text-xs space-y-1">
                          {visit.notes && (
                            <p className="text-slate-600">
                              <strong className="text-slate-800">Your note:</strong> {visit.notes}
                            </p>
                          )}
                          {visit.sellerNote && (
                            <p className="text-indigo-900">
                              <strong className="text-indigo-700">Seller response:</strong>{' '}
                              {visit.sellerNote}
                            </p>
                          )}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-end gap-2">
                        <Link
                          to={`/property/${visit.propertyId}`}
                          className="px-3.5 py-2 rounded-lg border border-slate-200 text-slate-700 text-xs font-semibold hover:bg-slate-50 transition whitespace-nowrap shrink-0"
                        >
                          View Property
                        </Link>
                        {(visit.status === VisitStatus.PENDING ||
                          visit.status === VisitStatus.ACCEPTED) && (
                          <button
                            type="button"
                            disabled={cancellingVisitId === visit.id}
                            onClick={() => handleCancelVisit(visit.id)}
                            className="px-3.5 py-2 rounded-lg border border-rose-200 text-rose-700 text-xs font-semibold hover:bg-rose-50 transition cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                          >
                            {cancellingVisitId === visit.id ? 'Cancelling...' : 'Cancel Visit'}
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {(activeSection === 'all' || activeSection === 'offers') && (
            <div className="bg-white rounded-[2.5rem] border border-slate-100 shadow-xl shadow-slate-100/40 p-8">
              <h3 className="text-xl font-black text-slate-900 uppercase tracking-tight mb-8">Offer Registries</h3>
            
            {loading ? (
              <div className="py-20 text-center">
                <Loader2 className="h-10 w-10 text-indigo-600 animate-spin mx-auto mb-4" />
                <p className="text-slate-400 text-sm font-semibold uppercase tracking-wider">Loading purchase proposals...</p>
              </div>
            ) : offers.length === 0 ? (
              <div className="py-20 text-center space-y-4">
                <div className="w-16 h-16 bg-slate-50 border border-slate-100 rounded-full flex items-center justify-center mx-auto text-slate-300">
                  <FileText className="h-8 w-8" />
                </div>
                <h4 className="text-lg font-black uppercase text-slate-700">No active bids found</h4>
                <p className="text-sm text-slate-400 max-w-sm mx-auto font-medium">
                  Go to our listings page, select a property, and submit a purchase proposal to register it here.
                </p>
              </div>
            ) : (
              <div className="space-y-6">
                {offers.map((offer) => {
                  const tokenAmt = Math.round(offer.offeredPrice * 0.02);
                  return (
                    <div 
                      key={offer.id} 
                      className="border border-slate-100 rounded-[2rem] p-6 hover:shadow-lg transition-all duration-300 bg-white"
                    >
                      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
                        <div className="flex items-center gap-5">
                          <div className="w-20 h-20 rounded-2xl overflow-hidden shrink-0 bg-slate-100 border border-slate-200">
                            <img 
                              src={offer.propertyImage || "https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&q=80&w=400"} 
                              alt={offer.propertyTitle} 
                              className="w-full h-full object-cover"
                              referrerPolicy="no-referrer"
                            />
                          </div>
                          <div>
                            <span className="text-[9px] font-black bg-indigo-50 text-indigo-700 px-3 py-1 rounded-full uppercase tracking-widest">
                              ID: {offer.id.slice(0, 12)}
                            </span>
                            <h4 className="font-black text-slate-900 text-lg leading-tight mt-2 mb-1">{offer.propertyTitle}</h4>
                            <p className="text-xs text-slate-400 font-bold flex items-center">
                              <MapPin className="h-3.5 w-3.5 text-indigo-500 mr-1" />
                              {offer.propertyLocation}
                            </p>
                          </div>
                        </div>

                        {/* Badges */}
                        <div className="flex flex-wrap items-center gap-3">
                          {offer.status === OfferStatus.PENDING && (
                            <span className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-black uppercase tracking-widest bg-amber-50 text-amber-600 border border-amber-200/50">
                              <Clock className="h-3.5 w-3.5" />
                              Pending Review
                            </span>
                          )}
                          {offer.status === OfferStatus.ACCEPTED && (
                            <span className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-black uppercase tracking-widest bg-emerald-50 text-emerald-600 border border-emerald-200/50">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Offer Accepted
                            </span>
                          )}
                          {offer.status === OfferStatus.COMPLETED && (
                            <span className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-black uppercase tracking-widest bg-indigo-50 text-indigo-600 border border-indigo-200/50">
                              <ShieldCheck className="h-3.5 w-3.5" />
                              Secured (Biyana Paid)
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Pricing Breakdown */}
                      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-6 pt-6 border-t border-slate-50 text-center md:text-left bg-slate-50/50 p-4 rounded-2xl">
                        <div>
                          <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">Listed Price</p>
                          <p className="text-sm font-black text-slate-700">PKR {(offer.propertyPrice / 100000).toFixed(1)} Lakh</p>
                        </div>
                        <div>
                          <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">Offered Price</p>
                          <p className="text-sm font-black text-indigo-600">PKR {(offer.offeredPrice / 100000).toFixed(1)} Lakh</p>
                        </div>
                        <div>
                          <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">Payment Method</p>
                          <p className="text-xs font-bold text-slate-600 uppercase tracking-wide">{offer.paymentMethod}</p>
                        </div>
                        <div>
                          <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">Submitted On</p>
                          <p className="text-xs font-semibold text-slate-500">{new Date(offer.createdAt).toLocaleDateString()}</p>
                        </div>
                      </div>

                      {/* Call-to-actions */}
                      <div className="flex flex-wrap gap-3 mt-6 justify-end">
                        {offer.status === OfferStatus.ACCEPTED && (
                          <button 
                            onClick={() => { setSelectedOffer(offer); setIsPaymentOpen(true); }}
                            className="bg-amber-500 text-slate-950 font-black text-[10px] uppercase tracking-widest px-6 py-3 rounded-xl hover:bg-amber-400 transition flex items-center gap-2 cursor-pointer shadow-lg shadow-amber-500/20"
                          >
                            <CreditCard className="h-4 w-4" />
                            Pay Biyana Deposit (Rs. {tokenAmt.toLocaleString()})
                          </button>
                        )}
                        
                        {offer.status === OfferStatus.COMPLETED && (
                          <button 
                            onClick={() => { setSelectedOffer(offer); setIsContractOpen(true); }}
                            className="bg-slate-900 text-white font-black text-[10px] uppercase tracking-widest px-6 py-3 rounded-xl hover:bg-slate-800 transition flex items-center gap-2 cursor-pointer"
                          >
                            <FileText className="h-4 w-4 text-amber-500" />
                            Formal Sale Agreement
                          </button>
                        )}

                        <button 
                          onClick={() => { setSelectedOffer(offer); setIsContractOpen(true); }}
                          className="border border-slate-200 text-slate-700 font-black text-[10px] uppercase tracking-widest px-5 py-3 rounded-xl hover:bg-slate-50 transition cursor-pointer"
                        >
                          View Bid Summary
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
          )}

          {/* Guidelines on local property laws */}
          <div className="bg-indigo-950 text-white rounded-[2.5rem] p-10 relative overflow-hidden shadow-2xl">
            <div className="absolute top-0 right-0 w-64 h-64 bg-indigo-600 rounded-full blur-[90px] -mr-32 -mt-32 opacity-40"></div>
            <div className="relative z-10 space-y-6">
              <div className="flex items-center gap-3">
                <FileCheck2 className="h-6 w-6 text-amber-400" />
                <h4 className="text-xl font-black uppercase tracking-tight">Pakistan Property Purchase Process</h4>
              </div>
              <p className="text-slate-300 text-sm leading-relaxed font-medium">
                When buying real estate in Pakistan, the process traditionally goes through strict administrative checkpoints. SmartProp AI streamlines this by digitizing documentation.
              </p>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-6 pt-4 border-t border-white/10">
                {[
                  { step: '01', title: 'Token (Biyana)', desc: 'Secure booking by paying 2% token money to bind the transaction.' },
                  { step: '02', title: 'Fard Verification', desc: 'Ensure title validation from Land Revenue Registry (Patwari/Arazi Center).' },
                  { step: '03', title: 'NOC / Tax', desc: 'Acquire clear tax certificates and society NOC clear of disputes.' },
                  { step: '04', title: 'Registry Transfer', desc: 'Formal execution of transfer deed with the Sub-Registrar.' },
                ].map((item, i) => (
                  <div key={i} className="space-y-1 bg-white/5 p-4 rounded-xl border border-white/5">
                    <span className="text-amber-400 font-black text-xs block">{item.step}</span>
                    <p className="font-bold text-sm">{item.title}</p>
                    <p className="text-[10px] text-slate-400 leading-normal">{item.desc}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Right 1 Col: AI Legal Documents Advisor */}
        <div className="space-y-8">
          <div className="bg-white rounded-[2.5rem] border border-slate-100 shadow-xl shadow-slate-100/40 p-8 space-y-8">
            <div className="flex items-center gap-3">
              <div className="bg-amber-500/10 p-2 rounded-xl border border-amber-500/20 text-amber-600">
                <Sparkles className="h-5 w-5 animate-pulse" />
              </div>
              <div>
                <h4 className="font-black text-slate-900 text-base uppercase tracking-tight leading-none">AI Land Registry</h4>
                <span className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">Legal Document Advisor</span>
              </div>
            </div>

            <p className="text-xs text-slate-500 leading-relaxed font-medium">
              Consult our AI legal model to analyze Pakistani land documents (e.g. Fard-e-Malkiat, Sanad, Registry Deeds) to assess validity, ownership markers, and potential dispute risks.
            </p>

            <form onSubmit={handleDocumentAnalyze} className="space-y-4">
              <div>
                <label className="block text-[9px] font-black text-slate-400 uppercase tracking-widest mb-2">Document Type</label>
                <select 
                  value={selectedDocType}
                  onChange={(e) => setSelectedDocType(e.target.value)}
                  className="w-full px-4 py-3 bg-slate-50 border-2 border-slate-100 rounded-xl text-xs font-semibold focus:border-indigo-600 transition"
                >
                  <option value="Fard-e-Malkiat">Fard-e-Malkiat (Record of Rights)</option>
                  <option value="Registry Deed">Registry Deed (Sub-Registrar Deed)</option>
                  <option value="Allotment Letter">Allotment Letter (Housing Society)</option>
                  <option value="Inteqal Copy">Inteqal (Land Mutation Copy)</option>
                </select>
              </div>

              <div>
                <label className="block text-[9px] font-black text-slate-400 uppercase tracking-widest mb-2">Document Text Context</label>
                <textarea 
                  rows={4}
                  placeholder="Paste extracted text from scanned registry, Urdu legal details, stamp serials, Khasra/Khewat number, or owner name markers..."
                  value={documentText}
                  onChange={(e) => setDocumentText(e.target.value)}
                  className="w-full px-4 py-3 bg-slate-50 border-2 border-slate-100 rounded-xl text-xs font-medium focus:border-indigo-600 transition"
                  required
                />
              </div>

              <button 
                type="submit"
                disabled={isAnalyzing}
                className="w-full py-4 bg-slate-950 text-white rounded-xl font-black text-xs uppercase tracking-widest hover:bg-slate-800 transition flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
              >
                {isAnalyzing ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Analyzing Document...
                  </>
                ) : (
                  <>
                    <ShieldCheck className="h-4 w-4 text-amber-500" />
                    Audit Legality via AI
                  </>
                )}
              </button>
            </form>

            {docAnalysisError && (
              <div className="p-3.5 bg-red-50 border border-red-200 rounded-xl flex items-center gap-2 text-red-700 text-xs font-semibold">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{docAnalysisError}</span>
              </div>
            )}

            <AnimatePresence>
              {aiAnalysisResult && (
                <motion.div 
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  className="pt-6 border-t border-slate-100 space-y-4"
                >
                  <div className="flex justify-between items-center bg-slate-50 p-4 rounded-xl border border-slate-100">
                    <div>
                      <p className="text-[8px] font-black text-slate-400 uppercase tracking-widest">Verification Status</p>
                      <p className="text-sm font-black text-slate-800">{aiAnalysisResult.status}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-[8px] font-black text-slate-400 uppercase tracking-widest font-bold">Safety Index</p>
                      <span className="text-lg font-black text-indigo-600">{aiAnalysisResult.legalityScore}%</span>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <p className="text-[8px] font-black text-slate-400 uppercase tracking-widest">Legal Analysis</p>
                    <p className="text-xs text-slate-600 leading-relaxed font-semibold">
                      {aiAnalysisResult.analysis}
                    </p>
                  </div>

                  <div className="space-y-2">
                    <p className="text-[8px] font-black text-slate-400 uppercase tracking-widest">Recommended Due-Diligence</p>
                    <ul className="space-y-1.5 text-[11px] font-semibold text-slate-500">
                      {aiAnalysisResult.recommendations.map((rec, i) => (
                        <li key={i} className="flex gap-2 items-start">
                          <span className="w-1.5 h-1.5 bg-indigo-500 rounded-full mt-1.5 shrink-0" />
                          <span>{rec}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>

      {/* MODAL 1: TOKEN / BIYANA PAYMENT */}
      <AnimatePresence>
        {isPaymentOpen && selectedOffer && (
          <>
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-black/60 z-[100] backdrop-blur-md"
              onClick={() => !isPaying && setIsPaymentOpen(false)}
            />
            <motion.div 
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="fixed inset-0 m-auto max-w-xl h-fit max-h-[90vh] overflow-y-auto bg-white rounded-[3rem] border border-slate-100 shadow-2xl z-[110] p-8 space-y-8"
            >
              <div className="flex justify-between items-start">
                <div>
                  <h3 className="text-2xl font-black uppercase text-slate-900 tracking-tight">Simulate Biyana Payment</h3>
                  <p className="text-slate-500 font-medium text-xs mt-1">Pay 2% reservation deposit to secure ownership title lock.</p>
                </div>
                <button 
                  disabled={isPaying}
                  onClick={() => setIsPaymentOpen(false)}
                  className="p-2 border border-slate-100 hover:border-red-500 hover:text-red-500 rounded-full transition cursor-pointer"
                >
                  <XCircle className="h-6 w-6 text-slate-400" />
                </button>
              </div>

              {paymentSuccess ? (
                <div className="py-12 text-center space-y-4">
                  <div className="w-20 h-20 bg-emerald-100 rounded-full flex items-center justify-center mx-auto text-emerald-600">
                    <CheckCircle2 className="h-12 w-12" />
                  </div>
                  <h4 className="text-2xl font-black uppercase text-slate-800">Token Secured!</h4>
                  <p className="text-slate-500 text-sm font-semibold max-w-sm mx-auto leading-relaxed">
                    Rs. {Math.round(selectedOffer.offeredPrice * 0.02).toLocaleString()} deposit paid. The property status is now locked as Pending Transfer.
                  </p>
                </div>
              ) : (
                <form onSubmit={handlePayToken} className="space-y-6">
                  {/* Amount Box */}
                  <div className="bg-indigo-950 text-white rounded-2xl p-6 text-center space-y-1 shadow-xl">
                    <span className="text-[10px] font-black uppercase text-indigo-300 tracking-[0.2em]">Token Amount (2%)</span>
                    <p className="text-3xl font-black text-amber-400">Rs. {Math.round(selectedOffer.offeredPrice * 0.02).toLocaleString()}</p>
                    <p className="text-[10px] text-indigo-200 font-semibold uppercase tracking-wider">For: {selectedOffer.propertyTitle}</p>
                  </div>

                  {/* Payment Methods */}
                  <div className="space-y-3">
                    <label className="block text-[9px] font-black text-slate-400 uppercase tracking-widest">Select Payment Method</label>
                    <div className="grid grid-cols-3 gap-3">
                      {[
                        { id: 'bank', label: 'Debit/Credit Card' },
                        { id: 'jazzcash', label: 'JazzCash Mobile' },
                        { id: 'easypaisa', label: 'EasyPaisa' }
                      ].map((m) => (
                        <button 
                          key={m.id}
                          type="button"
                          onClick={() => setPaymentMethod(m.id as any)}
                          className={`py-4 px-3 rounded-xl text-[10px] font-black uppercase tracking-wider border-2 transition cursor-pointer ${paymentMethod === m.id ? 'border-indigo-600 bg-indigo-50/50 text-indigo-700' : 'border-slate-100 text-slate-500 hover:bg-slate-50'}`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Dynamic Inputs */}
                  {paymentMethod === 'bank' ? (
                    <div className="space-y-4">
                      <div>
                        <label className="block text-[9px] font-black text-slate-400 uppercase tracking-widest mb-2">Card Number</label>
                        <input 
                          type="text"
                          placeholder="4123 4567 8901 2345"
                          value={cardNumber}
                          onChange={(e) => setCardNumber(e.target.value)}
                          className="w-full px-4 py-3 bg-slate-50 border-2 border-slate-100 rounded-xl text-xs font-semibold focus:border-indigo-600 transition"
                          required
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-4">
                        <div>
                          <label className="block text-[9px] font-black text-slate-400 uppercase tracking-widest mb-2">Account Holder Name</label>
                          <input 
                            type="text"
                            placeholder="Zeeshan Khan"
                            value={accountHolder}
                            onChange={(e) => setAccountHolder(e.target.value)}
                            className="w-full px-4 py-3 bg-slate-50 border-2 border-slate-100 rounded-xl text-xs font-semibold focus:border-indigo-600 transition"
                            required
                          />
                        </div>
                        <div>
                          <label className="block text-[9px] font-black text-slate-400 uppercase tracking-widest mb-2">CVV / Security PIN</label>
                          <input 
                            type="password"
                            placeholder="***"
                            maxLength={4}
                            value={pin}
                            onChange={(e) => setPin(e.target.value)}
                            className="w-full px-4 py-3 bg-slate-50 border-2 border-slate-100 rounded-xl text-xs font-semibold focus:border-indigo-600 transition"
                            required
                          />
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div>
                      <label className="block text-[9px] font-black text-slate-400 uppercase tracking-widest mb-2">Mobile Account Number</label>
                      <input 
                        type="text"
                        placeholder="0300 1234567"
                        className="w-full px-4 py-3 bg-slate-50 border-2 border-slate-100 rounded-xl text-xs font-semibold focus:border-indigo-600 transition"
                        required
                      />
                    </div>
                  )}

                  {/* Digital Signature */}
                  <div>
                    <label className="block text-[9px] font-black text-slate-400 uppercase tracking-widest mb-2">Digital Signature (Type Full Name)</label>
                    <input 
                      type="text"
                      placeholder="Type your name to digitally authorize contract lock"
                      value={signature}
                      onChange={(e) => setSignature(e.target.value)}
                      className="w-full px-4 py-3 bg-slate-50 border-2 border-slate-100 rounded-xl text-xs font-semibold focus:border-indigo-600 transition"
                      required
                    />
                  </div>

                  <button 
                    type="submit"
                    disabled={isPaying}
                    className="w-full py-5 bg-indigo-600 text-white rounded-xl font-black text-xs uppercase tracking-widest hover:bg-indigo-700 transition flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer shadow-xl shadow-indigo-100"
                  >
                    {isPaying ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Authorizing Smart Escrow...
                      </>
                    ) : (
                      <>
                        <CreditCard className="h-4 w-4 text-amber-400" />
                        Authorize Secure Deposit
                      </>
                    )}
                  </button>
                </form>
              )}
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* MODAL 2: CONTRACT VIEW */}
      <AnimatePresence>
        {isContractOpen && selectedOffer && (
          <>
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-black/60 z-[100] backdrop-blur-md"
              onClick={() => setIsContractOpen(false)}
            />
            <motion.div 
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="fixed inset-0 m-auto max-w-2xl h-[85vh] overflow-y-auto bg-white rounded-[3rem] border border-slate-100 shadow-2xl z-[110] p-10 flex flex-col justify-between"
            >
              {/* Printable Contract Body */}
              <div id="printable-contract" className="flex-grow space-y-8 pr-2">
                <div className="flex justify-between items-start border-b border-slate-100 pb-6">
                  <div>
                    <h3 className="text-xl font-black uppercase text-slate-900 tracking-tight leading-none mb-1">
                      Sale & Biyana Agreement
                    </h3>
                    <span className="text-[10px] text-slate-400 uppercase tracking-widest font-black">
                      SmartProp Escrow Registry System
                    </span>
                  </div>
                  <div className="text-right">
                    <p className="text-xs font-black text-indigo-600">No: SECURE-{selectedOffer.id.slice(0, 12).toUpperCase()}</p>
                    <p className="text-[9px] text-slate-400 uppercase tracking-widest font-bold">Authorized Registry</p>
                  </div>
                </div>

                <div className="border-4 border-double border-amber-500/20 bg-amber-500/5 rounded-2xl p-6 text-center space-y-1">
                  <p className="text-xs font-black text-amber-800 uppercase tracking-widest leading-none">Pakistan Stamp Duty (Simulated)</p>
                  <p className="text-[9px] text-amber-700 font-semibold">Verified via SmartProp AI Escrow Portal. Stamp Duty Receipt #SD-392019</p>
                </div>

                <div className="space-y-4 text-xs text-slate-700 leading-relaxed font-semibold">
                  <p>
                    This Agreement is formally entered into on <strong className="text-slate-900">{new Date(selectedOffer.createdAt).toLocaleDateString()}</strong> by and between:
                  </p>
                  <p className="pl-4 border-l-2 border-slate-200">
                    <strong>The Buyer:</strong> {selectedOffer.buyerName} ({selectedOffer.buyerEmail}) <br/>
                    <strong>The Seller/Agent ID:</strong> {selectedOffer.sellerId}
                  </p>
                  <p>
                    WHEREAS, the Seller is the absolute owner of the property known as <strong>{selectedOffer.propertyTitle}</strong> situated at <strong>{selectedOffer.propertyLocation}</strong>.
                  </p>
                  <p>
                    AND WHEREAS, the Buyer has agreed to purchase the said property for an aggregate sum of <strong>PKR {selectedOffer.offeredPrice.toLocaleString()}</strong> (the "Purchase Price"), and has deposited a Biyana booking fee of <strong>PKR {(selectedOffer.tokenAmountPaid || Math.round(selectedOffer.offeredPrice * 0.02)).toLocaleString()}</strong> via digital escrow.
                  </p>
                  <h5 className="font-black text-slate-900 uppercase tracking-wider text-[10px] mt-6">TERMS & COVENANTS:</h5>
                  <ol className="list-decimal list-inside space-y-2 pl-2">
                    <li>The Buyer guarantees that the token payment of 2% has been paid in full.</li>
                    <li>This agreement locks the title of the property, preventing any secondary bids during the negotiation period of 30 days.</li>
                    <li>The buyer agrees to pay the remaining balance of PKR {(selectedOffer.offeredPrice - (selectedOffer.tokenAmountPaid || Math.round(selectedOffer.offeredPrice * 0.02))).toLocaleString()} within 30 days of this lock.</li>
                    <li>The Transfer Deed will be registered with the Sub-Registrar's Office upon successful balance verification.</li>
                  </ol>
                </div>

                <div className="grid grid-cols-2 gap-8 pt-8 border-t border-slate-100 mt-8">
                  <div className="space-y-1">
                    <p className="text-[8px] font-black text-slate-400 uppercase tracking-widest leading-none">Buyer Signature</p>
                    <p className="font-serif italic text-lg text-indigo-600 leading-none">{selectedOffer.digitalSignature || selectedOffer.buyerName}</p>
                    <div className="h-0.5 w-full bg-slate-200" />
                    <p className="text-[9px] text-slate-400 font-bold">{selectedOffer.buyerName}</p>
                  </div>
                  <div className="space-y-1">
                    <p className="text-[8px] font-black text-slate-400 uppercase tracking-widest leading-none">SmartProp AI Registrar</p>
                    <p className="font-mono text-xs text-slate-500 font-black leading-none uppercase tracking-wide">SECURE_ESCROW_APPROVED</p>
                    <div className="h-0.5 w-full bg-slate-200" />
                    <p className="text-[9px] text-slate-400 font-bold">Transaction Reference: {selectedOffer.transactionId || 'TXN-PENDING'}</p>
                  </div>
                </div>
              </div>

              {/* Printing Controls */}
              <div className="flex justify-between items-center pt-8 border-t border-slate-100 mt-8">
                <button 
                  onClick={() => setIsContractOpen(false)}
                  className="border border-slate-200 text-slate-600 font-black text-xs uppercase tracking-widest px-6 py-4 rounded-xl hover:bg-slate-50 transition cursor-pointer"
                >
                  Close Agreement
                </button>
                <button 
                  onClick={printContract}
                  className="bg-slate-950 text-white font-black text-xs uppercase tracking-widest px-8 py-4 rounded-xl hover:bg-slate-800 transition flex items-center gap-2 cursor-pointer shadow-xl shadow-slate-200"
                >
                  <Printer className="h-4 w-4" />
                  Print Contract / Receipt
                </button>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}
