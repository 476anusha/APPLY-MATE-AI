import { useId } from 'react'
import { cn } from '@/lib/utils'

interface BrandLogoProps {
  showTagline?: boolean
  size?: 'sm' | 'md' | 'lg'
  className?: string
}

export function BrandLogo({
  showTagline = true,
  size = 'md',
  className,
}: BrandLogoProps) {
  const uid = useId().replace(/:/g, '')
  const bgGradId = `am-bg-${uid}`
  const strokeGradId = `am-stroke-${uid}`
  const starGradId = `am-star-${uid}`

  const iconSizes = {
    sm: 'h-8 w-8',
    md: 'h-9 w-9',
    lg: 'h-10 w-10',
  }

  const titleSizes = {
    sm: 'text-[15px]',
    md: 'text-[17px]',
    lg: 'text-xl',
  }

  return (
    <div className={cn('group inline-flex items-center gap-3 select-none', className)}>
      {/* Custom SVG Mark: Geometric "A" Trajectory + AI Spark */}
      <div
        className={cn(
          'relative flex shrink-0 items-center justify-center rounded-xl shadow-lg shadow-purple-600/25 ring-1 ring-white/15 transition-transform duration-200 group-hover:scale-[1.04]',
          iconSizes[size]
        )}
      >
        <svg
          viewBox="0 0 40 40"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="h-full w-full rounded-xl"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={bgGradId} x1="2" y1="2" x2="38" y2="38" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#9333EA" />
              <stop offset="52%" stopColor="#6366F1" />
              <stop offset="100%" stopColor="#3B82F6" />
            </linearGradient>
            <linearGradient id={strokeGradId} x1="10" y1="30" x2="29" y2="10" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.95" />
              <stop offset="100%" stopColor="#E0E7FF" />
            </linearGradient>
            <linearGradient id={starGradId} x1="25" y1="8" x2="33" y2="16" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FDE68A" />
              <stop offset="100%" stopColor="#F59E0B" />
            </linearGradient>
          </defs>

          {/* Squircle container */}
          <rect width="40" height="40" rx="11" fill={`url(#${bgGradId})`} />
          {/* Subtle inner top sheen */}
          <rect
            x="0.75"
            y="0.75"
            width="38.5"
            height="38.5"
            rx="10.25"
            stroke="#FFFFFF"
            strokeOpacity="0.24"
            strokeWidth="1.5"
          />

          {/* Stylized upward "A" career trajectory */}
          <path
            d="M11 29.5L18.45 12.2C18.92 11.1 20.48 11.1 20.95 12.2L26.2 24.4"
            stroke={`url(#${strokeGradId})`}
            strokeWidth="2.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Crossbar ascending arrow accent */}
          <path
            d="M14.3 23.2H22.2L28.5 29.5"
            stroke="#FFFFFF"
            strokeOpacity="0.92"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Crisp 4-point AI star at top-right */}
          <path
            d="M29.2 8.2L30.15 10.85L32.8 11.8L30.15 12.75L29.2 15.4L28.25 12.75L25.6 11.8L28.25 10.85L29.2 8.2Z"
            fill={`url(#${starGradId})`}
          />
        </svg>
      </div>

      {/* Wordmark */}
      <div className="flex flex-col justify-center">
        <div className={cn('flex items-center gap-1.5 font-extrabold tracking-tight leading-none', titleSizes[size])}>
          <span className="bg-gradient-to-r from-white via-slate-100 to-slate-200 bg-clip-text text-transparent">
            ApplyMate
          </span>
          <span className="rounded-md bg-gradient-to-r from-purple-500/25 to-indigo-500/25 border border-purple-400/35 px-1.5 py-0.5 text-[10px] font-bold tracking-wider uppercase text-purple-300">
            AI
          </span>
        </div>
        {showTagline && (
          <span className="mt-1 text-[10px] font-semibold tracking-[0.14em] uppercase text-slate-400 leading-none">
            Career Co-pilot
          </span>
        )}
      </div>
    </div>
  )
}
