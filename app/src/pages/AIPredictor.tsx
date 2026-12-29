import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Sparkles,
  TrendingUp,
  MapPin,
  BedDouble,
  Bath,
  ArrowRight,
  Loader2,
  CheckCircle2,
  BarChart3,
  Layers,
  Cpu,
  Calendar,
} from 'lucide-react';
import {
  getSupportedModelOptions,
  predictWithModel,
  type MLPredictionResult,
} from '../services/mlService';
import { motion, AnimatePresence } from 'motion/react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

function formatCompactPKR(value: number): string {
  if (value >= 10000000) return `${(value / 10000000).toFixed(2)} Cr`;
  if (value >= 100000) return `${(value / 100000).toFixed(1)} L`;
  if (value >= 1000) return `${Math.round(value / 1000)}K`;
  return String(Math.round(value));
}

function formatHeadlinePKR(value: number): { main: string; unit: string } {
  if (value >= 10000000) {
    return { main: (value / 10000000).toFixed(2), unit: 'Crore PKR' };
  }
  if (value >= 100000) {
    return { main: (value / 100000).toFixed(2), unit: 'Lakh PKR' };
  }
  return { main: value.toLocaleString(), unit: 'PKR' };
}

export default function AIPredictor() {
  const [searchParams] = useSearchParams();
  const modelOptions = useMemo(() => getSupportedModelOptions(), []);

  const initialForm = useMemo(() => {
    const paramCity = searchParams.get('city');
    const paramType = searchParams.get('type');
    const paramPurpose = searchParams.get('purpose');
    const paramArea = Number(searchParams.get('area'));
    const paramUnit = searchParams.get('unit');
    const paramBeds = Number(searchParams.get('beds'));
    const paramBaths = Number(searchParams.get('baths'));
    const paramLocation = searchParams.get('location');

    return {
      location: paramLocation || '',
      city:
        paramCity && modelOptions.cities.includes(paramCity)
          ? paramCity
          : modelOptions.cities.includes('Islamabad')
          ? 'Islamabad'
          : modelOptions.cities[0] || 'Islamabad',
      area: Number.isFinite(paramArea) && paramArea > 0 ? paramArea : 5,
      areaUnit:
        paramUnit && ['marla', 'kanal', 'sqft'].includes(paramUnit.toLowerCase())
          ? paramUnit.toLowerCase()
          : 'marla',
      bedrooms: Number.isFinite(paramBeds) && paramBeds >= 0 && searchParams.has('beds') ? paramBeds : 3,
      bathrooms: Number.isFinite(paramBaths) && paramBaths >= 0 && searchParams.has('baths') ? paramBaths : 3,
      type:
        paramType && modelOptions.propertyTypes.includes(paramType)
          ? paramType
          : 'House',
      purpose:
        paramPurpose === 'For Rent' || paramPurpose === 'For Sale' || paramPurpose === 'Buy'
          ? paramPurpose
          : 'For Sale',
    };
  }, [searchParams, modelOptions]);

  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<MLPredictionResult | null>(null);
  const [error, setError] = useState('');
  const [chartView, setChartView] = useState<'trend' | 'area' | 'city'>('trend');
  const [formData, setFormData] = useState(initialForm);

  const runPrediction = async (payload: typeof formData) => {
    setLoading(true);
    setError('');
    try {
      const prediction = await predictWithModel({
        city: payload.city,
        propertyType: payload.type,
        purpose: payload.purpose as 'For Sale' | 'Buy' | 'For Rent',
        area: payload.area,
        areaUnit: payload.areaUnit,
        bedrooms: payload.bedrooms,
        bathrooms: payload.bathrooms,
        location: payload.location,
      });
      setResult(prediction);
    } catch (err: unknown) {
      console.error(err);
      setResult(null);
      setError(err instanceof Error ? err.message : 'Prediction failed.');
    } finally {
      setLoading(false);
    }
  };

  // Auto-run when opened via PropertyDetail "Deep Audit" link with query parameters
  useEffect(() => {
    if (searchParams.has('city') || searchParams.has('area')) {
      setFormData(initialForm);
      void runPrediction(initialForm);
    }
  }, [searchParams, initialForm]);

  const handlePredict = async (e: React.FormEvent) => {
    e.preventDefault();
    await runPrediction(formData);
  };

  const headline = result ? formatHeadlinePKR(result.estimatedPrice) : null;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 lg:gap-16 items-start">
        {/* Left Side: Form */}
        <div className="space-y-10">
          <div>
            <div className="inline-flex items-center space-x-2 bg-amber-50 text-amber-700 px-4 py-1.5 rounded-full text-[10px] font-black tracking-[0.2em] uppercase mb-6 shadow-sm">
              <Sparkles className="h-4 w-4" />
              <span>Trained XGBoost Engine ({modelOptions.treeCount} Trees)</span>
            </div>
            <h1 className="text-5xl md:text-6xl font-black text-slate-950 tracking-tight leading-[1.05] mb-5">
              Property Price <br />
              <span className="text-indigo-600">Forecasting.</span>
            </h1>
            <p className="text-slate-500 text-lg leading-relaxed max-w-md font-medium">
              Powered directly by your trained 500-tree XGBoost model on ~139,000 Pakistani property listings—running instantaneously in your browser.
            </p>
          </div>

          <form
            onSubmit={handlePredict}
            className="bg-white p-8 rounded-[2rem] border border-gray-100 shadow-xl shadow-gray-100 space-y-6"
          >
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="col-span-full">
                <label className="block text-sm font-black text-gray-900 mb-2">
                  Sector / Reference Label{' '}
                  <span className="text-xs font-medium text-gray-400">(optional report tag)</span>
                </label>
                <div className="relative">
                  <MapPin className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-gray-400" />
                  <input
                    type="text"
                    placeholder="e.g. F-7, DHA Phase 6, Bahria Town"
                    className="w-full pl-12 pr-4 py-3.5 bg-gray-50 border border-gray-100 rounded-2xl text-sm focus:ring-2 focus:ring-indigo-600 focus:bg-white transition"
                    value={formData.location}
                    onChange={(e) => setFormData({ ...formData, location: e.target.value })}
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-black text-gray-900 mb-2">Property Type</label>
                <select
                  className="w-full px-4 py-3.5 bg-gray-50 border border-gray-100 rounded-2xl text-sm font-semibold focus:ring-2 focus:ring-indigo-600 focus:bg-white"
                  value={formData.type}
                  onChange={(e) => setFormData({ ...formData, type: e.target.value })}
                >
                  {modelOptions.propertyTypes.map((pt) => (
                    <option key={pt} value={pt}>
                      {pt === 'Flat' ? 'Flat / Apartment' : pt}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-black text-gray-900 mb-2">Purpose</label>
                <select
                  className="w-full px-4 py-3.5 bg-gray-50 border border-gray-100 rounded-2xl text-sm font-semibold focus:ring-2 focus:ring-indigo-600 focus:bg-white"
                  value={formData.purpose}
                  onChange={(e) => setFormData({ ...formData, purpose: e.target.value })}
                >
                  <option value="For Sale">For Sale</option>
                  <option value="Buy">Buy</option>
                  <option value="For Rent">For Rent (monthly)</option>
                </select>
              </div>

              <div>
                <label className="block text-sm font-black text-gray-900 mb-2">City</label>
                <select
                  className="w-full px-4 py-3.5 bg-gray-50 border border-gray-100 rounded-2xl text-sm font-semibold focus:ring-2 focus:ring-indigo-600 focus:bg-white"
                  value={formData.city}
                  onChange={(e) => setFormData({ ...formData, city: e.target.value })}
                >
                  {modelOptions.cities.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-black text-gray-900 mb-2">Area Size</label>
                <div className="flex space-x-2">
                  <input
                    type="number"
                    min={0.5}
                    step="any"
                    required
                    className="w-full px-4 py-3.5 bg-gray-50 border border-gray-100 rounded-2xl text-sm font-semibold focus:ring-2 focus:ring-indigo-600 focus:bg-white"
                    value={formData.area}
                    onChange={(e) => setFormData({ ...formData, area: Number(e.target.value) })}
                  />
                  <select
                    className="px-4 py-3.5 bg-gray-100 border border-gray-200 rounded-2xl text-xs font-bold"
                    value={formData.areaUnit}
                    onChange={(e) => setFormData({ ...formData, areaUnit: e.target.value })}
                  >
                    <option value="marla">Marla</option>
                    <option value="kanal">Kanal</option>
                    <option value="sqft">Sqft</option>
                  </select>
                </div>
              </div>

              <div className="col-span-full grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-gray-500 mb-2 uppercase tracking-widest">
                    Bedrooms
                  </label>
                  <div className="flex items-center bg-gray-50 border border-gray-100 rounded-2xl px-3">
                    <BedDouble className="h-4 w-4 text-gray-400 shrink-0" />
                    <input
                      type="number"
                      min={0}
                      max={20}
                      required
                      className="w-full px-3 py-3.5 bg-transparent border-none text-sm font-semibold focus:ring-0"
                      value={formData.bedrooms}
                      onChange={(e) => setFormData({ ...formData, bedrooms: Number(e.target.value) })}
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-500 mb-2 uppercase tracking-widest">
                    Bathrooms
                  </label>
                  <div className="flex items-center bg-gray-50 border border-gray-100 rounded-2xl px-3">
                    <Bath className="h-4 w-4 text-gray-400 shrink-0" />
                    <input
                      type="number"
                      min={0}
                      max={20}
                      required
                      className="w-full px-3 py-3.5 bg-transparent border-none text-sm font-semibold focus:ring-0"
                      value={formData.bathrooms}
                      onChange={(e) => setFormData({ ...formData, bathrooms: Number(e.target.value) })}
                    />
                  </div>
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-5 bg-indigo-600 text-white rounded-[1.5rem] font-black text-lg uppercase tracking-widest hover:bg-indigo-700 transition shadow-2xl shadow-indigo-100 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-4 cursor-pointer"
            >
              {loading ? (
                <>
                  <Loader2 className="h-6 w-6 animate-spin" />
                  Running XGBoost...
                </>
              ) : (
                <>
                  Predict Value
                  <ArrowRight className="h-6 w-6" />
                </>
              )}
            </button>

            {error && (
              <div className="bg-red-50 border border-red-200 text-red-700 text-sm font-semibold rounded-2xl p-4">
                {error}
              </div>
            )}
          </form>
        </div>

        {/* Right Side: Prediction Result */}
        <div className="lg:sticky lg:top-24 h-full">
          <AnimatePresence mode="wait">
            {!result || !headline ? (
              <motion.div
                key="empty"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="bg-gray-50 border-2 border-dashed border-gray-200 rounded-[2.5rem] p-12 flex flex-col items-center justify-center text-center min-h-[600px]"
              >
                <div className="bg-white p-8 rounded-full shadow-lg mb-8 relative">
                  <div className="absolute -top-2 -right-2 bg-indigo-600 p-2 rounded-full ring-4 ring-white">
                    <Cpu className="h-6 w-6 text-white" />
                  </div>
                  <TrendingUp className="h-16 w-16 text-indigo-600" />
                </div>
                <h3 className="text-2xl font-black text-gray-900 mb-4">Ready for Instant Inference</h3>
                <p className="text-gray-500 max-w-sm leading-relaxed font-medium mb-6">
                  Complete the property parameters and click <strong>Predict Value</strong> to evaluate all {modelOptions.treeCount} XGBoost trees and view cross-city benchmarks.
                </p>
                <div className="flex flex-wrap justify-center gap-2 text-xs text-slate-500">
                  <span className="bg-white border border-slate-200 px-3 py-1.5 rounded-xl font-semibold">
                    5 Cities Supported
                  </span>
                  <span className="bg-white border border-slate-200 px-3 py-1.5 rounded-xl font-semibold">
                    7 Property Types
                  </span>
                  <span className="bg-white border border-slate-200 px-3 py-1.5 rounded-xl font-semibold">
                    R² 80% Accuracy
                  </span>
                </div>
              </motion.div>
            ) : (
              <motion.div
                key="result"
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                className="bg-slate-950 rounded-[3rem] border border-white/10 shadow-2xl p-8 md:p-10 space-y-8 text-white"
              >
                {/* Top Badges */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center space-x-2.5 text-emerald-400">
                    <CheckCircle2 className="h-6 w-6 shrink-0" />
                    <span className="text-xs font-black tracking-[0.2em] uppercase">
                      XGBoost Estimate ({result.treeCount} Trees)
                    </span>
                  </div>
                  <div className="bg-amber-500 text-indigo-950 px-3.5 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider">
                    Model R²: {Math.round(result.confidenceScore * 100)}%
                  </div>
                </div>

                {/* Primary Value */}
                <div>
                  <div className="flex flex-wrap items-center gap-2 mb-3">
                    <p className="text-[10px] uppercase tracking-[0.3em] text-slate-400 font-black">
                      Estimated Fair Value
                    </p>
                    {result.locationLabel && (
                      <span className="text-[11px] font-bold text-indigo-300 bg-indigo-500/15 px-2.5 py-0.5 rounded-lg border border-indigo-400/20">
                        {result.locationLabel}, {formData.city}
                      </span>
                    )}
                  </div>

                  <div className="flex items-baseline flex-wrap gap-x-3 gap-y-1">
                    <h2 className="text-5xl md:text-6xl font-black text-white leading-none tabular-nums">
                      {headline.main}
                    </h2>
                    <span className="text-xl md:text-2xl font-black text-amber-500">
                      {headline.unit}
                      {result.purpose === 'For Rent' ? ' / mo' : ''}
                    </span>
                  </div>

                  <p className="text-[11px] font-black uppercase tracking-widest text-indigo-300 mt-2">
                    {result.purpose === 'For Rent'
                      ? 'Estimated Monthly Rent'
                      : result.purpose === 'Buy'
                      ? 'Estimated Purchase Price (Buy)'
                      : 'Estimated Sale Price'}
                  </p>

                  <p className="text-xs font-bold text-slate-400 mt-2 tabular-nums">
                    Exact Estimate: Rs. {result.estimatedPrice.toLocaleString()} · Fair Bracket: Rs.{' '}
                    {result.priceRange.min.toLocaleString()} – Rs. {result.priceRange.max.toLocaleString()}
                  </p>
                </div>

                {/* Key Derived Metrics */}
                <div className="grid grid-cols-3 gap-3">
                  <div className="bg-slate-900/90 border border-white/10 rounded-2xl p-4">
                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">
                      Price / Sq.Ft
                    </p>
                    <p className="text-base font-black text-white tabular-nums">
                      Rs. {result.pricePerSqft.toLocaleString()}
                    </p>
                  </div>
                  <div className="bg-slate-900/90 border border-white/10 rounded-2xl p-4">
                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">
                      Price / Marla
                    </p>
                    <p className="text-base font-black text-white tabular-nums">
                      Rs. {formatCompactPKR(result.pricePerMarla)}
                    </p>
                  </div>
                  <div className="bg-slate-900/90 border border-white/10 rounded-2xl p-4">
                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">
                      2018→2019 Shift
                    </p>
                    <p
                      className={`text-base font-black tabular-nums ${
                        result.yoyDeltaPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {result.yoyDeltaPct >= 0 ? '+' : ''}
                      {result.yoyDeltaPct}%
                    </p>
                  </div>
                </div>

                {/* Live Model Chart Switcher */}
                <div className="bg-slate-900 rounded-3xl p-6 border border-white/5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h4 className="text-sm font-black text-white flex items-center gap-2">
                      {chartView === 'trend' ? (
                        <>
                          <Calendar className="h-4 w-4 text-emerald-400" />
                          Historical Trend &amp; Future Projection
                        </>
                      ) : chartView === 'area' ? (
                        <>
                          <TrendingUp className="h-4 w-4 text-indigo-400" />
                          Model Valuation by Area Size
                        </>
                      ) : (
                        <>
                          <BarChart3 className="h-4 w-4 text-amber-400" />
                          Cross-City Model Benchmark
                        </>
                      )}
                    </h4>
                    <div className="flex bg-slate-950 p-1 rounded-xl border border-white/10">
                      <button
                        type="button"
                        onClick={() => setChartView('trend')}
                        className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                          chartView === 'trend'
                            ? 'bg-indigo-600 text-white'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        Price Trend
                      </button>
                      <button
                        type="button"
                        onClick={() => setChartView('area')}
                        className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                          chartView === 'area'
                            ? 'bg-indigo-600 text-white'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        Area Curve
                      </button>
                      <button
                        type="button"
                        onClick={() => setChartView('city')}
                        className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                          chartView === 'city'
                            ? 'bg-indigo-600 text-white'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        City Compare
                      </button>
                    </div>
                  </div>

                  <div className="h-64 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      {chartView === 'trend' ? (
                        <ComposedChart
                          data={result.priceTrend}
                          margin={{ top: 14, right: 12, left: 0, bottom: 0 }}
                        >
                          <defs>
                            <linearGradient id="colorHistPrice" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="5%" stopColor="#818cf8" stopOpacity={0.45} />
                              <stop offset="95%" stopColor="#818cf8" stopOpacity={0.02} />
                            </linearGradient>
                          </defs>
                          <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                          <XAxis
                            dataKey="period"
                            stroke="#94a3b8"
                            tick={{ fill: '#94a3b8', fontSize: 11 }}
                            axisLine={false}
                            tickLine={false}
                          />
                          <YAxis
                            stroke="#94a3b8"
                            tick={{ fill: '#94a3b8', fontSize: 11 }}
                            tickFormatter={(v) => formatCompactPKR(Number(v))}
                            axisLine={false}
                            tickLine={false}
                            width={54}
                          />
                          <Tooltip
                            contentStyle={{
                              backgroundColor: '#0f172a',
                              borderColor: 'rgba(255,255,255,0.15)',
                              borderRadius: '14px',
                              fontSize: '12px',
                              color: '#fff',
                            }}
                            formatter={(val: unknown, name: unknown) => {
                              if (val == null) return ['—', String(name)];
                              const labelMap: Record<string, string> = {
                                historicalPrice: 'Historical (Model)',
                                projectedPrice: 'Projected Future Value',
                                cityAveragePrice: '5-City Model Avg',
                              };
                              return [
                                `Rs. ${Number(val).toLocaleString()}`,
                                labelMap[String(name)] || String(name),
                              ];
                            }}
                            labelFormatter={(label, payload) => {
                              const pt = payload?.[0]?.payload as
                                | { phase?: string; projectedBand?: [number, number] | null }
                                | undefined;
                              if (pt?.phase === 'projected' && pt.projectedBand) {
                                return `${label} · Range: ${formatCompactPKR(
                                  pt.projectedBand[0]
                                )} – ${formatCompactPKR(pt.projectedBand[1])}`;
                              }
                              return String(label);
                            }}
                          />
                          <Legend
                            wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }}
                            formatter={(val) => {
                              if (val === 'historicalPrice') return 'Historical (2018–2019 Model)';
                              if (val === 'projectedPrice') return 'Projected Value';
                              if (val === 'cityAveragePrice') return '5-City Benchmark';
                              return val;
                            }}
                          />
                          <ReferenceLine
                            x="Current"
                            stroke="#10b981"
                            strokeDasharray="4 4"
                            label={{
                              value: 'Baseline',
                              position: 'top',
                              fill: '#34d399',
                              fontSize: 10,
                            }}
                          />
                          <Area
                            type="monotone"
                            dataKey="historicalPrice"
                            stroke="#818cf8"
                            strokeWidth={3}
                            fillOpacity={1}
                            fill="url(#colorHistPrice)"
                            connectNulls={false}
                            dot={{ r: 3.5, fill: '#818cf8', strokeWidth: 0 }}
                            activeDot={{ r: 6, fill: '#818cf8' }}
                          />
                          <Line
                            type="monotone"
                            dataKey="projectedPrice"
                            stroke="#f59e0b"
                            strokeWidth={3}
                            strokeDasharray="6 4"
                            connectNulls={false}
                            dot={{ r: 4, fill: '#f59e0b', strokeWidth: 0 }}
                            activeDot={{ r: 6, fill: '#f59e0b' }}
                          />
                          <Line
                            type="monotone"
                            dataKey="cityAveragePrice"
                            stroke="#38bdf8"
                            strokeWidth={2}
                            strokeDasharray="2 3"
                            dot={false}
                          />
                        </ComposedChart>
                      ) : chartView === 'area' ? (
                        <AreaChart
                          data={result.areaCurve}
                          margin={{ top: 10, right: 12, left: 0, bottom: 0 }}
                        >
                          <defs>
                            <linearGradient id="colorModelPrice" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="5%" stopColor="#818cf8" stopOpacity={0.45} />
                              <stop offset="95%" stopColor="#818cf8" stopOpacity={0.02} />
                            </linearGradient>
                          </defs>
                          <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                          <XAxis
                            dataKey="label"
                            stroke="#94a3b8"
                            tick={{ fill: '#94a3b8', fontSize: 11 }}
                            axisLine={false}
                            tickLine={false}
                          />
                          <YAxis
                            stroke="#94a3b8"
                            tick={{ fill: '#94a3b8', fontSize: 11 }}
                            tickFormatter={(v) => formatCompactPKR(Number(v))}
                            axisLine={false}
                            tickLine={false}
                            width={54}
                          />
                          <Tooltip
                            contentStyle={{
                              backgroundColor: '#0f172a',
                              borderColor: 'rgba(255,255,255,0.15)',
                              borderRadius: '14px',
                              fontSize: '12px',
                              color: '#fff',
                            }}
                            formatter={(val: unknown) => [
                              `Rs. ${Number(val).toLocaleString()}`,
                              'XGBoost Estimate',
                            ]}
                            labelFormatter={(label, payload) => {
                              const pt = payload?.[0]?.payload as { areaDisplay?: string; sqft?: number } | undefined;
                              return pt ? `${pt.areaDisplay} (${pt.sqft?.toLocaleString()} sqft)` : String(label);
                            }}
                          />
                          <Area
                            type="monotone"
                            dataKey="price"
                            stroke="#818cf8"
                            strokeWidth={3}
                            fillOpacity={1}
                            fill="url(#colorModelPrice)"
                            dot={{ r: 4, fill: '#f59e0b', strokeWidth: 0 }}
                            activeDot={{ r: 6, fill: '#f59e0b' }}
                          />
                        </AreaChart>
                      ) : (
                        <BarChart
                          data={result.cityComparisons}
                          margin={{ top: 10, right: 12, left: 0, bottom: 0 }}
                        >
                          <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" vertical={false} />
                          <XAxis
                            dataKey="city"
                            stroke="#94a3b8"
                            tick={{ fill: '#94a3b8', fontSize: 11 }}
                            axisLine={false}
                            tickLine={false}
                          />
                          <YAxis
                            stroke="#94a3b8"
                            tick={{ fill: '#94a3b8', fontSize: 11 }}
                            tickFormatter={(v) => formatCompactPKR(Number(v))}
                            axisLine={false}
                            tickLine={false}
                            width={54}
                          />
                          <Tooltip
                            contentStyle={{
                              backgroundColor: '#0f172a',
                              borderColor: 'rgba(255,255,255,0.15)',
                              borderRadius: '14px',
                              fontSize: '12px',
                              color: '#fff',
                            }}
                            formatter={(val: unknown) => [
                              `Rs. ${Number(val).toLocaleString()}`,
                              'Same Specs in City',
                            ]}
                          />
                          <Bar dataKey="price" radius={[10, 10, 0, 0]}>
                            {result.cityComparisons.map((entry) => (
                              <Cell
                                key={entry.city}
                                fill={entry.isSelected ? '#f59e0b' : '#6366f1'}
                              />
                            ))}
                          </Bar>
                        </BarChart>
                      )}
                    </ResponsiveContainer>
                  </div>

                  {chartView === 'trend' && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2 border-t border-white/5">
                      <div className="bg-slate-950/70 rounded-xl px-3 py-2.5 border border-white/5">
                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                          2018 Model
                        </p>
                        <p className="text-sm font-black text-indigo-300 tabular-nums mt-0.5">
                          Rs. {formatCompactPKR(result.model2018Price)}
                        </p>
                      </div>
                      <div className="bg-slate-950/70 rounded-xl px-3 py-2.5 border border-white/5">
                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                          Annual Rate
                        </p>
                        <p className="text-sm font-black text-emerald-400 tabular-nums mt-0.5">
                          {result.projectedAnnualRatePct >= 0 ? '+' : ''}
                          {result.projectedAnnualRatePct}% / yr
                        </p>
                      </div>
                      <div className="bg-slate-950/70 rounded-xl px-3 py-2.5 border border-white/5">
                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                          +3 Yr Forecast
                        </p>
                        <p className="text-sm font-black text-amber-400 tabular-nums mt-0.5">
                          Rs. {formatCompactPKR(result.projectedThreeYearPrice)}
                        </p>
                      </div>
                      <div className="bg-slate-950/70 rounded-xl px-3 py-2.5 border border-white/5">
                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                          +5 Yr Forecast
                        </p>
                        <p className="text-sm font-black text-amber-300 tabular-nums mt-0.5">
                          Rs. {formatCompactPKR(result.projectedFiveYearPrice)}
                        </p>
                      </div>
                    </div>
                  )}
                </div>

                {/* Feature Importance Breakdown from model.txt */}
                <div className="bg-white/5 p-5 rounded-2xl border border-white/10 space-y-3">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-black text-amber-400 uppercase tracking-widest flex items-center gap-2">
                      <Layers className="h-4 w-4" />
                      Model Feature Split Share
                    </p>
                    <span className="text-[11px] text-slate-400 font-semibold">
                      {result.areaSqft.toLocaleString()} sqft ({result.areaMarla} Marla)
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {result.featureImportance.slice(0, 4).map((fw) => (
                      <div key={fw.feature} className="bg-slate-900/80 rounded-xl p-2.5 border border-white/5">
                        <div className="flex items-center justify-between text-[11px] mb-1">
                          <span className="font-semibold text-slate-300 truncate">{fw.label}</span>
                          <span className="font-bold text-indigo-300 tabular-nums">{fw.sharePct}%</span>
                        </div>
                        <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-indigo-500 rounded-full"
                            style={{ width: `${Math.min(100, fw.sharePct * 2.5)}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                  <p className="text-slate-400 text-xs leading-relaxed">
                    Computed from your trained 500-tree XGBoost model (~139,000 Pakistani listings, test R² 0.80, latest training year 2019). The fair bracket reflects an approximate ±20% band.
                  </p>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}
