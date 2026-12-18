import { useState, useEffect } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Loader2, User, Briefcase, CreditCard, Shield, Save, CheckCircle2, Sun, Moon, Monitor } from 'lucide-react'
import { useAuth } from '@/hooks/useAuth'
import { useTheme } from '@/hooks/useTheme'
import { profileService, UserProfileData } from '@/services/profile.service'
import { subscriptionService } from '@/services/subscription.service'
import toast from '@/utils/toast'

const TABS = [
  { id: 'profile', label: 'Profile', icon: User },
  { id: 'career', label: 'Career', icon: Briefcase },
  { id: 'subscription', label: 'Subscription', icon: CreditCard },
  { id: 'account', label: 'Account', icon: Shield },
]

export default function SettingsPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const tabParam = searchParams.get('tab')
  const [activeTab, setActiveTab] = useState(
    TABS.some((t) => t.id === tabParam) ? tabParam! : 'profile'
  )
  const { user } = useAuth()

  useEffect(() => {
    if (tabParam && TABS.some((t) => t.id === tabParam)) {
      setActiveTab(tabParam)
    }
  }, [tabParam])

  const handleTabChange = (tabId: string) => {
    setActiveTab(tabId)
    setSearchParams({ tab: tabId })
  }

  const { data: profile, isLoading: profileLoading } = useQuery({
    queryKey: ['profile'],
    queryFn: () => profileService.getProfile(),
  })

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Settings</h1>
        <p className="text-slate-400 text-sm mt-1">Manage your account, career profile, and subscription preferences</p>
      </div>

      {/* Tab nav */}
      <div className="flex gap-1 bg-slate-900 border border-slate-800 rounded-xl p-1">
        {TABS.map(tab => {
          const Icon = tab.icon
          return (
            <button
              key={tab.id}
              onClick={() => handleTabChange(tab.id)}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors flex-1 justify-center ${activeTab === tab.id ? 'bg-purple-600 text-white' : 'text-slate-400 hover:text-white hover:bg-slate-800'}`}
            >
              <Icon className="w-4 h-4 hidden sm:block" />
              <span>{tab.label}</span>
            </button>
          )
        })}
      </div>

      {/* Tab content */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-6">
        {activeTab === 'profile' && <ProfileTab user={user} profile={profile} isLoading={profileLoading} />}
        {activeTab === 'career' && <CareerTab profile={profile} isLoading={profileLoading} />}
        {activeTab === 'subscription' && <SubscriptionTab />}
        {activeTab === 'account' && <AccountTab />}
      </div>
    </div>
  )
}

function ProfileTab({ user, profile, isLoading }: { user: any; profile?: UserProfileData; isLoading: boolean }) {
  const queryClient = useQueryClient()
  const [name, setName] = useState(user?.full_name ?? '')
  const [phone, setPhone] = useState('')
  const [location, setLocation] = useState('')
  const [bio, setBio] = useState('')

  useEffect(() => {
    if (profile) {
      setName(profile.full_name ?? user?.full_name ?? '')
      setPhone(profile.phone ?? '')
      setLocation(profile.location ?? '')
      setBio(profile.bio ?? '')
    }
  }, [profile, user])

  const saveMutation = useMutation({
    mutationFn: () =>
      profileService.updateProfile({
        full_name: name || undefined,
        phone: phone || undefined,
        location: location || undefined,
        bio: bio || undefined,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['profile'] })
      toast.success('Profile updated!')
    },
    onError: () => toast.error('Failed to update profile'),
  })

  if (isLoading) {
    return <div className="flex items-center gap-2 py-8 text-slate-400 text-sm"><Loader2 className="w-4 h-4 animate-spin" /> Loading profile...</div>
  }

  return (
    <div className="space-y-5">
      <h2 className="text-base font-semibold text-white">Profile Information</h2>
      {/* Avatar */}
      <div className="flex items-center gap-4">
        <div className="w-16 h-16 rounded-full bg-gradient-to-br from-purple-500 to-blue-500 flex items-center justify-center text-white text-xl font-bold">
          {(name || user?.full_name || 'U').split(' ').map((n: string) => n[0]).join('').slice(0, 2).toUpperCase()}
        </div>
        <div>
          <p className="text-sm font-medium text-white">{name || user?.full_name || 'ApplyMate User'}</p>
          <p className="text-xs text-slate-400">{profile?.email || user?.email}</p>
        </div>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Field label="Full Name" value={name} onChange={setName} />
        <Field label="Email" value={profile?.email ?? user?.email ?? ''} onChange={() => {}} disabled />
        <Field label="Phone" value={phone} onChange={setPhone} placeholder="+91 9876543210" />
        <Field label="Location" value={location} onChange={setLocation} placeholder="Bangalore, India" />
      </div>
      <div>
        <label className="block text-sm font-medium text-slate-300 mb-1.5">Bio</label>
        <textarea value={bio} onChange={e => setBio(e.target.value)} rows={3} placeholder="A short description about yourself…" className="w-full px-4 py-2.5 bg-slate-800 border border-slate-700 rounded-lg text-white text-sm placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-purple-500 resize-none" />
      </div>
      <button
        onClick={() => saveMutation.mutate()}
        disabled={saveMutation.isPending}
        className="flex items-center gap-2 px-5 py-2 bg-purple-600 hover:bg-purple-500 text-white text-sm font-medium rounded-lg transition-colors disabled:opacity-60"
      >
        {saveMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
        {saveMutation.isPending ? 'Saving...' : 'Save Changes'}
      </button>
    </div>
  )
}

function CareerTab({ profile, isLoading }: { profile?: UserProfileData; isLoading: boolean }) {
  const queryClient = useQueryClient()
  const [expLevel, setExpLevel] = useState('')
  const [university, setUniversity] = useState('')
  const [gradYear, setGradYear] = useState('')
  const [expectedSalary, setExpectedSalary] = useState('')
  const [skills, setSkills] = useState('')
  const [preferredRoles, setPreferredRoles] = useState('')
  const [linkedin, setLinkedin] = useState('')
  const [github, setGithub] = useState('')
  const [portfolio, setPortfolio] = useState('')

  useEffect(() => {
    if (profile) {
      setExpLevel(profile.experience_level ?? '')
      setUniversity(profile.university ?? '')
      setGradYear(profile.graduation_year ?? '')
      setExpectedSalary(profile.expected_salary_min ? String(profile.expected_salary_min) : '')
      setSkills((profile.skills || []).join(', '))
      setPreferredRoles((profile.preferred_roles || []).join(', '))
      setLinkedin(profile.linkedin_url ?? '')
      setGithub(profile.github_url ?? '')
      setPortfolio(profile.portfolio_url ?? '')
    }
  }, [profile])

  const saveMutation = useMutation({
    mutationFn: () =>
      profileService.updateProfile({
        experience_level: expLevel || undefined,
        university: university || undefined,
        graduation_year: gradYear || undefined,
        expected_salary_min: expectedSalary ? Number(expectedSalary) : undefined,
        skills: skills.split(',').map((s) => s.trim()).filter(Boolean),
        preferred_roles: preferredRoles.split(',').map((s) => s.trim()).filter(Boolean),
        linkedin_url: linkedin || undefined,
        github_url: github || undefined,
        portfolio_url: portfolio || undefined,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['profile'] })
      toast.success('Career details saved!')
    },
    onError: () => toast.error('Failed to save career details'),
  })

  if (isLoading) {
    return <div className="flex items-center gap-2 py-8 text-slate-400 text-sm"><Loader2 className="w-4 h-4 animate-spin" /> Loading career profile...</div>
  }

  return (
    <div className="space-y-5">
      <h2 className="text-base font-semibold text-white">Career Information</h2>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium text-slate-300 mb-1.5">Experience Level</label>
          <select value={expLevel} onChange={e => setExpLevel(e.target.value)} className="w-full px-4 py-2.5 bg-slate-800 border border-slate-700 rounded-lg text-white text-sm focus:outline-none focus:ring-2 focus:ring-purple-500">
            <option value="">Select level</option>
            <option value="entry">Entry Level / Fresher</option>
            <option value="mid">Mid Level (2–5 years)</option>
            <option value="senior">Senior Level (5+ years)</option>
          </select>
        </div>
        <Field label="University" value={university} onChange={setUniversity} placeholder="e.g. IIT Delhi" />
        <Field label="Graduation Year" value={gradYear} onChange={setGradYear} placeholder="e.g. 2025" />
        <Field label="Expected Salary (₹ LPA)" value={expectedSalary} onChange={setExpectedSalary} placeholder="e.g. 10" type="number" />
      </div>
      <div>
        <label className="block text-sm font-medium text-slate-300 mb-1.5">Skills (comma-separated)</label>
        <input value={skills} onChange={e => setSkills(e.target.value)} placeholder="Python, React, SQL, AWS…" className="w-full px-4 py-2.5 bg-slate-800 border border-slate-700 rounded-lg text-white text-sm placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-purple-500" />
      </div>
      <div>
        <label className="block text-sm font-medium text-slate-300 mb-1.5">Preferred Roles (comma-separated)</label>
        <input value={preferredRoles} onChange={e => setPreferredRoles(e.target.value)} placeholder="Backend Engineer, Full Stack Developer…" className="w-full px-4 py-2.5 bg-slate-800 border border-slate-700 rounded-lg text-white text-sm placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-purple-500" />
      </div>
      <div className="grid grid-cols-1 gap-4">
        <Field label="LinkedIn URL" value={linkedin} onChange={setLinkedin} placeholder="https://linkedin.com/in/yourname" />
        <Field label="GitHub URL" value={github} onChange={setGithub} placeholder="https://github.com/yourname" />
        <Field label="Portfolio URL" value={portfolio} onChange={setPortfolio} placeholder="https://yoursite.com" />
      </div>
      <button
        onClick={() => saveMutation.mutate()}
        disabled={saveMutation.isPending}
        className="flex items-center gap-2 px-5 py-2 bg-purple-600 hover:bg-purple-500 text-white text-sm font-medium rounded-lg transition-colors disabled:opacity-60"
      >
        {saveMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
        {saveMutation.isPending ? 'Saving...' : 'Save Career Info'}
      </button>
    </div>
  )
}

function SubscriptionTab() {
  const queryClient = useQueryClient()

  const { data: plans = [], isLoading: plansLoading } = useQuery({
    queryKey: ['subscription-plans'],
    queryFn: () => subscriptionService.getPlans(),
  })

  const { data: mySub, isLoading: subLoading } = useQuery({
    queryKey: ['my-subscription'],
    queryFn: () => subscriptionService.getMySubscription(),
  })

  const upgradeMutation = useMutation({
    mutationFn: (planId: string) => subscriptionService.upgradePlan({ plan_id: planId, billing_cycle: 'monthly' }),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['my-subscription'] })
      queryClient.invalidateQueries({ queryKey: ['notifications'] })
      toast.success(res.message || 'Plan updated!')
    },
    onError: () => toast.error('Failed to change plan'),
  })

  if (plansLoading || subLoading) {
    return <div className="flex items-center gap-2 py-8 text-slate-400 text-sm"><Loader2 className="w-4 h-4 animate-spin" /> Loading subscription & usage...</div>
  }

  const currentSlug = mySub?.plan?.slug || 'free'
  const limits = mySub?.plan?.limits || { ai_analyses: 5, resume_uploads: 2, cover_letters: 3, job_matches: 10 }
  const usage = mySub?.usage || { ai_analyses: 0, resume_uploads: 0, cover_letters: 0, job_matches: 0 }

  const usageRows = [
    { label: 'AI Analyses', used: usage.ai_analyses, limit: limits.ai_analyses },
    { label: 'Resume Uploads', used: usage.resume_uploads, limit: limits.resume_uploads },
    { label: 'Cover Letters', used: usage.cover_letters, limit: limits.cover_letters },
    { label: 'Job Matches', used: usage.job_matches, limit: limits.job_matches },
  ]

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-semibold text-white">Subscription & Monthly Usage</h2>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-purple-500/15 border border-purple-500/30 px-3 py-1 text-xs font-medium text-purple-300">
          <CheckCircle2 className="w-3.5 h-3.5" />
          Active: {mySub?.plan?.name || 'Free'}
        </span>
      </div>
      <div className="p-3 bg-blue-900/20 border border-blue-800/30 rounded-lg text-xs text-blue-300">
        Demo billing mode is active — switching plans updates your database subscription immediately so you can test quota limits and usage meters.
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {plans.map(plan => {
          const isCurrent = plan.slug === currentSlug
          return (
            <div key={plan.id} className={`border rounded-xl p-4 space-y-3 ${plan.recommended ? 'border-purple-500 bg-purple-500/5' : 'border-slate-700 bg-slate-800/50'}`}>
              <div className="flex items-center justify-between">
                <h3 className="text-white font-semibold">{plan.name}</h3>
                {plan.recommended && <span className="text-[10px] bg-purple-500 text-white px-2 py-0.5 rounded-full">Recommended</span>}
              </div>
              <p className="text-purple-400 font-bold text-lg">
                {plan.price_monthly === 0 ? '₹0/mo' : `₹${plan.price_monthly}/mo`}
              </p>
              <ul className="space-y-1">
                {plan.features.map(f => (
                  <li key={f} className="text-xs text-slate-400 flex items-start gap-1.5">
                    <span className="text-green-400 mt-0.5">✓</span>{f}
                  </li>
                ))}
              </ul>
              {isCurrent ? (
                <span className="block text-center text-xs text-green-400 font-medium py-1.5 border border-green-800 rounded-lg">Current Plan</span>
              ) : (
                <button
                  onClick={() => upgradeMutation.mutate(plan.id)}
                  disabled={upgradeMutation.isPending}
                  className="w-full py-1.5 text-xs font-medium bg-purple-600 hover:bg-purple-500 text-white rounded-lg transition-colors disabled:opacity-50"
                >
                  {upgradeMutation.isPending ? 'Switching...' : `Switch to ${plan.name}`}
                </button>
              )}
            </div>
          )
        })}
      </div>
      <div>
        <h3 className="text-sm font-semibold text-white mb-3">Usage This Month</h3>
        <div className="space-y-3">
          {usageRows.map(u => {
            const isUnlimited = u.limit < 0
            const pct = isUnlimited ? Math.min(100, u.used * 10) : Math.min(100, (u.used / Math.max(1, u.limit)) * 100)
            return (
              <div key={u.label}>
                <div className="flex justify-between text-xs text-slate-400 mb-1">
                  <span>{u.label}</span>
                  <span>{u.used} / {isUnlimited ? 'Unlimited' : u.limit}</span>
                </div>
                <div className="h-2 bg-slate-800 rounded-full overflow-hidden">
                  <div className="h-full bg-gradient-to-r from-purple-500 to-indigo-500 rounded-full transition-all" style={{ width: `${pct}%` }} />
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

function AccountTab() {
  const { logout } = useAuth()
  const { theme, setTheme } = useTheme()
  const [showDelete, setShowDelete] = useState(false)
  const [currentPw, setCurrentPw] = useState('')
  const [newPw, setNewPw] = useState('')

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-base font-semibold text-white mb-1">Appearance & Theme</h2>
        <p className="text-xs text-slate-400 mb-3">Choose your preferred color mode across ApplyMate AI</p>
        <div className="grid grid-cols-3 gap-3">
          {[
            { id: 'light' as const, label: 'Light', desc: 'Clean bright canvas', icon: Sun },
            { id: 'dark' as const, label: 'Dark', desc: 'Deep midnight mode', icon: Moon },
            { id: 'system' as const, label: 'System', desc: 'Match OS setting', icon: Monitor },
          ].map((opt) => {
            const Icon = opt.icon
            const active = theme === opt.id
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setTheme(opt.id)
                  toast.success(`Theme switched to ${opt.label}`)
                }}
                className={`flex flex-col items-start gap-1.5 rounded-xl border p-3.5 text-left transition-all ${
                  active
                    ? 'border-purple-500 bg-purple-600/15 ring-1 ring-purple-500/40'
                    : 'border-slate-800 bg-slate-800/40 hover:border-slate-700'
                }`}
              >
                <Icon className={`w-4 h-4 ${active ? 'text-purple-400' : 'text-slate-400'}`} />
                <span className="text-sm font-semibold text-white">{opt.label}</span>
                <span className="text-[11px] text-slate-400">{opt.desc}</span>
              </button>
            )
          })}
        </div>
      </div>

      <div className="border-t border-slate-800 pt-6">
        <h2 className="text-base font-semibold text-white mb-4">Change Password</h2>
        <div className="space-y-3">
          <Field label="Current Password" value={currentPw} onChange={setCurrentPw} type="password" />
          <Field label="New Password" value={newPw} onChange={setNewPw} type="password" />
          <button className="flex items-center gap-2 px-5 py-2 bg-purple-600 hover:bg-purple-500 text-white text-sm font-medium rounded-lg transition-colors">
            <Save className="w-4 h-4" /> Update Password
          </button>
        </div>
      </div>
      <div className="border-t border-slate-800 pt-6">
        <h2 className="text-base font-semibold text-red-400 mb-2">Danger Zone</h2>
        <p className="text-sm text-slate-400 mb-4">Permanently delete your account and all data. This action cannot be undone.</p>
        {!showDelete ? (
          <button onClick={() => setShowDelete(true)} className="px-5 py-2 bg-red-900/30 hover:bg-red-900/50 border border-red-800 text-red-400 text-sm rounded-lg transition-colors">
            Delete Account
          </button>
        ) : (
          <div className="p-4 bg-red-900/20 border border-red-800 rounded-lg space-y-3">
            <p className="text-sm text-red-300 font-medium">Are you sure? This cannot be undone.</p>
            <div className="flex gap-2">
              <button onClick={() => setShowDelete(false)} className="px-4 py-1.5 bg-slate-800 text-slate-300 text-sm rounded-lg">Cancel</button>
              <button onClick={logout} className="px-4 py-1.5 bg-red-600 hover:bg-red-500 text-white text-sm rounded-lg">Yes, delete account</button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

function Field({ label, value, onChange, placeholder, disabled, type = 'text' }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string; disabled?: boolean; type?: string }) {
  return (
    <div>
      <label className="block text-sm font-medium text-slate-300 mb-1.5">{label}</label>
      <input
        type={type}
        value={value}
        onChange={e => onChange(e.target.value)}
        placeholder={placeholder}
        disabled={disabled}
        className="w-full px-4 py-2.5 bg-slate-800 border border-slate-700 rounded-lg text-white text-sm placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-purple-500 disabled:opacity-50 disabled:cursor-not-allowed"
      />
    </div>
  )
}
