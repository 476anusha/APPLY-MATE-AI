import { useState, useMemo, useEffect } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, MapPin, Clock, Briefcase, ExternalLink, Heart, Plus, FileText, Bot, Loader2, Target, Sparkles, CheckCircle2, AlertCircle, RefreshCw } from 'lucide-react'
import { jobService } from '@/services/job.service'
import { savedJobService } from '@/services/saved-job.service'
import { applicationService } from '@/services/application.service'
import { resumeService } from '@/services/resume.service'
import { aiService } from '@/services/ai.service'
import { CoverLetterModal } from '@/components/shared/CoverLetterModal'
import { ResumeTailorModal } from '@/components/shared/ResumeTailorModal'
import { formatSalary, formatRelativeDate } from '@/utils/formatters'
import type { JobMatchResponse, Resume } from '@/types'
import toast from '@/utils/toast'

function isResumeAnalyzed(r?: Resume) {
  return Boolean(
    r &&
      (r.is_parsed ||
        (r.overall_score !== undefined && r.overall_score !== null) ||
        (r.parsed_skills && r.parsed_skills.length > 0))
  )
}

export default function JobDetailPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const qc = useQueryClient()

  const [showCoverModal, setShowCoverModal] = useState(false)
  const [coverLetterContent, setCoverLetterContent] = useState('')
  const [isGeneratingCover, setIsGeneratingCover] = useState(false)

  const [showTailorModal, setShowTailorModal] = useState(false)
  const [tailoredText, setTailoredText] = useState('')
  const [tailorSuggestions, setTailorSuggestions] = useState<string[]>([])
  const [isTailoring, setIsTailoring] = useState(false)
  const [liveMatch, setLiveMatch] = useState<JobMatchResponse | null>(null)
  const [selectedResumeId, setSelectedResumeId] = useState<string>('')

  const { data: job, isLoading, isError } = useQuery({
    queryKey: ['job', id],
    queryFn: () => jobService.getJob(id!),
    enabled: !!id,
  })

  const { data: resumes = [] } = useQuery({
    queryKey: ['resumes'],
    queryFn: () => resumeService.getResumes(),
  })

  const { data: savedMatches = [] } = useQuery({
    queryKey: ['job-matches'],
    queryFn: () => jobService.getJobMatches(),
  })

  useEffect(() => {
    if (resumes.length === 0) {
      if (selectedResumeId) setSelectedResumeId('')
      return
    }
    const stillExists = resumes.some((r) => r.id === selectedResumeId)
    if (!selectedResumeId || !stillExists) {
      const preferred =
        resumes.find((r) => r.is_default && isResumeAnalyzed(r)) ||
        resumes.find((r) => r.is_default) ||
        resumes.find((r) => isResumeAnalyzed(r)) ||
        resumes[0]
      if (preferred) setSelectedResumeId(preferred.id)
    }
  }, [resumes, selectedResumeId])

  const primaryResume = useMemo(
    () => resumes.find((r) => r.is_default) || resumes[0],
    [resumes]
  )

  const selectedResume = useMemo(
    () => resumes.find((r) => r.id === selectedResumeId) || primaryResume,
    [resumes, selectedResumeId, primaryResume]
  )

  const hasAnalyzedResume = isResumeAnalyzed(selectedResume)

  const existingMatch = useMemo(
    () =>
      savedMatches.find(
        (m) => m.job_id === id && (!selectedResume?.id || m.resume_id === selectedResume.id)
      ),
    [savedMatches, id, selectedResume?.id]
  )

  const activeLiveMatch =
    liveMatch && (!selectedResume?.id || liveMatch.resume_id === selectedResume.id)
      ? liveMatch
      : null

  const displayedMatch = activeLiveMatch || existingMatch || null

  const saveMutation = useMutation({
    mutationFn: () => savedJobService.saveJob(id!),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['saved-jobs'] })
      qc.invalidateQueries({ queryKey: ['notifications'] })
      toast.success('Job saved!')
    },
  })

  const trackMutation = useMutation({
    mutationFn: () =>
      applicationService.createApplication({
        company: job!.company,
        job_title: job!.title,
        job_url: job!.application_url,
        job_id: job!.id,
        status: 'Interested',
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['applications'] })
      qc.invalidateQueries({ queryKey: ['notifications'] })
      toast.success('Added to Application Tracker!')
      navigate('/app/tracker')
    },
  })

  const matchMutation = useMutation({
    mutationFn: (resumeId?: string) => jobService.matchJob(id!, resumeId),
    onSuccess: (res) => {
      setLiveMatch(res)
      qc.invalidateQueries({ queryKey: ['job-matches'] })
      qc.invalidateQueries({ queryKey: ['my-subscription'] })
      qc.invalidateQueries({ queryKey: ['notifications'] })
      toast.success(`Job Match calculated: ${Math.round(res.overall_score)}%`)
    },
    onError: (err: any) => {
      const msg = err?.response?.data?.detail || 'Please upload and analyze a resume first to compute job match.'
      toast.error(msg)
    },
  })

  const handleRunMatch = () => {
    if (!selectedResume) {
      toast.error('Upload a resume first on My Resumes to calculate a match score.')
      return
    }
    if (!hasAnalyzedResume) {
      toast.error(`Please analyze "${selectedResume.title}" first on My Resumes.`)
      return
    }
    matchMutation.mutate(selectedResume.id)
  }

  const handleGenerateCoverLetter = async (tone: string) => {
    if (!job) return
    setIsGeneratingCover(true)
    try {
      const res = await aiService.generateCoverLetter(
        job.id,
        selectedResume?.id,
        (tone as 'professional' | 'enthusiastic' | 'concise' | 'creative') || 'professional'
      )
      setCoverLetterContent(res.content)
      qc.invalidateQueries({ queryKey: ['cover-letters'] })
      qc.invalidateQueries({ queryKey: ['documents'] })
      qc.invalidateQueries({ queryKey: ['agent-tasks'] })
      qc.invalidateQueries({ queryKey: ['my-subscription'] })
      qc.invalidateQueries({ queryKey: ['notifications'] })
      toast.success('Cover letter generated and saved!')
      return res.content
    } catch {
      toast.error('Failed to generate cover letter')
    } finally {
      setIsGeneratingCover(false)
    }
  }

  const handleTailorResume = async () => {
    if (!job) return
    if (!selectedResume) {
      toast.error('Please upload a resume first on the Resume page')
      return
    }
    setIsTailoring(true)
    try {
      const res = await aiService.tailorResume(job.id, selectedResume.id)
      const tailoredObj = res.tailored_resume as Record<string, any>
      const summary = tailoredObj?.tailored_summary || ''
      const bullets = Array.isArray(tailoredObj?.tailored_bullets)
        ? tailoredObj.tailored_bullets.map((b: string) => `• ${b}`).join('\n')
        : ''
      const fullText = [summary, bullets].filter(Boolean).join('\n\nKey Tailored Highlights:\n')
      setTailoredText(fullText || JSON.stringify(tailoredObj, null, 2))
      setTailorSuggestions(res.suggestions || res.diff_summary || [])
      qc.invalidateQueries({ queryKey: ['resume-versions'] })
      qc.invalidateQueries({ queryKey: ['documents'] })
      qc.invalidateQueries({ queryKey: ['agent-tasks'] })
      qc.invalidateQueries({ queryKey: ['notifications'] })
      toast.success('Tailored resume version created!')
    } catch {
      toast.error('Failed to tailor resume')
    } finally {
      setIsTailoring(false)
    }
  }

  if (isLoading) return (
    <div className="flex items-center justify-center min-h-96">
      <Loader2 className="w-8 h-8 text-purple-400 animate-spin" />
    </div>
  )

  if (isError || !job) return (
    <div className="text-center py-16">
      <p className="text-slate-400">Job not found.</p>
      <button onClick={() => navigate('/app/jobs')} className="mt-4 text-purple-400 hover:text-purple-300 text-sm">← Back to jobs</button>
    </div>
  )

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Back */}
      <button onClick={() => navigate(-1)} className="flex items-center gap-1.5 text-sm text-slate-400 hover:text-white transition-colors">
        <ArrowLeft className="w-4 h-4" /> Back to jobs
      </button>

      {/* Header card */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-6">
        <div className="flex items-start justify-between gap-4">
          <div className="flex-1">
            <h1 className="text-xl font-bold text-white mb-1">{job.title}</h1>
            <p className="text-slate-300 font-medium">{job.company}</p>
            <div className="flex flex-wrap gap-3 mt-3 text-sm text-slate-400">
              <span className="flex items-center gap-1.5"><MapPin className="w-4 h-4" />{job.location}</span>
              <span className="flex items-center gap-1.5"><Clock className="w-4 h-4" />{formatRelativeDate(job.posted_at)}</span>
              <span className="flex items-center gap-1.5"><Briefcase className="w-4 h-4" />{job.employment_type}</span>
            </div>
          </div>
          <div className="flex flex-col gap-2 items-end">
            {(job.salary_min || job.salary_max) && (
              <p className="text-green-400 font-semibold text-sm">{formatSalary(job.salary_min, job.salary_max)}</p>
            )}
            <div className="flex gap-1.5 flex-wrap justify-end">
              <span className={`text-xs px-2.5 py-1 rounded-full font-medium ${job.work_type === 'remote' ? 'bg-green-500/15 text-green-400' : 'bg-blue-500/15 text-blue-400'}`}>{job.work_type}</span>
              <span className="text-xs px-2.5 py-1 rounded-full bg-purple-500/15 text-purple-400">{job.experience_level}</span>
            </div>
          </div>
        </div>

        {/* Action buttons */}
        <div className="flex flex-wrap gap-2 mt-5 pt-5 border-t border-slate-800">
          <button
            onClick={() => saveMutation.mutate()}
            disabled={saveMutation.isPending}
            className="flex items-center gap-1.5 px-3 py-2 text-sm bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg transition-colors"
          >
            <Heart className="w-4 h-4" /> Save Job
          </button>
          <button
            onClick={() => trackMutation.mutate()}
            disabled={trackMutation.isPending}
            className="flex items-center gap-1.5 px-3 py-2 text-sm bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg transition-colors"
          >
            <Plus className="w-4 h-4" /> Add to Tracker
          </button>
          <button
            onClick={() => setShowCoverModal(true)}
            className="flex items-center gap-1.5 px-3 py-2 text-sm bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg transition-colors"
          >
            <FileText className="w-4 h-4" /> Cover Letter
          </button>
          <button
            onClick={() => setShowTailorModal(true)}
            className="flex items-center gap-1.5 px-3 py-2 text-sm bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg transition-colors"
          >
            <Bot className="w-4 h-4" /> Tailor Resume
          </button>
          <button
            onClick={handleRunMatch}
            disabled={matchMutation.isPending}
            title={selectedResume ? `Calculate match using "${selectedResume.title}"` : 'Upload a resume first'}
            className="flex items-center gap-1.5 px-3 py-2 text-sm bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/30 text-emerald-300 rounded-lg transition-colors disabled:opacity-50"
          >
            {matchMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Target className="w-4 h-4" />}
            AI Match Score
          </button>
          <a
            href={job.application_url}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1.5 px-4 py-2 text-sm bg-purple-600 hover:bg-purple-500 text-white rounded-lg font-medium transition-colors ml-auto"
          >
            Apply Now <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Main content */}
        <div className="lg:col-span-2 space-y-6">
          {/* Description */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-6">
            <h2 className="text-base font-semibold text-white mb-4">Job Description</h2>
            <div className="text-sm text-slate-300 leading-relaxed whitespace-pre-wrap">{job.description}</div>
          </div>
        </div>

        {/* Sidebar */}
        <div className="space-y-4">
          {/* AI Match Score Card */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-purple-400" /> AI Match Analysis
              </h3>
              {displayedMatch && (
                <span className="text-base font-bold text-emerald-400">
                  {Math.round(displayedMatch.overall_score)}%
                </span>
              )}
            </div>

            {resumes.length > 0 && (
              <div className="space-y-1">
                <label htmlFor="match-resume-select" className="block text-[11px] font-medium text-slate-400">
                  Resume to Match Against
                </label>
                <select
                  id="match-resume-select"
                  value={selectedResume?.id || ''}
                  onChange={(e) => {
                    setSelectedResumeId(e.target.value)
                    setLiveMatch(null)
                  }}
                  className="w-full rounded-lg bg-slate-800 border border-slate-700 px-2.5 py-2 text-xs text-slate-100 focus:outline-none focus:ring-2 focus:ring-purple-500"
                >
                  {resumes.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.title}
                      {r.target_role ? ` (${r.target_role})` : ''}
                      {r.is_default ? ' • Default' : ''}
                      {!isResumeAnalyzed(r) ? ' — Not analyzed' : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {displayedMatch ? (
              <div className="space-y-3 text-xs">
                {selectedResume && (
                  <p className="text-[11px] text-slate-400">
                    Matched with <span className="text-slate-200 font-medium">{selectedResume.title}</span>
                    {selectedResume.target_role ? ` (${selectedResume.target_role})` : ''}
                  </p>
                )}
                <div className="grid grid-cols-3 gap-2 text-slate-300">
                  <div className="rounded-lg bg-slate-800/70 p-2">
                    <span className="text-slate-400 block">Skills</span>
                    <span className="font-semibold text-white">{Math.round(displayedMatch.skill_score)}%</span>
                  </div>
                  <div className="rounded-lg bg-slate-800/70 p-2">
                    <span className="text-slate-400 block">Experience</span>
                    <span className="font-semibold text-white">{Math.round(displayedMatch.experience_score)}%</span>
                  </div>
                  <div className="rounded-lg bg-slate-800/70 p-2">
                    <span className="text-slate-400 block">Keywords</span>
                    <span className="font-semibold text-white">{Math.round(displayedMatch.keyword_score)}%</span>
                  </div>
                </div>
                {displayedMatch.explanation && (
                  <p className="text-slate-300 leading-relaxed">{displayedMatch.explanation}</p>
                )}
                {displayedMatch.matched_skills?.length > 0 && (
                  <div>
                    <p className="text-emerald-400 font-medium mb-1 flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Matched Skills
                    </p>
                    <div className="flex flex-wrap gap-1">
                      {displayedMatch.matched_skills.map((s) => (
                        <span key={s} className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300">
                          {s}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
                {displayedMatch.missing_skills?.length > 0 && (
                  <div>
                    <p className="text-amber-400 font-medium mb-1 flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5" /> Gaps to Address
                    </p>
                    <div className="flex flex-wrap gap-1">
                      {displayedMatch.missing_skills.map((s) => (
                        <span key={s} className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-300">
                          {s}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
                {displayedMatch.recommendations?.[0] && (
                  <p className="text-slate-400 leading-relaxed">{displayedMatch.recommendations[0]}</p>
                )}
                <button
                  onClick={handleRunMatch}
                  disabled={matchMutation.isPending || !hasAnalyzedResume}
                  className="w-full py-2 text-xs font-medium bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 rounded-lg transition-colors disabled:opacity-50 flex items-center justify-center gap-1.5"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${matchMutation.isPending ? 'animate-spin' : ''}`} />
                  {matchMutation.isPending ? 'Recalculating...' : 'Re-score Selected Resume'}
                </button>
              </div>
            ) : !selectedResume ? (
              <div className="space-y-3">
                <p className="text-xs text-slate-400">
                  Upload and analyze a resume first so AI Match can compare your real skills and experience against this role.
                </p>
                <button
                  onClick={() => navigate('/app/resumes')}
                  className="w-full py-2 text-xs font-medium bg-purple-600 hover:bg-purple-500 text-white rounded-lg transition-colors"
                >
                  Upload Resume First
                </button>
              </div>
            ) : !hasAnalyzedResume ? (
              <div className="space-y-3">
                <p className="text-xs text-slate-400">
                  Your resume &ldquo;{selectedResume.title}&rdquo; needs to be analyzed before we can score this job match.
                </p>
                <button
                  onClick={() => navigate('/app/resumes')}
                  className="w-full py-2 text-xs font-medium bg-purple-600 hover:bg-purple-500 text-white rounded-lg transition-colors"
                >
                  Analyze Resume on My Resumes
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                <p className="text-xs text-slate-400">
                  Compare this job against &ldquo;{selectedResume.title}&rdquo; to see your real fit score.
                </p>
                <button
                  onClick={handleRunMatch}
                  disabled={matchMutation.isPending}
                  className="w-full py-2 text-xs font-medium bg-purple-600 hover:bg-purple-500 text-white rounded-lg transition-colors disabled:opacity-50"
                >
                  {matchMutation.isPending ? 'Analyzing Fit...' : 'Run AI Match Score'}
                </button>
              </div>
            )}
          </div>

          {/* Required Skills */}
          {job.required_skills && job.required_skills.length > 0 && (
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
              <h3 className="text-sm font-semibold text-white mb-3">Required Skills</h3>
              <div className="flex flex-wrap gap-2">
                {job.required_skills.map(s => (
                  <span key={s} className="text-xs px-2.5 py-1 bg-blue-500/10 text-blue-300 border border-blue-500/20 rounded-full">{s}</span>
                ))}
              </div>
            </div>
          )}

          {/* Preferred Skills */}
          {job.preferred_skills && job.preferred_skills.length > 0 && (
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
              <h3 className="text-sm font-semibold text-white mb-3">Nice to Have</h3>
              <div className="flex flex-wrap gap-2">
                {job.preferred_skills.map(s => (
                  <span key={s} className="text-xs px-2.5 py-1 bg-slate-700 text-slate-300 rounded-full">{s}</span>
                ))}
              </div>
            </div>
          )}

          {/* Quick Stats */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-semibold text-white">Job Details</h3>
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between"><dt className="text-slate-400">Source</dt><dd className="text-slate-300 capitalize">{job.provider === 'demo' ? 'Demo listing' : job.provider}</dd></div>
              <div className="flex justify-between"><dt className="text-slate-400">Type</dt><dd className="text-slate-300 capitalize">{job.employment_type}</dd></div>
              <div className="flex justify-between"><dt className="text-slate-400">Work</dt><dd className="text-slate-300 capitalize">{job.work_type}</dd></div>
              <div className="flex justify-between"><dt className="text-slate-400">Level</dt><dd className="text-slate-300 capitalize">{job.experience_level}</dd></div>
            </dl>
          </div>
        </div>
      </div>

      <CoverLetterModal
        isOpen={showCoverModal}
        onClose={() => setShowCoverModal(false)}
        jobTitle={job.title}
        company={job.company}
        initialContent={coverLetterContent}
        onGenerate={handleGenerateCoverLetter}
        onSave={() => {
          toast.success('Cover letter is saved to your AI Documents library')
          setShowCoverModal(false)
        }}
        isGenerating={isGeneratingCover}
      />

      <ResumeTailorModal
        isOpen={showTailorModal}
        onClose={() => setShowTailorModal(false)}
        jobTitle={job.title}
        company={job.company}
        originalResumeText={selectedResume?.extracted_data?.raw_text || selectedResume?.extracted_data?.summary || undefined}
        tailoredResumeText={tailoredText}
        matchedKeywords={displayedMatch?.matched_skills || job.required_skills}
        suggestedImprovements={tailorSuggestions.length > 0 ? tailorSuggestions : undefined}
        isTailoring={isTailoring}
        onTailor={handleTailorResume}
        onSaveAsNewVersion={() => {
          toast.success('Tailored resume version saved under Resumes!')
          setShowTailorModal(false)
        }}
      />
    </div>
  )
}
