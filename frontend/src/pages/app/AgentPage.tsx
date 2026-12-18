import { useState, useRef, useEffect } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Bot, Send, Plus, Loader2, Briefcase, FileText, Sparkles, MessageSquare, Trash2, CheckCircle2, Clock, Download, Copy, Eye, X } from 'lucide-react'
import { aiService } from '@/services/ai.service'
import { formatRelativeDate } from '@/utils/formatters'
import type { AIConversation, AIMessage } from '@/types'
import toast from '@/utils/toast'

const SUGGESTED_PROMPTS = [
  'Find Python developer jobs for freshers',
  'Analyze my resume and suggest improvements',
  'Generate a cover letter for a React developer role',
  'Prepare me for a technical interview',
  'What skills should I learn to get hired faster?',
  'Show me remote full-stack developer jobs',
]

export default function AgentPage() {
  const [searchParams] = useSearchParams()
  const queryClient = useQueryClient()
  const [activeConvId, setActiveConvId] = useState<string | null>(null)
  const [messages, setMessages] = useState<AIMessage[]>([])
  const [input, setInput] = useState('')
  const [isSending, setIsSending] = useState(false)
  const initialTabParam = searchParams.get('tab')
  const [rightTab, setRightTab] = useState<'actions' | 'docs' | 'tasks'>(
    initialTabParam === 'documents' || initialTabParam === 'docs'
      ? 'docs'
      : initialTabParam === 'tasks'
      ? 'tasks'
      : 'actions'
  )
  const [previewDoc, setPreviewDoc] = useState<{ title: string; subtitle?: string; text: string } | null>(null)
  const bottomRef = useRef<HTMLDivElement>(null)

  const { data: conversations, refetch: refetchConvs } = useQuery({
    queryKey: ['ai-conversations'],
    queryFn: aiService.getConversations,
  })

  const { data: coverLetters = [] } = useQuery({
    queryKey: ['cover-letters'],
    queryFn: aiService.getCoverLetters,
  })

  const { data: documents = [] } = useQuery({
    queryKey: ['documents'],
    queryFn: aiService.getDocuments,
  })

  const { data: tasks = [] } = useQuery({
    queryKey: ['agent-tasks'],
    queryFn: aiService.getTasks,
  })

  const deleteCoverMutation = useMutation({
    mutationFn: (id: string) => aiService.deleteCoverLetter(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['cover-letters'] })
      toast.success('Cover letter removed')
    },
  })

  useEffect(() => {
    const action = searchParams.get('action')
    const jobId = searchParams.get('jobId')
    const tabParam = searchParams.get('tab')
    if (tabParam === 'documents' || tabParam === 'docs') {
      setRightTab('docs')
    } else if (tabParam === 'tasks') {
      setRightTab('tasks')
    }
    if (action && jobId) {
      setInput(
        action === 'cover-letter'
          ? `Write a tailored cover letter for job ${jobId}`
          : `Help me tailor my resume for job ${jobId}`
      )
    }
  }, [searchParams])

  const formatDocContent = (content: unknown): string => {
    if (typeof content === 'string') return content
    if (content && typeof content === 'object') {
      const obj = content as Record<string, any>
      if (typeof obj.text === 'string') return obj.text
      if (typeof obj.content === 'string') return obj.content
      return JSON.stringify(obj, null, 2)
    }
    return ''
  }

  const downloadTextFile = (filename: string, text: string) => {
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

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  const startNewChat = () => {
    setActiveConvId(null)
    setMessages([])
  }

  const loadConversation = async (conv: AIConversation) => {
    setActiveConvId(conv.id)
    try {
      const msgs = await aiService.getMessages(conv.id)
      setMessages(msgs)
    } catch { setMessages([]) }
  }

  const sendMessage = async (text: string) => {
    if (!text.trim() || isSending) return
    const userMsg: AIMessage = { id: Date.now().toString(), role: 'user', content: text, created_at: new Date().toISOString() }
    setMessages(prev => [...prev, userMsg])
    setInput('')
    setIsSending(true)
    try {
      const res = await aiService.sendMessage(activeConvId, text)
      if (!activeConvId && res.conversation_id) { setActiveConvId(res.conversation_id); refetchConvs() }
      const asstMsg: AIMessage = { id: res.message.id, role: 'assistant', content: res.message.content, created_at: new Date().toISOString() }
      setMessages(prev => [...prev, asstMsg])
    } catch {
      setMessages(prev => [...prev, { id: Date.now().toString(), role: 'assistant', content: 'Sorry, I encountered an error. Please try again.', created_at: new Date().toISOString() }])
    } finally { setIsSending(false) }
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(input) }
  }

  return (
    <div className="flex h-[calc(100vh-10rem)] gap-0 -mx-4 md:-mx-8 overflow-hidden">
      {/* Left sidebar — conversations */}
      <div className="w-56 flex-shrink-0 border-r border-slate-800 flex flex-col bg-slate-900/50 hidden md:flex">
        <div className="p-3 border-b border-slate-800">
          <button onClick={startNewChat} className="w-full flex items-center gap-2 px-3 py-2 bg-purple-600 hover:bg-purple-500 text-white text-sm font-medium rounded-lg transition-colors">
            <Plus className="w-4 h-4" /> New Chat
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {conversations?.map(conv => (
            <button key={conv.id} onClick={() => loadConversation(conv)} className={`w-full text-left px-3 py-2 rounded-lg text-xs transition-colors ${activeConvId === conv.id ? 'bg-purple-600/20 text-purple-300' : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'}`}>
              <p className="truncate font-medium">{conv.title}</p>
              <p className="text-slate-500 mt-0.5">{formatRelativeDate(conv.created_at)}</p>
            </button>
          ))}
          {!conversations?.length && <p className="text-xs text-slate-600 text-center pt-4">No conversations yet</p>}
        </div>
      </div>

      {/* Main chat area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Chat header */}
        <div className="flex items-center gap-2 px-4 py-3 border-b border-slate-800 bg-slate-900/50">
          <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-purple-500 to-blue-500 flex items-center justify-center">
            <Bot className="w-4 h-4 text-white" />
          </div>
          <div>
            <p className="text-sm font-semibold text-white">ApplyMate AI Agent</p>
            <p className="text-xs text-green-400">● Online</p>
          </div>
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
          {messages.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full text-center">
              <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-purple-500/20 to-blue-500/20 flex items-center justify-center mb-4 border border-purple-500/20">
                <Sparkles className="w-8 h-8 text-purple-400" />
              </div>
              <h2 className="text-lg font-bold text-white mb-2">Your AI Career Assistant</h2>
              <p className="text-slate-400 text-sm mb-6 max-w-xs">Ask me anything about jobs, resumes, interviews, or career advice.</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 w-full max-w-sm">
                {SUGGESTED_PROMPTS.map(prompt => (
                  <button key={prompt} onClick={() => sendMessage(prompt)} className="text-left px-3 py-2.5 bg-slate-800 hover:bg-slate-700 border border-slate-700 hover:border-purple-500/50 rounded-lg text-xs text-slate-300 transition-all">
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map(msg => (
              <div key={msg.id} className={`flex gap-3 ${msg.role === 'user' ? 'flex-row-reverse' : ''}`}>
                <div className={`w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0 ${msg.role === 'user' ? 'bg-purple-600' : 'bg-gradient-to-br from-purple-500 to-blue-500'}`}>
                  {msg.role === 'user' ? <span className="text-xs font-bold text-white">U</span> : <Bot className="w-4 h-4 text-white" />}
                </div>
                <div className={`max-w-[75%] rounded-xl px-4 py-2.5 text-sm ${msg.role === 'user' ? 'bg-purple-600 text-white' : 'bg-slate-800 text-slate-200'}`}>
                  <div className="whitespace-pre-wrap leading-relaxed">{msg.content}</div>
                </div>
              </div>
            ))
          )}
          {isSending && (
            <div className="flex gap-3">
              <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-purple-500 to-blue-500 flex items-center justify-center">
                <Bot className="w-4 h-4 text-white" />
              </div>
              <div className="bg-slate-800 rounded-xl px-4 py-3 flex items-center gap-1">
                <span className="w-1.5 h-1.5 bg-slate-400 rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                <span className="w-1.5 h-1.5 bg-slate-400 rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                <span className="w-1.5 h-1.5 bg-slate-400 rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
              </div>
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {/* Input area */}
        <div className="p-3 border-t border-slate-800 bg-slate-900/50">
          <div className="flex gap-2 items-end bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 focus-within:border-purple-500 transition-colors">
            <textarea
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Ask anything… (Enter to send, Shift+Enter for new line)"
              rows={1}
              className="flex-1 bg-transparent text-white text-sm resize-none focus:outline-none placeholder:text-slate-500 max-h-32"
              style={{ minHeight: '24px' }}
            />
            <button
              onClick={() => sendMessage(input)}
              disabled={!input.trim() || isSending}
              className="flex-shrink-0 w-8 h-8 bg-purple-600 hover:bg-purple-500 disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-lg flex items-center justify-center transition-colors"
            >
              {isSending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
            </button>
          </div>
          <p className="text-xs text-slate-600 text-center mt-1.5">AI responses may be inaccurate. Always verify important information.</p>
        </div>
      </div>

      {/* Right panel — context, docs & agent tasks */}
      <div className="w-72 flex-shrink-0 border-l border-slate-800 hidden lg:flex flex-col bg-slate-900/50">
        <div className="flex border-b border-slate-800 p-2 gap-1">
          {([
            { id: 'actions', label: 'Actions' },
            { id: 'docs', label: `Docs (${coverLetters.length + documents.length})` },
            { id: 'tasks', label: `Tasks (${tasks.length})` },
          ] as const).map((t) => (
            <button
              key={t.id}
              onClick={() => setRightTab(t.id)}
              className={`flex-1 py-1.5 rounded-lg text-[11px] font-medium transition-colors ${
                rightTab === t.id ? 'bg-purple-600 text-white' : 'text-slate-400 hover:text-white hover:bg-slate-800'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {rightTab === 'actions' && (
            <>
              <div>
                <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">Quick Actions</p>
                <div className="space-y-1.5">
                  {[
                    { icon: <FileText className="w-3.5 h-3.5" />, label: 'Analyze Resume', prompt: 'Analyze my resume and give me improvement suggestions' },
                    { icon: <Briefcase className="w-3.5 h-3.5" />, label: 'Find Jobs', prompt: 'Find the best software developer jobs matching my skills' },
                    { icon: <MessageSquare className="w-3.5 h-3.5" />, label: 'Interview Prep', prompt: 'Help me prepare for a software engineering interview' },
                  ].map(a => (
                    <button key={a.label} onClick={() => sendMessage(a.prompt)} className="w-full flex items-center gap-2 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs transition-colors text-left">
                      {a.icon} {a.label}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">Tips</p>
                <ul className="space-y-1.5 text-xs text-slate-500">
                  <li>• Upload a resume for personalized advice</li>
                  <li>• Generate cover letters & tailored resumes from any Job page</li>
                  <li>• View all generated artifacts in the Docs & Tasks tabs</li>
                </ul>
              </div>
            </>
          )}

          {rightTab === 'docs' && (
            <div className="space-y-4">
              <div>
                <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">
                  Saved Cover Letters ({coverLetters.length})
                </p>
                {coverLetters.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    No cover letters yet. Open any job in Discover Jobs and click &ldquo;Cover Letter&rdquo; to generate & save one here.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {coverLetters.map((cl) => (
                      <div key={cl.id} className="rounded-lg border border-slate-800 bg-slate-800/50 p-2.5 space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-xs font-medium text-white leading-snug">{cl.title}</p>
                          <button
                            onClick={() => deleteCoverMutation.mutate(cl.id)}
                            className="text-slate-500 hover:text-red-400 shrink-0"
                            title="Delete cover letter"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <p className="text-[11px] text-slate-400 line-clamp-3">{cl.content}</p>
                        <div className="flex items-center gap-3 pt-0.5">
                          <button
                            onClick={() => setPreviewDoc({ title: cl.title, subtitle: `${cl.tone} tone`, text: cl.content })}
                            className="inline-flex items-center gap-1 text-[10px] text-indigo-300 hover:text-indigo-200"
                          >
                            <Eye className="w-3 h-3" /> View
                          </button>
                          <button
                            onClick={() => {
                              navigator.clipboard.writeText(cl.content)
                              toast.success('Copied cover letter!')
                            }}
                            className="inline-flex items-center gap-1 text-[10px] text-purple-400 hover:text-purple-300"
                          >
                            <Copy className="w-3 h-3" /> Copy
                          </button>
                          <button
                            onClick={() => downloadTextFile(cl.title, cl.content)}
                            className="inline-flex items-center gap-1 text-[10px] text-emerald-400 hover:text-emerald-300"
                          >
                            <Download className="w-3 h-3" /> Download
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">
                  Generated Documents ({documents.length})
                </p>
                {documents.length === 0 ? (
                  <p className="text-xs text-slate-500">No AI documents generated yet.</p>
                ) : (
                  <div className="space-y-2">
                    {documents.map((doc) => {
                      const rawType = String(doc.document_type || doc.doc_type || 'document')
                      const label = rawType.replace(/_/g, ' ')
                      const readableText = formatDocContent(doc.content)
                      return (
                        <div key={doc.id} className="rounded-lg border border-slate-800 bg-slate-800/40 p-2.5 space-y-1.5">
                          <div className="flex items-center justify-between gap-1">
                            <p className="text-xs font-medium text-slate-200 truncate">{doc.title}</p>
                            <span className="text-[10px] uppercase px-1.5 py-0.5 rounded bg-purple-500/15 text-purple-300 shrink-0">
                              {label}
                            </span>
                          </div>
                          <div className="flex items-center justify-between">
                            <p className="text-[10px] text-slate-500">{formatRelativeDate(doc.created_at)}</p>
                            {readableText && (
                              <div className="flex items-center gap-2">
                                <button
                                  onClick={() => setPreviewDoc({ title: doc.title, subtitle: label, text: readableText })}
                                  className="inline-flex items-center gap-1 text-[10px] text-indigo-300 hover:text-indigo-200"
                                >
                                  <Eye className="w-3 h-3" /> View
                                </button>
                                <button
                                  onClick={() => downloadTextFile(doc.title, readableText)}
                                  className="inline-flex items-center gap-1 text-[10px] text-emerald-400 hover:text-emerald-300"
                                >
                                  <Download className="w-3 h-3" /> Save
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {rightTab === 'tasks' && (
            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">AI Agent Task History</p>
              {tasks.length === 0 ? (
                <p className="text-xs text-slate-500">No AI tasks executed yet.</p>
              ) : (
                tasks.map((task) => (
                  <div key={task.id} className="rounded-lg border border-slate-800 bg-slate-800/40 p-2.5 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-white capitalize">
                        {task.task_type.replace(/_/g, ' ')}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[10px] text-emerald-400">
                        {task.status === 'completed' ? <CheckCircle2 className="w-3 h-3" /> : <Clock className="w-3 h-3" />}
                        {task.status}
                      </span>
                    </div>
                    <p className="text-[10px] text-slate-500">{formatRelativeDate(task.created_at)}</p>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>

      {previewDoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div className="w-full max-w-2xl rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl flex flex-col max-h-[85vh]">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
              <div>
                <h3 className="text-sm font-bold text-white">{previewDoc.title}</h3>
                {previewDoc.subtitle && <p className="text-xs text-slate-400 capitalize mt-0.5">{previewDoc.subtitle}</p>}
              </div>
              <button onClick={() => setPreviewDoc(null)} className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto flex-1">
              <pre className="whitespace-pre-wrap font-sans text-xs text-slate-200 leading-relaxed">{previewDoc.text}</pre>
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
