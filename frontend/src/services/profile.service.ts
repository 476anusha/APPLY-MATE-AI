import api from './api'

export interface UserProfileData {
  id: string
  email: string
  full_name?: string | null
  phone?: string | null
  location?: string | null
  bio?: string | null
  education?: string | null
  university?: string | null
  graduation_year?: string | null
  experience_level?: string | null
  skills: string[]
  preferred_roles: string[]
  preferred_locations: string[]
  expected_salary_min?: number | null
  expected_salary_max?: number | null
  linkedin_url?: string | null
  github_url?: string | null
  portfolio_url?: string | null
  avatar_url?: string | null
}

export type ProfileUpdatePayload = Partial<Omit<UserProfileData, 'id' | 'email'>>

export const profileService = {
  getProfile: async (): Promise<UserProfileData> => {
    const response = await api.get<UserProfileData>('/profile')
    return response.data
  },

  updateProfile: async (data: ProfileUpdatePayload): Promise<UserProfileData> => {
    const response = await api.put<UserProfileData>('/profile', data)
    return response.data
  },
}
