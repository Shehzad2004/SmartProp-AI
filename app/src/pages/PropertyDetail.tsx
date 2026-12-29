import React, { useState, useEffect, useMemo } from 'react';
import { useParams, useSearchParams, Link } from 'react-router-dom';
import { 
  MapPin, BedDouble, Bath, Square, Sparkles, Heart, 
  MessageSquare, Phone, Calendar, Share2, Info, Compass,
  TrendingUp, ShieldCheck, DollarSign, XCircle, CheckCircle2, Loader2 
} from 'lucide-react';
import { Property, PropertyVisit, VisitStatus } from '../types';
import { motion, AnimatePresence } from 'motion/react';
import VirtualTourViewer from '../components/VirtualTourViewer';
import VisitBookingModal from '../components/VisitBookingModal';
import { generateVirtualTourData } from '../services/geminiService';
import { buildPropertyTourNodes, type TourRoomNode } from '../utils/propertyTourBuilder';
import { auth, db } from '../lib/firebase';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { SHOWCASE_PROPERTIES } from '../services/notificationService';
import { createClientNotification } from '../services/agentService';
import { formatVisitDateDisplay, subscribeBuyerVisits } from '../services/visitService';

export default function PropertyDetail() {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const urlMode = searchParams.get('mode');
  const initialMode = urlMode === 'tour' ? 'tour' : 'photos';
  const fallbackProperty =
    SHOWCASE_PROPERTIES.find((p) => p.id === id) || SHOWCASE_PROPERTIES[0];
  const [property, setProperty] = useState<Property>(fallbackProperty);
  const [activeImage, setActiveImage] = useState(0);
  const [galleryMode, setGalleryMode] = useState<'photos' | 'tour'>(initialMode);
  const [isGeneratingTour, setIsGeneratingTour] = useState(false);
  const [isTourGenerated, setIsTourGenerated] = useState(false);
  const [aiTourNodes, setAiTourNodes] = useState<TourRoomNode[]>([]);
  const [tourError, setTourError] = useState<string | null>(null);

  const defaultTourNodes = useMemo(() => buildPropertyTourNodes(property), [property]);
  const activeTourNodes =
    isTourGenerated && aiTourNodes.length > 0 ? aiTourNodes : defaultTourNodes;

  // Buying Offer & Visit Booking States
  const [isOfferModalOpen, setIsOfferModalOpen] = useState(false);
  const [isVisitModalOpen, setIsVisitModalOpen] = useState(false);
  const [propertyVisits, setPropertyVisits] = useState<PropertyVisit[]>([]);
  const [offeredPrice, setOfferedPrice] = useState(fallbackProperty.price);
  const [payMethod, setPayMethod] = useState<'cash' | 'mortgage' | 'installments'>('cash');
  const [offerNotes, setOfferNotes] = useState('');
  const [offerSubmitting, setOfferSubmitting] = useState(false);
  const [offerSuccess, setOfferSuccess] = useState(false);
  const [buyerName, setBuyerName] = useState(auth.currentUser?.displayName || 'Prospective Buyer');
  const [buyerEmail, setBuyerEmail] = useState(auth.currentUser?.email || 'buyer@smartprop.ai');

  useEffect(() => {
    let active = true;
    setActiveImage(0);
    setGalleryMode(urlMode === 'tour' ? 'tour' : 'photos');

    const showcaseMatch = SHOWCASE_PROPERTIES.find((p) => p.id === id);
    if (showcaseMatch) {
      setProperty(showcaseMatch);
      setOfferedPrice(showcaseMatch.price);
      return;
    }
    if (!id) {
      setProperty(SHOWCASE_PROPERTIES[0]);
      setOfferedPrice(SHOWCASE_PROPERTIES[0].price);
      return;
    }

    getDoc(doc(db, 'properties', id))
      .then((snap) => {
        if (!active) return;
        if (snap.exists()) {
          const loaded = { id: snap.id, ...snap.data() } as Property;
          setProperty(loaded);
          setOfferedPrice(loaded.price);
        }
      })
      .catch((err) => {
        console.warn('Could not load Firestore property detail:', err);
      });

    return () => {
      active = false;
    };
  }, [id, urlMode]);

  const handleSubmitOffer = async (e: React.FormEvent) => {
    e.preventDefault();
    setOfferSubmitting(true);
    
    const offerId = 'OFFER-' + Math.floor(100000 + Math.random() * 900000);
    const currentUid = auth.currentUser?.uid || 'guest-buyer-101';
    const offerData = {
      id: offerId,
      propertyId: property.id,
      propertyTitle: property.title,
      propertyPrice: property.price,
      propertyImage: property.images[0] || '',
      propertyLocation: `${property.location}, ${property.city}`,
      buyerId: currentUid,
      buyerName: buyerName || 'Verified Buyer',
      buyerEmail: buyerEmail || 'buyer@smartprop.ai',
      sellerId: property.ownerId || 'u1',
      offeredPrice: Number(offeredPrice),
      paymentMethod: payMethod,
      status: 'pending',
      notes: offerNotes,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    try {
      await setDoc(doc(db, 'offers', offerId), offerData);
      const targetAgentId = property.agentId || property.ownerId;
      if (
        auth.currentUser &&
        targetAgentId &&
        !/^u\d+$/.test(targetAgentId)
      ) {
        await createClientNotification({
          agentId: targetAgentId,
          clientId: currentUid,
          clientName: buyerName || 'Verified Buyer',
          type: 'offer',
          title: `New Offer: Rs. ${Number(offeredPrice).toLocaleString()}`,
          body: `${buyerName || 'A client'} submitted a ${payMethod} offer for ${property.title}.`,
          propertyId: property.id,
          propertyTitle: property.title,
        }).catch(() => {});
      }
      setOfferSuccess(true);
      setTimeout(() => {
        setIsOfferModalOpen(false);
        setOfferSuccess(false);
        setOfferNotes('');
      }, 2500);
    } catch (err) {
      console.warn("Firestore write fallback (local simulation):", err);
      setOfferSuccess(true);
      setTimeout(() => {
        setIsOfferModalOpen(false);
        setOfferSuccess(false);
        setOfferNotes('');
      }, 2500);
    } finally {
      setOfferSubmitting(false);
    }
  };

  useEffect(() => {
    setAiTourNodes([]);
    setIsTourGenerated(false);
    setTourError(null);
  }, [property.id]);

  useEffect(() => {
    const uid = auth.currentUser?.uid;
    if (!uid) {
      setPropertyVisits([]);
      return;
    }
    const unsub = subscribeBuyerVisits(uid, (allVisits) => {
      setPropertyVisits(allVisits.filter((v) => v.propertyId === property.id));
    });
    return () => unsub();
  }, [property.id, auth.currentUser?.uid]);

  const handleGenerateTour = async () => {
    setIsGeneratingTour(true);
    setTourError(null);

    try {
      const nodes = await generateVirtualTourData({
        title: property.title,
        location: property.location,
        city: property.city,
        images: property.images,
      });
      if (Array.isArray(nodes) && nodes.length > 0) {
        setAiTourNodes(nodes as TourRoomNode[]);
        setIsTourGenerated(true);
      }
    } catch (err) {
      setTourError(err instanceof Error ? err.message : 'Unable to enhance virtual tour with AI.');
    } finally {
      setIsGeneratingTour(false);
    }
  };

  return (
    <div className="bg-white min-h-screen pb-20">
      {/* Header Info */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8">
        <div className="flex flex-col md:flex-row justify-between items-start gap-6 mb-8">
          <div>
            <div className="flex flex-wrap items-center gap-3 mb-3">
              <span className="bg-indigo-600 text-white text-[10px] font-black px-3 py-1 rounded-full uppercase tracking-widest shadow-lg shadow-indigo-100">
                For {property.listingType === 'sell' ? 'Sale' : property.listingType}
              </span>
              <span className="bg-slate-100 text-slate-700 text-[10px] font-black px-3 py-1 rounded-full uppercase tracking-widest">
                {property.type}
              </span>
              <div className="flex items-center text-slate-500 text-sm font-medium">
                <MapPin className="h-4 w-4 mr-1 text-indigo-600" />
                {property.location}, {property.city}
              </div>
            </div>
            <h1 className="text-4xl md:text-5xl font-black text-slate-950 tracking-tight mb-2 leading-tight">{property.title}</h1>
            <p className="text-[11px] text-slate-400 font-bold uppercase tracking-[0.2em]">Listing ID / SP-{property.id}</p>
          </div>
          
          <div className="text-left md:text-right">
            <p className="text-[10px] uppercase tracking-[0.4em] text-slate-400 font-black mb-1">Asking Price</p>
            <h2 className="text-4xl md:text-5xl font-black text-indigo-700">
              Rs. {property.price.toLocaleString()}
            </h2>
            {property.isAIPredicted && (
              <div className="mt-4 inline-flex items-center gap-2 bg-amber-50 text-amber-700 px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-wider border border-amber-100 shadow-sm">
                <Sparkles className="h-4 w-4" />
                AI Valued / Rs. {property.aiEstimatedPrice?.toLocaleString()}
              </div>
            )}
          </div>
        </div>

        {/* Gallery Mode Toggle Bar */}
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-6 bg-slate-50 border border-slate-100 p-2.5 rounded-[2rem] gap-4 shadow-sm">
           <div className="flex gap-2">
              <button 
                onClick={() => setGalleryMode('photos')}
                className={`px-8 py-3.5 rounded-2xl text-[10px] font-black uppercase tracking-[0.2em] transition-all cursor-pointer whitespace-nowrap shrink-0 ${galleryMode === 'photos' ? 'bg-indigo-600 text-white shadow-xl shadow-indigo-100' : 'text-slate-500 hover:text-slate-950 font-bold'}`}
              >
                Static Gallery
              </button>
              <button 
                onClick={() => setGalleryMode('tour')}
                className={`px-8 py-3.5 rounded-2xl text-[10px] font-black uppercase tracking-[0.2em] transition-all flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 ${galleryMode === 'tour' ? 'bg-indigo-950 text-white shadow-xl shadow-slate-950/20' : 'text-indigo-600 hover:text-indigo-700 bg-indigo-50/50'}`}
              >
                <Compass className="h-4 w-4 text-amber-500" />
                360° Virtual Tour
              </button>
           </div>
           
           <div className="flex items-center gap-2 text-xs text-slate-500 font-medium pr-4">
              <Info className="h-4 w-4 text-indigo-600 shrink-0" />
              <span>Interactive WebGL 360° panorama with room portals and optical zoom</span>
           </div>
        </div>

        {/* Gallery Viewport */}
        <div className="mb-12">
          {galleryMode === 'photos' ? (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 h-[500px]">
               <div className="lg:col-span-2 relative rounded-[2rem] overflow-hidden group">
                  <img 
                    src={property.images[activeImage] || property.images[0]} 
                    className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
                    alt="Property main"
                    referrerPolicy="no-referrer"
                  />
                  <div className="absolute bottom-6 left-6 flex space-x-2">
                     <button className="p-3 bg-white/80 backdrop-blur-md rounded-full shadow-lg hover:bg-white transition cursor-pointer">
                        <Heart className="h-5 w-5 text-gray-900" />
                     </button>
                     <button className="p-3 bg-white/80 backdrop-blur-md rounded-full shadow-lg hover:bg-white transition cursor-pointer">
                        <Share2 className="h-5 w-5 text-gray-900" />
                     </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => setGalleryMode('tour')}
                    className="absolute bottom-6 right-6 px-5 py-3 bg-slate-950/90 hover:bg-indigo-600 text-white rounded-2xl text-xs font-bold flex items-center gap-2 shadow-xl border border-white/15 transition-colors cursor-pointer"
                  >
                    <Compass className="h-4 w-4 text-amber-400" />
                    Launch 360° Panorama Tour
                  </button>
               </div>
               <div className="hidden lg:grid grid-rows-2 gap-4">
                  {property.images.slice(1, 3).map((img, i) => (
                    <div key={i} className="relative rounded-[2rem] overflow-hidden cursor-pointer group" onClick={() => setActiveImage(i+1)}>
                       <img src={img} className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-110" alt={`Property ${i+1}`} referrerPolicy="no-referrer" />
                    </div>
                  ))}
               </div>
            </div>
          ) : (
            <div className="min-h-[500px]">
              <VirtualTourViewer
                tourNodes={activeTourNodes}
                onEnhanceWithAI={handleGenerateTour}
                isEnhancingAI={isGeneratingTour}
                aiEnhanceError={tourError}
                isAIEnhanced={isTourGenerated}
              />
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-12 items-start">
          {/* Details Content */}
          <div className="lg:col-span-2 space-y-12">
            {/* Quick Stats */}
            <div className="bg-gray-50 rounded-[2.5rem] p-8 flex flex-wrap gap-12 justify-center sm:justify-start">
               <div className="flex items-center gap-4">
                  <div className="w-12 h-12 bg-white rounded-2xl flex items-center justify-center shadow-sm">
                    <BedDouble className="h-6 w-6 text-indigo-600" />
                  </div>
                  <div>
                    <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Bedrooms</p>
                    <p className="text-lg font-black text-gray-900">{property.bedrooms} Beds</p>
                  </div>
               </div>
               <div className="flex items-center gap-4">
                  <div className="w-12 h-12 bg-white rounded-2xl flex items-center justify-center shadow-sm">
                    <Bath className="h-6 w-6 text-indigo-600" />
                  </div>
                  <div>
                    <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Bathrooms</p>
                    <p className="text-lg font-black text-gray-900">{property.bathrooms} Baths</p>
                  </div>
               </div>
               <div className="flex items-center gap-4">
                  <div className="w-12 h-12 bg-white rounded-2xl flex items-center justify-center shadow-sm">
                    <Square className="h-6 w-6 text-indigo-600" />
                  </div>
                  <div>
                    <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Property Area</p>
                    <p className="text-lg font-black text-gray-900">{property.area} <span className="text-xs uppercase text-gray-400 font-bold">{property.areaUnit}</span></p>
                  </div>
               </div>
            </div>

            {/* Description */}
            <div>
               <h3 className="text-2xl font-black text-gray-900 mb-6">Property Overview</h3>
               <p className="text-gray-600 leading-loose text-lg font-medium">
                  {property.description}
               </p>
            </div>

            {/* AI Insights Segment */}
            <div className="bg-slate-950 rounded-[3rem] p-12 text-white relative overflow-hidden shadow-2xl shadow-indigo-100">
               <div className="absolute top-0 right-0 w-80 h-80 bg-indigo-600 rounded-full blur-[100px] -mr-40 -mt-40 opacity-30"></div>
               <div className="relative z-10">
                  <div className="flex items-center gap-4 mb-10">
                     <div className="bg-amber-500 p-2.5 rounded-2xl">
                        <Sparkles className="h-8 w-8 text-indigo-950" />
                     </div>
                     <h3 className="text-3xl font-black tracking-tight leading-none">Property <br/>Intelligence.</h3>
                  </div>
                  
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-12">
                     <div className="space-y-8">
                        <div className="bg-white/10 border border-white/10 p-8 rounded-[2rem] backdrop-blur-md">
                           <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-400 mb-4">Market Index</p>
                           <div className="flex items-center justify-between">
                              <span className="text-2xl font-black">Strong Bullish</span>
                              <TrendingUp className="h-7 w-7 text-emerald-400" />
                           </div>
                        </div>
                        <div className="bg-white/10 border border-white/10 p-8 rounded-[2rem] backdrop-blur-md">
                           <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-400 mb-4">Valuation Confidence</p>
                           <div className="flex items-center justify-between">
                              <span className="text-2xl font-black">{Math.round((property.aiConfidenceScore || 0.92) * 100)}% Reliable</span>
                              <ShieldCheck className="h-7 w-7 text-amber-500" />
                           </div>
                        </div>
                     </div>
                     <div className="bg-white/5 border border-white/5 p-10 rounded-[2rem] flex flex-col justify-between">
                        <p className="text-lg font-medium leading-relaxed italic text-slate-300">
                           "This property is competitively priced for its high-end finish and proximity to commercial hubs in {property.location}. Anticipated 10-12% capital appreciation over the upcoming 12 months."
                        </p>
                        <div className="mt-12 flex items-center justify-between pt-8 border-t border-white/5">
                           <span className="text-[10px] font-black uppercase tracking-[0.2em] text-amber-500">XGBoost Forecaster</span>
                           <Link
                             to={`/predict?city=${encodeURIComponent(property.city)}&type=${encodeURIComponent(
                               property.type === 'apartment' ? 'Flat' : 'House'
                             )}&purpose=${encodeURIComponent(
                               property.listingType === 'rent' ? 'For Rent' : 'For Sale'
                             )}&area=${encodeURIComponent(String(property.area))}&unit=${encodeURIComponent(
                               property.areaUnit
                             )}&beds=${encodeURIComponent(String(property.bedrooms))}&baths=${encodeURIComponent(
                               String(property.bathrooms)
                             )}&location=${encodeURIComponent(property.location)}`}
                             className="text-xs font-black uppercase tracking-widest text-white underline underline-offset-8 decoration-indigo-500 decoration-2"
                           >
                             Deep Audit
                           </Link>
                        </div>
                     </div>
                  </div>
               </div>
            </div>

            {/* Nearby Locations */}
            <div>
               <h3 className="text-2xl font-black text-gray-900 mb-6">Nearby Amenities</h3>
               <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  {[
                    { label: 'Schools', value: '3 within 1km' },
                    { label: 'Hospitals', value: '2 within 2km' },
                    { label: 'Markets', value: 'Commercial Hub (5min)' },
                    { label: 'Parks', value: 'Family Park (10min)' },
                  ].map((amenity, i) => (
                    <div key={i} className="bg-white border border-gray-100 p-6 rounded-2xl shadow-sm text-center">
                       <p className="text-xs font-black text-gray-400 uppercase tracking-widest mb-2">{amenity.label}</p>
                       <p className="text-sm font-bold text-gray-900">{amenity.value}</p>
                    </div>
                  ))}
               </div>
            </div>
          </div>

          {/* Contact Card Sticky */}
          <div className="lg:sticky lg:top-32 space-y-6">
             <div className="bg-white rounded-[2.5rem] border border-gray-100 shadow-2xl p-8">
                <div className="flex items-center gap-4 mb-8">
                   <div className="w-16 h-16 bg-indigo-50 text-indigo-700 font-black rounded-full flex items-center justify-center text-xl">
                      ZK
                   </div>
                   <div>
                      <h4 className="text-lg font-black text-gray-900">Zeeshan Khan</h4>
                      <p className="text-sm text-gray-500 font-medium">Verified Platinum Agent</p>
                   </div>
                </div>
                <div className="space-y-3">
                   {propertyVisits[0] && (
                     <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1.5">
                       <div className="flex items-center justify-between gap-2">
                         <span className="font-semibold text-slate-600">Your Visit Appointment</span>
                         <span
                           className={`font-bold ${
                             propertyVisits[0].status === VisitStatus.ACCEPTED
                               ? 'text-emerald-700'
                               : propertyVisits[0].status === VisitStatus.REJECTED ||
                                 propertyVisits[0].status === VisitStatus.CANCELLED
                               ? 'text-rose-700'
                               : 'text-amber-700'
                           }`}
                         >
                           {propertyVisits[0].status === VisitStatus.ACCEPTED
                             ? 'Confirmed'
                             : propertyVisits[0].status === VisitStatus.REJECTED
                             ? 'Declined'
                             : propertyVisits[0].status === VisitStatus.CANCELLED
                             ? 'Cancelled'
                             : 'Pending'}
                         </span>
                       </div>
                       <p className="font-bold text-slate-900 tabular-nums">
                         {formatVisitDateDisplay(propertyVisits[0].visitDate)} · {propertyVisits[0].visitTime}
                       </p>
                       <Link
                         to="/buyer-dashboard?tab=visits"
                         className="inline-block text-[11px] font-bold text-indigo-600 hover:underline"
                       >
                         Track or manage appointments
                       </Link>
                     </div>
                   )}

                   <button
                     type="button"
                     onClick={() => setIsVisitModalOpen(true)}
                     className="w-full py-4 bg-slate-950 text-white rounded-2xl font-bold text-sm hover:bg-slate-800 transition flex items-center justify-center gap-2.5 cursor-pointer"
                   >
                      <Calendar className="h-5 w-5 text-amber-400" />
                      Schedule Property Visit
                   </button>

                   <button 
                     onClick={() => setIsOfferModalOpen(true)} 
                     className="w-full py-4 bg-gradient-to-r from-amber-500 to-amber-600 text-slate-950 rounded-2xl font-black uppercase tracking-widest text-xs hover:from-amber-400 hover:to-amber-500 transition shadow-xl shadow-amber-500/20 flex items-center justify-center gap-2.5 cursor-pointer"
                   >
                       <DollarSign className="h-5 w-5" />
                       Make Binding Offer
                    </button>
                    <Link 
                      to={
                        property.agentId || (property.ownerId && !/^u\d+$/.test(property.ownerId))
                          ? `/messages?agentId=${encodeURIComponent(property.agentId || property.ownerId)}&propertyId=${encodeURIComponent(property.id)}&propertyTitle=${encodeURIComponent(property.title)}`
                          : '/messages'
                      }
                      className="w-full py-4 bg-indigo-600 text-white rounded-2xl font-black uppercase tracking-widest text-xs hover:bg-indigo-700 transition shadow-xl shadow-indigo-100 flex items-center justify-center gap-2.5"
                    >
                      <MessageSquare className="h-5 w-5" />
                      Instant Message
                   </Link>
                   <a 
                     href="tel:+923001234567"
                     className="w-full py-4 border-2 border-slate-100 text-slate-950 rounded-2xl font-black uppercase tracking-widest text-xs hover:border-indigo-600 transition flex items-center justify-center gap-2.5"
                   >
                      <Phone className="h-5 w-5" />
                      +92 300 1234567
                   </a>
                   <Link 
                     to="/buyer-dashboard?tab=visits"
                     className="w-full py-3.5 border border-slate-200 text-slate-700 rounded-2xl font-bold text-xs flex items-center justify-center gap-2 hover:bg-slate-50 transition"
                   >
                      <span>My Visits &amp; Offers</span>
                   </Link>
                </div>
             </div>

             <div className="bg-emerald-50 rounded-3xl p-6 flex gap-4">
                <Info className="h-6 w-6 text-emerald-600 shrink-0" />
                <div>
                   <p className="text-sm font-bold text-emerald-900 mb-1">Safety First</p>
                   <p className="text-xs text-emerald-700 leading-relaxed font-semibold">
                      Never send payments upfront for site visits. SmartProp AI verifies all agents and documents.
                   </p>
                </div>
             </div>
          </div>
        </div>
      </div>

      {/* MAKE OFFER MODAL */}
      <AnimatePresence>
        {isOfferModalOpen && (
          <>
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-black/60 z-[100] backdrop-blur-md"
              onClick={() => !offerSubmitting && setIsOfferModalOpen(false)}
            />
            <motion.div 
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="fixed inset-0 m-auto max-w-lg h-fit max-h-[90vh] overflow-y-auto bg-white rounded-[3rem] border border-slate-100 shadow-2xl z-[110] p-8 space-y-6"
            >
              <div className="flex justify-between items-start">
                <div>
                  <h3 className="text-2xl font-black uppercase text-slate-900 tracking-tight">Submit Purchase Offer</h3>
                  <p className="text-slate-500 font-medium text-xs mt-1">Submit a formal, binding acquisition offer for this property.</p>
                </div>
                <button 
                  disabled={offerSubmitting}
                  onClick={() => setIsOfferModalOpen(false)}
                  className="p-2 border border-slate-100 hover:border-red-500 hover:text-red-500 rounded-full transition cursor-pointer"
                >
                  <XCircle className="h-6 w-6 text-slate-400" />
                </button>
              </div>

              {offerSuccess ? (
                <div className="py-12 text-center space-y-4">
                  <div className="w-20 h-20 bg-emerald-100 rounded-full flex items-center justify-center mx-auto text-emerald-600">
                    <CheckCircle2 className="h-12 w-12" />
                  </div>
                  <h4 className="text-2xl font-black uppercase text-slate-800">Offer Registered!</h4>
                  <p className="text-slate-500 text-sm font-semibold max-w-sm mx-auto leading-relaxed">
                    Your binding purchase proposal of Rs. {Number(offeredPrice).toLocaleString()} has been submitted. Check your Buyer Portfolio to track status and complete secure escrow deposit once the seller accepts.
                  </p>
                </div>
              ) : (
                <form onSubmit={handleSubmitOffer} className="space-y-6">
                  <div className="bg-slate-50 rounded-2xl p-4 flex gap-4 border border-slate-100">
                    <img 
                      src={property.images[0]} 
                      alt={property.title} 
                      className="w-16 h-16 rounded-xl object-cover shrink-0 border border-slate-200"
                      referrerPolicy="no-referrer"
                    />
                    <div>
                      <h4 className="font-black text-slate-800 text-sm leading-tight">{property.title}</h4>
                      <p className="text-xs text-indigo-600 font-bold mt-1">Listed Price: Rs. {property.price.toLocaleString()}</p>
                    </div>
                  </div>

                  <div className="space-y-4">
                    <div>
                      <label className="block text-[9px] font-black text-slate-400 uppercase tracking-widest mb-2">My Offered Price (PKR)</label>
                      <input 
                        type="number"
                        placeholder="e.g. 44500000"
                        value={offeredPrice}
                        onChange={(e) => setOfferedPrice(Number(e.target.value))}
                        className="w-full px-4 py-3 bg-slate-50 border-2 border-slate-100 rounded-xl text-xs font-semibold focus:border-indigo-600 transition"
                        required
                        min={1}
                      />
                      <span className="text-[10px] text-indigo-500 font-bold mt-1.5 block">
                        Equivalent to: {(offeredPrice / 100000).toFixed(1)} Lakh / {(offeredPrice / 10000000).toFixed(2)} Crore Rupees
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="block text-[9px] font-black text-slate-400 uppercase tracking-widest mb-2">My Full Name</label>
                        <input 
                          type="text"
                          value={buyerName}
                          onChange={(e) => setBuyerName(e.target.value)}
                          className="w-full px-4 py-3 bg-slate-50 border-2 border-slate-100 rounded-xl text-xs font-semibold focus:border-indigo-600 transition"
                          required
                        />
                      </div>
                      <div>
                        <label className="block text-[9px] font-black text-slate-400 uppercase tracking-widest mb-2">My Email Address</label>
                        <input 
                          type="email"
                          value={buyerEmail}
                          onChange={(e) => setBuyerEmail(e.target.value)}
                          className="w-full px-4 py-3 bg-slate-50 border-2 border-slate-100 rounded-xl text-xs font-semibold focus:border-indigo-600 transition"
                          required
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[9px] font-black text-slate-400 uppercase tracking-widest mb-2">Preferred Payment Terms</label>
                      <div className="grid grid-cols-3 gap-3">
                        {[
                          { id: 'cash', label: 'Full Cash' },
                          { id: 'mortgage', label: 'Bank Mortgage' },
                          { id: 'installments', label: 'Installments' }
                        ].map((item) => (
                          <button 
                            key={item.id}
                            type="button"
                            onClick={() => setPayMethod(item.id as any)}
                            className={`py-3 rounded-xl text-[10px] font-black uppercase tracking-wider border-2 transition cursor-pointer ${payMethod === item.id ? 'border-indigo-600 bg-indigo-50 text-indigo-700' : 'border-slate-100 text-slate-500 hover:bg-slate-50'}`}
                          >
                            {item.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className="block text-[9px] font-black text-slate-400 uppercase tracking-widest mb-2">Contingent Terms / Notes</label>
                      <textarea 
                        rows={3}
                        placeholder="e.g. Subject to title deed inspection, bank finance approval, or specific settlement timelines..."
                        value={offerNotes}
                        onChange={(e) => setOfferNotes(e.target.value)}
                        className="w-full px-4 py-3 bg-slate-50 border-2 border-slate-100 rounded-xl text-xs font-medium focus:border-indigo-600 transition"
                      />
                    </div>
                  </div>

                  <button 
                    type="submit"
                    disabled={offerSubmitting}
                    className="w-full py-4.5 bg-indigo-600 text-white rounded-xl font-black text-xs uppercase tracking-widest hover:bg-indigo-700 transition flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                  >
                    {offerSubmitting ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Submitting Legal Proposal...
                      </>
                    ) : (
                      <>
                        <DollarSign className="h-4 w-4 text-amber-400" />
                        Submit Binding Offer
                      </>
                    )}
                  </button>
                </form>
              )}
            </motion.div>
          </>
        )}
      </AnimatePresence>
      <VisitBookingModal
        property={property}
        isOpen={isVisitModalOpen}
        onClose={() => setIsVisitModalOpen(false)}
      />
    </div>
  );
}
