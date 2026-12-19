import { useState, useMemo, useEffect } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  FileText,
  Sparkles,
  CheckCircle2,
  Clock,
  Download,
  Copy,
  Eye,
  Trash2,
  X,
  Search,
  Bot,
  Briefcase,
  MessageSquare,
  FolderOpen,
  ListChecks,
  ArrowUpRight,
} from 'lucide-react'
import { aiService } from '@/services/ai.service'
import { formatRelativeDate } from '@/utils/formatters'
import toast from '@/utils/toast'

type SectionTab = 'cover-letters' | 'documents' | 'tasks'

function parseTab(value: string | null): SectionTab {
  if (value === 'documents' || value === 'docs') return 'documents'
  if (value === 'tasks') return 'tasks'
  return 'cover-letters'
}

function formatDocContent(content: unknown): string {
  if (typeof content === 'string') return content
  if (content && typeof content === 'object') {
    const obj = content as Record<string, any>
    if (typeof obj.text === 'string') return obj.text
    if (typeof obj.content === 'string') return obj.content
    return JSON.stringify(obj, null, 2)
  }
  return ''
}

function downloadTextFile(filename: string, text: string) {
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `${filename.replace(/[^a-z0-9_\-]+/gi, '_')}.txt`
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

export default function DocumentsPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [searchParams, setSearchParams] = useSearchParams()
  const [activeTab, setActiveTab] = useState<SectionTab>(() => parseTab(searchParams.get('tab')))
  const [search, setSearch] = useState('')
  const [previewDoc, setPreviewDoc] = useState<{ title: string; subtitle?: string; text: string } | null>(null)

  useEffect(() => {
    setActiveTab(parseTab(searchParams.get('tab')))
  }, [searchParams])

  const switchTab = (tab: SectionTab) => {
    setActiveTab(tab)
    setSearchParams({ tab }, { replace: true })
  }

  const { data: coverLetters = [], isLoading: loadingLetters } = useQuery({
    queryKey: ['cover-letters'],
    queryFn: aiService.getCoverLetters,
  })

  const { data: documents = [], isLoading: loadingDocs } = useQuery({
    queryKey: ['documents'],
    queryFn: aiService.getDocuments,
  })

  const { data: tasks = [], isLoading: loadingTasks } = useQuery({
    queryKey: ['agent-tasks'],
    queryFn: aiService.getTasks,
  })

  const deleteCoverMutation = useMutation({
    mutationFn: (id: string) => aiService.deleteCoverLetter(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['cover-letters'] })
      queryClient.invalidateQueries({ queryKey: ['documents'] })
      toast.success('Cover letter removed')
    },
  })

  const q = search.trim().toLowerCase()

  const filteredCoverLetters = useMemo(
    () =>
      q
        ? coverLetters.filter(
            (cl) =>
              cl.title.toLowerCase().includes(q) ||
              (cl.company || '').toLowerCase().includes(q) ||
              (cl.job_title || '').toLowerCase().includes(q) ||
              cl.content.toLowerCase().includes(q)
          )
        : coverLetters,
    [coverLetters, q]
  )

  const filteredDocuments = useMemo(
    () =>
      q
        ? documents.filter((doc) => {
            const label = String(doc.document_type || doc.doc_type || '').replace(/_/g, ' ')
            return (
              doc.title.toLowerCase().includes(q) ||
              label.toLowerCase().includes(q) ||
              formatDocContent(doc.content).toLowerCase().includes(q)
            )
          })
        : documents,
    [documents, q]
  )

  const filteredTasks = useMemo(
    () =>
      q
        ? tasks.filter((task) => {
            const label = task.task_type.replace(/_/g, ' ')
            const outTitle = String((task.output_data as Record<string, any> | null)?.title || '')
            return label.toLowerCase().includes(q) || task.status.toLowerCase().includes(q) || outTitle.toLowerCase().includes(q)
          })
        : tasks,
    [tasks, q]
  )

  const quickActions = [
    { label: 'Ask AI Agent', desc: 'Open career chat', icon: Bot, to: '/app/agent' },
    { label: 'Analyze Resume', desc: 'Role-based ATS score', icon: FileText, to: '/app/resumes' },
    { label: 'Discover Jobs', desc: 'Find live English roles', icon: Briefcase, to: '/app/jobs' },
    { label: 'Interview Prep', desc: 'Practice questions', icon: MessageSquare, to: '/app/interview' },
  ]

  const tabs: Array<{ id: SectionTab; label: string; count: number; icon: typeof FileText }> = [
    { id: 'cover-letters', label: 'Cover Letters', count: coverLetters.length, icon: FileText },
    { id: 'documents', label: 'Generated Docs', count: documents.length, icon: FolderOpen },
    { id: 'tasks', label: 'AI Tasks', count: tasks.length, icon: ListChecks },
  ]

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white">Docs &amp; Tasks</h1>
          <p className="text-slate-400 text-sm mt-1">
            View, copy, and download your cover letters, AI-generated documents, and task history.
          </p>
        </div>
        <button
          onClick={() => navigate('/app/agent')}
          className="inline-flex items-center gap-2 self-start sm:self-auto px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold transition-colors"
        >
          <Bot className="w-4 h-4" /> Open AI Agent
        </button>
      </div>

      {/* Quick Actions Grid (replaces cramped Actions panel) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {quickActions.map((action) => {
          const Icon = action.icon
          return (
            <button
              key={action.label}
              onClick={() => navigate(action.to)}
              className="group flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/70 p-3.5 text-left hover:border-purple-500/40 hover:bg-slate-900 transition-all"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-purple-500/15 text-purple-400">
                  <Icon className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-white truncate">{action.label}</p>
                  <p className="text-[11px] text-slate-400 truncate">{action.desc}</p>
                </div>
              </div>
              <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-slate-500 group-hover:text-purple-400 transition-colors" />
            </button>
          )
        })}
      </div>

      {/* Tabs & Search */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-800 pb-4">
        <div className="flex flex-wrap gap-2">
          {tabs.map((tab) => {
            const Icon = tab.icon
            const active = activeTab === tab.id
            return (
              <button
                key={tab.id}
                onClick={() => switchTab(tab.id)}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition-all border ${
                  active
                    ? 'bg-purple-600 border-purple-500 text-white shadow-sm'
                    : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-purple-500/40 hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] ${
                    active ? 'bg-white/20 text-white' : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            )
          })}
        </div>

        <div className="relative w-full md:w-72">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-500" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter documents or tasks..."
            className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-purple-500"
          />
        </div>
      </div>

      {/* Tab Content */}
      {activeTab === 'cover-letters' && (
        loadingLetters ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[0, 1].map((i) => <div key={i} className="h-40 rounded-2xl bg-slate-900 border border-slate-800 animate-pulse" />)}
          </div>
        ) : filteredCoverLetters.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/40 p-12 text-center space-y-3">
            <FileText className="w-10 h-10 text-slate-600 mx-auto" />
            <p className="text-sm font-medium text-white">
              {q ? 'No matching cover letters' : 'No cover letters saved yet'}
            </p>
            <p className="text-xs text-slate-400 max-w-sm mx-auto">
              Open any job listing in Discover Jobs and click &ldquo;Cover Letter&rdquo; to generate and save one here.
            </p>
            {!q && (
              <button
                onClick={() => navigate('/app/jobs')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold"
              >
                Browse Jobs
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredCoverLetters.map((cl) => (
              <div
                key={cl.id}
                className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 flex flex-col gap-3 hover:border-slate-700 transition-colors"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-white leading-snug">{cl.title}</h3>
                    <div className="flex flex-wrap items-center gap-2 mt-1.5">
                      <span className="text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full bg-purple-500/15 text-purple-300 border border-purple-500/25 font-medium">
                        {cl.tone || 'professional'} tone
                      </span>
                      <span className="text-[11px] text-slate-500">{formatRelativeDate(cl.created_at)}</span>
                    </div>
                  </div>
                  <button
                    onClick={() => deleteCoverMutation.mutate(cl.id)}
                    className="p-1.5 rounded-lg text-slate-500 hover:text-red-400 hover:bg-slate-800 shrink-0 transition-colors"
                    title="Delete cover letter"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                <p className="text-xs text-slate-400 leading-relaxed line-clamp-3 flex-1">{cl.content}</p>

                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-800/80">
                  <button
                    onClick={() => setPreviewDoc({ title: cl.title, subtitle: `${cl.tone || 'professional'} tone`, text: cl.content })}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 transition-colors"
                  >
                    <Eye className="w-3.5 h-3.5 text-indigo-400" /> View
                  </button>
                  <button
                    onClick={() => {
                      navigator.clipboard.writeText(cl.content)
                      toast.success('Copied cover letter!')
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 transition-colors"
                  >
                    <Copy className="w-3.5 h-3.5 text-purple-400" /> Copy
                  </button>
                  <button
                    onClick={() => downloadTextFile(cl.title, cl.content)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/30 text-xs font-medium text-emerald-300 transition-colors ml-auto"
                  >
                    <Download className="w-3.5 h-3.5" /> Download .txt
                  </button>
                </div>
              </div>
            ))}
          </div>
        )
      )}

      {activeTab === 'documents' && (
        loadingDocs ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[0, 1].map((i) => <div key={i} className="h-36 rounded-2xl bg-slate-900 border border-slate-800 animate-pulse" />)}
          </div>
        ) : filteredDocuments.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/40 p-12 text-center space-y-3">
            <Sparkles className="w-10 h-10 text-slate-600 mx-auto" />
            <p className="text-sm font-medium text-white">
              {q ? 'No matching documents' : 'No AI documents generated yet'}
            </p>
            <p className="text-xs text-slate-400 max-w-sm mx-auto">
              Generate tailored resumes, cover letters, or interview prep guides to build your library.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredDocuments.map((doc) => {
              const rawType = String(doc.document_type || doc.doc_type || 'document')
              const label = rawType.replace(/_/g, ' ')
              const readableText = formatDocContent(doc.content)
              return (
                <div
                  key={doc.id}
                  className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 flex flex-col gap-3 hover:border-slate-700 transition-colors"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="text-sm font-semibold text-white truncate">{doc.title}</h3>
                      <p className="text-[11px] text-slate-500 mt-1">{formatRelativeDate(doc.created_at)}</p>
                    </div>
                    <span className="text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-300 border border-indigo-500/25 shrink-0 font-medium">
                      {label}
                    </span>
                  </div>

                  {readableText && (
                    <p className="text-xs text-slate-400 leading-relaxed line-clamp-3 flex-1">{readableText}</p>
                  )}

                  {readableText && (
                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-800/80">
                      <button
                        onClick={() => setPreviewDoc({ title: doc.title, subtitle: label, text: readableText })}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 transition-colors"
                      >
                        <Eye className="w-3.5 h-3.5 text-indigo-400" /> View
                      </button>
                      <button
                        onClick={() => {
                          navigator.clipboard.writeText(readableText)
                          toast.success('Copied to clipboard!')
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 transition-colors"
                      >
                        <Copy className="w-3.5 h-3.5 text-purple-400" /> Copy
                      </button>
                      <button
                        onClick={() => downloadTextFile(doc.title, readableText)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/30 text-xs font-medium text-emerald-300 transition-colors ml-auto"
                      >
                        <Download className="w-3.5 h-3.5" /> Download .txt
                      </button>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )
      )}

      {activeTab === 'tasks' && (
        loadingTasks ? (
          <div className="space-y-3">
            {[0, 1, 2].map((i) => <div key={i} className="h-20 rounded-2xl bg-slate-900 border border-slate-800 animate-pulse" />)}
          </div>
        ) : filteredTasks.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/40 p-12 text-center space-y-3">
            <ListChecks className="w-10 h-10 text-slate-600 mx-auto" />
            <p className="text-sm font-medium text-white">
              {q ? 'No matching AI tasks' : 'No AI tasks executed yet'}
            </p>
            <p className="text-xs text-slate-400 max-w-sm mx-auto">
              Every resume tailoring, cover letter, or interview prep run is logged here automatically.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredTasks.map((task) => {
              const outTitle = String((task.output_data as Record<string, any> | null)?.title || '')
              const isDone = task.status === 'completed'
              return (
                <div
                  key={task.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900/70 p-4 hover:border-slate-700 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                        isDone ? 'bg-emerald-500/15 text-emerald-400' : 'bg-amber-500/15 text-amber-400'
                      }`}
                    >
                      {isDone ? <CheckCircle2 className="w-4 h-4" /> : <Clock className="w-4 h-4" />}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-white capitalize">
                        {task.task_type.replace(/_/g, ' ')}
                      </p>
                      <p className="text-xs text-slate-400 truncate mt-0.5">
                        {outTitle || `Executed ${formatRelativeDate(task.created_at)}`}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0 self-end sm:self-center">
                    <span className="text-[11px] text-slate-500">{formatRelativeDate(task.created_at)}</span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium capitalize ${
                        isDone
                          ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/25'
                          : 'bg-amber-500/15 text-amber-300 border border-amber-500/25'
                      }`}
                    >
                      {task.status}
                    </span>
                  </div>
                </div>
              )
            })}
          </div>
        )
      )}

      {/* Full Preview Modal */}
      {previewDoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div className="w-full max-w-2xl rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl flex flex-col max-h-[85vh]">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
              <div className="min-w-0 pr-3">
                <h3 className="text-sm font-bold text-white truncate">{previewDoc.title}</h3>
                {previewDoc.subtitle && (
                  <p className="text-xs text-slate-400 capitalize mt-0.5">{previewDoc.subtitle}</p>
                )}
              </div>
              <button
                onClick={() => setPreviewDoc(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto flex-1">
              <pre className="whitespace-pre-wrap font-sans text-xs text-slate-200 leading-relaxed">
                {previewDoc.text}
              </pre>
            </div>
            <div className="flex items-center justify-end gap-2 px-5 py-3 border-t border-slate-800">
              <button
                onClick={() => {
                  navigator.clipboard.writeText(previewDoc.text)
                  toast.success('Copied to clipboard!')
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200"
              >
                <Copy className="w-3.5 h-3.5" /> Copy
              </button>
              <button
                onClick={() => downloadTextFile(previewDoc.title, previewDoc.text)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-xs font-medium text-white"
              >
                <Download className="w-3.5 h-3.5" /> Download .txt
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
