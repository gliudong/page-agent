/**
 * Root component — batch task manager layout.
 *
 * Left: TaskList sidebar (saved tasks + live status during batch runs).
 * Right: selected task detail (YAML editor + progress + report).
 * Top: batch controls (run all / stop / stopOnError).
 * Bottom: collapsible LLM + Chrome config.
 */
import { useEffect, useState } from 'react'

import { BatchControls } from './BatchControls'
import { ConfigSection } from './ConfigSection'
import { ProgressPanel } from './ProgressPanel'
import { ReportView } from './ReportView'
import { TaskList } from './TaskList'
import { YamlEditor } from './YamlEditor'
import { useBatch } from './useBatch'

const DEFAULT_NEW_TASK_YAML = `web:
  url: https://cn.bing.com/
tasks:
  - name: New Task
    flow:
      - aiWaitFor: 页面已加载
        timeout: 10000
      - aiTap: 第一个链接
`

export function App() {
  const batch = useBatch()
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [llmConfig, setLlmConfig] = useState({ baseURL: '', model: '', apiKey: '' })
  const [chromePath, setChromePath] = useState('')
  const [configExpanded, setConfigExpanded] = useState(false)

  // Load config on mount
  useEffect(() => {
    void window.electronAPI.getLlmConfig().then((cfg) => {
      if (cfg.baseURL || cfg.model) setLlmConfig(cfg)
    })
    void window.electronAPI.getChromePath().then((path) => {
      if (path) setChromePath(path)
    })
  }, [])

  // Auto-select first task
  useEffect(() => {
    if (!selectedId && batch.tasks.length > 0) {
      setSelectedId(batch.tasks[0].id)
    }
  }, [batch.tasks, selectedId])

  const selectedTask = batch.tasks.find((t) => t.id === selectedId) ?? null
  const selectedState = selectedId ? batch.taskStates[selectedId] : undefined

  const handleAddTask = async () => {
    await batch.addTask(`Task ${batch.tasks.length + 1}`, DEFAULT_NEW_TASK_YAML)
  }

  const handleDeleteTask = async (id: string) => {
    await batch.deleteTask(id)
    if (selectedId === id) setSelectedId(null)
  }

  const handleYamlChange = (yaml: string) => {
    if (selectedId) void batch.updateTask(selectedId, { yaml })
  }

  const handleNameChange = (name: string) => {
    if (selectedId) void batch.updateTask(selectedId, { name })
  }

  const handleSaveConfig = (cfg: typeof llmConfig) => {
    setLlmConfig(cfg)
    void window.electronAPI.setLlmConfig(cfg)
  }

  const handleSaveChromePath = (path: string) => {
    setChromePath(path)
    void window.electronAPI.setChromePath(path)
  }

  const canRun =
    batch.tasks.length > 0 && !batch.isRunning && !!llmConfig.baseURL && !!llmConfig.model

  return (
    <div style={styles.container}>
      <header style={styles.header}>
        <span style={styles.logo}>page-agent</span>
        {batch.summary && !batch.isRunning && <BatchSummaryBadge summary={batch.summary} />}
      </header>

      <BatchControls
        isRunning={batch.isRunning}
        taskCount={batch.tasks.length}
        stopOnError={batch.stopOnError}
        onRun={() => void batch.runBatch(llmConfig)}
        onStop={batch.stopBatch}
        onToggleStopOnError={batch.toggleStopOnError}
        canRun={canRun}
      />

      <div style={styles.mainArea}>
        <TaskList
          tasks={batch.tasks}
          taskStates={batch.taskStates}
          selectedId={selectedId}
          isRunning={batch.isRunning}
          onSelect={setSelectedId}
          onAdd={handleAddTask}
          onDelete={(id) => void handleDeleteTask(id)}
        />

        <div style={styles.detailPanel}>
          {selectedTask ? (
            <>
              <input
                style={styles.taskNameInput}
                value={selectedTask.name}
                onChange={(e) => handleNameChange(e.target.value)}
                disabled={batch.isRunning}
              />
              <YamlEditor
                value={selectedTask.yaml}
                onChange={handleYamlChange}
                onRun={() => void batch.runBatch(llmConfig)}
                onStop={batch.stopBatch}
                canRun={canRun}
                isRunning={batch.isRunning}
              />
              {selectedState && (
                <ProgressPanel
                  history={
                    selectedState.history as {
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
                    }[]
                  }
                  activity={
                    selectedState.activity as {
                      type: string
                      tool?: string
                      input?: unknown
                    } | null
                  }
                />
              )}
              {selectedState?.report && (
                <ReportView
                  report={
                    selectedState.report as {
                      summary?: { total: number; passed: number; failed: number }
                      tasks?: {
                        name: string
                        status: string
                        steps?: {
                          type?: string
                          status: string
                          instruction?: string
                          error?: string
                        }[]
                      }[]
                    }
                  }
                />
              )}
              {selectedState?.error && <div style={styles.errorBox}>❌ {selectedState.error}</div>}
            </>
          ) : (
            <div style={styles.emptyDetail}>
              Select a task from the left, or click + to create one.
            </div>
          )}
        </div>
      </div>

      <ConfigSection
        config={llmConfig}
        onChange={handleSaveConfig}
        chromePath={chromePath}
        onChromePathChange={handleSaveChromePath}
        expanded={configExpanded}
        onToggle={() => setConfigExpanded(!configExpanded)}
      />
    </div>
  )
}

function BatchSummaryBadge({
  summary,
}: {
  summary: {
    totalTasks: number
    passed: number
    failed: number
    errored: number
    aborted: number
    durationMs: number
  }
}) {
  const allPassed = summary.failed === 0 && summary.errored === 0
  return (
    <span
      style={{
        ...styles.badge,
        backgroundColor: allPassed ? '#10b981' : '#ef4444',
      }}
    >
      {allPassed ? '✅' : '⚠'} {summary.passed}/{summary.totalTasks} passed ·{' '}
      {(summary.durationMs / 1000).toFixed(1)}s
    </span>
  )
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    display: 'flex',
    flexDirection: 'column',
    gap: '10px',
    padding: '14px',
    height: '100vh',
    overflow: 'hidden',
    fontFamily: 'system-ui, -apple-system, sans-serif',
    backgroundColor: '#0f1117',
    color: '#e5e7eb',
  },
  header: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexShrink: 0,
  },
  logo: { fontSize: '20px', fontWeight: 700, letterSpacing: '-0.5px' },
  badge: {
    fontSize: '12px',
    fontWeight: 600,
    padding: '4px 10px',
    borderRadius: '999px',
    color: '#fff',
  },
  mainArea: {
    flex: 1,
    display: 'flex',
    gap: '10px',
    minHeight: 0,
  },
  detailPanel: {
    flex: 1,
    display: 'flex',
    flexDirection: 'column',
    gap: '10px',
    minWidth: 0,
    overflow: 'auto',
  },
  taskNameInput: {
    padding: '8px 12px',
    borderRadius: '8px',
    border: '1px solid #2a2d3a',
    backgroundColor: '#1a1d27',
    color: '#e5e7eb',
    fontSize: '15px',
    fontWeight: 600,
    outline: 'none',
    flexShrink: 0,
  },
  errorBox: {
    padding: '10px 14px',
    borderRadius: '8px',
    backgroundColor: 'rgba(239, 68, 68, 0.15)',
    border: '1px solid rgba(239, 68, 68, 0.3)',
    fontSize: '13px',
    flexShrink: 0,
  },
  emptyDetail: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flex: 1,
    color: '#6b7280',
    fontSize: '14px',
  },
}
