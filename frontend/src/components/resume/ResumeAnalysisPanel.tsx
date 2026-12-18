import React, { useState, useEffect } from 'react';
import { ResumeAnalysisResponse } from '../../types';
import { ScoreDisplay } from './ScoreDisplay';
import { CheckCircle, AlertCircle, Lightbulb, FileSearch, Sparkles, Briefcase } from 'lucide-react';

export interface ResumeAnalysisPanelProps {
  analysis?: ResumeAnalysisResponse | null;
  targetRole?: string;
  isLoading?: boolean;
  onReanalyze?: (newRole?: string) => void;
  className?: string;
}

export const ResumeAnalysisPanel: React.FC<ResumeAnalysisPanelProps> = ({
  analysis,
  targetRole,
  isLoading = false,
  onReanalyze,
  className = '',
}) => {
  const effectiveRole = analysis?.target_role || targetRole || '';
  const [roleInput, setRoleInput] = useState(effectiveRole);

  useEffect(() => {
    setRoleInput(effectiveRole);
  }, [effectiveRole]);

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center p-12 text-center rounded-2xl bg-slate-900/60 border border-slate-800 space-y-4">
        <Sparkles className="w-10 h-10 text-indigo-400 animate-spin" />
        <div className="space-y-1">
          <h4 className="text-base font-semibold text-white">
            Evaluating Resume{roleInput ? ` for ${roleInput}` : ''}
          </h4>
          <p className="text-xs text-slate-400 max-w-sm">
            Scanning role-specific ATS keyword alignment, formatting, experience clarity, and impact statements...
          </p>
        </div>
      </div>
    );
  }

  if (!analysis) {
    return (
      <div className="p-8 text-center rounded-2xl bg-slate-900/40 border border-slate-800 space-y-4">
        <FileSearch className="w-10 h-10 text-slate-600 mx-auto" />
        <h4 className="text-sm font-semibold text-slate-300">No Analysis Done Yet</h4>
        <p className="text-xs text-slate-400 max-w-md mx-auto">
          Enter the job role you are targeting and run an AI ATS evaluation.
        </p>
        {onReanalyze && (
          <div className="flex flex-col sm:flex-row items-center justify-center gap-2 max-w-md mx-auto">
            <input
              type="text"
              value={roleInput}
              onChange={(e) => setRoleInput(e.target.value)}
              placeholder="Target role (e.g. Backend Developer)"
              className="w-full sm:flex-1 px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
            />
            <button
              type="button"
              onClick={() => onReanalyze(roleInput.trim() || undefined)}
              className="px-4 py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white transition-colors shrink-0"
            >
              Analyze for Role
            </button>
          </div>
        )}
      </div>
    );
  }

  const overallScore = analysis.score ?? analysis.overall_score ?? 0;
  const weaknesses = analysis.weaknesses ?? analysis.improvements ?? [];
  const suggestions = analysis.suggestions ?? analysis.improvements ?? [];
  const missingKeywords = analysis.missing_keywords ?? [];

  return (
    <div className={`space-y-6 ${className}`}>
      {/* Target Role Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl bg-indigo-950/30 border border-indigo-500/25">
        <div className="flex items-start gap-2.5">
          <Briefcase className="w-4 h-4 text-indigo-400 mt-0.5 shrink-0" />
          <div>
            <p className="text-xs font-semibold text-white">
              {effectiveRole ? `Evaluated for: ${effectiveRole}` : 'General ATS Evaluation'}
            </p>
            {analysis.summary && (
              <p className="text-[11px] text-slate-400 mt-0.5">{analysis.summary}</p>
            )}
          </div>
        </div>
        {onReanalyze && (
          <div className="flex items-center gap-2 shrink-0">
            <input
              type="text"
              value={roleInput}
              onChange={(e) => setRoleInput(e.target.value)}
              placeholder="Change target role..."
              className="w-44 px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
            />
            <button
              type="button"
              onClick={() => onReanalyze(roleInput.trim() || undefined)}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white transition-colors"
            >
              Re-evaluate
            </button>
          </div>
        )}
      </div>

      {/* Visual Score and Radar */}
      <ScoreDisplay
        overallScore={overallScore}
        sectionScores={analysis.section_scores}
      />

      {/* Strengths & Weaknesses Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Strengths */}
        <div className="p-5 rounded-2xl bg-slate-900/60 border border-slate-800 space-y-3">
          <div className="flex items-center gap-2 text-emerald-400">
            <CheckCircle className="w-4 h-4" />
            <h4 className="text-xs font-bold uppercase tracking-wider">
              Profile Strengths ({analysis.strengths?.length ?? 0})
            </h4>
          </div>
          <ul className="space-y-2 text-xs text-slate-300">
            {analysis.strengths?.map((str: string, i: number) => (
              <li key={i} className="flex items-start gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0 mt-1.5" />
                <span className="leading-relaxed">{str}</span>
              </li>
            ))}
          </ul>
        </div>

        {/* Weaknesses */}
        <div className="p-5 rounded-2xl bg-slate-900/60 border border-slate-800 space-y-3">
          <div className="flex items-center gap-2 text-amber-400">
            <AlertCircle className="w-4 h-4" />
            <h4 className="text-xs font-bold uppercase tracking-wider">
              Areas to Improve ({weaknesses.length})
            </h4>
          </div>
          <ul className="space-y-2 text-xs text-slate-300">
            {weaknesses.map((weak: string, i: number) => (
              <li key={i} className="flex items-start gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0 mt-1.5" />
                <span className="leading-relaxed">{weak}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* AI Suggestions */}
      {suggestions.length > 0 && (
        <div className="p-5 rounded-2xl bg-gradient-to-br from-indigo-950/40 to-purple-950/20 border border-indigo-500/20 space-y-3">
          <div className="flex items-center gap-2 text-indigo-300">
            <Lightbulb className="w-4 h-4 text-indigo-400" />
            <h4 className="text-xs font-bold uppercase tracking-wider">Actionable AI Recommendations</h4>
          </div>
          <div className="space-y-2.5">
            {suggestions.map((sug: string, idx: number) => (
              <div key={idx} className="flex items-start gap-3 p-3 rounded-xl bg-slate-900/70 border border-slate-800 text-xs text-slate-200">
                <span className="w-5 h-5 rounded-lg bg-indigo-500/20 text-indigo-300 font-bold flex items-center justify-center shrink-0 text-[10px]">
                  {idx + 1}
                </span>
                <p className="leading-relaxed">{sug}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Missing Keywords */}
      {missingKeywords.length > 0 && (
        <div className="p-5 rounded-2xl bg-slate-900/60 border border-slate-800 space-y-3">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-300">
            Missing Keywords ({missingKeywords.length})
          </h4>
          <div className="flex flex-wrap gap-1.5">
            {missingKeywords.map((kw: string, i: number) => (
              <span key={i} className="px-2 py-0.5 rounded-md bg-rose-500/10 text-rose-300 border border-rose-500/20 text-xs">
                + {kw}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
export default ResumeAnalysisPanel;
