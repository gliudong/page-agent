import yaml from 'js-yaml'
import * as z from 'zod/v4'

import type { FlowStep, StepType, TestSpec, TestTask } from './types'
import { isStepType } from './types'

// ======= Zod Schemas =======

const SleepStepSchema = z.object({ sleep: z.number().min(0) })
const RecordToReportStepSchema = z.object({
  recordToReport: z.string(),
  content: z.string().optional(),
})
const JavascriptStepSchema = z.object({
  javascript: z.string(),
  name: z.string().optional(),
})
const AiStepSchema = z.object({
  ai: z.string(),
  deepLocate: z.boolean().optional(),
})
const AiTapStepSchema = z.object({ aiTap: z.string(), xpath: z.string().optional() })
const AiHoverStepSchema = z.object({ aiHover: z.string(), xpath: z.string().optional() })
const AiInputStepSchema = z.object({
  aiInput: z.string(),
  value: z.string(),
  xpath: z.string().optional(),
})
const AiKeyboardPressStepSchema = z.object({
  aiKeyboardPress: z.string(),
  keyName: z.string(),
  xpath: z.string().optional(),
})
const AiScrollStepSchema = z.object({
  aiScroll: z.string(),
  direction: z.enum(['up', 'down', 'left', 'right']).optional(),
  distance: z.number().optional(),
  xpath: z.string().optional(),
})
const AiAssertStepSchema = z.object({
  aiAssert: z.string(),
  name: z.string().optional(),
  errorMessage: z.string().optional(),
})
const AiQueryStepSchema = z.object({ aiQuery: z.string(), name: z.string() })
const AiWaitForStepSchema = z.object({
  aiWaitFor: z.string(),
  timeout: z.number().optional(),
})

const FlowStepSchema = z.union([
  AiStepSchema,
  AiTapStepSchema,
  AiHoverStepSchema,
  AiInputStepSchema,
  AiKeyboardPressStepSchema,
  AiScrollStepSchema,
  AiAssertStepSchema,
  AiQueryStepSchema,
  AiWaitForStepSchema,
  SleepStepSchema,
  RecordToReportStepSchema,
  JavascriptStepSchema,
])

const TestTaskSchema = z.object({
  name: z.string(),
  flow: z.array(FlowStepSchema),
})

const TestSpecSchema = z.object({
  web: z
    .object({
      url: z.string(),
    })
    .optional(),
  tasks: z.array(TestTaskSchema),
})

// ======= Parser =======

export interface ParseResult {
  success: boolean
  spec?: TestSpec
  errors?: string[]
}

/**
 * Parse a YAML string into a typed TestSpec.
 * Validates structure using zod schemas.
 *
 * @returns ParseResult
 *   - On success: { success: true, spec: TestSpec }
 *   - On failure: { success: false, errors: string[] }
 *
 * Success output example:
 * ```ts
 * {
 *   success: true,
 *   spec: {
 *     web: { url: "https://example.com" },
 *     tasks: [
 *       {
 *         name: "Login",
 *         flow: [
 *           { aiTap: "Login button" },
 *           { aiInput: "Username", value: "user" }
 *         ]
 *       }
 *     ]
 *   }
 * }
 * ```
 */
export function parseTestSpec(yamlString: string): ParseResult {
  let raw: unknown
  try {
    raw = yaml.load(yamlString)
  } catch (e) {
    return { success: false, errors: [`YAML parse error: ${(e as Error).message}`] }
  }

  const result = TestSpecSchema.safeParse(raw)
  if (!result.success) {
    const errors = result.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`)
    return { success: false, errors }
  }

  return { success: true, spec: result.data }
}

/**
 * Get the step type key from a raw step object.
 */
export function detectStepType(step: Record<string, unknown>): StepType | null {
  for (const key of Object.keys(step)) {
    if (isStepType(key)) return key
  }
  return null
}

// Re-export types for convenience
export type { TestSpec, TestTask, FlowStep, StepType }
