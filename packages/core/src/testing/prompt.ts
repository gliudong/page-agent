/**
 * Convert TestSpec (from DSL parser) to agent prompt.
 *
 * This transforms the structured test DSL into natural language instructions
 * that the agent can follow using its available tools.
 */
import type { FlowStep, StepType, TestSpec } from './types'
import { getStepPrompt, getStepType } from './types'

/**
 * Convert a TestSpec to an agent execution prompt.
 */
export function testSpecToPrompt(spec: TestSpec): string {
  let prompt = 'Execute the following test plan step by step.\n\n'

  if (spec.web?.url) {
    prompt += `Navigate to: ${spec.web.url}\n\n`
  }

  for (const task of spec.tasks) {
    prompt += `## Task: ${task.name}\n\n`
    for (let i = 0; i < task.flow.length; i++) {
      const step = task.flow[i]
      prompt += `Step ${i + 1}: ${formatStepInstruction(step)}\n`
    }
    prompt += '\n'
  }

  prompt += `Follow each step in order. Use assert tool for assertion steps, query tool for data extraction, wait_for_condition tool for waiting.

IMPORTANT: If an assertion fails, immediately call the 'done' tool with success=false to end the test and report the failure. Do not attempt to continue or fix the failed assertion.`
  return prompt
}

/**
 * Format a single step instruction into natural language.
 */
function formatStepInstruction(step: FlowStep): string {
  const type = getStepType(step)
  const p = getStepPrompt(step)

  switch (type) {
    case 'ai':
      return p
    case 'aiTap':
      return `Click on: ${p}`
    case 'aiHover':
      return `Hover over: ${p}`
    case 'aiInput':
      return `Type "${(step as any).value}" into: ${p}`
    case 'aiKeyboardPress':
      return `Press ${(step as any).keyName} on: ${p}`
    case 'aiScroll':
      return `Scroll ${(step as any).direction ?? 'down'} on: ${p}`
    case 'aiAssert':
      return `[ASSERT] ${p} (use assert tool)`
    case 'aiQuery':
      return `[QUERY] ${p} (use query tool, store as ${(step as any).name})`
    case 'aiWaitFor':
      return `[WAIT] ${p} (use wait_for_condition tool, timeout ${(step as any).timeout ?? 30000}ms)`
    case 'sleep':
      return `Wait ${(step as any).sleep}ms`
    case 'javascript':
      return `Execute JS: ${(step as any).javascript}`
    case 'recordToReport':
      return `Take screenshot: ${p}`
    default:
      return p
  }
}
