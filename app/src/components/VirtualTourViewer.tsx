import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Info,
  Loader2,
  Pause,
  Play,
  Sparkles,
  Volume2,
} from 'lucide-react';
import Panorama360Viewer, { PanoramaScene } from './Panorama360Viewer';
import { TourRoomNode, toPanoramaHotspot } from '../utils/propertyTourBuilder';

interface VirtualTourViewerProps {
  tourNodes: TourRoomNode[];
  initialRoomId?: string;
  onEnhanceWithAI?: () => Promise<void>;
  isEnhancingAI?: boolean;
  aiEnhanceError?: string | null;
  isAIEnhanced?: boolean;
}

export default function VirtualTourViewer({
  tourNodes,
  initialRoomId,
  onEnhanceWithAI,
  isEnhancingAI = false,
  aiEnhanceError = null,
  isAIEnhanced = false,
}: VirtualTourViewerProps) {
  const [currentRoomId, setCurrentRoomId] = useState(
    initialRoomId || tourNodes[0]?.id || 'living'
  );
  const [autoRotate, setAutoRotate] = useState(true);
  const [isPlayingNarration, setIsPlayingNarration] = useState(false);
  const ttsRef = useRef<SpeechSynthesisUtterance | null>(null);

  useEffect(() => {
    if (tourNodes.length === 0) return;
    const exists = tourNodes.some((n) => n.id === currentRoomId);
    if (!exists) {
      setCurrentRoomId(tourNodes[0].id);
    }
  }, [tourNodes, currentRoomId]);

  const activeRoom = useMemo(
    () => tourNodes.find((room) => room.id === currentRoomId) || tourNodes[0],
    [tourNodes, currentRoomId]
  );

  const panoramaScenes: PanoramaScene[] = useMemo(
    () =>
      tourNodes.map((node) => ({
        id: node.id,
        name: node.name,
        subtitle: node.subtitle,
        image: node.image,
        secondaryImage: node.secondaryImage,
        isEquirectangular: node.isEquirectangular,
        hotspots: (node.hotspots || []).map(toPanoramaHotspot),
      })),
    [tourNodes]
  );

  // Speech Synthesis (Guided Room Narration)
  useEffect(() => {
    if (typeof window === 'undefined' || !window.speechSynthesis) return;

    window.speechSynthesis.cancel();
    setIsPlayingNarration(false);

    if (activeRoom?.narration) {
      const utterance = new SpeechSynthesisUtterance(activeRoom.narration);
      utterance.onend = () => setIsPlayingNarration(false);
      utterance.onerror = () => setIsPlayingNarration(false);
      const voices = window.speechSynthesis.getVoices();
      const preferredVoice = voices.find(
        (v) => v.name.includes('Google') || v.name.includes('Natural') || v.lang.startsWith('en-US')
      );
      if (preferredVoice) {
        utterance.voice = preferredVoice;
      }
      ttsRef.current = utterance;
    }

    return () => {
      if (typeof window !== 'undefined' && window.speechSynthesis) {
        window.speechSynthesis.cancel();
      }
    };
  }, [currentRoomId, activeRoom?.narration]);

  const toggleNarration = () => {
    if (typeof window === 'undefined' || !window.speechSynthesis) return;
    if (isPlayingNarration) {
      window.speechSynthesis.cancel();
      setIsPlayingNarration(false);
    } else if (ttsRef.current) {
      window.speechSynthesis.speak(ttsRef.current);
      setIsPlayingNarration(true);
    }
  };

  const handleSelectScene = (sceneId: string) => {
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
    setIsPlayingNarration(false);
    setCurrentRoomId(sceneId);
  };

  if (!activeRoom) return null;

  return (
    <div
      id="virtual-tour-root"
      className="grid grid-cols-1 lg:grid-cols-4 gap-6 bg-slate-950 p-5 sm:p-6 rounded-[2.5rem] text-white border border-slate-800 shadow-2xl"
    >
      {/* Interactive 360 WebGL Panorama Viewport (Left 3 cols) */}
      <div className="lg:col-span-3 flex flex-col gap-4 min-w-0">
        <Panorama360Viewer
          scenes={panoramaScenes}
          activeSceneId={activeRoom.id}
          onSelectScene={handleSelectScene}
          autoRotate={autoRotate}
          onAutoRotateChange={setAutoRotate}
          heightClassName="h-[440px] sm:h-[520px]"
        />

        {/* Guided Audio Narration & Optional AI Enrichment Bar */}
        <div className="bg-slate-900 border border-white/10 rounded-[1.75rem] p-5 flex flex-col md:flex-row items-start md:items-center justify-between gap-5">
          <div className="flex gap-4 items-start md:items-center min-w-0">
            <button
              type="button"
              onClick={toggleNarration}
              aria-label={isPlayingNarration ? 'Pause voice guide' : 'Play voice guide'}
              className={`p-4 rounded-full flex items-center justify-center transition-colors shrink-0 cursor-pointer ${
                isPlayingNarration
                  ? 'bg-indigo-600 text-white'
                  : 'bg-white text-slate-950 hover:bg-slate-100'
              }`}
            >
              {isPlayingNarration ? (
                <Pause className="h-5 w-5" />
              ) : (
                <Play className="h-5 w-5 fill-current" />
              )}
            </button>

            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-2 text-xs text-slate-400">
                <Volume2 className="h-3.5 w-3.5 text-indigo-400 shrink-0" />
                <span className="font-semibold text-indigo-300">
                  {isAIEnhanced ? 'AI Architectural Voice Guide' : 'Guided Spatial Walkthrough'}
                </span>
                <span aria-hidden="true">·</span>
                <span className="truncate">{activeRoom.name}</span>
              </div>
              <p className="text-sm font-medium leading-relaxed text-slate-200">
                {activeRoom.narration}
              </p>
            </div>
          </div>

          {onEnhanceWithAI && (
            <button
              type="button"
              onClick={onEnhanceWithAI}
              disabled={isEnhancingAI}
              className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-slate-950 font-bold text-xs flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isEnhancingAI ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Analyzing...
                </>
              ) : (
                <>
                  <Sparkles className="h-3.5 w-3.5" />
                  {isAIEnhanced ? 'Regenerate AI Guide' : 'Enhance with AI'}
                </>
              )}
            </button>
          )}
        </div>

        {aiEnhanceError && (
          <div className="px-4 py-3 bg-red-500/10 border border-red-500/30 rounded-2xl text-red-200 text-xs font-medium">
            {aiEnhanceError}
          </div>
        )}
      </div>

      {/* Room Spatial Details Panel (Right 1 col) */}
      <div className="bg-slate-900 border border-white/10 rounded-[2rem] p-6 flex flex-col justify-between space-y-6">
        <div className="space-y-6">
          <div>
            <h4 className="text-base font-bold text-white">Spatial Breakdown</h4>
            <p className="text-xs text-slate-400 mt-0.5">
              {activeRoom.name}
              {activeRoom.subtitle ? ` · ${activeRoom.subtitle}` : ''}
            </p>
          </div>

          <div className="space-y-4">
            <div className="pb-4 border-b border-white/10">
              <p className="text-xs font-semibold text-slate-400 mb-1">Ceiling & Clear Height</p>
              <p className="text-sm font-bold text-white">{activeRoom.aiAnalysis.ceilingHeight}</p>
            </div>

            <div className="pb-4 border-b border-white/10">
              <p className="text-xs font-semibold text-slate-400 mb-1">Lighting Profile</p>
              <p className="text-sm font-semibold text-white leading-relaxed">
                {activeRoom.aiAnalysis.lighting}
              </p>
            </div>

            <div className="pb-4 border-b border-white/10">
              <p className="text-xs font-semibold text-slate-400 mb-1.5">Primary Materials</p>
              <p className="text-xs font-medium text-slate-200 leading-relaxed">
                {activeRoom.aiAnalysis.materials.join(' · ')}
              </p>
            </div>

            <div>
              <p className="text-xs font-semibold text-slate-400 mb-2">Key Features</p>
              <ul className="space-y-1.5">
                {activeRoom.aiAnalysis.features.map((feat, i) => (
                  <li key={i} className="text-xs font-medium text-slate-200 flex items-start gap-2">
                    <span className="text-indigo-400 font-bold" aria-hidden="true">-</span>
                    <span>{feat}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>

        <div className="pt-4 border-t border-white/10">
          <div className="flex items-center gap-2 mb-1.5 text-indigo-300">
            <Info className="h-4 w-4 shrink-0" />
            <p className="text-xs font-bold">Tour Controls</p>
          </div>
          <p className="text-xs text-slate-400 leading-relaxed">
            Drag anywhere to look 360° vertically and horizontally, scroll to zoom optically, or click spatial portals to jump between spaces.
          </p>
        </div>
      </div>
    </div>
  );
}
