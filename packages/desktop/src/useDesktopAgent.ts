/**
 * useDesktopAgent — React hook bridging IPC events to React state.
 *
 * This is the desktop equivalent of extension's `useAgent` hook. It listens
 * to IPC events from the main process (statuschange/historychange/activity)
 * and exposes them as React state. The renderer never touches puppeteer or
 * Node directly — it only sends commands via `window.electronAPI`.
 */
import { useCallback, useEffect, useRef, useState } from 'react'

interface HistoryEvent {
  type: string
  stepIndex?: number
  reflection?: {
    evaluation_previous_goal?: string
    memory?: string
    next_goal?: string
  }
  action?: { name?: string; input?: unknown }
  content?: string
  message?: string
}

interface ActivityEvent {
  type: string
  tool?: string
  input?: unknown
  result?: unknown
}

interface TestReport {
  summary?: { total: number; passed: number; failed: number }
  tasks?: {
    name: string
    status: string
    steps?: { type?: string; status: string; instruction?: string; error?: string }[]
  }[]
}

export type AgentStatus = 'idle' | 'running' | 'completed' | 'error'

export function useDesktopAgent() {
  const [status, setStatus] = useState<AgentStatus>('idle')
  const [history, setHistory] = useState<HistoryEvent[]>([])
  const [activity, setActivity] = useState<ActivityEvent | null>(null)
  const [report, setReport] = useState<TestReport | null>(null)
  const [error, setError] = useState<string | null>(null)
  const cleanupRef = useRef<(() => void)[]>([])

  useEffect(() => {
    const api = window.electronAPI
    const cleanups = [
      api.onStatus((s) => {
        setStatus(s as AgentStatus)
        if (s === 'idle' || s === 'completed' || s === 'error') {
          setActivity(null)
        }
      }),
      api.onHistory((h) => setHistory(h as HistoryEvent[])),
      api.onActivity((a) => setActivity(a as ActivityEvent)),
      api.onReport((r) => setReport(r as TestReport)),
      api.onError((e) => {
        setError(e)
        setStatus('error')
      }),
    ]
    cleanupRef.current = cleanups
    return () => cleanups.forEach((fn) => fn())
  }, [])

  const run = useCallback(
    (yaml: string, llm: { baseURL: string; model: string; apiKey: string }) => {
      setStatus('running')
      setHistory([])
      setActivity(null)
      setReport(null)
      setError(null)
      void window.electronAPI.run(yaml, llm)
    },
    []
  )

  const stop = useCallback(() => {
    void window.electronAPI.stop()
  }, [])

  return { status, history, activity, report, error, run, stop }
}
