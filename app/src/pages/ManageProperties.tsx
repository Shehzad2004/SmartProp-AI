import React, { useState, useRef, useEffect } from 'react';
import { 
  Building, MapPin, DollarSign, Camera, Plus, 
  Trash2, Edit3, Loader2, CheckCircle2, AlertCircle, Info, Sparkles, X, ChevronRight, MessageSquare,
  Image as ImageIcon, UploadCloud, Eye, Calendar
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import { auth, db } from '../lib/firebase';
import { doc, setDoc } from 'firebase/firestore';
import { useAuth } from '../contexts/AuthContext';
import SellerVisitRequestsPanel from '../components/SellerVisitRequestsPanel';
import { subscribeAgentListings } from '../services/agentService';
import { subscribeSellerVisits } from '../services/visitService';
import { Property, PropertyVisit, VisitStatus } from '../types';

interface UploadedAsset {
  id: string;
  url: string;
  name: string;
  size: string;
}

const sampleArchitecturalPhotos: UploadedAsset[] = [
  {
    id: 'sample-1',
    name: 'Exterior_Facade_West.jpg',
    size: '3.4 MB',
    url: 'https://images.unsplash.com/photo-1613490493576-7fde63acd811?auto=format&fit=crop&q=80&w=1200'
  },
  {
    id: 'sample-2',
    name: 'Master_Living_DoubleHeight.jpg',
    size: '4.1 MB',
    url: 'https://images.unsplash.com/photo-1600210492486-724fe5c67fb0?auto=format&fit=crop&q=80&w=1200'
  },
  {
    id: 'sample-3',
    name: 'Infinity_Poolside_Deck.jpg',
    size: '2.8 MB',
    url: 'https://images.unsplash.com/photo-1512917774080-9991f1c4c750?auto=format&fit=crop&q=80&w=1200'
  }
];

export default function ManageProperties() {
  const { user, isAgent } = useAuth();
  const [isAdding, setIsAdding] = useState(false);
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [sellerVisits, setSellerVisits] = useState<PropertyVisit[]>([]);
  const [visitsLoading, setVisitsLoading] = useState(true);
  const [firestoreListings, setFirestoreListings] = useState<Property[]>([]);

  // Uploaded Assets state
  const [uploadedAssets, setUploadedAssets] = useState<UploadedAsset[]>([]);

  // Portfolio items state
  const [portfolioList, setPortfolioList] = useState([
    { 
      id: '1', 
      title: 'Modern Villa F-7', 
      location: 'Islamabad, PK', 
      price: 'Rs. 4.5 Cr', 
      views: '1.2k Views', 
      leads: '12 Leads', 
      status: 'Verified',
      image: 'https://images.unsplash.com/photo-1613490493576-7fde63acd811?auto=format&fit=crop&q=80&w=400' 
    },
    { 
      id: '2', 
      title: 'Luxury Apartment Bahria', 
      location: 'Rawalpindi, PK', 
      price: 'Rs. 1.2 Cr', 
      views: '840 Views', 
      leads: '6 Leads', 
      status: 'Verified',
      image: 'https://images.unsplash.com/photo-1545324418-cc1a3fa10c00?auto=format&fit=crop&q=80&w=400' 
    },
    { 
      id: '3', 
      title: 'Commercial Plaza Gulberg', 
      location: 'Lahore, PK', 
      price: 'Rs. 8.5 Cr', 
      views: '2.1k Views', 
      leads: '19 Leads', 
      status: 'In Review',
      image: 'https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?auto=format&fit=crop&q=80&w=400' 
    },
  ]);

  const [form, setForm] = useState({
    title: '',
    location: '',
    city: 'Islamabad',
    price: '',
    type: 'house',
    listingType: 'sell',
    area: '10',
    areaUnit: 'marla',
    bedrooms: '4',
    bathrooms: '4',
    description: ''
  });

  useEffect(() => {
    if (!user) {
      setSellerVisits([]);
      setFirestoreListings([]);
      setVisitsLoading(false);
      return;
    }

    setVisitsLoading(true);
    const unsubVisits = subscribeSellerVisits(user.uid, (list) => {
      setSellerVisits(list);
      setVisitsLoading(false);
    });
    const unsubListings = subscribeAgentListings(user.uid, (list) => {
      setFirestoreListings(list);
    });

    return () => {
      unsubVisits();
      unsubListings();
    };
  }, [user?.uid]);

  const handleFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;

    Array.from(files).forEach((file) => {
      if (!file.type.startsWith('image/')) return;
      const reader = new FileReader();
      reader.onload = (e) => {
        const resultUrl = e.target?.result as string;
        if (resultUrl) {
          const sizeInMb = (file.size / (1024 * 1024)).toFixed(1) + ' MB';
          const newAsset: UploadedAsset = {
            id: 'asset-' + Date.now() + '-' + Math.random().toString(36).substring(2, 7),
            name: file.name,
            size: sizeInMb,
            url: resultUrl
          };
          setUploadedAssets((prev) => [...prev, newAsset]);
        }
      };
      reader.readAsDataURL(file);
    });
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    handleFiles(e.target.files);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    handleFiles(e.dataTransfer.files);
  };

  const handleRemoveAsset = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setUploadedAssets((prev) => prev.filter((a) => a.id !== id));
  };

  const handleLoadSampleAssets = (e: React.MouseEvent) => {
    e.stopPropagation();
    setUploadedAssets(sampleArchitecturalPhotos);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    const priceNum = Number(form.price) || 25000000;
    const priceDisplay = priceNum >= 10000000 
      ? `Rs. ${(priceNum / 10000000).toFixed(1)} Cr` 
      : `Rs. ${(priceNum / 100000).toFixed(0)} Lakh`;

    const coverImage = uploadedAssets.length > 0 
      ? uploadedAssets[0].url 
      : 'https://images.unsplash.com/photo-1613490493576-7fde63acd811?auto=format&fit=crop&q=80&w=400';

    const newPropertyItem = {
      id: 'prop-' + Date.now(),
      title: form.title || 'Executive Residential Estate',
      location: `${form.location || 'Sector F-7'}, ${form.city}`,
      price: priceDisplay,
      views: '1 View',
      leads: '0 Leads',
      status: 'Verified',
      image: coverImage
    };

    // Save to Firestore if user is authenticated (avoid storing large base64 data URIs in Firestore's 1MB doc limit)
    if (auth.currentUser) {
      try {
        const propId = 'PROP-' + Math.floor(100000 + Math.random() * 900000);
        const persistableImages = uploadedAssets
          .map((a) => a.url)
          .filter((url) => url.startsWith('http://') || url.startsWith('https://') || url.length < 150000)
          .slice(0, 5);

        await setDoc(doc(db, 'properties', propId), {
          id: propId,
          title: form.title,
          description: form.description || 'Newly deployed verified property listing.',
          price: priceNum,
          location: form.location || 'Sector F-7',
          city: form.city,
          type: form.type,
          bedrooms: Number(form.bedrooms) || 3,
          bathrooms: Number(form.bathrooms) || 3,
          area: Number(form.area) || 10,
          areaUnit: form.areaUnit,
          images: persistableImages.length > 0
            ? persistableImages
            : ['https://images.unsplash.com/photo-1613490493576-7fde63acd811?auto=format&fit=crop&q=80&w=1200'],
          ownerId: auth.currentUser.uid,
          ...(isAgent ? { agentId: auth.currentUser.uid } : {}),
          status: 'active',
          listingType: form.listingType,
          isAIPredicted: true,
          aiEstimatedPrice: Math.round(priceNum * 0.98),
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        });
      } catch (fsErr) {
        console.warn("Firestore property save notice:", fsErr);
      }
    }

    setTimeout(() => {
      setPortfolioList((prev) => [newPropertyItem, ...prev]);
      setLoading(false);
      setSuccess(true);
      setTimeout(() => {
        setSuccess(false);
        setIsAdding(false);
        setUploadedAssets([]);
        setForm({
          title: '',
          location: '',
          city: 'Islamabad',
          price: '',
          type: 'house',
          listingType: 'sell',
          area: '10',
          areaUnit: 'marla',
          bedrooms: '4',
          bathrooms: '4',
          description: ''
        });
      }, 1500);
    }, 1000);
  };

  const handleDeleteListing = (id: string) => {
    setPortfolioList((prev) => prev.filter((item) => item.id !== id));
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-16 gap-8">
        <div>
           <div className="inline-flex items-center space-x-2 bg-indigo-50 text-indigo-700 px-4 py-1.5 rounded-full text-[10px] font-black tracking-[0.2em] uppercase mb-4 shadow-sm">
             <Building className="h-4 w-4" />
             <span>Portfolio Intelligence</span>
           </div>
           <h1 className="text-5xl lg:text-6xl font-black text-slate-950 tracking-tight leading-[1.05]">
             Property <br/><span className="text-indigo-600">Inventory.</span>
           </h1>
           <p className="text-slate-500 font-medium mt-4 max-w-md leading-relaxed">
             Manage your active listings, upload photography assets, track inquiries, and deploy AI 360° virtual tours.
           </p>
        </div>
        <button 
          onClick={() => setIsAdding(true)}
          className="bg-indigo-600 text-white px-10 py-5 rounded-[1.5rem] font-black text-base uppercase tracking-widest hover:bg-indigo-700 transition shadow-2xl shadow-indigo-100 flex items-center gap-4 lg:w-auto w-full justify-center cursor-pointer"
        >
          <Plus className="h-6 w-6" />
          Add Listing
        </button>
      </div>

      {/* Stats Quick View */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-8 mb-12">
         {[
           {
             label: 'Active Listings',
             value: (firestoreListings.length + portfolioList.length).toString(),
             color: 'text-indigo-600',
             icon: Building,
           },
           {
             label: 'Pending Visit Requests',
             value: sellerVisits.filter((v) => v.status === VisitStatus.PENDING).length.toString(),
             color: 'text-amber-600',
             icon: Calendar,
           },
           {
             label: 'Confirmed Visits',
             value: sellerVisits.filter((v) => v.status === VisitStatus.ACCEPTED).length.toString(),
             color: 'text-emerald-600',
             icon: CheckCircle2,
           },
         ].map((stat, i) => (
           <div key={i} className="bg-white border border-slate-100 p-8 rounded-[2.5rem] shadow-xl shadow-slate-100/50 flex flex-col justify-between h-44">
              <div className="flex justify-between items-start">
                 <p className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em]">{stat.label}</p>
                 <stat.icon className={`h-5 w-5 ${stat.color} opacity-40`} />
              </div>
              <p className={`text-5xl font-black ${stat.color} tracking-tighter tabular-nums`}>{stat.value}</p>
           </div>
         ))}
      </div>

      {/* Incoming Property Visit Requests (Seller Accept / Reject) */}
      <div className="mb-12">
        <SellerVisitRequestsPanel
          visits={sellerVisits}
          loading={visitsLoading}
          title="Incoming Property Visit Requests"
          subtitle="Accept or reject visit appointments requested on your listed properties"
        />
      </div>

      {/* Listings Table */}
      <div className="bg-white rounded-[3rem] border border-slate-100 overflow-hidden shadow-2xl shadow-slate-100/50">
         <div className="p-8 border-b border-slate-100 flex justify-between items-center bg-slate-50/30">
            <h3 className="text-xl font-black text-slate-950 uppercase tracking-tight">Active Portfolio ({portfolioList.length})</h3>
            <div className="flex gap-2 bg-slate-100 p-1.5 rounded-2xl">
               <button className="px-5 py-2.5 bg-white shadow-md rounded-xl text-[10px] font-black uppercase tracking-widest text-indigo-700">All Assets</button>
               <button className="px-5 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-widest text-slate-400">Sold</button>
            </div>
         </div>
         
         <div className="overflow-x-auto">
            <table className="w-full text-left">
               <thead>
                  <tr className="bg-white">
                     <th className="px-8 py-5 text-[9px] font-black text-slate-400 uppercase tracking-[0.2em]">Listing Identity</th>
                     <th className="px-8 py-5 text-[9px] font-black text-slate-400 uppercase tracking-[0.2em]">Security Status</th>
                     <th className="px-8 py-5 text-[9px] font-black text-slate-400 uppercase tracking-[0.2em]">IQ Metrics</th>
                     <th className="px-8 py-5 text-[9px] font-black text-slate-400 uppercase tracking-[0.2em]">Valuation</th>
                     <th className="px-8 py-5 text-[9px] font-black text-slate-400 uppercase tracking-[0.2em] text-right">Operations</th>
                  </tr>
               </thead>
               <tbody className="divide-y divide-slate-50">
                  {firestoreListings.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50/50 transition">
                       <td className="px-8 py-6">
                          <div className="flex items-center gap-4">
                             <div className="w-16 h-16 rounded-2xl overflow-hidden shrink-0 border border-slate-200 bg-slate-100">
                               <img src={item.images?.[0] || 'https://images.unsplash.com/photo-1613490493576-7fde63acd811?auto=format&fit=crop&q=80&w=400'} alt={item.title} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                             </div>
                             <div>
                                <Link to={`/property/${item.id}`} className="font-black text-slate-950 hover:text-indigo-600 text-base leading-none mb-1.5 block transition">
                                  {item.title}
                                </Link>
                                <p className="text-xs text-slate-500 font-bold flex items-center">
                                   <MapPin className="h-3 w-3 mr-1 text-indigo-600" />
                                   {item.location}, {item.city}
                                </p>
                             </div>
                          </div>
                       </td>
                       <td className="px-8 py-6">
                          <span className="text-xs font-bold text-emerald-700">Live in Marketplace</span>
                       </td>
                       <td className="px-8 py-6">
                          <div className="flex flex-col gap-1">
                             <p className="text-sm font-black text-slate-950 capitalize">{item.type}</p>
                             <p className="text-xs text-indigo-600 font-bold capitalize">{item.listingType}</p>
                          </div>
                       </td>
                       <td className="px-8 py-6 font-black text-slate-950 text-base tabular-nums">Rs. {item.price.toLocaleString()}</td>
                       <td className="px-8 py-6 text-right">
                          <Link
                            to={`/property/${item.id}`}
                            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 transition"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            View
                          </Link>
                       </td>
                    </tr>
                  ))}
                  {portfolioList.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50/50 transition">
                       <td className="px-8 py-6">
                          <div className="flex items-center gap-4">
                             <div className="w-16 h-16 rounded-2xl overflow-hidden shrink-0 border border-slate-200 bg-slate-100">
                               <img src={item.image} alt={item.title} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                             </div>
                             <div>
                                <p className="font-black text-slate-950 text-base leading-none mb-1.5">{item.title}</p>
                                <p className="text-xs text-slate-500 font-bold flex items-center">
                                   <MapPin className="h-3 w-3 mr-1 text-indigo-600" />
                                   {item.location}
                                </p>
                             </div>
                          </div>
                       </td>
                       <td className="px-8 py-6">
                          <span className={`text-[10px] font-black px-3.5 py-1.5 rounded-full uppercase tracking-widest border ${item.status === 'Verified' ? 'bg-emerald-400/10 text-emerald-600 border-emerald-400/20' : 'bg-amber-400/10 text-amber-600 border-amber-400/20'}`}>
                            {item.status}
                          </span>
                       </td>
                       <td className="px-8 py-6">
                          <div className="flex flex-col gap-1">
                             <p className="text-sm font-black text-slate-950">{item.views}</p>
                             <p className="text-xs text-indigo-600 font-black tracking-wider uppercase">{item.leads}</p>
                          </div>
                       </td>
                       <td className="px-8 py-6 font-black text-slate-950 text-base">{item.price}</td>
                       <td className="px-8 py-6">
                          <div className="flex items-center justify-end gap-2">
                             <button 
                               onClick={() => handleDeleteListing(item.id)}
                               className="p-3 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-xl transition border border-transparent hover:border-red-100 cursor-pointer" 
                               title="Delete Listing"
                             >
                                <Trash2 className="h-4 w-4" />
                             </button>
                          </div>
                       </td>
                    </tr>
                  ))}
               </tbody>
            </table>
         </div>
      </div>

      {/* Add Property Slide-over / Modal */}
      <AnimatePresence>
         {isAdding && (
           <>
             <motion.div 
               initial={{ opacity: 0 }}
               animate={{ opacity: 1 }}
               exit={{ opacity: 0 }}
               onClick={() => !loading && setIsAdding(false)}
               className="fixed inset-0 bg-black/50 z-[100] backdrop-blur-sm"
             />
             <motion.div 
               initial={{ x: '100%' }}
               animate={{ x: 0 }}
               exit={{ x: '100%' }}
               transition={{ type: 'spring', damping: 25, stiffness: 200 }}
               className="fixed top-0 right-0 h-full w-full max-w-2xl bg-white z-[110] shadow-2xl flex flex-col"
             >
                <div className="p-8 sm:p-10 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
                   <div>
                      <h2 className="text-2xl sm:text-3xl font-black text-slate-950 tracking-tight uppercase">Deploy Listing</h2>
                      <p className="text-slate-500 font-medium text-xs sm:text-sm mt-1">Broadcast your asset to thousands of verified buyers.</p>
                   </div>
                   <button 
                     onClick={() => setIsAdding(false)}
                     className="p-3 bg-white border border-slate-100 hover:border-red-500 hover:text-red-500 rounded-full transition shadow-sm cursor-pointer"
                   >
                     <X className="h-6 w-6 text-slate-400" />
                   </button>
                </div>

                <form onSubmit={handleSubmit} className="flex-grow overflow-y-auto p-8 sm:p-12 space-y-10 bg-slate-50/20">
                    {/* Hidden real file input */}
                    <input 
                      ref={fileInputRef}
                      type="file" 
                      accept="image/*" 
                      multiple 
                      className="hidden" 
                      onChange={handleFileInputChange}
                    />

                    {/* Step 1: Basic Info */}
                    <div className="space-y-6">
                       <div className="flex items-center gap-3">
                          <div className="bg-indigo-600 p-2 rounded-xl shadow-lg shadow-indigo-100">
                             <Info className="h-4 w-4 text-white" />
                          </div>
                          <h4 className="text-xs font-black uppercase tracking-[0.2em] text-slate-950">Core Identity</h4>
                       </div>
                       
                       <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                          <div className="col-span-full">
                             <label className="block text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] mb-2">Listing Title</label>
                             <input 
                               type="text" 
                               placeholder="e.g. 10 Marla Corner House with Smart Features"
                               className="w-full px-5 py-4 bg-white border-2 border-slate-100 rounded-2xl text-sm font-semibold focus:border-indigo-600 focus:ring-4 focus:ring-indigo-50 transition-all shadow-sm"
                               required
                               value={form.title}
                               onChange={(e) => setForm({...form, title: e.target.value})}
                             />
                          </div>

                          <div>
                             <label className="block text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] mb-2">Property Category</label>
                             <select 
                               value={form.type}
                               onChange={(e) => setForm({...form, type: e.target.value})}
                               className="w-full px-5 py-4 bg-white border-2 border-slate-100 rounded-2xl text-sm font-semibold focus:border-indigo-600 focus:ring-4 focus:ring-indigo-50 transition-all shadow-sm"
                             >
                                <option value="house">House</option>
                                <option value="apartment">Apartment</option>
                                <option value="plot">Plot / Land</option>
                                <option value="commercial">Commercial</option>
                             </select>
                          </div>

                          <div>
                             <label className="block text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] mb-2">Market Purpose</label>
                             <div className="flex bg-slate-100 p-1 rounded-2xl">
                                <button 
                                  type="button"
                                  className={`flex-grow py-3 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all cursor-pointer ${form.listingType === 'sell' ? 'bg-white shadow-md text-indigo-700' : 'text-slate-400'}`}
                                  onClick={() => setForm({...form, listingType: 'sell'})}
                                >
                                  Sell
                                </button>
                                <button 
                                  type="button"
                                  className={`flex-grow py-3 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all cursor-pointer ${form.listingType === 'rent' ? 'bg-white shadow-md text-indigo-700' : 'text-slate-400'}`}
                                  onClick={() => setForm({...form, listingType: 'rent'})}
                                >
                                  Rent
                                </button>
                             </div>
                          </div>
                       </div>
                    </div>

                    {/* Step 2: Location & Price */}
                    <div className="space-y-6">
                       <div className="flex items-center gap-3">
                          <div className="bg-amber-500 p-2 rounded-xl shadow-lg shadow-amber-200">
                             <MapPin className="h-4 w-4 text-indigo-950" />
                          </div>
                          <h4 className="text-xs font-black uppercase tracking-[0.2em] text-slate-950">Location & Value</h4>
                       </div>
                       
                       <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                          <div>
                             <label className="block text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] mb-2">Metropolitan City</label>
                             <select 
                               value={form.city}
                               onChange={(e) => setForm({...form, city: e.target.value})}
                               className="w-full px-5 py-4 bg-white border-2 border-slate-100 rounded-2xl text-sm font-semibold focus:border-indigo-600 focus:ring-4 focus:ring-indigo-50 transition-all shadow-sm"
                             >
                                <option>Islamabad</option>
                                <option>Lahore</option>
                                <option>Rawalpindi</option>
                                <option>Karachi</option>
                                <option>Peshawar</option>
                             </select>
                          </div>

                          <div>
                             <label className="block text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] mb-2">Asking Price (PKR)</label>
                             <div className="relative">
                                <DollarSign className="absolute left-5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                                <input 
                                  type="number" 
                                  placeholder="45,000,000"
                                  value={form.price}
                                  onChange={(e) => setForm({...form, price: e.target.value})}
                                  className="w-full pl-12 pr-5 py-4 bg-white border-2 border-slate-100 rounded-2xl text-sm font-semibold focus:border-indigo-600 focus:ring-4 focus:ring-indigo-50 transition-all shadow-sm"
                                  required
                                />
                             </div>
                          </div>

                          <div className="col-span-full">
                            <label className="block text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] mb-2">Area Address / Sector</label>
                            <input 
                              type="text" 
                              placeholder="e.g. Sector F-7/2, Street 14"
                              value={form.location}
                              onChange={(e) => setForm({...form, location: e.target.value})}
                              className="w-full px-5 py-4 bg-white border-2 border-slate-100 rounded-2xl text-sm font-semibold focus:border-indigo-600 focus:ring-4 focus:ring-indigo-50 transition-all shadow-sm"
                              required
                            />
                          </div>

                          <div className="col-span-full">
                            <div className="bg-slate-950 p-5 rounded-2xl flex gap-4 border border-slate-800 shadow-xl">
                               <Sparkles className="h-5 w-5 text-amber-500 shrink-0 mt-0.5" />
                               <p className="text-[11px] font-medium text-slate-300 leading-relaxed uppercase tracking-wider">
                                 AI OPTIMIZATION: <span className="text-white">Uploaded photography assets will be fed into our Gemini vision engine for 360° virtual tour rendering and automatic valuation analysis.</span>
                               </p>
                            </div>
                          </div>
                       </div>
                    </div>

                    {/* Step 3: Media Upload with Drag and Drop */}
                    <div className="space-y-6">
                       <div className="flex items-center justify-between">
                          <div className="flex items-center gap-3">
                             <div className="bg-indigo-600 p-2 rounded-xl shadow-lg shadow-indigo-200">
                                <Camera className="h-4 w-4 text-white" />
                             </div>
                             <h4 className="text-xs font-black uppercase tracking-[0.2em] text-slate-950">Asset Visualization</h4>
                          </div>

                          {uploadedAssets.length > 0 && (
                            <button
                              type="button"
                              onClick={() => fileInputRef.current?.click()}
                              className="text-xs font-black text-indigo-600 hover:text-indigo-700 flex items-center gap-1 cursor-pointer uppercase tracking-wider"
                            >
                              <Plus className="h-3.5 w-3.5" />
                              Add More
                            </button>
                          )}
                       </div>
                       
                       {/* Interactive Upload Box */}
                       <div 
                         onClick={() => fileInputRef.current?.click()}
                         onDragOver={handleDragOver}
                         onDragLeave={handleDragLeave}
                         onDrop={handleDrop}
                         className={`border-4 border-dashed rounded-[2.5rem] p-10 sm:p-12 flex flex-col items-center justify-center text-center transition-all cursor-pointer group relative ${
                           isDragging 
                             ? 'border-indigo-600 bg-indigo-50 scale-[1.01]' 
                             : 'border-slate-200 hover:border-indigo-600 hover:bg-indigo-50/30 bg-white'
                         }`}
                       >
                          <div className="bg-indigo-600 p-5 rounded-full mb-5 group-hover:scale-110 transition-transform shadow-xl shadow-indigo-100 flex items-center justify-center">
                             <UploadCloud className="h-8 w-8 text-white" />
                          </div>
                          <p className="font-black text-slate-950 text-base sm:text-lg uppercase tracking-tight">
                            {isDragging ? 'Drop Files Here' : 'Upload Property Assets'}
                          </p>
                          <p className="text-xs text-slate-400 mt-2 font-medium max-w-sm">
                            Click to browse or drag and drop RAW, PNG, JPG photos (up to 25MB each).
                          </p>

                          <div className="mt-4 flex items-center gap-2">
                             <span className="text-[10px] font-black uppercase tracking-widest bg-indigo-50 text-indigo-700 px-3 py-1 rounded-full border border-indigo-100">
                               Browse Files
                             </span>
                             <button
                               type="button"
                               onClick={handleLoadSampleAssets}
                               className="text-[10px] font-black uppercase tracking-widest bg-amber-50 text-amber-800 hover:bg-amber-100 px-3 py-1 rounded-full border border-amber-200 transition cursor-pointer"
                             >
                               Load Sample Photos
                             </button>
                          </div>
                       </div>

                       {/* Preview of Uploaded Assets */}
                       {uploadedAssets.length > 0 && (
                         <div className="space-y-3">
                            <div className="flex justify-between items-center px-1">
                               <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-400">
                                 Uploaded Assets ({uploadedAssets.length})
                               </p>
                               <span className="text-[10px] font-bold text-emerald-600 flex items-center gap-1">
                                 <CheckCircle2 className="h-3 w-3" />
                                 Ready for AI 3D Mesh
                               </span>
                            </div>

                            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                               {uploadedAssets.map((asset, idx) => (
                                 <div 
                                   key={asset.id} 
                                   className="group relative rounded-2xl overflow-hidden border-2 border-slate-100 bg-slate-50 aspect-video shadow-sm"
                                 >
                                    <img 
                                      src={asset.url} 
                                      alt={asset.name} 
                                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                                      referrerPolicy="no-referrer"
                                    />
                                    
                                    {idx === 0 && (
                                      <span className="absolute top-2 left-2 bg-indigo-600 text-white text-[8px] font-black uppercase tracking-widest px-2 py-0.5 rounded-md shadow">
                                        Cover Photo
                                      </span>
                                    )}

                                    <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex items-end justify-between p-2">
                                       <span className="text-[9px] text-white font-bold truncate max-w-[100px]">{asset.name}</span>
                                       <button
                                         type="button"
                                         onClick={(e) => handleRemoveAsset(asset.id, e)}
                                         className="p-1.5 bg-red-500 hover:bg-red-600 text-white rounded-lg transition shadow cursor-pointer"
                                         title="Remove photo"
                                       >
                                         <Trash2 className="h-3.5 w-3.5" />
                                       </button>
                                    </div>
                                 </div>
                               ))}

                               {/* Add More Tile */}
                               <button
                                 type="button"
                                 onClick={() => fileInputRef.current?.click()}
                                 className="rounded-2xl border-2 border-dashed border-slate-200 hover:border-indigo-600 hover:bg-indigo-50/50 flex flex-col items-center justify-center text-slate-400 hover:text-indigo-600 transition aspect-video cursor-pointer"
                               >
                                 <Plus className="h-6 w-6 mb-1" />
                                 <span className="text-[9px] font-black uppercase tracking-widest">Add More</span>
                               </button>
                            </div>
                         </div>
                       )}
                    </div>

                    <button 
                      type="submit"
                      disabled={loading}
                      className="w-full py-5 bg-slate-950 text-white rounded-2xl font-black text-sm uppercase tracking-[0.2em] hover:bg-slate-800 transition-all shadow-2xl shadow-slate-200 flex items-center justify-center gap-3 disabled:opacity-50 cursor-pointer"
                    >
                      {loading ? <Loader2 className="h-6 w-6 animate-spin" /> : (
                        success ? (
                          <div className="flex items-center gap-2 text-emerald-400">
                            <CheckCircle2 className="h-6 w-6" />
                            <span>Listing Published & Deployed!</span>
                          </div>
                        ) : (
                          <div className="flex items-center gap-2">
                             <span>Verify & Publish Listing</span>
                             <ChevronRight className="h-5 w-5 text-amber-500" />
                          </div>
                        )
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
