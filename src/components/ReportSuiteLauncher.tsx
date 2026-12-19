import React, { useEffect, useState } from 'react';
import { ArrowRight, Clock, FileCheck2, FileSearch, Layers, Sparkles, X } from 'lucide-react';

export type ReportSuiteOptionId =
  | 'drillbit-plagiarism'
  | 'drillbit-ai'
  | 'drillbit-plagiarism-ai'
  | 'turnitin-plagiarism'
  | 'turnitin-ai'
  | 'turnitin-plagiarism-ai';

interface SuiteOptionConfig {
  id: ReportSuiteOptionId;
  number: string;
  title: string;
  provider: 'DrillBit' | 'Turnitin';
  category: 'Plagiarism Report' | 'AI Detection Report' | 'Combined Plagiarism & AI Report';
  available: boolean;
  summary: string;
  highlights: string;
  ctaLabel: string;
}

export const REPORT_SUITE_OPTIONS: SuiteOptionConfig[] = [
  {
    id: 'drillbit-plagiarism',
    number: '01',
    title: 'DrillBit Plagiarism',
    provider: 'DrillBit',
    category: 'Plagiarism Report',
    available: true,
    summary:
      'Multi-page DrillBit similarity reports with interactive charts, matched sources, colored highlights, QR links, and exact A4 PDF export.',
    highlights: 'Word & PDF upload · Live editing · A4 PDF',
    ctaLabel: 'Open Studio',
  },
  {
    id: 'drillbit-ai',
    number: '02',
    title: 'DrillBit AI',
    provider: 'DrillBit',
    category: 'AI Detection Report',
    available: true,
    summary:
      'DrillBit AI-writing detection reports with interactive AI vs Human pie chart, cyan passage highlights, live editing, and exact A4 PDF export.',
    highlights: 'Word & PDF upload · Live editing · A4 PDF',
    ctaLabel: 'Open Studio',
  },
  {
    id: 'drillbit-plagiarism-ai',
    number: '03',
    title: 'DrillBit Plagiarism & AI Report',
    provider: 'DrillBit',
    category: 'Combined Plagiarism & AI Report',
    available: true,
    summary:
      'Unified DrillBit workflow pairing Plagiarism and AI reports with the exact same Submission ID, Date, live editing, and 2-PDF download.',
    highlights: 'Same ID & Date · Downloads 2 PDFs',
    ctaLabel: 'Open Studio',
  },
  {
    id: 'turnitin-plagiarism',
    number: '04',
    title: 'Turnitin Plagiarism',
    provider: 'Turnitin',
    category: 'Plagiarism Report',
    available: true,
    summary:
      'Turnitin Integrity similarity reports with Cover Page, Integrity Overview, Top Sources, left-margin source badges, live editing, and A4 PDF export.',
    highlights: 'Word & PDF upload · Live editing · A4 PDF',
    ctaLabel: 'Open Studio',
  },
  {
    id: 'turnitin-ai',
    number: '05',
    title: 'Turnitin AI',
    provider: 'Turnitin',
    category: 'AI Detection Report',
    available: true,
    summary:
      'Turnitin AI Writing Detection reports with Cover Page, AI Writing Overview, cyan & purple highlights, <20% masking, live editing, and US Letter PDF.',
    highlights: 'Word & PDF upload · Live editing · Letter PDF',
    ctaLabel: 'Open Studio',
  },
  {
    id: 'turnitin-plagiarism-ai',
    number: '06',
    title: 'Turnitin Plagiarism & AI Report',
    provider: 'Turnitin',
    category: 'Combined Plagiarism & AI Report',
    available: false,
    summary:
      'Combined Turnitin package pairing similarity percentage breakdown and matched sources alongside AI writing detection reports.',
    highlights: 'Similarity + AI report · Unified export',
    ctaLabel: 'Coming Soon',
  },
];

interface ReportSuiteLauncherProps {
  onSelectOption: (optionId: ReportSuiteOptionId) => void;
}

const ProviderHeaderMark: React.FC<{ provider: 'DrillBit' | 'Turnitin' }> = ({ provider }) => {
  if (provider === 'DrillBit') {
    return (
      <div className="flex items-center justify-between gap-4 pb-3 border-b border-slate-200">
        <div className="flex items-center gap-2.5 h-8">
          <img
            src="/assets/aistudio/image_4118fb1f.png"
            alt="DrillBit"
            width={102}
            height={34}
            referrerPolicy="no-referrer"
            className="h-7 w-auto object-contain block"
            draggable={false}
          />
        </div>
        <span className="text-xs font-medium text-slate-500 tabular-nums whitespace-nowrap">
          3 Report Options
        </span>
      </div>
    );
  }

  return (
    <div className="flex items-center justify-between gap-4 pb-3 border-b border-slate-200">
      <div className="flex items-center gap-2 h-8" aria-label="Turnitin">
        <span className="inline-flex items-center justify-center w-7 h-7 rounded-md font-extrabold text-[15px] tracking-tight text-white bg-[#1D4ED8]">
          t
        </span>
        <span className="text-[20px] font-bold tracking-tight text-slate-900">turnitin</span>
      </div>
      <span className="text-xs font-medium text-slate-500 tabular-nums whitespace-nowrap">
        3 Report Options
      </span>
    </div>
  );
};

export const ReportSuiteLauncher: React.FC<ReportSuiteLauncherProps> = ({ onSelectOption }) => {
  const [comingSoonOption, setComingSoonOption] = useState<SuiteOptionConfig | null>(null);

  const drillbitOptions = REPORT_SUITE_OPTIONS.filter((o) => o.provider === 'DrillBit');
  const turnitinOptions = REPORT_SUITE_OPTIONS.filter((o) => o.provider === 'Turnitin');

  useEffect(() => {
    if (!comingSoonOption) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setComingSoonOption(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [comingSoonOption]);

  const handleCardClick = (option: SuiteOptionConfig) => {
    if (option.available) {
      onSelectOption(option.id);
    } else {
      setComingSoonOption(option);
    }
  };

  const renderOptionCard = (option: SuiteOptionConfig) => {
    const Icon =
      option.category === 'Combined Plagiarism & AI Report'
        ? Layers
        : option.category === 'AI Detection Report'
          ? Sparkles
          : option.available
            ? FileCheck2
            : FileSearch;

    const isTurnitinReady = option.available && option.provider === 'Turnitin';

    return (
      <div key={option.id} role="listitem">
        <button
          type="button"
          onClick={() => handleCardClick(option)}
          data-testid={`suite-option-${option.id}`}
          aria-label={`${option.number}. ${option.title} — ${
            option.available ? 'Open Report Studio' : 'Coming Soon'
          }`}
          className={`group w-full text-left rounded-xl p-5 border transition-all duration-150 flex flex-col justify-between cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 ${
            option.available
              ? isTurnitinReady
                ? 'bg-white border-slate-300 hover:border-[#1371D4] hover:shadow-md focus-visible:ring-[#1371D4]'
                : 'bg-white border-slate-300 hover:border-[#c81e2b] hover:shadow-md focus-visible:ring-[#c81e2b]'
              : 'bg-white/85 border-slate-200 hover:border-slate-300 hover:bg-white focus-visible:ring-slate-400'
          }`}
        >
          <div>
            {/* Compact Top Row: Number · Availability + Category Icon */}
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs tabular-nums whitespace-nowrap">
                <span className="font-semibold text-slate-400">{option.number}</span>
                <span aria-hidden="true" className="text-slate-300">
                  ·
                </span>
                <span
                  className={
                    option.available
                      ? 'font-semibold text-[#0E7A2B]'
                      : 'font-medium text-slate-500'
                  }
                >
                  {option.available ? 'Ready' : 'Coming soon'}
                </span>
              </div>
              <Icon
                className={`w-4 h-4 shrink-0 ${
                  option.available
                    ? isTurnitinReady
                      ? 'text-[#1371D4]'
                      : 'text-[#c81e2b]'
                    : 'text-slate-400'
                }`}
                aria-hidden="true"
              />
            </div>

            {/* Title & Description */}
            <h2 className="mt-2.5 text-[17px] font-bold tracking-tight text-slate-950 group-hover:text-slate-900">
              {option.title}
            </h2>
            <p className="mt-1.5 text-[13px] leading-relaxed text-slate-600">{option.summary}</p>
          </div>

          {/* Bottom Metadata & Action Cue */}
          <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between gap-3">
            <span className="text-[11.5px] text-slate-500 truncate">{option.highlights}</span>
            <span
              className={`inline-flex items-center gap-1.5 text-[12.5px] font-semibold whitespace-nowrap shrink-0 transition-transform duration-150 ${
                option.available
                  ? isTurnitinReady
                    ? 'text-[#1371D4] group-hover:translate-x-0.5'
                    : 'text-[#c81e2b] group-hover:translate-x-0.5'
                  : 'text-slate-500 group-hover:text-slate-700'
              }`}
            >
              <span>{option.ctaLabel}</span>
              {option.available ? (
                <ArrowRight className="w-3.5 h-3.5" />
              ) : (
                <Clock className="w-3.5 h-3.5" />
              )}
            </span>
          </div>
        </button>
      </div>
    );
  };

  return (
    <div
      className="min-h-screen bg-[#F8FAFC] text-slate-900 flex flex-col"
      data-testid="report-suite-launcher"
    >
      {/* Clean 3-Zone Top Navigation Bar */}
      <header className="h-15 bg-white border-b border-slate-200 px-6 lg:px-10 flex items-center justify-between gap-8">
        <span className="text-[16px] font-extrabold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
          Academic Report Studio
        </span>

        <nav
          aria-label="Report studio sections"
          className="hidden md:flex items-center gap-6 text-[13px] font-medium text-slate-600"
        >
          <a
            href="#drillbit-suite"
            className="text-slate-900 hover:text-[#c81e2b] transition-colors whitespace-nowrap shrink-0"
          >
            DrillBit Suite
          </a>
          <a
            href="#turnitin-suite"
            className="text-slate-600 hover:text-slate-950 transition-colors whitespace-nowrap shrink-0"
          >
            Turnitin Suite
          </a>
          <button
            type="button"
            onClick={() => handleCardClick(REPORT_SUITE_OPTIONS[2])}
            className="text-slate-600 hover:text-slate-950 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Combined Reports
          </button>
        </nav>

        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={() => onSelectOption('drillbit-plagiarism')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#c81e2b] hover:bg-[#a61823] text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>Open DrillBit Plagiarism</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      {/* Main Centered 2-Column Provider Launcher */}
      <main className="flex-1 w-full max-w-[1160px] mx-auto px-6 lg:px-10 py-7 lg:py-8 flex flex-col justify-center">
        <div className="max-w-2xl mb-6">
          <p className="text-[12.5px] font-medium text-slate-500 mb-1">
            Report Generators · DrillBit &amp; Turnitin · 6 Tools
          </p>
          <h1
            className="text-2xl sm:text-[32px] font-extrabold tracking-tight text-slate-950 leading-[1.15]"
            style={{ textWrap: 'balance' }}
          >
            Choose a Report Studio to get started
          </h1>
          <p className="mt-1.5 text-[14px] leading-relaxed text-slate-600">
            Select a Plagiarism, AI, or combined Plagiarism &amp; AI report generator from DrillBit
            or Turnitin below.
          </p>
        </div>

        {/* Two Side-by-Side Columns: DrillBit (Left) | Turnitin (Right) */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-start">
          {/* DrillBit Column */}
          <section id="drillbit-suite" aria-label="DrillBit Report Options" className="space-y-4">
            <ProviderHeaderMark provider="DrillBit" />
            <div className="space-y-3.5" role="list" aria-label="DrillBit options">
              {drillbitOptions.map(renderOptionCard)}
            </div>
          </section>

          {/* Turnitin Column */}
          <section id="turnitin-suite" aria-label="Turnitin Report Options" className="space-y-4">
            <ProviderHeaderMark provider="Turnitin" />
            <div className="space-y-3.5" role="list" aria-label="Turnitin options">
              {turnitinOptions.map(renderOptionCard)}
            </div>
          </section>
        </div>
      </main>

      {/* Clean Modal for Upcoming Modules */}
      {comingSoonOption && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => setComingSoonOption(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="coming-soon-title"
            data-testid="coming-soon-dialog"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-xl p-6"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-medium text-slate-500 tabular-nums">
                  {comingSoonOption.number} · {comingSoonOption.category}
                </p>
                <h2
                  id="coming-soon-title"
                  className="mt-1 text-lg font-bold tracking-tight text-slate-950"
                >
                  {comingSoonOption.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setComingSoonOption(null)}
                aria-label="Close dialog"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="mt-3 text-sm leading-relaxed text-slate-600">
              This upcoming Turnitin generator is not yet unlocked. Right now, all three{' '}
              <strong className="font-semibold text-slate-900">DrillBit</strong> studios and{' '}
              <strong className="font-semibold text-slate-900">Turnitin Plagiarism</strong> are
              ready to use.
            </p>

            <div className="mt-6 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setComingSoonOption(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                Back to Options
              </button>
              <button
                type="button"
                onClick={() => {
                  setComingSoonOption(null);
                  onSelectOption('turnitin-plagiarism');
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1371D4] hover:bg-[#0f5eb3] text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                <span>Open Turnitin Plagiarism</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
