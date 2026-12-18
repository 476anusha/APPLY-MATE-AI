import React, { useState, useEffect } from 'react';
import { Resume, ResumeAnalysisResponse } from '../../types';
import { resumeService } from '../../services/resume.service';
import { aiService, ResumeVersionItem } from '../../services/ai.service';
import { PageHeader } from '../../components/shared/PageHeader';
import { ConfirmDialog } from '../../components/shared/ConfirmDialog';
import { ResumeCard } from '../../components/resume/ResumeCard';
import { ResumeUploadZone } from '../../components/resume/ResumeUploadZone';
import { ExtractedDataView } from '../../components/resume/ExtractedDataView';
import { ResumeAnalysisPanel } from '../../components/resume/ResumeAnalysisPanel';
import {
  UploadCloud,
  FileText,
  Sparkles,
  X,
  AlertCircle,
  FileCheck,
  CheckCircle,
  Wand2,
  Trash2,
  Download,
} from 'lucide-react';

export const ResumesPage: React.FC = () => {
  const [resumes, setResumes] = useState<Resume[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [selectedResume, setSelectedResume] = useState<Resume | null>(null);
  const [detailModalOpen, setDetailModalOpen] = useState(false);
  const [detailTab, setDetailTab] = useState<'parsed' | 'analysis'>('analysis');
  const [analysisMap, setAnalysisMap] = useState<Record<string, ResumeAnalysisResponse>>({});

  const [analyzingId, setAnalyzingId] = useState<string | null>(null);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [resumeToDelete, setResumeToDelete] = useState<Resume | null>(null);
  const [successToast, setSuccessToast] = useState<string | null>(null);
  const [tailoredVersions, setTailoredVersions] = useState<ResumeVersionItem[]>([]);
  const [rolePromptResume, setRolePromptResume] = useState<Resume | null>(null);
  const [rolePromptValue, setRolePromptValue] = useState('');
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  // Fetch real resumes and tailored versions from backend on mount
  useEffect(() => {
    let mounted = true;
    async function loadResumes() {
      try {
        setIsLoading(true);
        const [data, versions] = await Promise.all([
          resumeService.getResumes(),
          aiService.getResumeVersions().catch(() => []),
        ]);
        if (mounted && versions) {
          setTailoredVersions(versions);
        }
        if (mounted) {
          setResumes(data || []);
          const initialMap: Record<string, ResumeAnalysisResponse> = {};
          (data || []).forEach((r) => {
            if (r.analysis) {
              initialMap[r.id] = r.analysis;
            } else if (r.overall_score !== undefined && r.overall_score !== null) {
              initialMap[r.id] = {
                resume_id: r.id,
                score: r.overall_score,
                overall_score: r.overall_score,
                summary: r.extracted_data?.summary || 'Analysis complete.',
                strengths: r.extracted_data?.strengths || [],
                improvements: r.extracted_data?.weaknesses || r.extracted_data?.suggestions || [],
                weaknesses: r.extracted_data?.weaknesses || [],
                suggestions: r.extracted_data?.suggestions || [],
                missing_keywords: r.extracted_data?.missing_keywords || [],
                section_scores: r.extracted_data?.section_scores || {},
              };
            }
          });
          setAnalysisMap((prev) => ({ ...prev, ...initialMap }));
        }
      } catch (err) {
        console.warn('Failed to fetch resumes:', err);
        if (mounted) setResumes([]);
      } finally {
        if (mounted) setIsLoading(false);
      }
    }
    loadResumes();
    return () => {
      mounted = false;
    };
  }, []);

  const triggerToast = (msg: string) => {
    setSuccessToast(msg);
    setTimeout(() => setSuccessToast(null), 3000);
  };

  const handleUploadResume = async (file: File, title: string, targetRole: string) => {
    setIsUploading(true);
    try {
      const newResume = await resumeService.uploadResume(file, title, targetRole);
      setResumes((prev) => [newResume, ...prev]);
      setUploadModalOpen(false);
      triggerToast(`Resume uploaded for "${targetRole}" — running ATS evaluation...`);

      // Automatically evaluate the uploaded resume against the specified role
      setAnalyzingId(newResume.id);
      try {
        const analysis = await resumeService.analyzeResume(newResume.id, targetRole, true);
        const refreshed = await resumeService.getResume(newResume.id).catch(() => null);
        const scoreVal = analysis.score ?? analysis.overall_score ?? 75;
        const updatedResume: Resume = refreshed || {
          ...newResume,
          target_role: targetRole,
          overall_score: scoreVal,
          analysis,
        };
        setAnalysisMap((prev) => ({ ...prev, [newResume.id]: analysis }));
        setResumes((prev) => prev.map((r) => (r.id === newResume.id ? updatedResume : r)));
        setSelectedResume(updatedResume);
        setDetailTab('analysis');
        setDetailModalOpen(true);
        triggerToast(`ATS evaluation for ${targetRole}: ${scoreVal}%`);
      } catch {
        triggerToast('Resume uploaded! Click "Analyze with AI" to score it.');
      } finally {
        setAnalyzingId(null);
      }
    } finally {
      setIsUploading(false);
    }
  };

  const handleAnalyze = async (resume: Resume, newTargetRole?: string) => {
    const effectiveRole = newTargetRole?.trim() || resume.target_role;
    setAnalyzingId(resume.id);
    try {
      const isAlreadyScored = resume.overall_score !== undefined && resume.overall_score !== null;
      const forceRescore = Boolean(newTargetRole?.trim()) || isAlreadyScored;
      const analysis = await resumeService.analyzeResume(resume.id, effectiveRole, forceRescore);
      const refreshed = await resumeService.getResume(resume.id).catch(() => null);
      const scoreVal = analysis.score ?? analysis.overall_score ?? 75;
      const updatedResume: Resume = refreshed || {
        ...resume,
        target_role: effectiveRole,
        overall_score: scoreVal,
        analysis,
      };

      setAnalysisMap((prev) => ({ ...prev, [resume.id]: analysis }));
      setResumes((prev) => prev.map((r) => (r.id === resume.id ? updatedResume : r)));

      setSelectedResume(updatedResume);
      setDetailTab('analysis');
      setDetailModalOpen(true);
      triggerToast(
        `AI Analysis complete${effectiveRole ? ` (${effectiveRole})` : ''}! Score: ${scoreVal}%`
      );
    } catch {
      triggerToast('Failed to analyze resume. Please try again.');
    } finally {
      setAnalyzingId(null);
    }
  };

  const handleSetDefault = async (resume: Resume) => {
    try {
      await resumeService.setDefaultResume(resume.id);
    } catch {
      // Local state update
    }
    setResumes((prev) =>
      prev.map((r) => ({
        ...r,
        is_default: r.id === resume.id,
      }))
    );
    triggerToast(`"${resume.title || resume.file_name}" set as default resume.`);
  };

  const handleDeleteClick = (resume: Resume) => {
    setResumeToDelete(resume);
    setDeleteConfirmOpen(true);
  };

  const handleConfirmDelete = async () => {
    if (!resumeToDelete) return;
    try {
      await resumeService.deleteResume(resumeToDelete.id);
    } catch {
      // Local state fallback
    }
    setResumes((prev) => prev.filter((r) => r.id !== resumeToDelete.id));
    setDeleteConfirmOpen(false);
    setResumeToDelete(null);
    triggerToast('Resume removed successfully.');
  };

  const handleDownloadResume = async (resume: Resume) => {
    setDownloadingId(resume.id);
    try {
      await resumeService.downloadResume(resume.id, resume.file_name);
      triggerToast(`Downloading "${resume.file_name}"`);
    } catch {
      triggerToast('Could not download file — please re-upload if it was saved before persistence.');
    } finally {
      setDownloadingId(null);
    }
  };

  const handleView = (resume: Resume, defaultTab: 'analysis' | 'parsed' = 'analysis') => {
    setSelectedResume(resume);
    const tab = resume.overall_score !== undefined && resume.overall_score !== null ? defaultTab : 'parsed';
    setDetailTab(tab);
    setDetailModalOpen(true);
  };

  return (
    <div className="space-y-8 animate-in fade-in duration-300">
      {/* Toast message */}
      {successToast && (
        <div className="fixed bottom-6 right-6 z-50 flex items-center gap-2 px-4 py-3 rounded-xl bg-emerald-500 text-slate-950 font-bold text-xs shadow-2xl animate-in slide-in-from-bottom-4">
          <CheckCircle className="w-4 h-4" />
          <span>{successToast}</span>
        </div>
      )}

      {/* Page Header */}
      <PageHeader
        title="My Resumes"
        description="Upload, manage, and AI-optimize multiple resume versions for different job categories."
        breadcrumbs={[
          { label: 'Dashboard', href: '/app/dashboard' },
          { label: 'Resumes' },
        ]}
        actions={
          <button
            type="button"
            onClick={() => setUploadModalOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-500 text-white shadow-lg shadow-indigo-950/40 transition-all"
          >
            <UploadCloud className="w-4 h-4" />
            Upload Resume
          </button>
        }
      />

      {/* Resumes Grid / Loading / Empty State */}
      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {[1, 2].map((i) => (
            <div key={i} className="h-52 rounded-2xl border border-slate-800 bg-slate-900/50 animate-pulse" />
          ))}
        </div>
      ) : resumes.length === 0 ? (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-6 md:p-8 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center gap-4 pb-4 border-b border-slate-800">
            <div className="w-12 h-12 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-400 shrink-0">
              <UploadCloud className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white">Upload Your First Resume for Role-Based ATS Scoring</h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Tell us the target job role you are applying for, drop your PDF/DOCX resume, and get an ATS score tailored to that role.
              </p>
            </div>
          </div>
          <ResumeUploadZone
            onUpload={handleUploadResume}
            isLoading={isUploading}
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {resumes.map((resume) => (
            <ResumeCard
              key={resume.id}
              resume={resume}
              onAnalyze={(r) => {
                setRolePromptResume(r);
                setRolePromptValue(r.target_role || '');
              }}
              onSetDefault={handleSetDefault}
              onDelete={handleDeleteClick}
              onView={handleView}
              onDownload={handleDownloadResume}
              isAnalyzing={analyzingId === resume.id}
              isDownloading={downloadingId === resume.id}
            />
          ))}
        </div>
      )}

      {/* Tailored Resume Versions (resume_versions table) */}
      {tailoredVersions.length > 0 && (
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            <Wand2 className="w-4 h-4 text-purple-400" />
            <h2 className="text-sm font-bold text-white uppercase tracking-wider">
              Tailored Resume Versions ({tailoredVersions.length})
            </h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {tailoredVersions.map((ver) => (
              <div
                key={ver.id}
                className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-white">{ver.version_name || ver.title || 'Tailored Resume'}</h3>
                    {typeof ver.match_score_before === 'number' && typeof ver.match_score_after === 'number' && (
                      <p className="text-xs text-emerald-400 mt-0.5">
                        Match improved: {Math.round(ver.match_score_before)}% → {Math.round(ver.match_score_after)}%
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await aiService.deleteResumeVersion(ver.id).catch(() => null);
                      setTailoredVersions((prev) => prev.filter((v) => v.id !== ver.id));
                      triggerToast('Tailored version deleted.');
                    }}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-red-400 hover:bg-slate-800"
                    title="Delete tailored version"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
                {ver.diff_summary && ver.diff_summary.length > 0 && (
                  <ul className="space-y-1 text-xs text-slate-400">
                    {ver.diff_summary.slice(0, 3).map((d, i) => (
                      <li key={i}>• {d}</li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Quick Upload Banner for easy access */}
      {resumes.length > 0 && (
        <div className="p-6 rounded-2xl border border-slate-800 bg-slate-900/40 space-y-4">
          <div className="flex items-center gap-2 text-indigo-400">
            <Sparkles className="w-4 h-4" />
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-200">
              Quick Upload Another Version
            </h3>
          </div>
          <ResumeUploadZone
            onUpload={handleUploadResume}
            isLoading={isUploading}
          />
        </div>
      )}

      {/* Upload Modal Dialog */}
      {uploadModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="relative w-full max-w-xl max-h-[90vh] overflow-y-auto bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl text-slate-100 space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-xl bg-indigo-500/10 border border-indigo-500/20 text-indigo-400">
                  <UploadCloud className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white">Upload New Resume</h3>
                  <p className="text-xs text-slate-400">
                    Parse and analyze your resume with AI
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setUploadModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <ResumeUploadZone
              onUpload={handleUploadResume}
              isLoading={isUploading}
            />
          </div>
        </div>
      )}

      {/* Resume Details / Analysis Drawer / Modal */}
      {detailModalOpen && selectedResume && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="relative w-full max-w-4xl bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl flex flex-col max-h-[90vh] overflow-hidden text-slate-100">
            {/* Modal Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800 bg-slate-900/90">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-indigo-500/10 border border-indigo-500/20 text-indigo-400">
                  <FileCheck className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white">
                    {selectedResume.title || selectedResume.file_name}
                  </h3>
                  <p className="text-xs text-slate-400">{selectedResume.file_name}</p>
                </div>
              </div>
              <button
                onClick={() => setDetailModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Subheader Tabs */}
            <div className="flex items-center gap-3 px-6 py-2.5 border-b border-slate-800 bg-slate-950/50">
              <button
                type="button"
                onClick={() => setDetailTab('analysis')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                  detailTab === 'analysis'
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" /> AI Analysis & ATS Score
              </button>
              <button
                type="button"
                onClick={() => setDetailTab('parsed')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                  detailTab === 'parsed'
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <FileText className="w-3.5 h-3.5" /> Extracted Profile Data
              </button>
            </div>

            {/* Modal Content */}
            <div className="p-6 flex-1 overflow-y-auto">
              {detailTab === 'analysis' ? (
                <ResumeAnalysisPanel
                  analysis={analysisMap[selectedResume.id]}
                  targetRole={selectedResume.target_role}
                  isLoading={analyzingId === selectedResume.id}
                  onReanalyze={(newRole) => handleAnalyze(selectedResume, newRole)}
                />
              ) : (
                <ExtractedDataView data={selectedResume.extracted_data} />
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-6 py-4 border-t border-slate-800 bg-slate-900 flex items-center justify-between">
              <div>
                {!selectedResume.is_default && (
                  <button
                    type="button"
                    onClick={() => {
                      handleSetDefault(selectedResume);
                      setSelectedResume({ ...selectedResume, is_default: true });
                    }}
                    className="text-xs font-medium text-slate-300 hover:text-indigo-400 transition-colors"
                  >
                    ★ Set as Primary Resume
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleDownloadResume(selectedResume)}
                  disabled={downloadingId === selectedResume.id}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white transition-colors disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  {downloadingId === selectedResume.id ? 'Downloading...' : 'Download File'}
                </button>
                <button
                  type="button"
                  onClick={() => setDetailModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Target Role Selection Modal before Analyze / Re-analyze */}
      {rolePromptResume && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="relative w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl text-slate-100 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-white">Target Role for ATS Evaluation</h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Specify the role you want &ldquo;{rolePromptResume.title || rolePromptResume.file_name}&rdquo; scored against.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRolePromptResume(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!rolePromptValue.trim()) return;
                const target = rolePromptResume;
                const chosenRole = rolePromptValue.trim();
                setRolePromptResume(null);
                handleAnalyze(target, chosenRole);
              }}
              className="space-y-4"
            >
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Target Job Role *
                </label>
                <input
                  type="text"
                  required
                  value={rolePromptValue}
                  onChange={(e) => setRolePromptValue(e.target.value)}
                  placeholder="e.g. Backend Developer, Data Analyst, Frontend Engineer"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
                />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {['Full Stack Developer', 'Backend Developer', 'Frontend Developer', 'Software Engineer', 'Data Analyst', 'AI / ML Engineer'].map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setRolePromptValue(r)}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-medium border transition-colors ${
                      rolePromptValue === r
                        ? 'bg-indigo-600/30 border-indigo-400 text-indigo-100'
                        : 'bg-slate-800 border-slate-700 text-slate-400 hover:text-white'
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setRolePromptResume(null)}
                  className="flex-1 py-2 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!rolePromptValue.trim()}
                  className="flex-1 py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white disabled:opacity-50"
                >
                  Evaluate ATS Score
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        isOpen={deleteConfirmOpen}
        title="Delete Resume"
        message={`Are you sure you want to delete "${resumeToDelete?.title || resumeToDelete?.file_name}"? This action cannot be undone.`}
        confirmText="Delete Resume"
        variant="danger"
        onConfirm={handleConfirmDelete}
        onCancel={() => {
          setDeleteConfirmOpen(false);
          setResumeToDelete(null);
        }}
      />
    </div>
  );
};
export default ResumesPage;
