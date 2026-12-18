import api from './api'
import { Resume, ResumeAnalysisResponse } from '@/types'

export const resumeService = {
  async uploadResume(file: File, title: string, targetRole?: string): Promise<Resume> {
    const formData = new FormData()
    formData.append('file', file)
    formData.append('title', title)
    if (targetRole?.trim()) {
      formData.append('target_role', targetRole.trim())
    }

    const response = await api.post<Resume>('/resumes/upload', formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
    })
    return response.data
  },

  async getResumes(): Promise<Resume[]> {
    const response = await api.get<Resume[]>('/resumes')
    return response.data
  },

  async getResume(id: string): Promise<Resume> {
    const response = await api.get<Resume>(`/resumes/${id}`)
    return response.data
  },

  async deleteResume(id: string): Promise<{ success: boolean }> {
    const response = await api.delete<{ success: boolean }>(`/resumes/${id}`)
    return response.data
  },

  async analyzeResume(id: string, targetRole?: string, force = false): Promise<ResumeAnalysisResponse> {
    const response = await api.post<ResumeAnalysisResponse>(
      `/resumes/${id}/analyze`,
      targetRole?.trim() ? { target_role: targetRole.trim() } : {},
      {
        params: {
          force,
          ...(targetRole?.trim() ? { target_role: targetRole.trim() } : {}),
        },
      }
    )
    return response.data
  },

  async getResumeAnalysis(id: string): Promise<ResumeAnalysisResponse> {
    const response = await api.get<ResumeAnalysisResponse>(`/resumes/${id}/analysis`)
    return response.data
  },

  async setDefaultResume(id: string): Promise<Resume> {
    const response = await api.post<Resume>(`/resumes/${id}/set-default`)
    return response.data
  },

  async downloadResume(id: string, fallbackFileName: string): Promise<void> {
    const response = await api.get(`/resumes/${id}/download`, {
      responseType: 'blob',
    })
    const disposition = response.headers?.['content-disposition'] as string | undefined
    let fileName = fallbackFileName || 'resume.pdf'
    if (disposition) {
      const match = disposition.match(/filename="?([^"]+)"?/i)
      if (match?.[1]) {
        fileName = match[1]
      }
    }
    const rawContentType = response.headers?.['content-type']
    const contentType = typeof rawContentType === 'string' ? rawContentType : 'application/octet-stream'
    const blob = new Blob([response.data], {
      type: contentType,
    })
    const url = window.URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = fileName
    document.body.appendChild(link)
    link.click()
    link.remove()
    window.URL.revokeObjectURL(url)
  },
}
