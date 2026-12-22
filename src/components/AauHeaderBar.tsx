import React, { useState } from 'react';
import { ArrowRight, Menu, X } from 'lucide-react';
import type { NavTab } from '../views/HomeView';

interface AauHeaderBarProps {
  activeTab: NavTab;
  operatingMode: 'interactive' | 'study';
  onNavigate: (tab: NavTab) => void;
  onSetMode: (mode: 'interactive' | 'study') => void;
}

const MODULE_SUBTITLES: Record<NavTab, string> = {
  home: 'Communication System Architecture Overview',
  'system-layout': 'System Architecture & Signal-Flow Analyzer | Interactive Module',
  input: 'Message Input, Multitone, Video & Signal Generator | Interactive Module',
  transmitter: 'Transmitter Module Analyzer | Interactive Module',
  modulation: 'Modulator Architecture & Domain Analysis | Interactive Module',
  channel: 'Channel Module & Transmission Analysis | Interactive Module',
  receiver: 'Receiver Module Analyzer | Interactive Module',
  demodulation: 'Demodulator Architecture & Costas Loop Analyzer | Interactive Module',
  study: 'Conceptual Learning Notes & Theory | Study Mode',
  lab: 'Interactive Simulink-Style Signal Flow Laboratory',
  credits: 'Group 5 Project Contributors & Platform Credits',
};

const NAV_TABS: Array<{ id: NavTab; label: string }> = [
  { id: 'home', label: 'Home' },
  { id: 'lab', label: 'Signal Flow Lab' },
  { id: 'system-layout', label: 'System Layout' },
  { id: 'input', label: 'Input' },
  { id: 'transmitter', label: 'Transmitter' },
  { id: 'modulation', label: 'Modulator' },
  { id: 'channel', label: 'Channel' },
  { id: 'receiver', label: 'Receiver' },
  { id: 'demodulation', label: 'Demodulator' },
  { id: 'study', label: 'Learning Notes' },
];

export const AauHeaderBar: React.FC<AauHeaderBarProps> = ({
  activeTab,
  operatingMode,
  onNavigate,
  onSetMode,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <header className="sticky top-0 z-30 bg-white border-b border-slate-300/90 shadow-[0_1px_3px_rgba(15,35,66,0.06)]">
      {/* Main University & Module Header Bar */}
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-2.5 flex items-center justify-between gap-4">
        {/* Left: AAU Emblem + University Identity */}
        <div className="flex items-center gap-3 min-w-0 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="flex items-center gap-2.5 text-left group shrink-0"
            aria-label="Go to Home"
          >
            <img
              src="/assets/aau-logo.png"
              alt="Addis Ababa University Seal"
              referrerPolicy="no-referrer"
              className="w-11 h-11 rounded-full object-cover shrink-0 border border-slate-200 bg-white"
            />
            <div className="leading-tight">
              <div className="text-[15px] font-bold text-[#163458] tracking-tight whitespace-nowrap">
                Addis Ababa University
              </div>
              <div className="text-[13px] font-semibold text-[#163458] whitespace-nowrap">
                አዲስ አበባ ዩኒቨርሲቲ
              </div>
              <div className="hidden sm:block text-[7.5px] font-semibold tracking-[0.04em] text-[#355070] uppercase whitespace-nowrap mt-0.5">
                SEEK WISDOM, ELEVATE YOUR INTELLECT AND SERVE HUMANITY!
              </div>
            </div>
          </button>

          {/* Vertical Divider */}
          <div className="hidden md:block h-9 w-px bg-slate-200 mx-2 shrink-0" aria-hidden="true" />

          {/* Course & Active Module Title */}
          <div className="hidden md:flex flex-col min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-display text-[15px] lg:text-[17px] font-bold text-[#13294b] tracking-tight uppercase whitespace-nowrap">
                INTRODUCTION TO COMMUNICATION SYSTEM
              </span>
              <button
                type="button"
                onClick={() => onNavigate('credits')}
                aria-label="View Group 5 Credits"
                className={`inline-flex items-center px-2.5 py-0.5 rounded-full border text-[10px] font-bold tracking-wide whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  activeTab === 'credits'
                    ? 'border-[#1d5bbf] bg-[#163458] text-white'
                    : 'border-slate-300 bg-slate-50 text-[#163458] hover:border-[#1d5bbf] hover:bg-[#eef5ff]'
                }`}
              >
                GROUP 5
              </button>
            </div>
            <span className="text-xs text-slate-500 truncate mt-0.5">
              {MODULE_SUBTITLES[activeTab]}
            </span>
          </div>
        </div>

        {/* Right: Segmented Mode Switch + Mobile Toggle */}
        <div className="flex items-center gap-2.5 shrink-0">
          <div
            className="hidden sm:inline-flex items-center rounded-full border border-slate-300 bg-white p-0.5 shadow-2xs"
            role="group"
            aria-label="Operating Mode Switch"
          >
            <button
              type="button"
              onClick={() => {
                onSetMode('interactive');
                if (activeTab === 'study' || activeTab === 'credits') {
                  onNavigate('input');
                }
              }}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                operatingMode === 'interactive'
                  ? 'bg-[#163458] text-white'
                  : 'text-slate-700 hover:text-[#163458]'
              }`}
            >
              Interactive Mode
            </button>
            <button
              type="button"
              onClick={() => {
                onSetMode('study');
                onNavigate('study');
              }}
              className={`inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                operatingMode === 'study'
                  ? 'bg-[#1d5bbf] text-white'
                  : 'text-slate-700 hover:text-[#163458]'
              }`}
            >
              <span>Study Mode</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label="Toggle module navigation"
            aria-expanded={mobileMenuOpen}
            className="lg:hidden p-2 rounded-lg border border-slate-300 text-[#163458] hover:bg-slate-50"
          >
            {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Persistent Single-Row Module Navigation Bar */}
      <nav
        aria-label="Primary Navigation"
        className="hidden lg:block bg-[#f7f9fc] border-t border-slate-200"
      >
        <div className="max-w-[1440px] mx-auto px-6 flex items-center gap-1 overflow-x-auto">
          {NAV_TABS.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`px-3.5 py-2 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'border-[#1d5bbf] text-[#163458] bg-white'
                    : 'border-transparent text-slate-600 hover:text-[#163458] hover:bg-white/60'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <nav
          aria-label="Mobile Navigation"
          className="lg:hidden border-t border-slate-200 bg-white px-4 py-3 grid grid-cols-2 sm:grid-cols-5 gap-2"
        >
          {NAV_TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onNavigate(item.id);
                setMobileMenuOpen(false);
              }}
              className={`px-3 py-2 rounded-lg text-left text-xs font-semibold ${
                activeTab === item.id
                  ? 'bg-[#163458] text-white'
                  : 'bg-slate-50 text-slate-700 hover:bg-slate-100'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>
      )}
    </header>
  );
};
