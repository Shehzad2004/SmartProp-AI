import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, Sparkles, BedDouble, Bath, Square, MapPin, ChevronLeft, ArrowRight } from 'lucide-react';
import { Property } from '../types';
import { cn } from '../lib/utils';

interface PropertyComparisonProps {
  properties: Property[];
  onClose: () => void;
  onRemove: (id: string) => void;
}

export default function PropertyComparison({ properties, onClose, onRemove }: PropertyComparisonProps) {
  if (properties.length === 0) return null;

  const features = [
    { label: 'Price', key: 'price', format: (v: number) => `Rs. ${v.toLocaleString()}` },
    { label: 'AI Valuation', key: 'aiEstimatedPrice', format: (v?: number) => v ? `Rs. ${v.toLocaleString()}` : 'N/A' },
    { label: 'Location', key: 'location' },
    { label: 'City', key: 'city' },
    { label: 'Area', key: 'area', format: (v: number, p: Property) => `${v} ${p.areaUnit}` },
    { label: 'Bedrooms', key: 'bedrooms' },
    { label: 'Bathrooms', key: 'bathrooms' },
  ];

  return (
    <motion.div 
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[100] bg-white flex flex-col"
    >
      <div className="bg-slate-950 text-white p-6 flex items-center justify-between border-b border-white/10">
        <div className="flex items-center gap-4">
          <button 
            onClick={onClose}
            className="p-2 hover:bg-white/10 rounded-full transition-colors"
          >
            <ChevronLeft className="h-6 w-6" />
          </button>
          <div>
            <h2 className="text-xl font-black uppercase tracking-widest">Asset Matcher</h2>
            <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest leading-none mt-1">
              Comparing {properties.length} Properties
            </p>
          </div>
        </div>
        <button 
          onClick={onClose}
          className="px-6 py-2.5 bg-indigo-600 text-white text-xs font-black uppercase tracking-widest rounded-xl hover:bg-indigo-700 transition shadow-lg shadow-indigo-500/20"
        >
          Close
        </button>
      </div>

      <div className="flex-grow overflow-x-auto">
        <div className="min-w-max p-8 h-full">
          <div className="grid grid-flow-col auto-cols-[350px] gap-8 h-full">
            {/* Feature Names Column */}
            <div className="space-y-4 pt-[350px]">
              {features.map((feature) => (
                <div key={feature.label} className="h-16 flex items-center px-6 bg-slate-50 rounded-2xl border border-slate-100">
                  <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">{feature.label}</span>
                </div>
              ))}
            </div>

            {/* Property Columns */}
            {properties.map((p) => (
              <div key={p.id} className="space-y-8 flex flex-col group">
                {/* Visual Header */}
                <div className="relative aspect-video rounded-[2.5rem] overflow-hidden shadow-2xl shadow-indigo-100/50">
                  <img 
                    src={p.images[0]} 
                    alt={p.title} 
                    className="w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-transparent to-transparent opacity-60"></div>
                  <button 
                    onClick={() => onRemove(p.id)}
                    className="absolute top-4 right-4 p-2 bg-white/20 backdrop-blur-md hover:bg-red-500 hover:text-white text-white rounded-full transition"
                  >
                    <X className="h-4 w-4" />
                  </button>
                  <div className="absolute bottom-6 left-6 right-6">
                    <h3 className="text-white font-black text-lg line-clamp-2 leading-tight uppercase tracking-tight">{p.title}</h3>
                  </div>
                </div>

                {/* Feature Comparison */}
                <div className="space-y-4">
                  {features.map((feature) => {
                    const value = (p as any)[feature.key];
                    const formatted = feature.format ? feature.format(value, p) : value;
                    const isPrice = feature.key === 'price';
                    const isAI = feature.key === 'aiEstimatedPrice';

                    return (
                      <div 
                        key={`${p.id}-${feature.key}`} 
                        className={cn(
                          "h-16 flex items-center px-8 rounded-2xl transition border",
                          isAI && "bg-amber-50 border-amber-100",
                          isPrice && "bg-indigo-50 border-indigo-100",
                          !isAI && !isPrice && "bg-white border-slate-100"
                        )}
                      >
                        {isAI && <Sparkles className="h-4 w-4 text-amber-600 mr-3 shrink-0" />}
                        <span className={cn(
                          "text-sm font-bold",
                          isAI ? "text-amber-800" : "text-slate-950",
                          isPrice && "text-indigo-700 text-lg font-black"
                        )}>
                          {formatted}
                        </span>
                      </div>
                    );
                  })}
                </div>

                <div className="mt-4 pt-8 border-t border-slate-50">
                  <button className="w-full py-5 bg-slate-950 text-white rounded-3xl font-black uppercase tracking-widest text-xs flex items-center justify-center gap-3 hover:bg-slate-800 transition shadow-xl shadow-slate-200">
                    Deep Inquiry
                    <ArrowRight className="h-4 w-4 text-indigo-400" />
                  </button>
                </div>
              </div>
            ))}

            {/* Add More Slot */}
            {properties.length < 4 && (
              <div 
                onClick={onClose}
                className="h-[350px] border-4 border-dashed border-slate-100 rounded-[2.5rem] flex flex-col items-center justify-center text-center p-8 hover:border-indigo-200 hover:bg-slate-50 transition cursor-pointer group"
              >
                <div className="w-16 h-16 bg-slate-100 rounded-full flex items-center justify-center mb-4 group-hover:scale-110 transition">
                  <ArrowRight className="h-8 w-8 text-slate-300" />
                </div>
                <p className="text-sm font-black text-slate-400 uppercase tracking-widest">Add Listing to Match</p>
                <p className="text-xs text-slate-300 mt-2">Select up to 4 assets to compare side-by-side.</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </motion.div>
  );
}
