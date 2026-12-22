import React from 'react';
import {
  Activity,
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  Hand,
  Mic,
  MonitorSpeaker,
  Radio,
  Router,
  Waves,
} from 'lucide-react';
import type { SimulationParams, SimulationResult, SystemBlockId } from '../dsp/types';

export type NavTab =
  | 'home'
  | 'system-layout'
  | 'input'
  | 'transmitter'
  | 'modulation'
  | 'channel'
  | 'receiver'
  | 'demodulation'
  | 'study'
  | 'lab'
  | 'credits';

interface HomeViewProps {
  sim: SimulationResult;
  params: SimulationParams;
  onNavigate: (tab: NavTab) => void;
  onSelectBlockAndOpen: (blockId: SystemBlockId, tab: NavTab) => void;
}

export const HomeView: React.FC<HomeViewProps> = ({
  onNavigate,
  onSelectBlockAndOpen,
}) => {
  const blocks: Array<{
    id: SystemBlockId;
    title: string;
    tab: NavTab;
    actionLabel: string;
    isPrimaryExplore?: boolean;
    icon: React.FC<{ className?: string }>;
    ringColor: string;
  }> = [
    {
      id: 'input-transducer',
      title: 'INPUT TRANSDUCER',
      tab: 'input',
      actionLabel: 'Click to Explore',
      isPrimaryExplore: true,
      icon: Mic,
      ringColor: 'bg-[#e6f0ff] text-[#1d5bbf]',
    },
    {
      id: 'transmitter',
      title: 'TRANSMITTER',
      tab: 'transmitter',
      actionLabel: 'View Details',
      icon: Radio,
      ringColor: 'bg-[#e8f4fc] text-[#0284c7]',
    },
    {
      id: 'channel',
      title: 'CHANNEL',
      tab: 'channel',
      actionLabel: 'View Details',
      icon: Waves,
      ringColor: 'bg-[#ebf3ff] text-[#1d4ed8]',
    },
    {
      id: 'receiver',
      title: 'RECEIVER',
      tab: 'receiver',
      actionLabel: 'View Details',
      icon: Router,
      ringColor: 'bg-[#e8f4fc] text-[#163458]',
    },
    {
      id: 'destination',
      title: 'DESTINATION',
      tab: 'system-layout',
      actionLabel: 'View Details',
      icon: MonitorSpeaker,
      ringColor: 'bg-[#e6f7f5] text-[#0f766e]',
    },
  ];

  return (
    <div className="flex flex-col gap-5">
      {/* Page 1 Top: AAU + CTBE Hero Banner & Basic Communication System Block Diagram */}
      <section
        aria-label="Introduction to Communication System Hero Diagram"
        className="relative rounded-xl overflow-hidden shadow-md border border-[#163458] bg-gradient-to-br from-[#0b1f3a] via-[#122e53] to-[#1a4373] text-white"
      >
        {/* Left CTBE Gate Photo with Curved Arc Blend */}
        <div
          className="hidden lg:block absolute inset-y-0 left-0 w-[33%] overflow-hidden pointer-events-none select-none"
          aria-hidden="true"
        >
          <img
            src="/assets/ctbe-gate.png"
            alt=""
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover object-[left_12%] opacity-95"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#0b1f3a]/30 via-transparent to-[#0e2747]/70" />
          <svg
            viewBox="0 0 140 500"
            preserveAspectRatio="none"
            className="absolute inset-y-0 right-0 h-full w-24"
          >
            <path
              d="M 110 0 Q 25 250 110 500 L 140 500 L 140 0 Z"
              fill="#112b4d"
            />
            <path
              d="M 98 0 Q 12 250 98 500"
              fill="none"
              stroke="#ffffff"
              strokeWidth="5"
            />
            <path
              d="M 112 0 Q 26 250 112 500"
              fill="none"
              stroke="#38bdf8"
              strokeWidth="2.5"
              opacity="0.7"
            />
          </svg>
        </div>

        {/* Right Subtle PCB / Circuit Trace Vector Graphic */}
        <svg
          viewBox="0 0 360 280"
          aria-hidden="true"
          className="hidden md:block absolute top-0 right-0 w-72 h-64 opacity-25 pointer-events-none"
        >
          <g stroke="#7dd3fc" strokeWidth="1.4" fill="none">
            <rect x="200" y="24" width="44" height="44" rx="4" />
            <rect x="268" y="64" width="52" height="52" rx="4" />
            <path d="M 120 38 H 200 M 244 46 H 340 M 222 68 V 110 H 268 M 294 20 V 64" />
            <path d="M 150 92 H 268 M 294 116 V 190 H 340 M 240 140 H 310" />
            <circle cx="120" cy="38" r="3" fill="#7dd3fc" />
            <circle cx="150" cy="92" r="3" fill="#7dd3fc" />
            <circle cx="240" cy="140" r="3" fill="#7dd3fc" />
          </g>
        </svg>

        {/* Hero Top Bar: AAU Seal + Amharic + Lions Gate Silhouette */}
        <div className="relative z-10 px-5 sm:px-7 pt-4 pb-3 flex flex-wrap items-center justify-between gap-4 border-b border-white/10 bg-[#0b1d36]/75 backdrop-blur-xs">
          <div className="flex items-center gap-3">
            <img
              src="/assets/aau-logo.png"
              alt="Addis Ababa University Emblem"
              referrerPolicy="no-referrer"
              className="w-11 h-11 rounded-full object-cover border border-white/25 bg-white shrink-0"
            />
            <div className="leading-tight">
              <div className="text-sm sm:text-base font-bold text-white tracking-tight">
                Addis Ababa University
              </div>
              <div className="text-xs sm:text-sm font-semibold text-sky-100">
                አዲስ አበባ ዩኒቨርሲቲ
              </div>
              <div className="text-[7.5px] tracking-[0.05em] text-sky-200/85 uppercase mt-0.5">
                SEEK WISDOM, ELEVATE YOUR INTELLECT AND SERVE HUMANITY!
              </div>
            </div>
            <img
              src="/assets/aau-silhouette.png"
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              className="hidden sm:block h-12 w-auto object-contain opacity-90 ml-2 mix-blend-screen brightness-110"
            />
          </div>
        </div>

        {/* Hero Main Content & Interactive 5+1 Block Cards */}
        <div className="relative z-10 lg:pl-[29%] pr-5 pl-5 sm:pr-8 py-8 sm:py-10 flex flex-col items-center">
          <div className="text-center max-w-2xl">
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight uppercase leading-tight text-white">
              INTRODUCTION TO COMMUNICATION SYSTEM
            </h1>
            <div className="mt-3 flex justify-center">
              <button
                type="button"
                onClick={() => onNavigate('credits')}
                aria-label="Open Group 5 Credits"
                className="inline-flex items-center gap-1.5 px-5 py-1.5 rounded-full border border-sky-300/70 bg-[#0d2444]/90 hover:bg-[#1d5bbf] hover:border-white text-xs font-bold tracking-wider text-white shadow-sm transition-colors cursor-pointer"
              >
                <span>GROUP 5</span>
                <ArrowUpRight className="w-3.5 h-3.5 text-sky-300" />
              </button>
            </div>
            <p className="text-xs sm:text-sm text-sky-100/90 mt-2.5">
              A Basic Communication System Block Diagram | Interactive Module
            </p>
          </div>

          {/* Row 1: 5 Connected White Rounded Cards */}
          <div className="w-full max-w-[920px] mt-7 grid grid-cols-2 sm:grid-cols-5 gap-3 sm:gap-2 items-stretch">
            {blocks.map((blk, idx) => {
              const Icon = blk.icon;
              return (
                <div key={blk.id} className="relative flex items-stretch">
                  <button
                    type="button"
                    onClick={() => onSelectBlockAndOpen(blk.id, blk.tab)}
                    className="w-full bg-white hover:bg-[#f8fbff] text-[#13253b] rounded-xl px-2.5 py-3.5 shadow-md border border-white/90 hover:border-sky-300 flex flex-col items-center justify-between gap-2.5 transition-all cursor-pointer"
                  >
                    <div
                      className={`w-10 h-10 rounded-full flex items-center justify-center ${blk.ringColor}`}
                    >
                      <Icon className="w-5 h-5" />
                    </div>
                    <div className="text-[11px] font-extrabold tracking-tight text-center leading-tight text-[#13253b]">
                      {blk.title}
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-semibold border whitespace-nowrap ${
                        blk.isPrimaryExplore
                          ? 'bg-[#e8f1ff] border-[#bfd6ff] text-[#163458]'
                          : 'bg-slate-50 border-slate-200 text-slate-700'
                      }`}
                    >
                      {blk.isPrimaryExplore && <Hand className="w-3 h-3 text-[#1d5bbf]" />}
                      <span>{blk.actionLabel}</span>
                      {!blk.isPrimaryExplore && <ArrowUpRight className="w-3 h-3 text-[#1d5bbf]" />}
                    </span>
                  </button>

                  {idx < blocks.length - 1 && (
                    <div
                      aria-hidden="true"
                      className="hidden sm:flex items-center justify-center -mr-2.5 ml-0.5 z-10 text-sky-300 shrink-0"
                    >
                      <ArrowRight className="w-4 h-4 stroke-[2.5]" />
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Row 2: Noise Card centered directly beneath CHANNEL */}
          <div className="w-full max-w-[920px] mt-3 grid grid-cols-1 sm:grid-cols-5 gap-2">
            <div className="hidden sm:block" />
            <div className="hidden sm:block" />
            <div className="flex flex-col items-center">
              <ArrowUp className="w-5 h-5 text-rose-400 stroke-[2.5] mb-1" aria-hidden="true" />
              <button
                type="button"
                onClick={() => onSelectBlockAndOpen('noise-generator', 'channel')}
                className="w-full max-w-[168px] sm:max-w-none bg-white hover:bg-rose-50/90 text-[#13253b] rounded-xl px-3 py-3 shadow-md border border-white hover:border-rose-300 flex flex-col items-center gap-1.5 transition-all cursor-pointer"
              >
                <div className="w-8 h-8 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center">
                  <Activity className="w-4 h-4" />
                </div>
                <span className="text-[11px] font-extrabold tracking-tight text-[#13253b]">
                  NOISE
                </span>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-rose-50 border border-rose-200 text-[10px] font-semibold text-rose-700">
                  Explore
                </span>
              </button>
            </div>
            <div className="hidden sm:block" />
            <div className="hidden sm:block" />
          </div>
        </div>
      </section>
    </div>
  );
};
