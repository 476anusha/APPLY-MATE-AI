import api from './api'

export interface NotificationItem {
  id: string
  type: string
  title: string
  message: string
  is_read: boolean
  action_url?: string | null
  metadata?: Record<string, any> | null
  created_at: string
}

export const notificationService = {
  getNotifications: async (unreadOnly = false): Promise<NotificationItem[]> => {
    const response = await api.get<NotificationItem[]>('/notifications', {
      params: unreadOnly ? { unread_only: true } : undefined,
    })
    return response.data
  },

  markAsRead: async (id: string): Promise<void> => {
    await api.put(`/notifications/${id}/read`)
  },

  markAllRead: async (): Promise<void> => {
    await api.put('/notifications/read-all')
  },

  deleteNotification: async (id: string): Promise<void> => {
    await api.delete(`/notifications/${id}`)
  },

  clearAll: async (): Promise<void> => {
    await api.delete('/notifications/clear')
  },
}
