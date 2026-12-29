import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Search, MapPin, SlidersHorizontal, Grid, List as ListIcon, Map as MapIcon,
  X, ArrowRight, Mic, MicOff, Volume2, Bell, BellPlus, BellOff, Trash2, CheckCircle2, Loader2
} from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import PropertyCard from '../components/PropertyCard';
import PropertyComparison from '../components/PropertyComparison';
import { Property, SavedSearch } from '../types';
import { motion, AnimatePresence } from 'motion/react';
import { cn } from '../lib/utils';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import { auth } from '../lib/firebase';
import {
  createSavedSearch,
  deleteSavedSearch,
  SHOWCASE_PROPERTIES,
  subscribeActiveProperties,
  subscribeSavedSearches,
  toggleSavedSearchActive,
} from '../services/notificationService';

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: {
      isFinal: boolean;
      [altIndex: number]: {
        transcript: string;
      };
    };
  };
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
}

function buildSuggestedAlertName(opts: {
  queryText: string;
  city: string;
  propertyType: string;
  listingType: string;
  maxPrice: number;
  minBedrooms: number;
}): string {
  const parts: string[] = [];
  if (opts.minBedrooms > 0) parts.push(`${opts.minBedrooms}+ Bed`);
  if (opts.propertyType !== 'all') {
    parts.push(opts.propertyType.charAt(0).toUpperCase() + opts.propertyType.slice(1));
  } else {
    parts.push('Properties');
  }
  if (opts.listingType !== 'all') parts.push(opts.listingType === 'rent' ? 'for Rent' : 'for Sale');
  if (opts.city !== 'all') parts.push(`in ${opts.city}`);
  if (opts.queryText.trim()) parts.push(`"${opts.queryText.trim()}"`);
  if (opts.maxPrice > 0) {
    const label =
      opts.maxPrice >= 10_000_000
        ? `${(opts.maxPrice / 10_000_000).toFixed(1).replace(/\.0$/, '')} Cr`
        : `${(opts.maxPrice / 100_000).toFixed(0)} L`;
    parts.push(`under ${label}`);
  }
  return parts.join(' ').slice(0, 120) || 'All New Properties';
}

export default function SearchPage() {
  const location = useLocation();
  const navigate = useNavigate();

  const [user, setUser] = useState<FirebaseUser | null>(auth.currentUser);
  const [liveProperties, setLiveProperties] = useState<Property[]>([]);
  const [savedSearches, setSavedSearches] = useState<SavedSearch[]>([]);

  const [view, setView] = useState<'grid' | 'list' | 'map'>('grid');
  const [showFilters, setShowFilters] = useState(false);
  const [showSavedDrawer, setShowSavedDrawer] = useState(false);
  const [showSaveModal, setShowSaveModal] = useState(false);
  const [alertName, setAlertName] = useState('');
  const [savingAlert, setSavingAlert] = useState(false);
  const [saveBanner, setSaveBanner] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedForComparison, setSelectedForComparison] = useState<Property[]>([]);
  const [isComparing, setIsComparing] = useState(false);
  const [selectedType, setSelectedType] = useState<'all' | 'house' | 'apartment' | 'plot' | 'commercial'>('all');
  const [selectedCity, setSelectedCity] = useState<string>('all');
  const [selectedListingType, setSelectedListingType] = useState<'all' | 'sell' | 'rent'>('all');
  const [maxPrice, setMaxPrice] = useState<number>(0);
  const [minBedrooms, setMinBedrooms] = useState<number>(0);
  const [sortOption, setSortOption] = useState<string>('newest');

  // Web Speech API state
  const [isListening, setIsListening] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [voiceFeedback, setVoiceFeedback] = useState<string | null>(null);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (params.get('saved') === '1') {
      setShowSavedDrawer(true);
    }
  }, [location.search]);

  useEffect(() => {
    let unsubSaved: (() => void) | null = null;
    const unsubAuth = onAuthStateChanged(auth, (u) => {
      setUser(u);
      if (unsubSaved) {
        unsubSaved();
        unsubSaved = null;
      }
      if (u) {
        unsubSaved = subscribeSavedSearches(u.uid, setSavedSearches);
      } else {
        setSavedSearches([]);
      }
    });

    const unsubProps = subscribeActiveProperties(
      (list) => setLiveProperties(list),
      (err) => console.warn('Using showcase properties fallback:', err)
    );

    return () => {
      unsubAuth();
      unsubProps();
      if (unsubSaved) unsubSaved();
    };
  }, []);

  const isSpeechSupported =
    typeof window !== 'undefined' &&
    Boolean((window as unknown as Record<string, unknown>).SpeechRecognition || (window as unknown as Record<string, unknown>).webkitSpeechRecognition);

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        recognitionRef.current.abort();
        recognitionRef.current = null;
      }
    };
  }, []);

  const applyVoiceCommand = (rawTranscript: string) => {
    const cleaned = rawTranscript.trim().replace(/[.,!?]+$/g, '');
    const lower = cleaned.toLowerCase();
    const appliedActions: string[] = [];

    if (/^(clear|reset|show all|clear search|reset filters|reset all)$/.test(lower)) {
      setSearchQuery('');
      setSelectedType('all');
      setSelectedCity('all');
      setSelectedListingType('all');
      setMaxPrice(0);
      setMinBedrooms(0);
      setSortOption('newest');
      setVoiceFeedback('Cleared search and filters');
      return;
    }

    // View mode voice commands
    if (/\b(map view|show map|open map)\b/.test(lower)) {
      setView('map');
      appliedActions.push('Map view');
    } else if (/\b(list view|show list)\b/.test(lower)) {
      setView('list');
      appliedActions.push('List view');
    } else if (/\b(grid view|show grid|gallery view)\b/.test(lower)) {
      setView('grid');
      appliedActions.push('Grid view');
    }

    // Sort voice commands
    if (/\b(lowest price|cheapest|low to high|price low)\b/.test(lower)) {
      setSortOption('low');
      appliedActions.push('Price: Low to High');
    } else if (/\b(highest price|most expensive|high to low|price high)\b/.test(lower)) {
      setSortOption('high');
      appliedActions.push('Price: High to Low');
    } else if (/\b(largest|biggest|area)\b/.test(lower)) {
      setSortOption('area');
      appliedActions.push('Area: Large to Small');
    } else if (/\b(newest|latest)\b/.test(lower)) {
      setSortOption('newest');
      appliedActions.push('Newest First');
    }

    // Property type detection
    if (/\b(all types|any property|any type)\b/.test(lower)) {
      setSelectedType('all');
      appliedActions.push('All Types');
    } else if (/\b(house|houses|villa|villas|home|homes)\b/.test(lower)) {
      setSelectedType('house');
      appliedActions.push('House');
    } else if (/\b(apartment|apartments|flat|flats)\b/.test(lower)) {
      setSelectedType('apartment');
      appliedActions.push('Apartment');
    } else if (/\b(plot|plots|land)\b/.test(lower)) {
      setSelectedType('plot');
      appliedActions.push('Plot');
    } else if (/\b(commercial|plaza|plazas|office|offices|shop|shops)\b/.test(lower)) {
      setSelectedType('commercial');
      appliedActions.push('Commercial');
    }

    // Strip natural-language command phrases to isolate search keywords / location
    let queryTerm = cleaned
      .replace(/^(please\s+)?(search\s+for|search|find\s+me|find|show\s+me|show|look\s+for|get\s+me)\s+/i, '')
      .replace(/\b(map view|show map|open map|list view|show list|grid view|show grid|gallery view)\b/gi, '')
      .replace(/\b(sort\s+by\s+)?(lowest price|cheapest|low to high|price low|highest price|most expensive|high to low|price high|largest|biggest|newest|latest)\b/gi, '')
      .replace(/\b(all types|any property|any type|houses|house|villas|villa|homes|home|apartments|apartment|flats|flat|plots|plot|land|commercial|plazas|plaza|offices|office|properties|property|listings|listing)\b/gi, '')
      .replace(/^\s*(in|at|near|around|for|with|by)\s+/i, '')
      .replace(/\s+(in|at|near|around|for|with|by)\s*$/i, '')
      .replace(/\s{2,}/g, ' ')
      .trim();

    if (queryTerm) {
      setSearchQuery(queryTerm);
      setVoiceFeedback(
        appliedActions.length > 0
          ? `Voice: "${queryTerm}" (${appliedActions.join(', ')})`
          : `Voice search: "${queryTerm}"`
      );
    } else if (appliedActions.length > 0) {
      setSearchQuery('');
      setVoiceFeedback(`Voice filter applied: ${appliedActions.join(', ')}`);
    } else {
      setSearchQuery(cleaned);
      setVoiceFeedback(`Voice search: "${cleaned}"`);
    }
  };

  const toggleVoiceSearch = () => {
    setVoiceError(null);

    if (!isSpeechSupported) {
      setVoiceError('Voice search is not supported in this browser. Please try Chrome, Edge, or Safari.');
      return;
    }

    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop();
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechRecognitionCtor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRecognitionCtor) {
      setVoiceError('Voice recognition is unavailable in this browser.');
      return;
    }

    try {
      const recognition = new SpeechRecognitionCtor();
      recognition.lang = 'en-US';
      recognition.continuous = false;
      recognition.interimResults = true;

      recognition.onstart = () => {
        setIsListening(true);
        setInterimTranscript('');
        setVoiceError(null);
      };

      recognition.onresult = (event: SpeechRecognitionEventLike) => {
        let interim = '';
        let finalText = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const transcript = event.results[i][0]?.transcript || '';
          if (event.results[i].isFinal) {
            finalText += transcript;
          } else {
            interim += transcript;
          }
        }

        if (interim) {
          setInterimTranscript(interim);
        }

        if (finalText.trim()) {
          setInterimTranscript('');
          applyVoiceCommand(finalText);
        }
      };

      recognition.onerror = (event: SpeechRecognitionErrorEventLike) => {
        setIsListening(false);
        setInterimTranscript('');
        switch (event.error) {
          case 'not-allowed':
          case 'service-not-allowed':
            setVoiceError('Microphone access was denied. Please allow microphone permissions in your browser.');
            break;
          case 'no-speech':
            setVoiceError('No speech was detected. Please try speaking again.');
            break;
          case 'audio-capture':
            setVoiceError('No microphone was found on your device.');
            break;
          case 'network':
            setVoiceError('Speech recognition network error. Please check your connection.');
            break;
          case 'aborted':
            break;
          default:
            setVoiceError(`Voice search error: ${event.error}`);
        }
      };

      recognition.onend = () => {
        setIsListening(false);
        setInterimTranscript('');
        recognitionRef.current = null;
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch (err) {
      setIsListening(false);
      setVoiceError(err instanceof Error ? err.message : 'Could not start voice search.');
    }
  };

  const allProperties = useMemo(() => {
    const byId = new Map<string, Property>();
    liveProperties.forEach((p) => byId.set(p.id, p));
    SHOWCASE_PROPERTIES.forEach((p) => {
      if (!byId.has(p.id)) {
        byId.set(p.id, p);
      }
    });
    return Array.from(byId.values());
  }, [liveProperties]);

  const filteredProperties = useMemo(() => {
    return allProperties
      .filter((p) => {
        const trimmed = searchQuery.trim().toLowerCase();
        const matchesSearch =
          trimmed === '' ||
          p.title.toLowerCase().includes(trimmed) ||
          p.location.toLowerCase().includes(trimmed) ||
          p.city.toLowerCase().includes(trimmed) ||
          (p.description || '').toLowerCase().includes(trimmed);
        const matchesType =
          selectedType === 'all' || String(p.type).toLowerCase() === selectedType.toLowerCase();
        const matchesCity =
          selectedCity === 'all' ||
          p.city.toLowerCase() === selectedCity.toLowerCase() ||
          p.location.toLowerCase().includes(selectedCity.toLowerCase());
        const matchesListing =
          selectedListingType === 'all' ||
          String(p.listingType).toLowerCase() === selectedListingType.toLowerCase();
        const matchesPrice = maxPrice === 0 || p.price <= maxPrice;
        const matchesBeds = minBedrooms === 0 || (p.bedrooms || 0) >= minBedrooms;
        return (
          matchesSearch &&
          matchesType &&
          matchesCity &&
          matchesListing &&
          matchesPrice &&
          matchesBeds
        );
      })
      .sort((a, b) => {
        if (sortOption === 'low') return a.price - b.price;
        if (sortOption === 'high') return b.price - a.price;
        if (sortOption === 'area') return b.area - a.area;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });
  }, [
    allProperties,
    searchQuery,
    selectedType,
    selectedCity,
    selectedListingType,
    maxPrice,
    minBedrooms,
    sortOption,
  ]);

  const handleOpenSaveAlert = () => {
    setSaveError(null);
    if (!user) {
      navigate('/login');
      return;
    }
    setAlertName(
      buildSuggestedAlertName({
        queryText: searchQuery,
        city: selectedCity,
        propertyType: selectedType,
        listingType: selectedListingType,
        maxPrice,
        minBedrooms,
      })
    );
    setShowSaveModal(true);
  };

  const handleConfirmSaveAlert = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      navigate('/login');
      return;
    }
    setSavingAlert(true);
    setSaveError(null);
    try {
      await createSavedSearch(user.uid, {
        name: alertName.trim() || 'Saved Property Alert',
        queryText: searchQuery,
        city: selectedCity,
        propertyType: selectedType,
        listingType: selectedListingType,
        maxPrice,
        minBedrooms,
      });
      setShowSaveModal(false);
      setSaveBanner(`Real-time alert enabled for "${alertName.trim() || 'Saved Property Alert'}"`);
      setTimeout(() => setSaveBanner(null), 5000);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Could not save search alert.');
    } finally {
      setSavingAlert(false);
    }
  };

  const applySavedSearchToView = (s: SavedSearch) => {
    setSearchQuery(s.queryText || '');
    setSelectedCity(s.city || 'all');
    setSelectedType(s.propertyType || 'all');
    setSelectedListingType(s.listingType || 'all');
    setMaxPrice(s.maxPrice || 0);
    setMinBedrooms(s.minBedrooms || 0);
    setShowSavedDrawer(false);
  };

  const resetAllFilters = () => {
    setSelectedType('all');
    setSelectedCity('all');
    setSelectedListingType('all');
    setMaxPrice(0);
    setMinBedrooms(0);
    setSearchQuery('');
    setVoiceFeedback(null);
  };

  const toggleComparison = (property: Property) => {
    setSelectedForComparison((prev) => {
      const exists = prev.find((p) => p.id === property.id);
      if (exists) {
        return prev.filter((p) => p.id !== property.id);
      }
      if (prev.length >= 4) return prev;
      return [...prev, property];
    });
  };

  const removeComparison = (id: string) => {
    setSelectedForComparison((prev) => prev.filter((p) => p.id !== id));
  };

  return (
    <div className="flex flex-col h-[calc(100vh-64px)] overflow-hidden relative">
      {/* Top Filter Bar */}
      <div className="bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-8 py-5 shrink-0">
        <div className="max-w-7xl mx-auto flex flex-col lg:flex-row items-center gap-4">
          <div className="relative flex-grow w-full group">
            <Search className="absolute left-5 top-1/2 -translate-y-1/2 h-5 w-5 text-slate-400 group-focus-within:text-indigo-600 transition-colors" />
            <input
              type="text"
              placeholder={
                isListening
                  ? 'Listening... try "Houses in Islamabad"'
                  : 'Search by city, location, or project name...'
              }
              value={isListening && interimTranscript ? interimTranscript : searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setVoiceFeedback(null);
              }}
              className={`w-full pl-14 pr-24 py-4 bg-slate-50 border-2 focus:bg-white focus:ring-4 focus:ring-indigo-50 rounded-[1.5rem] text-sm font-semibold transition-all ${
                isListening ? 'border-rose-500 ring-4 ring-rose-50 bg-white' : 'border-transparent focus:border-indigo-600'
              }`}
            />
            <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-1.5">
              {searchQuery && !isListening && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setVoiceFeedback(null);
                  }}
                  title="Clear search"
                  className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 rounded-xl transition cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
              <button
                type="button"
                onClick={toggleVoiceSearch}
                title={isListening ? 'Stop voice search' : 'Search by voice'}
                aria-label={isListening ? 'Stop voice search' : 'Search by voice'}
                className={`p-2.5 rounded-xl transition-all cursor-pointer flex items-center justify-center ${
                  isListening
                    ? 'bg-rose-600 text-white shadow-lg shadow-rose-200 animate-pulse'
                    : 'bg-indigo-50 text-indigo-600 hover:bg-indigo-600 hover:text-white'
                }`}
              >
                {isListening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 w-full lg:w-auto">
            <button
              type="button"
              onClick={handleOpenSaveAlert}
              className="flex items-center justify-center gap-2 px-5 py-4 rounded-[1.5rem] bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs uppercase tracking-widest transition cursor-pointer shadow-md shadow-amber-500/20 grow sm:grow-0"
            >
              <BellPlus className="h-4 w-4" />
              <span>Save Search Alert</span>
            </button>

            {user && (
              <button
                type="button"
                onClick={() => setShowSavedDrawer(true)}
                className="flex items-center justify-center gap-2 px-5 py-4 rounded-[1.5rem] border-2 border-slate-100 bg-white hover:border-indigo-600 text-slate-700 font-black text-xs uppercase tracking-widest transition cursor-pointer"
              >
                <Bell className="h-4 w-4 text-indigo-600" />
                <span>Saved ({savedSearches.length})</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowFilters(!showFilters)}
              className={`flex items-center justify-center gap-2 px-6 py-4 rounded-[1.5rem] border-2 font-black text-xs uppercase tracking-widest transition-all grow sm:grow-0 cursor-pointer ${
                showFilters
                  ? 'bg-indigo-600 border-indigo-600 text-white shadow-lg shadow-indigo-200'
                  : 'bg-white border-slate-100 text-slate-700 hover:border-indigo-600 transition'
              }`}
            >
              <SlidersHorizontal className="h-4 w-4" />
              Filters
            </button>

            <div className="bg-slate-100 p-1.5 rounded-2xl flex items-center shrink-0">
              <button
                type="button"
                onClick={() => setView('grid')}
                className={`p-2.5 rounded-xl transition-all cursor-pointer ${
                  view === 'grid' ? 'bg-white shadow-md text-indigo-600' : 'text-slate-500 hover:text-slate-900'
                }`}
                title="Grid View"
              >
                <Grid className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={() => setView('list')}
                className={`p-2.5 rounded-xl transition-all cursor-pointer ${
                  view === 'list' ? 'bg-white shadow-md text-indigo-600' : 'text-slate-500 hover:text-slate-900'
                }`}
                title="List View"
              >
                <ListIcon className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={() => setView('map')}
                className={`p-2.5 rounded-xl transition-all cursor-pointer ${
                  view === 'map' ? 'bg-white shadow-md text-indigo-600' : 'text-slate-500 hover:text-slate-900'
                }`}
                title="Map View"
              >
                <MapIcon className="h-5 w-5" />
              </button>
            </div>
          </div>
        </div>

        {/* Save Alert Banner & Voice Search Status */}
        <AnimatePresence>
          {(isListening || voiceFeedback || voiceError || saveBanner) && (
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              className="max-w-7xl mx-auto mt-3 flex flex-wrap gap-2"
            >
              {saveBanner && (
                <div className="inline-flex items-center gap-2.5 bg-emerald-50 border border-emerald-200 text-emerald-800 px-4 py-2 rounded-2xl text-xs font-bold">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  <span>{saveBanner}</span>
                  <button
                    type="button"
                    onClick={() => setSaveBanner(null)}
                    className="p-0.5 hover:bg-emerald-200/50 rounded-full cursor-pointer"
                    aria-label="Dismiss saved alert notice"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              {isListening ? (
                <div className="inline-flex items-center gap-2.5 bg-rose-50 border border-rose-200 text-rose-700 px-4 py-2 rounded-2xl text-xs font-bold">
                  <span className="h-2 w-2 rounded-full bg-rose-600 animate-ping" />
                  <Volume2 className="h-3.5 w-3.5" />
                  <span>
                    {interimTranscript
                      ? `Hearing: "${interimTranscript}"`
                      : 'Listening... say e.g. "Houses in Islamabad", "Apartments", or "Lowest price"'}
                  </span>
                </div>
              ) : voiceError ? (
                <div className="inline-flex items-center gap-2.5 bg-amber-50 border border-amber-200 text-amber-800 px-4 py-2 rounded-2xl text-xs font-bold">
                  <span>{voiceError}</span>
                  <button
                    type="button"
                    onClick={() => setVoiceError(null)}
                    className="p-0.5 hover:bg-amber-200/50 rounded-full cursor-pointer"
                    aria-label="Dismiss voice error"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ) : voiceFeedback ? (
                <div className="inline-flex items-center gap-2.5 bg-indigo-50 border border-indigo-200 text-indigo-700 px-4 py-2 rounded-2xl text-xs font-bold">
                  <Mic className="h-3.5 w-3.5" />
                  <span>{voiceFeedback}</span>
                  <button
                    type="button"
                    onClick={() => setVoiceFeedback(null)}
                    className="p-0.5 hover:bg-indigo-200/50 rounded-full cursor-pointer"
                    aria-label="Dismiss voice notice"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ) : null}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <div className="flex-grow flex overflow-hidden bg-transparent">
        {/* Main Results */}
        <div
          className={`flex-grow overflow-y-auto p-4 sm:p-6 lg:p-8 ${
            view === 'map' ? 'hidden md:block md:w-1/2' : 'w-full'
          }`}
        >
          <div className="max-w-7xl mx-auto">
            <div className="flex flex-wrap items-center justify-between gap-4 mb-8">
              <p className="text-gray-500 font-medium">
                Found <span className="text-gray-900 font-bold">{filteredProperties.length}</span>{' '}
                properties matching your criteria
              </p>
              <select
                value={sortOption}
                onChange={(e) => setSortOption(e.target.value)}
                className="bg-transparent text-sm font-bold border-none focus:ring-0 cursor-pointer text-slate-800"
              >
                <option value="newest">Newest First</option>
                <option value="low">Price: Low to High</option>
                <option value="high">Price: High to Low</option>
                <option value="area">Area: Large to Small</option>
              </select>
            </div>

            {filteredProperties.length === 0 ? (
              <div className="bg-white border-2 border-dashed border-slate-200 rounded-[2.5rem] p-12 text-center space-y-4">
                <p className="text-lg font-black text-slate-900">No matching listings right now</p>
                <p className="text-sm text-slate-500 max-w-md mx-auto">
                  Save this search to receive a real-time Firestore notification the moment a matching property is listed.
                </p>
                <div className="flex justify-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={handleOpenSaveAlert}
                    className="px-6 py-3 bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-xl font-black text-xs uppercase tracking-widest transition cursor-pointer inline-flex items-center gap-2"
                  >
                    <BellPlus className="h-4 w-4" />
                    Notify Me When Available
                  </button>
                  <button
                    type="button"
                    onClick={resetAllFilters}
                    className="px-6 py-3 border border-slate-200 text-slate-700 rounded-xl font-black text-xs uppercase tracking-widest hover:bg-slate-50 transition cursor-pointer"
                  >
                    Reset Filters
                  </button>
                </div>
              </div>
            ) : (
              <div
                className={cn(
                  'grid gap-8',
                  view === 'grid' ? 'grid-cols-1 md:grid-cols-2 xl:grid-cols-3' : 'grid-cols-1'
                )}
              >
                {filteredProperties.map((p) => (
                  <PropertyCard
                    key={p.id}
                    property={p}
                    onCompareToggle={toggleComparison}
                    isComparing={selectedForComparison.some((item) => item.id === p.id)}
                  />
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Comparison Floating Bar */}
        <AnimatePresence>
          {selectedForComparison.length > 0 && !isComparing && (
            <motion.div
              initial={{ y: 100, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 100, opacity: 0 }}
              className="fixed bottom-10 left-1/2 -translate-x-1/2 z-[80] w-[90%] max-w-2xl"
            >
              <div className="bg-slate-950 text-white p-6 rounded-[2.5rem] shadow-2xl border border-white/10 flex items-center justify-between">
                <div className="flex items-center gap-6">
                  <div className="flex -space-x-4">
                    {selectedForComparison.map((p, i) => (
                      <div
                        key={p.id}
                        className="w-12 h-12 rounded-full border-4 border-slate-950 bg-slate-800 overflow-hidden"
                        style={{ zIndex: 10 - i }}
                      >
                        <img
                          src={p.images[0]}
                          className="w-full h-full object-cover"
                          referrerPolicy="no-referrer"
                          alt=""
                        />
                      </div>
                    ))}
                  </div>
                  <div>
                    <h4 className="font-black text-sm uppercase tracking-widest">Comparison Ready</h4>
                    <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest">
                      {selectedForComparison.length} assets selected
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-4">
                  <button
                    onClick={() => setSelectedForComparison([])}
                    className="text-[10px] font-black uppercase tracking-widest text-slate-400 hover:text-white transition cursor-pointer"
                  >
                    Clear
                  </button>
                  <button
                    disabled={selectedForComparison.length < 2}
                    onClick={() => setIsComparing(true)}
                    className="px-8 py-3 bg-indigo-600 text-white rounded-2xl font-black text-xs uppercase tracking-widest hover:bg-indigo-700 transition shadow-lg shadow-indigo-600/20 disabled:opacity-50 disabled:grayscale flex items-center gap-2 cursor-pointer"
                  >
                    Compare Now
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Comparison Overlay */}
        <AnimatePresence>
          {isComparing && (
            <PropertyComparison
              properties={selectedForComparison}
              onClose={() => setIsComparing(false)}
              onRemove={removeComparison}
            />
          )}
        </AnimatePresence>

        {/* Map View */}
        {view === 'map' && (
          <div className="flex-grow bg-slate-100 flex flex-col items-center justify-center text-center p-12">
            <div className="bg-indigo-100 p-6 rounded-full mb-6">
              <MapIcon className="h-12 w-12 text-indigo-600" />
            </div>
            <h3 className="text-2xl font-black text-gray-900 mb-4">Location Spatial Map</h3>
            <p className="text-gray-500 max-w-sm mb-8 font-medium">
              Explore property listings geographically across Islamabad, Lahore, Karachi, Rawalpindi, Peshawar, Multan, and Faisalabad.
            </p>
            <button
              onClick={() => setView('grid')}
              className="px-8 py-3 bg-white text-gray-900 border border-gray-200 rounded-xl font-bold shadow-sm hover:border-indigo-600 transition cursor-pointer"
            >
              Return to Gallery
            </button>
          </div>
        )}

        {/* Sidebar Map for Mixed View */}
        {view !== 'map' && view !== 'list' && (
          <div className="hidden xl:block w-96 border-l border-gray-200 bg-gray-50 overflow-hidden relative">
            <div className="absolute inset-0 bg-gradient-to-b from-indigo-50/50 to-slate-100 flex items-center justify-center p-8">
              <div className="bg-white/90 backdrop-blur-md p-6 rounded-2xl shadow-xl text-center border border-slate-100">
                <div className="w-12 h-12 bg-indigo-50 text-indigo-600 rounded-xl flex items-center justify-center mx-auto mb-3">
                  <MapPin className="h-6 w-6" />
                </div>
                <p className="text-sm font-bold text-gray-900 mb-1">Islamabad & Punjab Sectors</p>
                <p className="text-xs text-gray-500">
                  Save your filters to get instant alerts when matching properties hit the market.
                </p>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Filter Overlay */}
      <AnimatePresence>
        {showFilters && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowFilters(false)}
              className="fixed inset-0 bg-black/50 z-[60] backdrop-blur-sm"
            />
            <motion.div
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', damping: 25, stiffness: 200 }}
              className="fixed top-0 right-0 h-full w-full max-w-md bg-white z-[70] shadow-2xl p-8 flex flex-col"
            >
              <div className="flex items-center justify-between mb-8">
                <h3 className="text-2xl font-black text-gray-900">Filters</h3>
                <button
                  onClick={() => setShowFilters(false)}
                  className="p-2 hover:bg-gray-100 rounded-full transition-colors cursor-pointer"
                >
                  <X className="h-6 w-6" />
                </button>
              </div>
              <div className="flex-grow space-y-7 overflow-y-auto pr-2">
                <div>
                  <label className="block text-xs font-black text-gray-900 mb-3 uppercase tracking-wider">
                    Listing Purpose
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { id: 'all', label: 'All' },
                      { id: 'sell', label: 'Buy' },
                      { id: 'rent', label: 'Rent' },
                    ].map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setSelectedListingType(item.id as 'all' | 'sell' | 'rent')}
                        className={`py-2.5 rounded-xl border text-xs font-bold transition cursor-pointer ${
                          selectedListingType === item.id
                            ? 'border-indigo-600 bg-indigo-50 text-indigo-700'
                            : 'border-gray-200 text-gray-600 hover:border-indigo-600'
                        }`}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-black text-gray-900 mb-3 uppercase tracking-wider">
                    Property Type
                  </label>
                  <div className="grid grid-cols-2 gap-2.5">
                    {(['all', 'house', 'apartment', 'plot', 'commercial'] as const).map((type) => (
                      <button
                        key={type}
                        type="button"
                        onClick={() => setSelectedType(type)}
                        className={`px-4 py-3 rounded-xl border text-xs font-bold transition cursor-pointer capitalize ${
                          selectedType === type
                            ? 'border-indigo-600 bg-indigo-50 text-indigo-700'
                            : 'border-gray-200 text-gray-600 hover:border-indigo-600'
                        }`}
                      >
                        {type === 'all' ? 'All Types' : type}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-black text-gray-900 mb-3 uppercase tracking-wider">
                    Metropolitan City
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {['all', 'Islamabad', 'Lahore', 'Rawalpindi', 'Karachi', 'Peshawar', 'Multan', 'Faisalabad'].map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setSelectedCity(c)}
                        className={`py-2.5 px-3 rounded-xl border text-xs font-bold transition cursor-pointer ${
                          selectedCity === c
                            ? 'border-indigo-600 bg-indigo-50 text-indigo-700'
                            : 'border-gray-100 text-slate-700 hover:bg-indigo-50 hover:text-indigo-600'
                        }`}
                      >
                        {c === 'all' ? 'All Cities' : c}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-black text-gray-900 mb-3 uppercase tracking-wider">
                    Maximum Budget (PKR)
                  </label>
                  <select
                    value={maxPrice}
                    onChange={(e) => setMaxPrice(Number(e.target.value))}
                    className="w-full px-4 py-3 rounded-xl border border-gray-200 text-xs font-bold text-slate-800 bg-white focus:border-indigo-600"
                  >
                    <option value={0}>Any Budget</option>
                    <option value={15000000}>Up to 1.5 Crore</option>
                    <option value={30000000}>Up to 3 Crore</option>
                    <option value={50000000}>Up to 5 Crore</option>
                    <option value={100000000}>Up to 10 Crore</option>
                    <option value={150000000}>Up to 15 Crore</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-black text-gray-900 mb-3 uppercase tracking-wider">
                    Minimum Bedrooms
                  </label>
                  <div className="grid grid-cols-5 gap-2">
                    {[0, 1, 2, 3, 4].map((beds) => (
                      <button
                        key={beds}
                        type="button"
                        onClick={() => setMinBedrooms(beds)}
                        className={`py-2.5 rounded-xl border text-xs font-bold transition cursor-pointer ${
                          minBedrooms === beds
                            ? 'border-indigo-600 bg-indigo-50 text-indigo-700'
                            : 'border-gray-200 text-gray-600 hover:border-indigo-600'
                        }`}
                      >
                        {beds === 0 ? 'Any' : `${beds}+`}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="pt-6 mt-6 border-t border-slate-100 space-y-3">
                <button
                  type="button"
                  onClick={() => {
                    setShowFilters(false);
                    handleOpenSaveAlert();
                  }}
                  className="w-full py-3.5 bg-amber-500 text-slate-950 rounded-2xl font-black uppercase tracking-widest text-xs hover:bg-amber-400 transition cursor-pointer flex items-center justify-center gap-2"
                >
                  <BellPlus className="h-4 w-4" />
                  Save Search & Alert Me
                </button>
                <div className="grid grid-cols-2 gap-4">
                  <button
                    type="button"
                    onClick={() => {
                      resetAllFilters();
                      setShowFilters(false);
                    }}
                    className="py-3.5 text-slate-500 font-black uppercase tracking-widest text-[10px] hover:text-slate-950 transition cursor-pointer"
                  >
                    Reset All
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowFilters(false)}
                    className="py-3.5 bg-indigo-600 text-white rounded-2xl font-black uppercase tracking-widest text-xs hover:bg-indigo-700 shadow-xl shadow-indigo-100 transition cursor-pointer"
                  >
                    Apply Filters
                  </button>
                </div>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Saved Searches Management Drawer */}
      <AnimatePresence>
        {showSavedDrawer && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowSavedDrawer(false)}
              className="fixed inset-0 bg-black/50 z-[80] backdrop-blur-sm"
            />
            <motion.div
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', damping: 25, stiffness: 200 }}
              className="fixed top-0 right-0 h-full w-full max-w-md bg-white z-[90] shadow-2xl p-8 flex flex-col"
            >
              <div className="flex items-center justify-between mb-6">
                <div>
                  <h3 className="text-2xl font-black text-gray-900">Saved Alerts</h3>
                  <p className="text-xs text-slate-500 font-medium mt-1">
                    Firestore watches new listings for these criteria in real time.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowSavedDrawer(false)}
                  className="p-2 hover:bg-gray-100 rounded-full transition-colors cursor-pointer"
                >
                  <X className="h-6 w-6" />
                </button>
              </div>

              <div className="flex-grow overflow-y-auto space-y-4 pr-1">
                {!user ? (
                  <div className="py-12 text-center space-y-4">
                    <p className="text-sm font-bold text-slate-700">
                      Sign in to save search criteria and receive real-time property alerts.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setShowSavedDrawer(false);
                        navigate('/login');
                      }}
                      className="px-6 py-3 bg-indigo-600 text-white rounded-xl font-black text-xs uppercase tracking-widest cursor-pointer"
                    >
                      Sign In
                    </button>
                  </div>
                ) : savedSearches.length === 0 ? (
                  <div className="py-12 text-center space-y-3 border-2 border-dashed border-slate-100 rounded-3xl p-6">
                    <Bell className="h-8 w-8 text-indigo-400 mx-auto" />
                    <p className="text-sm font-black text-slate-900">No Saved Searches Yet</p>
                    <p className="text-xs text-slate-500">
                      Set your preferred city, type, or budget and click Save Search Alert.
                    </p>
                  </div>
                ) : (
                  savedSearches.map((s) => (
                    <div
                      key={s.id}
                      className="p-4 rounded-2xl border border-slate-100 bg-slate-50/70 space-y-3"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="text-sm font-black text-slate-900">{s.name}</p>
                          <p className="text-[11px] text-slate-500 font-medium mt-0.5">
                            {[
                              s.city !== 'all' ? s.city : 'All Cities',
                              s.propertyType !== 'all' ? s.propertyType : 'All Types',
                              s.maxPrice > 0 ? `<= ${(s.maxPrice / 100000).toFixed(0)} L` : 'Any Price',
                              s.minBedrooms > 0 ? `${s.minBedrooms}+ Beds` : null,
                            ]
                              .filter(Boolean)
                              .join(' • ')}
                          </p>
                        </div>
                        <span
                          className={`px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider ${
                            s.isActive
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-slate-200 text-slate-600'
                          }`}
                        >
                          {s.isActive ? 'Active' : 'Paused'}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => applySavedSearchToView(s)}
                          className="text-xs font-black text-indigo-600 hover:underline cursor-pointer"
                        >
                          Apply Criteria
                        </button>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => toggleSavedSearchActive(user.uid, s)}
                            title={s.isActive ? 'Pause alert' : 'Resume alert'}
                            className="p-2 rounded-xl bg-white border border-slate-200 text-slate-600 hover:text-indigo-600 transition cursor-pointer"
                          >
                            {s.isActive ? <BellOff className="h-3.5 w-3.5" /> : <Bell className="h-3.5 w-3.5" />}
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteSavedSearch(user.uid, s.id)}
                            title="Delete saved search"
                            className="p-2 rounded-xl bg-white border border-slate-200 text-slate-500 hover:text-rose-600 transition cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>

              {user && (
                <button
                  type="button"
                  onClick={() => {
                    setShowSavedDrawer(false);
                    handleOpenSaveAlert();
                  }}
                  className="mt-6 w-full py-4 bg-indigo-600 text-white rounded-2xl font-black text-xs uppercase tracking-widest hover:bg-indigo-700 transition cursor-pointer flex items-center justify-center gap-2"
                >
                  <BellPlus className="h-4 w-4" />
                  Save Current Search
                </button>
              )}
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Save Search Alert Modal */}
      <AnimatePresence>
        {showSaveModal && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => !savingAlert && setShowSaveModal(false)}
              className="fixed inset-0 bg-black/60 z-[100] backdrop-blur-sm"
            />
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="fixed inset-0 m-auto max-w-md h-fit bg-white rounded-[2.5rem] border border-slate-100 shadow-2xl z-[110] p-8 space-y-6"
            >
              <div className="flex items-start justify-between">
                <div>
                  <h3 className="text-xl font-black text-slate-950">Create Search Alert</h3>
                  <p className="text-xs text-slate-500 font-medium mt-1">
                    Get notified immediately in real time when a matching property is listed.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={savingAlert}
                  onClick={() => setShowSaveModal(false)}
                  className="p-1.5 text-slate-400 hover:text-slate-700 rounded-full cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <form onSubmit={handleConfirmSaveAlert} className="space-y-5">
                <div>
                  <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">
                    Alert Name
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={alertName}
                    onChange={(e) => setAlertName(e.target.value)}
                    placeholder="e.g. Houses in Islamabad under 5 Cr"
                    className="w-full px-4 py-3.5 bg-slate-50 border-2 border-slate-100 rounded-2xl text-sm font-semibold focus:border-indigo-600 focus:bg-white transition"
                  />
                </div>

                <div className="bg-slate-50 p-4 rounded-2xl border border-slate-100 text-xs text-slate-600 space-y-1.5 font-medium">
                  <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-2">
                    Active Criteria
                  </p>
                  <p>Keywords: <strong className="text-slate-900">{searchQuery.trim() || 'Any'}</strong></p>
                  <p>City: <strong className="text-slate-900">{selectedCity === 'all' ? 'All Cities' : selectedCity}</strong></p>
                  <p>Type: <strong className="text-slate-900 capitalize">{selectedType === 'all' ? 'All Types' : selectedType}</strong> ({selectedListingType === 'all' ? 'Buy & Rent' : selectedListingType})</p>
                  <p>Max Budget: <strong className="text-slate-900">{maxPrice > 0 ? `Rs. ${maxPrice.toLocaleString()}` : 'Any'}</strong> &bull; Min Beds: <strong className="text-slate-900">{minBedrooms > 0 ? `${minBedrooms}+` : 'Any'}</strong></p>
                </div>

                {saveError && (
                  <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs font-semibold text-rose-700">
                    {saveError}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={savingAlert}
                  className="w-full py-4 bg-indigo-600 text-white rounded-2xl font-black text-xs uppercase tracking-widest hover:bg-indigo-700 transition flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                >
                  {savingAlert ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Saving Alert...
                    </>
                  ) : (
                    <>
                      <BellPlus className="h-4 w-4" />
                      Enable Real-Time Alert
                    </>
                  )}
                </button>
              </form>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}
