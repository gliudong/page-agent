/**
 * Convert agent execution history to TestReport.
 *
 * This maps the agent's step events back to the structured test report format
 * expected by the testing DSL.
 */
import type { AgentStepEvent, HistoricalEvent } from '../types'
import type { StepReport, TaskReport, TestReport, TestSpec, TestSummary } from './types'
import { getStepType } from './types'

/**
 * Convert agent execution history to a structured test report.
 */
export function historyToReport(
  history: HistoricalEvent[],
  spec: TestSpec,
  specName = 'Test'
): TestReport {
  // Filter step events
  const stepEvents = history.filter((e) => e.type === 'step') as AgentStepEvent[]

  // Calculate timing
  const firstEvent = history[0]
  const lastEvent = history[history.length - 1]
  // Note: In a real implementation, we'd need timestamps on events
  // For now, use placeholders
  const startedAt = new Date().toISOString()
  const completedAt = new Date().toISOString()
  const totalDuration = 0 // Will be calculated from real timestamps

  // Map agent steps to test step reports
  const stepReports: StepReport[] = stepEvents.map((event, i) => {
    const stepType = mapToolToStepType(event.action.name)
    return {
      instruction: event.action.name,
      type: stepType,
      status: event.action.output.startsWith('❌') ? 'failed' : 'passed',
      duration: 0, // Will be calculated from real timestamps
      result: event.action.output,
      error: event.action.output.startsWith('❌') ? event.action.output : undefined,
      // Capture reflection data
      evaluation: event.reflection.evaluation_previous_goal,
      memory: event.reflection.memory,
      nextGoal: event.reflection.next_goal,
      toolName: event.action.name,
    }
  })

  // Build task reports
  const taskReports: TaskReport[] = spec.tasks.map((task, i) => {
    const taskSteps = stepReports.slice(i, i + task.flow.length)
    const hasFailures = taskSteps.some((s) => s.status === 'failed')

    return {
      name: task.name,
      status: hasFailures ? 'failed' : 'passed',
      duration: taskSteps.reduce((sum, s) => sum + s.duration, 0),
      steps: taskSteps,
    }
  })

  // Calculate summary
  const summary: TestSummary = {
    total: stepReports.length,
    passed: stepReports.filter((s) => s.status === 'passed').length,
    failed: stepReports.filter((s) => s.status === 'failed').length,
    skipped: 0,
  }

  // Build environment
  const environment = {
    url: spec.web?.url ?? '',
    viewport: { width: 0, height: 0 }, // Will be populated from real page state
  }

  return {
    specName,
    startedAt,
    completedAt,
    totalDuration,
    summary,
    tasks: taskReports,
    environment,
    data: {}, // Named data from aiQuery steps
  }
}

/**
 * Map tool name to step type.
 */
function mapToolToStepType(toolName: string): ReturnType<typeof getStepType> {
  switch (toolName) {
    case 'done':
      return 'ai'
    case 'click_element_by_index':
      return 'aiTap'
    case 'hover_element_by_index':
      return 'aiHover'
    case 'input_text':
      return 'aiInput'
    case 'press_key':
      return 'aiKeyboardPress'
    case 'scroll':
      return 'aiScroll'
    case 'assert':
      return 'aiAssert'
    case 'query':
      return 'aiQuery'
    case 'wait_for_condition':
      return 'aiWaitFor'
    case 'wait':
      return 'sleep'
    case 'execute_javascript':
      return 'javascript'
    default:
      return 'ai'
  }
}
