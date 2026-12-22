import React from 'react';
import { ArrowLeft, Award, BookOpen, GraduationCap, Users } from 'lucide-react';

interface CreditsViewProps {
  onReturnHome: () => void;
}

const GROUP_MEMBERS = [
  { name: 'Solomon Wossen', id: 'UGR/9526/16', index: '01' },
  { name: 'Eyuel Tewodros', id: 'UGR/6971/16', index: '02' },
  { name: 'Fikir Aschalwe', id: 'UGR/1458/16', index: '03' },
  { name: 'Selam Bentayehu', id: 'UGR/1282/16', index: '04' },
];

export const CreditsView: React.FC<CreditsViewProps> = ({ onReturnHome }) => {
  return (
    <div className="max-w-4xl w-full mx-auto py-4 flex flex-col gap-5">
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onReturnHome}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-[#163458]/25 bg-white hover:bg-[#eef5ff] hover:border-[#1d5bbf] text-xs font-semibold text-[#163458] shadow-2xs transition-colors"
        >
          <ArrowLeft className="w-4 h-4 text-[#1d5bbf]" />
          <span>Back to Home</span>
        </button>
      </div>

      <section
        aria-label="Project Contributors and Credits"
        className="bg-white border border-slate-300/90 rounded-2xl overflow-hidden shadow-sm"
      >
        {/* Institutional Banner */}
        <div className="bg-gradient-to-br from-[#0b1f3a] via-[#122e53] to-[#1a4373] text-white px-6 sm:px-8 py-7 border-b border-[#163458]">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <img
                src="/assets/aau-logo.png"
                alt="Addis Ababa University Seal"
                referrerPolicy="no-referrer"
                className="w-14 h-14 rounded-full object-cover border border-white/30 bg-white shrink-0"
              />
              <div>
                <div className="text-xs font-semibold tracking-wider uppercase text-sky-200">
                  Addis Ababa University · Introduction to Communication System
                </div>
                <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-white mt-1">
                  Group 5
                </h1>
              </div>
            </div>

            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg border border-sky-300/40 bg-white/10 text-xs font-semibold text-sky-100">
              <GraduationCap className="w-4 h-4 text-sky-300" />
              <span>Engineering Project Credits</span>
            </div>
          </div>

          <div className="mt-5 pt-5 border-t border-white/15">
            <div className="text-[11px] font-mono uppercase tracking-wider text-sky-200/90">
              Project Title
            </div>
            <h2 className="font-display text-lg sm:text-xl font-bold text-white mt-1">
              Communication Systems Learning and Simulation Platform
            </h2>
          </div>
        </div>

        {/* Contributors & Instructor Content */}
        <div className="p-6 sm:p-8 flex flex-col gap-8">
          {/* Student Development Team */}
          <div className="flex flex-col gap-5">
            <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2 text-sm font-bold text-[#13253b]">
                <Users className="w-4 h-4 text-[#1d5bbf]" />
                <span>Project Contributors</span>
              </div>
              <span className="text-xs font-mono text-slate-500">4 Group Members</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {GROUP_MEMBERS.map((member) => (
                <article
                  key={member.id}
                  className="rounded-xl border border-slate-200 bg-[#fafcfe] p-4 flex items-center justify-between gap-3 hover:border-[#1d5bbf]/50 transition-colors"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-10 h-10 rounded-full bg-[#163458] text-white font-mono text-xs font-bold flex items-center justify-center shrink-0">
                      {member.index}
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-sm font-bold text-[#13253b] truncate">{member.name}</h3>
                      <p className="text-xs font-mono text-[#1d5bbf] font-semibold mt-0.5 tabular-nums">
                        ID: {member.id}
                      </p>
                    </div>
                  </div>
                  <Award className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
                </article>
              ))}
            </div>
          </div>

          {/* Project Supervisor and Course Instructor Acknowledgment */}
          <section
            aria-labelledby="instructor-acknowledgment-heading"
            className="rounded-xl border border-[#163458]/20 bg-gradient-to-b from-[#f5f8fc] to-[#eef3f9] p-6 sm:p-7 flex flex-col gap-5"
          >
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#163458]/15 pb-4">
              <div className="flex items-start gap-3.5">
                <div className="w-11 h-11 rounded-xl bg-[#163458] text-sky-200 flex items-center justify-center shrink-0 shadow-xs">
                  <BookOpen className="w-5 h-5" aria-hidden="true" />
                </div>
                <div>
                  <h2
                    id="instructor-acknowledgment-heading"
                    className="text-xs font-semibold uppercase tracking-wider text-[#1d5bbf]"
                  >
                    Project Supervisor and Course Instructor
                  </h2>
                  <p className="font-display text-xl sm:text-2xl font-bold text-[#13253b] tracking-tight mt-0.5">
                    Dr. Bethelhem Seifu Shawel
                  </p>
                  <p className="text-xs sm:text-sm font-medium text-slate-600 mt-1">
                    Introduction to Communication Systems{' '}
                    <span className="font-mono text-[#163458] font-semibold">(ECEG-3174)</span>
                  </p>
                </div>
              </div>
            </div>

            <div className="border-l-2 border-[#1d5bbf]/40 pl-4 sm:pl-5 flex flex-col gap-3.5 text-sm leading-relaxed text-slate-700">
              <p>
                We would like to express our sincere gratitude to Dr. Bethelhem Seifu Shawel, whose
                guidance, teaching, and dedication made this project possible. Through her
                Introduction to Communication Systems course, she provided us with the fundamental
                knowledge and inspiration to transform theoretical concepts into an interactive
                engineering laboratory.
              </p>
              <p>
                Her contribution extends beyond teaching the subject. She helped create the
                foundation upon which this project was built, encouraging us to explore, experiment,
                and understand communication systems beyond the classroom. This project would not
                have been possible without her instruction, support, and commitment to our
                learning.
              </p>
              <p className="font-semibold text-[#13253b] italic pt-1">
                With sincere appreciation, we dedicate this work to her.
              </p>
            </div>
          </section>

          <div className="pt-2 border-t border-slate-100">
            <p className="text-xs text-slate-600">
              Interactive communication system block-diagram laboratory, modulation &amp; demodulation simulator, and multi-domain signal analyzer.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
};
