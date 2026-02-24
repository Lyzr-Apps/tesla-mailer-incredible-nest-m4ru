'use client'

import React, { useState, useEffect, useCallback, useRef } from 'react'
import { callAIAgent } from '@/lib/aiAgent'
import {
  getSchedule,
  getScheduleLogs,
  pauseSchedule,
  resumeSchedule,
  updateScheduleMessage,
  cronToHuman,
  listSchedules,
} from '@/lib/scheduler'
import type { ExecutionLog } from '@/lib/scheduler'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Switch } from '@/components/ui/switch'
import { Skeleton } from '@/components/ui/skeleton'
import { Separator } from '@/components/ui/separator'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Label } from '@/components/ui/label'
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet'
import {
  RiSettings3Line,
  RiMailLine,
  RiTimeLine,
  RiArrowUpLine,
  RiArrowDownLine,
  RiCheckLine,
  RiCloseLine,
  RiPlayLine,
  RiPauseLine,
  RiRefreshLine,
  RiStockLine,
  RiMailSendLine,
  RiCalendarScheduleLine,
  RiHistoryLine,
} from 'react-icons/ri'
import { format, formatDistanceToNow } from 'date-fns'

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const AGENT_ID = '699d5a844a52035c3f0c9418'
const SCHEDULE_ID_INITIAL = '699d5a8b399dfadeac38f3f6'

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface AnalysisEntry {
  id: string
  current_price: string
  price_change: string
  percent_change: string
  days_high: string
  days_low: string
  volume: string
  sentiment: string
  email_sent: string
  timestamp: string
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function isPositiveChange(value: string | undefined): boolean {
  if (!value) return false
  const num = parseFloat(value.replace(/[^0-9.\-]/g, ''))
  return !isNaN(num) && num >= 0
}

function formatTimestamp(ts: string | undefined): string {
  if (!ts) return 'N/A'
  try {
    const d = new Date(ts)
    if (isNaN(d.getTime())) return ts
    return format(d, 'MMM dd, yyyy HH:mm')
  } catch {
    return ts
  }
}

function timeAgo(ts: string | undefined): string {
  if (!ts) return ''
  try {
    const d = new Date(ts)
    if (isNaN(d.getTime())) return ''
    return formatDistanceToNow(d, { addSuffix: true })
  } catch {
    return ''
  }
}

function renderMarkdown(text: string) {
  if (!text) return null
  return (
    <div className="space-y-2">
      {text.split('\n').map((line, i) => {
        if (line.startsWith('### '))
          return (
            <h4 key={i} className="font-medium text-sm mt-3 mb-1">
              {line.slice(4)}
            </h4>
          )
        if (line.startsWith('## '))
          return (
            <h3 key={i} className="font-medium text-base mt-3 mb-1">
              {line.slice(3)}
            </h3>
          )
        if (line.startsWith('# '))
          return (
            <h2 key={i} className="font-medium text-lg mt-4 mb-2">
              {line.slice(2)}
            </h2>
          )
        if (line.startsWith('- ') || line.startsWith('* '))
          return (
            <li key={i} className="ml-4 list-disc text-sm leading-relaxed">
              {formatInline(line.slice(2))}
            </li>
          )
        if (/^\d+\.\s/.test(line))
          return (
            <li key={i} className="ml-4 list-decimal text-sm leading-relaxed">
              {formatInline(line.replace(/^\d+\.\s/, ''))}
            </li>
          )
        if (!line.trim()) return <div key={i} className="h-1" />
        return (
          <p key={i} className="text-sm leading-relaxed">
            {formatInline(line)}
          </p>
        )
      })}
    </div>
  )
}

function formatInline(text: string) {
  const parts = text.split(/\*\*(.*?)\*\*/g)
  if (parts.length === 1) return text
  return parts.map((part, i) =>
    i % 2 === 1 ? (
      <strong key={i} className="font-medium">
        {part}
      </strong>
    ) : (
      part
    )
  )
}

// ---------------------------------------------------------------------------
// ErrorBoundary
// ---------------------------------------------------------------------------

class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; error: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props)
    this.state = { hasError: false, error: '' }
  }
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error: error.message }
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-background text-foreground">
          <div className="text-center p-8 max-w-md">
            <h2 className="text-xl font-medium mb-2">Something went wrong</h2>
            <p className="text-muted-foreground mb-4 text-sm">{this.state.error}</p>
            <button
              onClick={() => this.setState({ hasError: false, error: '' })}
              className="px-4 py-2 bg-primary text-primary-foreground text-sm tracking-wider uppercase"
            >
              Try again
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

// ---------------------------------------------------------------------------
// Sub-Components
// ---------------------------------------------------------------------------

function StatusDot({ active }: { active: boolean }) {
  return (
    <span
      className={`inline-block w-2 h-2 rounded-full mr-2 ${active ? 'bg-green-500' : 'bg-muted-foreground'}`}
    />
  )
}

function PriceChangeDisplay({
  change,
  large,
}: {
  change: string | undefined
  large?: boolean
}) {
  const positive = isPositiveChange(change)
  const color = positive ? 'text-green-700' : 'text-red-600'
  const Icon = positive ? RiArrowUpLine : RiArrowDownLine
  const sizeClass = large ? 'text-lg' : 'text-sm'

  return (
    <span className={`inline-flex items-center gap-1 ${color} ${sizeClass} font-light`}>
      <Icon className={large ? 'w-4 h-4' : 'w-3 h-3'} />
      {change ?? 'N/A'}
    </span>
  )
}

function HistoryCard({ entry }: { entry: AnalysisEntry }) {
  const positive = isPositiveChange(entry.price_change)
  const emailSent =
    entry.email_sent?.toLowerCase()?.includes('yes') ||
    entry.email_sent?.toLowerCase()?.includes('success') ||
    entry.email_sent?.toLowerCase()?.includes('sent')

  return (
    <div className="border border-border bg-card p-5 mb-3 transition-all duration-200 hover:shadow-sm">
      <div className="flex items-start justify-between mb-3">
        <div className="flex items-center gap-2 text-xs text-muted-foreground tracking-wider">
          <RiTimeLine className="w-3 h-3" />
          {formatTimestamp(entry.timestamp)}
        </div>
        <Badge
          variant="outline"
          className="text-[10px] tracking-widest uppercase font-light border-border"
        >
          {emailSent ? 'Sent' : (entry.email_sent ?? 'N/A')}
        </Badge>
      </div>
      <div className="flex items-baseline justify-between">
        <span className="font-serif text-xl font-light tracking-wide">
          {entry.current_price ?? 'N/A'}
        </span>
        <div className="flex items-center gap-4">
          <PriceChangeDisplay change={entry.price_change} />
          <span className={`text-sm font-light ${positive ? 'text-green-700' : 'text-red-600'}`}>
            {entry.percent_change ?? 'N/A'}
          </span>
        </div>
      </div>
      <div className="mt-3 flex items-center gap-6 text-xs text-muted-foreground">
        <span>H: {entry.days_high ?? 'N/A'}</span>
        <span>L: {entry.days_low ?? 'N/A'}</span>
        <span>Vol: {entry.volume ?? 'N/A'}</span>
      </div>
      {entry.sentiment && entry.sentiment !== 'N/A' && (
        <p className="mt-2 text-xs italic text-muted-foreground leading-relaxed">
          {entry.sentiment}
        </p>
      )}
    </div>
  )
}

function HistorySkeleton() {
  return (
    <div className="border border-border p-5 mb-3">
      <div className="flex items-start justify-between mb-3">
        <Skeleton className="h-3 w-36" />
        <Skeleton className="h-5 w-12" />
      </div>
      <div className="flex items-baseline justify-between">
        <Skeleton className="h-7 w-24" />
        <Skeleton className="h-4 w-20" />
      </div>
      <div className="mt-3 flex gap-6">
        <Skeleton className="h-3 w-16" />
        <Skeleton className="h-3 w-16" />
        <Skeleton className="h-3 w-20" />
      </div>
    </div>
  )
}

function LatestAnalysisSkeleton() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-10 w-32" />
      <Skeleton className="h-5 w-24" />
      <Separator />
      <div className="grid grid-cols-2 gap-4">
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-full" />
      </div>
      <Skeleton className="h-4 w-full" />
    </div>
  )
}

// ---------------------------------------------------------------------------
// Sample Data
// ---------------------------------------------------------------------------

function useSampleData() {
  const [samples] = useState<AnalysisEntry[]>(() => [
    {
      id: 's1',
      current_price: '$248.42',
      price_change: '+$3.17',
      percent_change: '+1.29%',
      days_high: '$250.10',
      days_low: '$244.85',
      volume: '72.3M',
      sentiment: 'Bullish momentum continues as EV market shows strong demand signals.',
      email_sent: 'Yes',
      timestamp: '2026-02-24T14:30:00Z',
    },
    {
      id: 's2',
      current_price: '$245.25',
      price_change: '-$1.80',
      percent_change: '-0.73%',
      days_high: '$247.90',
      days_low: '$243.10',
      volume: '65.1M',
      sentiment: 'Slight pullback amid profit-taking after recent rally. Support holds at $243.',
      email_sent: 'Yes',
      timestamp: '2026-02-24T14:20:00Z',
    },
    {
      id: 's3',
      current_price: '$247.05',
      price_change: '+$5.42',
      percent_change: '+2.24%',
      days_high: '$248.30',
      days_low: '$241.60',
      volume: '89.7M',
      sentiment: 'Strong rally driven by positive earnings guidance and Cybertruck delivery updates.',
      email_sent: 'Yes',
      timestamp: '2026-02-24T14:10:00Z',
    },
    {
      id: 's4',
      current_price: '$241.63',
      price_change: '-$0.52',
      percent_change: '-0.21%',
      days_high: '$243.40',
      days_low: '$240.15',
      volume: '58.2M',
      sentiment: 'Consolidation phase. Market awaits Fed decision and macro data.',
      email_sent: 'Yes',
      timestamp: '2026-02-24T14:00:00Z',
    },
  ])
  return samples
}

// ---------------------------------------------------------------------------
// Main Page
// ---------------------------------------------------------------------------

export default function Page() {
  // --- Core state ---
  const [recipientEmail, setRecipientEmail] = useState<string>('')
  const [emailInput, setEmailInput] = useState<string>('')
  const [emailSaved, setEmailSaved] = useState(false)
  const [emailError, setEmailError] = useState('')
  const [emailSaving, setEmailSaving] = useState(false)

  // --- Agent state ---
  const [isRunning, setIsRunning] = useState(false)
  const [error, setError] = useState('')
  const [successMessage, setSuccessMessage] = useState('')
  const [latestAnalysis, setLatestAnalysis] = useState<AnalysisEntry | null>(null)
  const [history, setHistory] = useState<AnalysisEntry[]>([])
  const [activeAgentId, setActiveAgentId] = useState<string | null>(null)

  // --- Schedule state ---
  const [scheduleId, setScheduleId] = useState<string>(SCHEDULE_ID_INITIAL)
  const [scheduleActive, setScheduleActive] = useState(false)
  const [nextRunTime, setNextRunTime] = useState<string | null>(null)
  const [executionLogs, setExecutionLogs] = useState<ExecutionLog[]>([])
  const [scheduleLoading, setScheduleLoading] = useState(true)
  const [scheduleToggling, setScheduleToggling] = useState(false)
  const [cronExpression, setCronExpression] = useState('*/10 * * * *')

  // --- UI state ---
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [sampleData, setSampleData] = useState(false)
  const [countdown, setCountdown] = useState<string>('')
  const [historyLoading, setHistoryLoading] = useState(true)

  // --- Sample data ---
  const sampleHistory = useSampleData()

  // --- Countdown timer ref ---
  const countdownRef = useRef<ReturnType<typeof setInterval> | null>(null)

  // --- Load email from localStorage on mount ---
  useEffect(() => {
    const savedEmail = localStorage.getItem('tsla_recipient_email')
    if (savedEmail) {
      setRecipientEmail(savedEmail)
      setEmailInput(savedEmail)
      setEmailSaved(true)
    }
  }, [])

  // --- Fetch schedule data on mount ---
  const loadScheduleData = useCallback(async () => {
    setScheduleLoading(true)
    try {
      const scheduleResult = await getSchedule(scheduleId)
      if (scheduleResult.success && scheduleResult.schedule) {
        setScheduleActive(scheduleResult.schedule.is_active)
        setNextRunTime(scheduleResult.schedule.next_run_time ?? null)
        setCronExpression(scheduleResult.schedule.cron_expression ?? '*/10 * * * *')
      }

      const logsResult = await getScheduleLogs(scheduleId, { limit: 20 })
      if (logsResult.success && Array.isArray(logsResult.executions)) {
        setExecutionLogs(logsResult.executions)
      }
    } catch (err) {
      console.error('Failed to fetch schedule data:', err)
    } finally {
      setScheduleLoading(false)
      setHistoryLoading(false)
    }
  }, [scheduleId])

  useEffect(() => {
    loadScheduleData()
  }, [loadScheduleData])

  // --- Countdown timer ---
  useEffect(() => {
    if (countdownRef.current) {
      clearInterval(countdownRef.current)
    }

    if (!scheduleActive || !nextRunTime) {
      setCountdown('')
      return
    }

    const updateCountdown = () => {
      const now = Date.now()
      const target = new Date(nextRunTime).getTime()
      const diff = target - now

      if (diff <= 0) {
        setCountdown('Running now...')
        return
      }

      const mins = Math.floor(diff / 60000)
      const secs = Math.floor((diff % 60000) / 1000)
      setCountdown(`${mins}m ${secs}s`)
    }

    updateCountdown()
    countdownRef.current = setInterval(updateCountdown, 1000)

    return () => {
      if (countdownRef.current) {
        clearInterval(countdownRef.current)
      }
    }
  }, [scheduleActive, nextRunTime])

  // --- Refresh schedule list after state changes ---
  const refreshSchedules = useCallback(async () => {
    try {
      const result = await listSchedules()
      if (result.success && Array.isArray(result.schedules)) {
        const current = result.schedules.find((s) => s.id === scheduleId)
        if (current) {
          setScheduleActive(current.is_active)
          setNextRunTime(current.next_run_time ?? null)
        }
      }
    } catch (err) {
      console.error('Failed to refresh schedules:', err)
    }
  }, [scheduleId])

  // --- Run Analysis Now ---
  const handleRunNow = useCallback(async () => {
    if (!recipientEmail) {
      setError('Please configure a recipient email in settings first.')
      return
    }
    setIsRunning(true)
    setError('')
    setSuccessMessage('')
    setActiveAgentId(AGENT_ID)

    try {
      const result = await callAIAgent(
        `Fetch the latest Tesla (TSLA) stock data and send an analysis email to ${recipientEmail}.`,
        AGENT_ID
      )

      if (result.success) {
        const data = result?.response?.result
        const analysisEntry: AnalysisEntry = {
          id: Date.now().toString(),
          current_price: data?.current_price ?? 'N/A',
          price_change: data?.price_change ?? 'N/A',
          percent_change: data?.percent_change ?? 'N/A',
          days_high: data?.days_high ?? 'N/A',
          days_low: data?.days_low ?? 'N/A',
          volume: data?.volume ?? 'N/A',
          sentiment: data?.sentiment ?? 'N/A',
          email_sent: data?.email_sent ?? 'N/A',
          timestamp: data?.timestamp ?? new Date().toISOString(),
        }
        setLatestAnalysis(analysisEntry)
        setHistory((prev) => [analysisEntry, ...prev])
        setSuccessMessage('Analysis complete. Email dispatched.')
      } else {
        setError(result?.response?.message || result?.error || 'Agent call failed.')
      }
    } catch (err: any) {
      setError(err?.message || 'An error occurred.')
    } finally {
      setIsRunning(false)
      setActiveAgentId(null)
    }
  }, [recipientEmail])

  // --- Toggle schedule ---
  const handleToggleSchedule = useCallback(
    async (checked: boolean) => {
      if (checked && !emailSaved) {
        setError('Please set and save a recipient email before activating the schedule.')
        return
      }
      setScheduleToggling(true)
      setError('')
      try {
        if (checked) {
          await resumeSchedule(scheduleId)
        } else {
          await pauseSchedule(scheduleId)
        }
        await refreshSchedules()
      } catch (err: any) {
        setError('Failed to update schedule: ' + (err?.message ?? 'Unknown error'))
      } finally {
        setScheduleToggling(false)
      }
    },
    [scheduleId, emailSaved, refreshSchedules]
  )

  // --- Save email ---
  const handleSaveEmail = useCallback(async () => {
    if (!emailInput || !emailInput.includes('@') || !emailInput.includes('.')) {
      setEmailError('Please enter a valid email address.')
      return
    }
    setEmailSaving(true)
    setEmailError('')
    try {
      const newMessage = `Fetch the latest Tesla (TSLA) stock data and send an analysis email to ${emailInput}.`
      const result = await updateScheduleMessage(scheduleId, newMessage)
      if (result.success) {
        setRecipientEmail(emailInput)
        localStorage.setItem('tsla_recipient_email', emailInput)
        setEmailSaved(true)
        if (result.newScheduleId) {
          setScheduleId(result.newScheduleId)
        }
        await refreshSchedules()
      } else {
        setEmailError(result.error || 'Failed to update schedule message.')
      }
    } catch (err: any) {
      setEmailError(err?.message || 'Failed to save email.')
    } finally {
      setEmailSaving(false)
    }
  }, [emailInput, scheduleId, refreshSchedules])

  // --- Derive display data ---
  const displayHistory = sampleData ? sampleHistory : history
  const displayLatest = sampleData ? sampleHistory[0] : latestAnalysis
  const successLogCount = Array.isArray(executionLogs)
    ? executionLogs.filter((l) => l?.success).length
    : 0
  const manualSentCount = history.filter(
    (h) =>
      h.email_sent?.toLowerCase()?.includes('yes') ||
      h.email_sent?.toLowerCase()?.includes('success') ||
      h.email_sent?.toLowerCase()?.includes('sent')
  ).length
  const totalEmailsSent = sampleData ? 4 : successLogCount + manualSentCount

  return (
    <ErrorBoundary>
      <div className="min-h-screen bg-background text-foreground font-sans">
        {/* ====== HEADER ====== */}
        <header className="sticky top-0 z-40 bg-background/95 backdrop-blur-sm border-b border-border">
          <div className="max-w-7xl mx-auto px-6 lg:px-10 py-4 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <RiStockLine className="w-5 h-5 text-primary" />
              <h1 className="font-serif text-lg font-light tracking-[0.2em] uppercase">
                Tesla Stock Analysis
              </h1>
            </div>

            <div className="hidden md:flex items-center gap-2">
              <Badge
                variant="outline"
                className="text-[10px] tracking-widest uppercase font-light border-border px-3 py-1"
              >
                <StatusDot active={scheduleActive} />
                {scheduleActive ? 'Active' : 'Paused'}
              </Badge>
            </div>

            <div className="flex items-center gap-5">
              <div className="flex items-center gap-2">
                <Label className="text-[10px] tracking-widest uppercase text-muted-foreground font-light cursor-pointer">
                  Sample Data
                </Label>
                <Switch checked={sampleData} onCheckedChange={setSampleData} />
              </div>
              <Sheet open={settingsOpen} onOpenChange={setSettingsOpen}>
                <SheetTrigger asChild>
                  <button className="p-2 text-muted-foreground hover:text-foreground transition-colors duration-200">
                    <RiSettings3Line className="w-5 h-5" />
                  </button>
                </SheetTrigger>
                <SheetContent className="bg-card border-border w-[380px] sm:w-[420px] overflow-y-auto">
                  <SheetHeader className="mb-6">
                    <SheetTitle className="font-serif font-light tracking-[0.15em] uppercase text-base">
                      Settings
                    </SheetTitle>
                  </SheetHeader>

                  {/* Email Configuration */}
                  <div className="space-y-4 mb-8">
                    <h3 className="text-[10px] tracking-widest uppercase text-muted-foreground font-medium flex items-center gap-2">
                      <RiMailLine className="w-3 h-3" />
                      Recipient Email
                    </h3>
                    <div className="space-y-3">
                      <Input
                        type="email"
                        placeholder="your@email.com"
                        value={emailInput}
                        onChange={(e) => {
                          setEmailInput(e.target.value)
                          setEmailError('')
                        }}
                        className="bg-background border-border text-sm font-light"
                      />
                      {emailError && (
                        <p className="text-xs text-destructive flex items-center gap-1">
                          <RiCloseLine className="w-3 h-3" />
                          {emailError}
                        </p>
                      )}
                      {emailSaved && !emailError && (
                        <p className="text-xs text-green-700 flex items-center gap-1">
                          <RiCheckLine className="w-3 h-3" />
                          Email saved and synced with schedule
                        </p>
                      )}
                      <Button
                        onClick={handleSaveEmail}
                        disabled={emailSaving || !emailInput}
                        className="w-full uppercase tracking-widest text-xs font-light bg-primary text-primary-foreground hover:bg-primary/90"
                      >
                        {emailSaving ? (
                          <span className="flex items-center gap-2">
                            <RiRefreshLine className="w-3 h-3 animate-spin" />
                            Saving...
                          </span>
                        ) : (
                          'Save Email'
                        )}
                      </Button>
                    </div>
                  </div>

                  <Separator className="my-6" />

                  {/* Schedule Management */}
                  <div className="space-y-4 mb-8">
                    <h3 className="text-[10px] tracking-widest uppercase text-muted-foreground font-medium flex items-center gap-2">
                      <RiCalendarScheduleLine className="w-3 h-3" />
                      Schedule Management
                    </h3>
                    <div className="space-y-3">
                      <div className="flex items-center justify-between py-2">
                        <span className="text-sm font-light">Status</span>
                        <Badge
                          variant="outline"
                          className="text-[10px] tracking-widest uppercase font-light border-border"
                        >
                          <StatusDot active={scheduleActive} />
                          {scheduleActive ? 'Active' : 'Paused'}
                        </Badge>
                      </div>
                      <div className="flex items-center justify-between py-2">
                        <span className="text-sm font-light">Frequency</span>
                        <span className="text-sm text-muted-foreground font-light">
                          {cronToHuman(cronExpression)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between py-2">
                        <span className="text-sm font-light">Timezone</span>
                        <span className="text-sm text-muted-foreground font-light">UTC</span>
                      </div>
                      {scheduleActive && nextRunTime && (
                        <div className="flex items-center justify-between py-2">
                          <span className="text-sm font-light">Next Run</span>
                          <span className="text-sm text-muted-foreground font-light">
                            {countdown || formatTimestamp(nextRunTime)}
                          </span>
                        </div>
                      )}
                      <div className="flex items-center justify-between py-3">
                        <span className="text-sm font-light">Schedule</span>
                        <Switch
                          checked={scheduleActive}
                          onCheckedChange={handleToggleSchedule}
                          disabled={scheduleToggling || scheduleLoading}
                        />
                      </div>
                      {!emailSaved && (
                        <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 p-3 leading-relaxed">
                          Save a recipient email above before activating the schedule.
                        </p>
                      )}
                    </div>
                  </div>

                  <Separator className="my-6" />

                  {/* Execution History */}
                  <div className="space-y-4">
                    <h3 className="text-[10px] tracking-widest uppercase text-muted-foreground font-medium flex items-center gap-2">
                      <RiHistoryLine className="w-3 h-3" />
                      Recent Executions
                    </h3>
                    {Array.isArray(executionLogs) && executionLogs.length > 0 ? (
                      <div className="space-y-2 max-h-64 overflow-y-auto">
                        {executionLogs.slice(0, 10).map((log, idx) => (
                          <div
                            key={log?.id ?? idx}
                            className="flex items-center justify-between py-2 px-3 border border-border text-xs"
                          >
                            <span className="text-muted-foreground font-light">
                              {formatTimestamp(log?.executed_at)}
                            </span>
                            <Badge
                              variant="outline"
                              className={`text-[9px] tracking-wider uppercase font-light ${log?.success ? 'border-green-300 text-green-700' : 'border-red-300 text-red-600'}`}
                            >
                              {log?.success ? 'Success' : 'Failed'}
                            </Badge>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-muted-foreground font-light leading-relaxed">
                        No execution logs available yet.
                      </p>
                    )}
                  </div>

                  <Separator className="my-6" />

                  {/* Agent Info */}
                  <div className="space-y-3">
                    <h3 className="text-[10px] tracking-widest uppercase text-muted-foreground font-medium">
                      Agent Info
                    </h3>
                    <div className="border border-border p-4 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs text-muted-foreground font-light">Name</span>
                        <span className="text-xs font-light">Tesla Stock Analyst Agent</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-xs text-muted-foreground font-light">Provider</span>
                        <span className="text-xs font-light">Perplexity (sonar-pro)</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-xs text-muted-foreground font-light">Status</span>
                        <span className="text-xs font-light flex items-center gap-1">
                          <StatusDot active={activeAgentId !== AGENT_ID} />
                          {activeAgentId === AGENT_ID ? 'Processing...' : 'Ready'}
                        </span>
                      </div>
                    </div>
                  </div>
                </SheetContent>
              </Sheet>
            </div>
          </div>
        </header>

        {/* ====== MAIN CONTENT ====== */}
        <main className="max-w-7xl mx-auto px-6 lg:px-10 py-8">
          {/* Error / Success Messages */}
          {error && (
            <div className="mb-6 border border-red-200 bg-red-50 p-4 flex items-start gap-3">
              <RiCloseLine className="w-4 h-4 text-red-600 mt-0.5 flex-shrink-0" />
              <p className="text-sm text-red-700 font-light leading-relaxed">{error}</p>
              <button
                onClick={() => setError('')}
                className="ml-auto text-red-400 hover:text-red-600"
              >
                <RiCloseLine className="w-4 h-4" />
              </button>
            </div>
          )}
          {successMessage && (
            <div className="mb-6 border border-green-200 bg-green-50 p-4 flex items-start gap-3">
              <RiCheckLine className="w-4 h-4 text-green-700 mt-0.5 flex-shrink-0" />
              <p className="text-sm text-green-800 font-light leading-relaxed">{successMessage}</p>
              <button
                onClick={() => setSuccessMessage('')}
                className="ml-auto text-green-400 hover:text-green-600"
              >
                <RiCloseLine className="w-4 h-4" />
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-5 gap-8">
            {/* ====== LEFT COLUMN: History (3/5) ====== */}
            <div className="lg:col-span-3">
              <div className="flex items-center justify-between mb-6">
                <h2 className="font-serif text-sm font-light tracking-[0.2em] uppercase">
                  Analysis History
                </h2>
                <Badge
                  variant="outline"
                  className="text-[10px] tracking-widest uppercase font-light border-border"
                >
                  {displayHistory.length} {displayHistory.length === 1 ? 'entry' : 'entries'}
                </Badge>
              </div>

              <ScrollArea className="h-[calc(100vh-220px)]">
                {historyLoading && !sampleData ? (
                  <div>
                    <HistorySkeleton />
                    <HistorySkeleton />
                    <HistorySkeleton />
                  </div>
                ) : displayHistory.length > 0 ? (
                  displayHistory.map((entry) => (
                    <HistoryCard key={entry.id} entry={entry} />
                  ))
                ) : (
                  <div className="border border-border border-dashed p-12 text-center">
                    <RiStockLine className="w-8 h-8 text-muted-foreground mx-auto mb-4" />
                    <p className="text-sm text-muted-foreground font-light leading-relaxed mb-2">
                      No analyses yet.
                    </p>
                    <p className="text-xs text-muted-foreground font-light leading-relaxed">
                      Click &quot;Run Analysis&quot; to get started, or enable sample data to preview.
                    </p>
                  </div>
                )}
              </ScrollArea>
            </div>

            {/* ====== RIGHT COLUMN: Status & Actions (2/5) ====== */}
            <div className="lg:col-span-2 space-y-6">
              {/* Schedule Status Card */}
              <Card className="border-border shadow-sm bg-card">
                <CardHeader className="pb-3">
                  <CardTitle className="font-serif text-xs font-light tracking-[0.2em] uppercase text-muted-foreground flex items-center gap-2">
                    <RiCalendarScheduleLine className="w-3.5 h-3.5" />
                    Schedule Status
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {scheduleLoading ? (
                    <div className="space-y-3">
                      <Skeleton className="h-4 w-24" />
                      <Skeleton className="h-4 w-32" />
                      <Skeleton className="h-4 w-20" />
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs text-muted-foreground font-light tracking-wider uppercase">Status</span>
                        <Badge
                          variant={scheduleActive ? 'default' : 'outline'}
                          className={`text-[10px] tracking-widest uppercase font-light ${scheduleActive ? 'bg-green-700 text-white border-green-700' : 'border-border'}`}
                        >
                          {scheduleActive ? 'Active' : 'Paused'}
                        </Badge>
                      </div>
                      {scheduleActive && countdown && (
                        <div className="flex items-center justify-between">
                          <span className="text-xs text-muted-foreground font-light tracking-wider uppercase">Next Run</span>
                          <span className="text-sm font-light tabular-nums">{countdown}</span>
                        </div>
                      )}
                      <div className="flex items-center justify-between">
                        <span className="text-xs text-muted-foreground font-light tracking-wider uppercase">Frequency</span>
                        <span className="text-xs text-muted-foreground font-light">{cronToHuman(cronExpression)}</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-xs text-muted-foreground font-light tracking-wider uppercase">Emails Sent</span>
                        <span className="text-sm font-light">{totalEmailsSent}</span>
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Latest Analysis Card */}
              <Card className="border-border shadow-sm bg-card">
                <CardHeader className="pb-3">
                  <CardTitle className="font-serif text-xs font-light tracking-[0.2em] uppercase text-muted-foreground flex items-center gap-2">
                    <RiStockLine className="w-3.5 h-3.5" />
                    Latest Analysis
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {isRunning ? (
                    <LatestAnalysisSkeleton />
                  ) : displayLatest ? (
                    <div className="space-y-4">
                      <div>
                        <span className="font-serif text-3xl font-light tracking-wide block">
                          {displayLatest.current_price ?? 'N/A'}
                        </span>
                        <div className="flex items-center gap-3 mt-1">
                          <PriceChangeDisplay change={displayLatest.price_change} large />
                          <span className={`text-sm font-light ${isPositiveChange(displayLatest.percent_change) ? 'text-green-700' : 'text-red-600'}`}>
                            {displayLatest.percent_change ?? 'N/A'}
                          </span>
                        </div>
                      </div>

                      <Separator />

                      <div className="grid grid-cols-2 gap-y-3 gap-x-6">
                        <div>
                          <span className="text-[10px] tracking-widest uppercase text-muted-foreground font-light block mb-0.5">Day High</span>
                          <span className="text-sm font-light">{displayLatest.days_high ?? 'N/A'}</span>
                        </div>
                        <div>
                          <span className="text-[10px] tracking-widest uppercase text-muted-foreground font-light block mb-0.5">Day Low</span>
                          <span className="text-sm font-light">{displayLatest.days_low ?? 'N/A'}</span>
                        </div>
                        <div>
                          <span className="text-[10px] tracking-widest uppercase text-muted-foreground font-light block mb-0.5">Volume</span>
                          <span className="text-sm font-light">{displayLatest.volume ?? 'N/A'}</span>
                        </div>
                        <div>
                          <span className="text-[10px] tracking-widest uppercase text-muted-foreground font-light block mb-0.5">Email</span>
                          <span className="text-sm font-light flex items-center gap-1">
                            {displayLatest.email_sent?.toLowerCase()?.includes('yes') ||
                            displayLatest.email_sent?.toLowerCase()?.includes('success') ||
                            displayLatest.email_sent?.toLowerCase()?.includes('sent') ? (
                              <>
                                <RiCheckLine className="w-3 h-3 text-green-700" />
                                Sent
                              </>
                            ) : (
                              displayLatest.email_sent ?? 'N/A'
                            )}
                          </span>
                        </div>
                      </div>

                      {displayLatest.sentiment && displayLatest.sentiment !== 'N/A' && (
                        <>
                          <Separator />
                          <div>
                            <span className="text-[10px] tracking-widest uppercase text-muted-foreground font-light block mb-1">Sentiment</span>
                            <p className="text-sm font-light italic leading-relaxed text-muted-foreground">
                              {displayLatest.sentiment}
                            </p>
                          </div>
                        </>
                      )}

                      <div className="flex items-center gap-1 text-xs text-muted-foreground font-light pt-1">
                        <RiTimeLine className="w-3 h-3" />
                        {formatTimestamp(displayLatest.timestamp)}
                        {displayLatest.timestamp && (
                          <span className="ml-1">({timeAgo(displayLatest.timestamp)})</span>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="py-6 text-center">
                      <p className="text-sm text-muted-foreground font-light leading-relaxed">
                        No analysis data yet.
                      </p>
                      <p className="text-xs text-muted-foreground font-light mt-1 leading-relaxed">
                        Run an analysis or activate the schedule.
                      </p>
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Run Analysis Button */}
              <Button
                onClick={handleRunNow}
                disabled={isRunning}
                className="w-full h-12 uppercase tracking-[0.15em] text-xs font-light bg-primary text-primary-foreground hover:bg-primary/90 shadow-sm transition-all duration-200"
              >
                {isRunning ? (
                  <span className="flex items-center gap-2">
                    <RiRefreshLine className="w-4 h-4 animate-spin" />
                    Analyzing...
                  </span>
                ) : (
                  <span className="flex items-center gap-2">
                    <RiPlayLine className="w-4 h-4" />
                    Run Analysis
                  </span>
                )}
              </Button>

              {!emailSaved && (
                <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 p-3 font-light leading-relaxed flex items-start gap-2">
                  <RiMailSendLine className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" />
                  Set a recipient email in settings to enable email delivery and schedule activation.
                </p>
              )}

              {/* Schedule Toggle */}
              <Card className="border-border shadow-sm bg-card">
                <CardContent className="py-4 px-5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      {scheduleActive ? (
                        <RiPlayLine className="w-4 h-4 text-green-700" />
                      ) : (
                        <RiPauseLine className="w-4 h-4 text-muted-foreground" />
                      )}
                      <div>
                        <span className="text-[10px] tracking-[0.2em] uppercase font-medium block">Schedule</span>
                        <span className="text-xs text-muted-foreground font-light">
                          {scheduleActive ? 'Running every 10 minutes' : 'Currently paused'}
                        </span>
                      </div>
                    </div>
                    <Switch
                      checked={scheduleActive}
                      onCheckedChange={handleToggleSchedule}
                      disabled={scheduleToggling || scheduleLoading}
                    />
                  </div>
                  {!emailSaved && (
                    <p className="text-xs text-amber-700 mt-3 font-light leading-relaxed">
                      Save a recipient email before activating the schedule.
                    </p>
                  )}
                </CardContent>
              </Card>

              {/* Recipient Email Quick Display */}
              {recipientEmail && (
                <div className="border border-border p-4 flex items-center gap-3">
                  <RiMailLine className="w-4 h-4 text-muted-foreground flex-shrink-0" />
                  <div className="min-w-0 flex-1">
                    <span className="text-[10px] tracking-widest uppercase text-muted-foreground font-light block">Delivering to</span>
                    <span className="text-sm font-light truncate block">{recipientEmail}</span>
                  </div>
                  <button
                    onClick={() => setSettingsOpen(true)}
                    className="text-xs text-primary font-light tracking-wider uppercase hover:underline flex-shrink-0"
                  >
                    Edit
                  </button>
                </div>
              )}

              {/* Agent Info Mini */}
              <div className="border border-border p-4 space-y-2">
                <h3 className="text-[10px] tracking-widest uppercase text-muted-foreground font-medium mb-2">Powered By</h3>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-light">Tesla Stock Analyst Agent</span>
                  <span className="text-xs text-muted-foreground font-light flex items-center gap-1">
                    <StatusDot active={activeAgentId !== AGENT_ID} />
                    {activeAgentId === AGENT_ID ? 'Active' : 'Ready'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-xs text-muted-foreground font-light">Perplexity sonar-pro</span>
                  <span className="text-xs text-muted-foreground font-light">Real-time search</span>
                </div>
              </div>
            </div>
          </div>
        </main>
      </div>
    </ErrorBoundary>
  )
}
