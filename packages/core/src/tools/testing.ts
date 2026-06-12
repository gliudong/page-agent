/**
 * Test-specific tools for PageAgentCore.
 *
 * These tools extend PageAgentCore with AI-powered testing capabilities:
 * - assert: AI evaluates conditions against page state
 * - query: AI extracts structured data from page
 * - wait_for_condition: AI polls for conditions to be met
 */
import * as z from 'zod/v4'

import type { PageAgentCore } from '../PageAgentCore'
import type { PageAgentTool } from './index'

export function tool<TParams>(options: PageAgentTool<TParams>): PageAgentTool<TParams> {
  return options
}

/**
 * Assert tool: AI evaluates a natural language assertion.
 */
export const assert: PageAgentTool<{
  prompt: string
}> = tool({
  description:
    'Assert a condition about the current page state. Returns ✅ passed or ❌ failed with explanation.',
  inputSchema: z.object({
    prompt: z
      .string()
      .describe('What to assert about the page (e.g., "results contain weather info")'),
  }),
  execute: async function (this: PageAgentCore, input) {
    const result = await this.evaluateAssertion(input.prompt)
    if (result.passed) return `✅ Assertion passed: ${result.reason}`
    return `❌ Assertion failed: ${result.reason}`
  },
})

/**
 * Query tool: AI extracts structured data from the page.
 */
export const query: PageAgentTool<{
  prompt: string
}> = tool({
  description:
    'Extract structured data from the current page as JSON. Use for extracting text, numbers, or any page information.',
  inputSchema: z.object({
    prompt: z
      .string()
      .describe('What data to extract (e.g., "first result temperature as { temp: string }")'),
  }),
  execute: async function (this: PageAgentCore, input) {
    const data = await this.extractData(input.prompt)
    return `Extracted data: ${JSON.stringify(data)}`
  },
})

/**
 * Wait for condition tool: AI polls for a natural language condition.
 */
export const wait_for_condition = tool({
  description:
    'Wait until a condition is met. Polls the page with AI evaluation until condition passes or timeout.',
  inputSchema: z.object({
    prompt: z.string().describe('The condition to wait for (e.g., "search results are loaded")'),
    timeout: z.number().optional().default(30000).describe('Maximum wait time in milliseconds'),
  }),
  execute: async function (this: PageAgentCore, input: { prompt: string; timeout?: number }) {
    const timeout = input.timeout ?? 30000
    const deadline = Date.now() + timeout
    let attempts = 0
    while (Date.now() < deadline) {
      const result = await this.evaluateAssertion(input.prompt)
      if (result.passed) {
        return `✅ Condition met after ${attempts} poll attempts: ${input.prompt}`
      }
      attempts++
      // Wait before next poll (exponential backoff: 2s, 2s, 2s...)
      const waitTime = Math.min(2000, deadline - Date.now())
      if (waitTime > 0) {
        await new Promise((resolve) => setTimeout(resolve, waitTime))
      }
    }
    return `❌ Timeout after ${timeout}ms: ${input.prompt}`
  },
})
