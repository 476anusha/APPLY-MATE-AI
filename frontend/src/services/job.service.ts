import api from './api'
import { Job, JobSearchParams, JobMatchResponse, PaginatedResponse } from '@/types'

export interface JobProviderInfo {
  id: string
  name: string
  base_url: string
  is_active: boolean
  sync_interval_minutes: number
  last_sync_at?: string | null
}

export interface PersistedJobMatch {
  id: string
  job_id: string
  resume_id: string
  resume_title?: string | null
  target_role?: string | null
  job_title: string
  company: string
  overall_score: number
  skill_score: number
  experience_score: number
  education_score: number
  keyword_score: number
  matched_skills: string[]
  missing_skills: string[]
  recommendations: string[]
  explanation: string
  created_at: string
}

export const jobService = {
  async searchJobs(params?: JobSearchParams): Promise<PaginatedResponse<Job>> {
    const response = await api.get<PaginatedResponse<Job>>('/jobs', { params })
    return response.data
  },

  async getJob(id: string): Promise<Job> {
    const response = await api.get<Job>(`/jobs/${id}`)
    return response.data
  },

  async matchJob(jobId: string, resumeId?: string): Promise<JobMatchResponse> {
    const response = await api.post<JobMatchResponse>(`/jobs/${jobId}/match`, {
      resume_id: resumeId || null,
    })
    return response.data
  },

  async getProviders(): Promise<JobProviderInfo[]> {
    const response = await api.get<JobProviderInfo[]>('/jobs/providers')
    return response.data
  },

  async getJobMatches(): Promise<PersistedJobMatch[]> {
    const response = await api.get<PersistedJobMatch[]>('/jobs/matches')
    return response.data
  },

  async syncJobs(q?: string, location?: string): Promise<{ synced: Record<string, number>; total_fetched: number }> {
    const response = await api.post('/jobs/sync', null, {
      params: { q: q || undefined, location: location || undefined },
    })
    return response.data
  },
}
