/**
 * Testing module types for Page Agent.
 *
 * DSL spec reference: Midscene.js
 * All AI operations use `ai` prefix keywords with natural language prompts.
 * Deterministic operations (sleep, javascript) as supplements.
 */

// ======= DSL Spec Types =======

export interface TestSpec {
	web?: { url: string }
	tasks: TestTask[]
}

export interface TestTask {
	name: string
	flow: FlowStep[]
}

// Each step has exactly one key active (discriminated by the key name)
export type FlowStep =
	| AiStep
	| AiTapStep
	| AiHoverStep
	| AiInputStep
	| AiKeyboardPressStep
	| AiScrollStep
	| AiAssertStep
	| AiQueryStep
	| AiWaitForStep
	| SleepStep
	| RecordToReportStep
	| JavascriptStep

export interface AiStep {
	ai: string
	deepLocate?: boolean
}

export interface AiTapStep {
	aiTap: string
	xpath?: string
}

export interface AiHoverStep {
	aiHover: string
	xpath?: string
}

export interface AiInputStep {
	aiInput: string
	value: string
	xpath?: string
}

export interface AiKeyboardPressStep {
	aiKeyboardPress: string
	keyName: string
	xpath?: string
}

export interface AiScrollStep {
	aiScroll: string
	direction?: 'up' | 'down' | 'left' | 'right'
	distance?: number
	xpath?: string
}

export interface AiAssertStep {
	aiAssert: string
	name?: string
	errorMessage?: string
}

export interface AiQueryStep {
	aiQuery: string
	name: string
}

export interface AiWaitForStep {
	aiWaitFor: string
	timeout?: number
}

export interface SleepStep {
	sleep: number
}

export interface RecordToReportStep {
	recordToReport: string
	content?: string
}

export interface JavascriptStep {
	javascript: string
	name?: string
}

// Step type discriminator
export type StepType =
	| 'ai'
	| 'aiTap'
	| 'aiHover'
	| 'aiInput'
	| 'aiKeyboardPress'
	| 'aiScroll'
	| 'aiAssert'
	| 'aiQuery'
	| 'aiWaitFor'
	| 'sleep'
	| 'recordToReport'
	| 'javascript'

/** Get the step type from a FlowStep */
export function getStepType(step: FlowStep): StepType {
	const keys = Object.keys(step) as StepType[]
	return keys.find((k) => isStepType(k))!
}

const STEP_TYPES = new Set<StepType>([
	'ai',
	'aiTap',
	'aiHover',
	'aiInput',
	'aiKeyboardPress',
	'aiScroll',
	'aiAssert',
	'aiQuery',
	'aiWaitFor',
	'sleep',
	'recordToReport',
	'javascript',
])

export function isStepType(key: string): key is StepType {
	return STEP_TYPES.has(key as StepType)
}

/** Get the prompt text from an AI step (the value of the ai* key) */
export function getStepPrompt(step: FlowStep): string {
	const type = getStepType(step)
	return (step as any)[type]
}

// ======= Execution Context =======

export interface RunContext {
	/** Named data from aiQuery/javascript steps */
	data: Record<string, unknown>
}

// ======= Report Types =======

export interface TestReport {
	specName: string
	startedAt: string
	completedAt: string
	totalDuration: number
	summary: TestSummary
	tasks: TaskReport[]
	environment: TestEnvironment
	/** Named data collected during execution */
	data: Record<string, unknown>
}

export interface TestSummary {
	total: number
	passed: number
	failed: number
	skipped: number
}

export interface TestEnvironment {
	url: string
	viewport: { width: number; height: number }
}

export interface TaskReport {
	name: string
	status: 'passed' | 'failed' | 'error'
	duration: number
	steps: StepReport[]
}

export interface StepReport {
	instruction: string
	type: StepType
	status: 'passed' | 'failed' | 'skipped' | 'error'
	duration: number
	result?: string
	actual?: unknown
	expected?: string
	screenshot?: string
	error?: string
	/** Named step (aiQuery/aiAssert name) */
	name?: string
}

// ======= AI Callbacks (injected into TestRunner) =======

export interface AiCallbacks {
	/** Execute an AI action (ai: step) */
	executeAiAction: (prompt: string) => Promise<string>
	/** Locate an element by AI or xpath, returns element index (aiTap/aiHover/aiInput/aiKeyboardPress/aiScroll steps) */
	executeAiLocate: (prompt: string, xpath?: string) => Promise<number>
	/** AI assertion (aiAssert: step) */
	executeAiAssert: (prompt: string) => Promise<{ passed: boolean; reason: string }>
	/** AI data extraction (aiQuery: step) */
	executeAiQuery: (prompt: string) => Promise<Record<string, unknown>>
}
