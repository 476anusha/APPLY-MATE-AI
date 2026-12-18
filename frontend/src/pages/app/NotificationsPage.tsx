import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  Bell,
  CheckCheck,
  Trash2,
  ExternalLink,
  Sparkles,
  Target,
  Briefcase,
  CreditCard,
  MessageSquare,
  Check,
  Inbox,
} from 'lucide-react'
import { notificationService, NotificationItem } from '@/services/notification.service'
import { PageHeader } from '@/components/shared/PageHeader'
import { cn } from '@/lib/utils'
import { formatDistanceToNow } from 'date-fns'
import toast from '@/utils/toast'

const TYPE_CONFIG: Record<string, { label: string; icon: React.ComponentType<{ className?: string }>; color: string }> = {
  welcome: {
    label: 'Welcome',
    icon: Sparkles,
    color: 'bg-purple-500/15 text-purple-400 border-purple-500/30',
  },
  job_match: {
    label: 'Job Match',
    icon: Target,
    color: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
  },
  task_complete: {
    label: 'AI Task',
    icon: Sparkles,
    color: 'bg-indigo-500/15 text-indigo-400 border-indigo-500/30',
  },
  interview_reminder: {
    label: 'Interview',
    icon: MessageSquare,
    color: 'bg-amber-500/15 text-amber-400 border-amber-500/30',
  },
  application: {
    label: 'Application',
    icon: Briefcase,
    color: 'bg-blue-500/15 text-blue-400 border-blue-500/30',
  },
  subscription: {
    label: 'Billing & Plan',
    icon: CreditCard,
    color: 'bg-pink-500/15 text-pink-400 border-pink-500/30',
  },
}

function getTypeStyle(type: string) {
  return (
    TYPE_CONFIG[type] || {
      label: 'Update',
      icon: Bell,
      color: 'bg-slate-700/40 text-slate-300 border-slate-600/40',
    }
  )
}

export default function NotificationsPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [filter, setFilter] = useState<'all' | 'unread'>('all')

  const { data: notifications = [], isLoading } = useQuery({
    queryKey: ['notifications'],
    queryFn: () => notificationService.getNotifications(false),
  })

  const markReadMutation = useMutation({
    mutationFn: (id: string) => notificationService.markAsRead(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] })
    },
  })

  const markAllReadMutation = useMutation({
    mutationFn: () => notificationService.markAllRead(),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] })
      toast.success('All notifications marked as read')
    },
  })

  const deleteMutation = useMutation({
    mutationFn: (id: string) => notificationService.deleteNotification(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] })
    },
  })

  const clearAllMutation = useMutation({
    mutationFn: () => notificationService.clearAll(),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] })
      toast.success('Cleared all notifications')
    },
  })

  const unreadCount = notifications.filter((n) => !n.is_read).length
  const visibleNotifications =
    filter === 'unread' ? notifications.filter((n) => !n.is_read) : notifications

  const handleOpenNotification = (item: NotificationItem) => {
    if (!item.is_read) {
      markReadMutation.mutate(item.id)
    }
    if (item.action_url) {
      navigate(item.action_url)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notifications"
        description={`Stay updated on AI resume analyses, job matches, application updates, and subscription activity (${unreadCount} unread).`}
        actions={
          <div className="flex items-center gap-2">
            {unreadCount > 0 && (
              <button
                onClick={() => markAllReadMutation.mutate()}
                disabled={markAllReadMutation.isPending}
                className="inline-flex items-center gap-2 rounded-xl bg-purple-600/20 hover:bg-purple-600/30 border border-purple-500/30 px-4 py-2 text-sm font-medium text-purple-200 transition-colors disabled:opacity-50"
              >
                <CheckCheck className="h-4 w-4" />
                Mark All Read
              </button>
            )}
            {notifications.length > 0 && (
              <button
                onClick={() => clearAllMutation.mutate()}
                disabled={clearAllMutation.isPending}
                className="inline-flex items-center gap-2 rounded-xl bg-slate-800 hover:bg-red-500/20 border border-slate-700 hover:border-red-500/30 px-3.5 py-2 text-sm font-medium text-slate-300 hover:text-red-300 transition-colors disabled:opacity-50"
              >
                <Trash2 className="h-4 w-4" />
                Clear All
              </button>
            )}
          </div>
        }
      />

      {/* Filter Tabs */}
      <div className="flex items-center justify-between gap-4 border-b border-slate-800 pb-3">
        <div className="flex items-center gap-2">
          <button
            onClick={() => setFilter('all')}
            className={cn(
              'rounded-lg px-3.5 py-1.5 text-sm font-medium transition-colors',
              filter === 'all'
                ? 'bg-purple-600 text-white'
                : 'bg-slate-900 text-slate-400 hover:bg-slate-800 hover:text-white'
            )}
          >
            All ({notifications.length})
          </button>
          <button
            onClick={() => setFilter('unread')}
            className={cn(
              'rounded-lg px-3.5 py-1.5 text-sm font-medium transition-colors',
              filter === 'unread'
                ? 'bg-purple-600 text-white'
                : 'bg-slate-900 text-slate-400 hover:bg-slate-800 hover:text-white'
            )}
          >
            Unread ({unreadCount})
          </button>
        </div>
      </div>

      {/* List */}
      {isLoading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-24 animate-pulse rounded-2xl bg-slate-900/70 border border-slate-800" />
          ))}
        </div>
      ) : visibleNotifications.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-800 bg-slate-900/40 py-16 text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-800 text-slate-400">
            <Inbox className="h-6 w-6" />
          </div>
          <h3 className="text-base font-semibold text-white">
            {filter === 'unread' ? 'No unread notifications' : 'No notifications yet'}
          </h3>
          <p className="mt-1 max-w-sm text-sm text-slate-400">
            {filter === 'unread'
              ? 'You have caught up on everything!'
              : 'Upload a resume, match jobs, or track applications to see live alerts here.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {visibleNotifications.map((item) => {
            const cfg = getTypeStyle(item.type)
            const Icon = cfg.icon
            const timeAgo = (() => {
              try {
                return formatDistanceToNow(new Date(item.created_at), { addSuffix: true })
              } catch {
                return 'recently'
              }
            })()

            return (
              <div
                key={item.id}
                className={cn(
                  'group flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border p-4 transition-all',
                  item.is_read
                    ? 'border-slate-800/80 bg-slate-900/40'
                    : 'border-purple-500/35 bg-purple-950/15 shadow-sm shadow-purple-500/5'
                )}
              >
                <div
                  onClick={() => handleOpenNotification(item)}
                  className={cn('flex items-start gap-4 flex-1', item.action_url && 'cursor-pointer')}
                >
                  <div className={cn('mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border', cfg.color)}>
                    <Icon className="h-5 w-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {!item.is_read && (
                        <span className="h-2 w-2 rounded-full bg-purple-400 shrink-0" />
                      )}
                      <h4 className="text-sm font-semibold text-white">{item.title}</h4>
                      <span className={cn('rounded-full border px-2 py-0.5 text-[10px] font-medium', cfg.color)}>
                        {cfg.label}
                      </span>
                      <span className="text-xs text-slate-500">{timeAgo}</span>
                    </div>
                    <p className="mt-1 text-sm text-slate-300">{item.message}</p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                  {item.action_url && (
                    <button
                      onClick={() => handleOpenNotification(item)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors"
                    >
                      Open
                      <ExternalLink className="h-3.5 w-3.5" />
                    </button>
                  )}
                  {!item.is_read && (
                    <button
                      onClick={() => markReadMutation.mutate(item.id)}
                      title="Mark as read"
                      className="rounded-lg bg-slate-800/80 hover:bg-emerald-500/20 p-2 text-slate-400 hover:text-emerald-300 transition-colors"
                    >
                      <Check className="h-4 w-4" />
                    </button>
                  )}
                  <button
                    onClick={() => deleteMutation.mutate(item.id)}
                    title="Delete notification"
                    className="rounded-lg bg-slate-800/80 hover:bg-red-500/20 p-2 text-slate-400 hover:text-red-300 transition-colors"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
