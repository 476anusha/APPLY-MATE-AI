import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { Search, Filter, MapPin, Clock, Briefcase, Heart, ExternalLink, Database, Target, RefreshCw } from 'lucide-react'
import { jobService, type PersistedJobMatch } from '@/services/job.service'
import { resumeService } from '@/services/resume.service'
import { savedJobService } from '@/services/saved-job.service'
import { useDebounce } from '@/hooks/useDebounce'
import { formatSalary, formatRelativeDate } from '@/utils/formatters'
import { WORK_TYPES, EXPERIENCE_LEVELS, JOB_TYPES } from '@/utils/constants'
import type { Job } from '@/types'
import toast from '@/utils/toast'

export default function JobsPage() {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [q, setQ] = useState('')
  const [workType, setWorkType] = useState<string[]>([])
  const [expLevel, setExpLevel] = useState('')
  const [page, setPage] = useState(1)
  const [showFilters, setShowFilters] = useState(false)
  const [selectedResumeFilter, setSelectedResumeFilter] = useState('')
  const debouncedQ = useDebounce(q, 400)

  const { data, isLoading, isError } = useQuery({
    queryKey: ['jobs', debouncedQ, workType, expLevel, page],
    queryFn: () => jobService.searchJobs({ q: debouncedQ, work_type: workType[0], experience_level: expLevel, page }),
    placeholderData: (prev) => prev,
  })

  const { data: providers = [] } = useQuery({
    queryKey: ['job-providers'],
    queryFn: () => jobService.getProviders(),
    staleTime: 60000,
  })

  const { data: resumes = [] } = useQuery({
    queryKey: ['resumes'],
    queryFn: () => resumeService.getResumes(),
    staleTime: 60000,
  })

  const { data: jobMatches = [] } = useQuery({
    queryKey: ['job-matches'],
    queryFn: () => jobService.getJobMatches(),
    staleTime: 30000,
  })

  const matchByJobId = new Map<string, PersistedJobMatch>()
  for (const m of jobMatches) {
    if (selectedResumeFilter && m.resume_id !== selectedResumeFilter) continue
    if (!matchByJobId.has(m.job_id)) {
      matchByJobId.set(m.job_id, m)
    }
  }

  const saveMutation = useMutation({
    mutationFn: (jobId: string) => savedJobService.saveJob(jobId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['saved-jobs'] })
      qc.invalidateQueries({ queryKey: ['notifications'] })
      toast.success('Job saved!')
    },
  })

  const syncMutation = useMutation({
    mutationFn: () => jobService.syncJobs(debouncedQ || undefined),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['jobs'] })
      qc.invalidateQueries({ queryKey: ['job-providers'] })
      toast.success(`Synced ${res.total_fetched} live jobs from active providers`)
    },
    onError: () => toast.error('Could not sync live jobs right now'),
  })

  const toggleWorkType = (v: string) =>
    setWorkType(prev => prev.includes(v) ? prev.filter(x => x !== v) : [...prev, v])

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white">Discover Live Jobs</h1>
          <p className="text-slate-400 text-sm mt-1">Real-time opportunities synced from Remotive, Arbeitnow & Adzuna</p>
        </div>
        <button
          onClick={() => syncMutation.mutate()}
          disabled={syncMutation.isPending}
          className="inline-flex items-center gap-2 self-start sm:self-auto px-4 py-2 rounded-xl bg-purple-600/20 hover:bg-purple-600/30 border border-purple-500/30 text-purple-200 text-xs font-semibold transition-colors disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${syncMutation.isPending ? 'animate-spin' : ''}`} />
          {syncMutation.isPending ? 'Syncing Live Jobs...' : 'Refresh Live Jobs'}
        </button>
      </div>

      {/* Search + Filter bar */}
      <div className="flex gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
          <input
            value={q}
            onChange={e => { setQ(e.target.value); setPage(1) }}
            placeholder="Search by title, company, or skill…"
            className="w-full pl-10 pr-4 py-2.5 bg-slate-800 border border-slate-700 rounded-xl text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-purple-500 text-sm"
          />
        </div>
        <button
          onClick={() => setShowFilters(!showFilters)}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl border text-sm font-medium transition-colors ${showFilters ? 'bg-purple-600 border-purple-600 text-white' : 'bg-slate-800 border-slate-700 text-slate-300 hover:border-purple-500'}`}
        >
          <Filter className="w-4 h-4" /> Filters
        </button>
      </div>

      {/* Filters */}
      {showFilters && (
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 grid grid-cols-1 md:grid-cols-3 gap-6">
          <div>
            <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">Work Type</p>
            <div className="space-y-2">
              {WORK_TYPES.map(wt => (
                <label key={wt.value} className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={workType.includes(wt.value)} onChange={() => { toggleWorkType(wt.value); setPage(1) }} className="accent-purple-500 w-4 h-4" />
                  <span className="text-sm text-slate-300">{wt.label}</span>
                </label>
              ))}
            </div>
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">Experience Level</p>
            <div className="space-y-2">
              {EXPERIENCE_LEVELS.map(el => (
                <label key={el.value} className="flex items-center gap-2 cursor-pointer">
                  <input type="radio" name="exp" checked={expLevel === el.value} onChange={() => { setExpLevel(el.value); setPage(1) }} className="accent-purple-500 w-4 h-4" />
                  <span className="text-sm text-slate-300">{el.label}</span>
                </label>
              ))}
            </div>
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">Employment Type</p>
            <div className="space-y-2">
              {JOB_TYPES.map(jt => (
                <label key={jt.value} className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" className="accent-purple-500 w-4 h-4" />
                  <span className="text-sm text-slate-300">{jt.label}</span>
                </label>
              ))}
            </div>
          </div>
          <div className="md:col-span-3 flex justify-end">
            <button onClick={() => { setWorkType([]); setExpLevel(''); setPage(1) }} className="text-sm text-slate-400 hover:text-white">Clear filters</button>
          </div>
        </div>
      )}

      {/* Job Providers & Match History Bar */}
      {(providers.length > 0 || jobMatches.length > 0) && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/50 px-4 py-2.5 text-xs">
          {providers.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-slate-400 font-medium">
                <Database className="w-3.5 h-3.5 text-purple-400" />
                Providers:
              </span>
              {providers.map((p) => (
                <span
                  key={p.id}
                  className="inline-flex items-center gap-1 rounded-full bg-slate-800 border border-slate-700 px-2.5 py-0.5 text-slate-300"
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${p.is_active ? 'bg-emerald-400' : 'bg-slate-500'}`} />
                  {p.name}
                </span>
              ))}
            </div>
          )}
          {(jobMatches.length > 0 || resumes.length > 0) && (
            <div className="flex flex-wrap items-center gap-3">
              {resumes.length > 0 && (
                <select
                  aria-label="Filter match scores by resume"
                  value={selectedResumeFilter}
                  onChange={(e) => setSelectedResumeFilter(e.target.value)}
                  className="rounded-lg bg-slate-800 border border-slate-700 px-2.5 py-1 text-xs text-slate-200 focus:outline-none focus:ring-2 focus:ring-purple-500"
                >
                  <option value="">All Resumes (Latest Match)</option>
                  {resumes.map((r) => (
                    <option key={r.id} value={r.id}>
                      Resume: {r.title}{r.target_role ? ` (${r.target_role})` : ''}
                    </option>
                  ))}
                </select>
              )}
              {jobMatches.length > 0 && (
                <span className="inline-flex items-center gap-1.5 text-emerald-300 font-medium">
                  <Target className="w-3.5 h-3.5" />
                  {matchByJobId.size} AI Job Match{matchByJobId.size !== 1 ? 'es' : ''}
                </span>
              )}
            </div>
          )}
        </div>
      )}

      {/* Results info */}
      {!isLoading && data && (
        <p className="text-sm text-slate-400">{data.total} job{data.total !== 1 ? 's' : ''} found</p>
      )}

      {/* Job cards grid */}
      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => <JobCardSkeleton key={i} />)}
        </div>
      ) : isError ? (
        <div className="text-center py-16 text-slate-400">Failed to load jobs. Please try again.</div>
      ) : data?.items?.length === 0 ? (
        <div className="text-center py-16">
          <Briefcase className="w-12 h-12 text-slate-600 mx-auto mb-3" />
          <p className="text-slate-400">No jobs found. Try adjusting your search or filters.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {data?.items?.map((job: Job) => (
            <JobCard
              key={job.id}
              job={job}
              savedMatch={matchByJobId.get(job.id)}
              onSave={() => saveMutation.mutate(job.id)}
              onView={() => navigate(`/app/jobs/${job.id}`)}
            />
          ))}
        </div>
      )}

      {/* Pagination */}
      {data && data.pages > 1 && (
        <div className="flex justify-center gap-2">
          <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1} className="px-4 py-2 text-sm bg-slate-800 text-slate-300 rounded-lg disabled:opacity-40 hover:bg-slate-700">Previous</button>
          <span className="px-4 py-2 text-sm text-slate-400">{page} / {data.pages}</span>
          <button onClick={() => setPage(p => Math.min(data.pages, p + 1))} disabled={page === data.pages} className="px-4 py-2 text-sm bg-slate-800 text-slate-300 rounded-lg disabled:opacity-40 hover:bg-slate-700">Next</button>
        </div>
      )}
    </div>
  )
}

function JobCard({ job, savedMatch, onSave, onView }: { job: Job; savedMatch?: PersistedJobMatch; onSave: () => void; onView: () => void }) {
  return (
    <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 hover:border-slate-700 transition-all flex flex-col gap-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="font-semibold text-white text-sm leading-tight">{job.title}</h3>
          <p className="text-slate-400 text-xs mt-0.5">{job.company}</p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {savedMatch && (
            <span
              title={savedMatch.resume_title ? `Matched with: ${savedMatch.resume_title}` : undefined}
              className="rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-[11px] font-semibold text-emerald-300"
            >
              {Math.round(savedMatch.overall_score)}% match
            </span>
          )}
          <button onClick={onSave} className="text-slate-500 hover:text-red-400 transition-colors flex-shrink-0 mt-0.5">
            <Heart className="w-4 h-4" />
          </button>
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5">
        <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${job.work_type === 'remote' ? 'bg-green-500/15 text-green-400' : job.work_type === 'hybrid' ? 'bg-blue-500/15 text-blue-400' : 'bg-slate-500/15 text-slate-400'}`}>
          {job.work_type}
        </span>
        <span className="text-xs px-2 py-0.5 rounded-full bg-purple-500/15 text-purple-400">{job.experience_level}</span>
        <span className="text-xs px-2 py-0.5 rounded-full bg-slate-700 text-slate-400">{job.employment_type}</span>
        {job.provider && job.provider !== 'demo' && (
          <span className="text-xs px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-300 capitalize">{job.provider}</span>
        )}
      </div>
      <div className="flex items-center gap-3 text-xs text-slate-400">
        <span className="flex items-center gap-1"><MapPin className="w-3 h-3" />{job.location}</span>
        <span className="flex items-center gap-1"><Clock className="w-3 h-3" />{formatRelativeDate(job.posted_at)}</span>
      </div>
      {job.required_skills && job.required_skills.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {job.required_skills.slice(0, 4).map(s => (
            <span key={s} className="text-xs px-2 py-0.5 bg-slate-800 text-slate-300 rounded">{s}</span>
          ))}
          {job.required_skills.length > 4 && <span className="text-xs text-slate-500">+{job.required_skills.length - 4}</span>}
        </div>
      )}
      {(job.salary_min || job.salary_max) && (
        <p className="text-xs font-medium text-green-400">{formatSalary(job.salary_min, job.salary_max, job.salary_currency)}</p>
      )}
      <div className="flex gap-2 mt-auto pt-1">
        <button onClick={onView} className="flex-1 py-2 text-xs font-medium bg-purple-600 hover:bg-purple-500 text-white rounded-lg transition-colors">View Details</button>
        <a href={job.application_url} target="_blank" rel="noopener noreferrer" className="p-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg transition-colors">
          <ExternalLink className="w-3.5 h-3.5" />
        </a>
      </div>
    </div>
  )
}

function JobCardSkeleton() {
  return (
    <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 animate-pulse space-y-3">
      <div className="h-4 bg-slate-700 rounded w-3/4" />
      <div className="h-3 bg-slate-700 rounded w-1/2" />
      <div className="flex gap-2"><div className="h-5 bg-slate-700 rounded-full w-16" /><div className="h-5 bg-slate-700 rounded-full w-14" /></div>
      <div className="h-3 bg-slate-700 rounded w-2/3" />
      <div className="flex gap-1"><div className="h-5 bg-slate-700 rounded w-14" /><div className="h-5 bg-slate-700 rounded w-14" /></div>
      <div className="h-8 bg-slate-700 rounded-lg" />
    </div>
  )
}
