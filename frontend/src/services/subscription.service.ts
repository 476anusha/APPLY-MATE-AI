import api from './api'

export interface SubscriptionPlan {
  id: string
  db_id?: string
  name: string
  slug: string
  price_monthly: number
  price_yearly: number
  features: string[]
  limits: {
    resume_uploads: number
    ai_analyses: number
    cover_letters: number
    job_matches: number
  }
  recommended?: boolean
}

export interface MySubscription {
  id: string
  plan: SubscriptionPlan
  status: string
  usage: {
    resume_uploads: number
    ai_analyses: number
    cover_letters: number
    job_matches: number
  }
  period_start: string
  period_end: string
}

export const subscriptionService = {
  getPlans: async (): Promise<SubscriptionPlan[]> => {
    const response = await api.get<SubscriptionPlan[]>('/subscriptions/plans')
    return response.data
  },

  getMySubscription: async (): Promise<MySubscription> => {
    const response = await api.get<MySubscription>('/subscriptions/my-subscription')
    return response.data
  },

  upgradePlan: async (payload: {
    plan_id?: string
    plan_name?: string
    billing_cycle?: 'monthly' | 'yearly'
  }): Promise<{ message: string; demo: boolean; plan: SubscriptionPlan; status: string; usage: MySubscription['usage']; period_end: string }> => {
    const response = await api.post('/subscriptions/upgrade', payload)
    return response.data
  },
}
