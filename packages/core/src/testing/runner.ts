import type { PageController } from '@page-agent/page-controller'

import type {
	AiCallbacks,
	FlowStep,
	RunContext,
	StepReport,
	StepType,
	TaskReport,
	TestReport,
	TestSpec,
} from './types'
import { getStepPrompt, getStepType } from './types'

export interface TestRunnerCallbacks extends AiCallbacks {
	/** Called after each step completes, for UI progress updates */
	onStepComplete?: (taskIndex: number, stepIndex: number, report: StepReport) => void
	/** Called when a screenshot is captured */
	onScreenshot?: (dataUrl: string) => void
}

/**
 * TestRunner executes a TestSpec deterministically.
 *
 * AI steps (ai:, aiAssert:, aiQuery:, etc.) delegate to injected callbacks.
 * Non-AI steps (sleep, javascript) execute directly via PageController.
 */
export class TestRunner {
	private pageController: PageController
	private callbacks: TestRunnerCallbacks

	constructor(pageController: PageController, callbacks: TestRunnerCallbacks) {
		this.pageController = pageController
		this.callbacks = callbacks
	}

	async run(spec: TestSpec): Promise<TestReport> {
		const startedAt = new Date().toISOString()
		const startTime = Date.now()

		// Navigate to initial URL if specified
		if (spec.web?.url) {
			window.location.href = spec.web.url
			await this.sleep(1000) // Wait for initial page load
		}

		const context: RunContext = { data: {} }
		const taskReports: TaskReport[] = []
		let totalSteps = 0
		let totalPassed = 0
		let totalFailed = 0
		let totalSkipped = 0

		for (let ti = 0; ti < spec.tasks.length; ti++) {
			const task = spec.tasks[ti]
			const taskStartTime = Date.now()
			const stepReports: StepReport[] = []
			let taskFailed = false

			for (let si = 0; si < task.flow.length; si++) {
				const step = task.flow[si]
				totalSteps++

				// Skip remaining steps if a previous step failed (fail-fast within task)
				if (taskFailed) {
					const skipReport: StepReport = {
						instruction: this.instructionText(step),
						type: getStepType(step),
						status: 'skipped',
						duration: 0,
					}
					stepReports.push(skipReport)
					totalSkipped++
					continue
				}

				const report = await this.executeStep(step, context)
				stepReports.push(report)

				if (report.status === 'passed') {
					totalPassed++
				} else {
					totalFailed++
					taskFailed = true
				}

				this.callbacks.onStepComplete?.(ti, si, report)
			}

			const taskStatus = taskFailed ? 'failed' : 'passed'
			taskReports.push({
				name: task.name,
				status: taskStatus,
				duration: Date.now() - taskStartTime,
				steps: stepReports,
			})
		}

		const completedAt = new Date().toISOString()
		return {
			specName: spec.tasks.map((t) => t.name).join(' / '),
			startedAt,
			completedAt,
			totalDuration: Date.now() - startTime,
			summary: {
				total: totalSteps,
				passed: totalPassed,
				failed: totalFailed,
				skipped: totalSkipped,
			},
			tasks: taskReports,
			environment: {
				url: window.location.href,
				viewport: { width: window.innerWidth, height: window.innerHeight },
			},
			data: context.data,
		}
	}

	private async executeStep(step: FlowStep, context: RunContext): Promise<StepReport> {
		const type = getStepType(step)
		const instruction = this.instructionText(step)
		const startTime = Date.now()

		try {
			let result: string | undefined
			let actual: unknown
			let expected: string | undefined
			let name: string | undefined

			switch (type) {
				case 'ai':
					result = await this.callbacks.executeAiAction((step as any).ai)
					break

				case 'aiTap': {
					const el = await this.callbacks.executeAiLocate((step as any).aiTap, (step as any).xpath)
					await this.pageController.clickElement(await this.elementToIndex(el))
					result = `Tapped element: ${(step as any).aiTap}`
					break
				}

				case 'aiHover': {
					const el = await this.callbacks.executeAiLocate(
						(step as any).aiHover,
						(step as any).xpath
					)
					await this.pageController.simulateHover(el)
					result = `Hovered element: ${(step as any).aiHover}`
					break
				}

				case 'aiInput': {
					const el = await this.callbacks.executeAiLocate(
						(step as any).aiInput,
						(step as any).xpath
					)
					await this.pageController.inputText(await this.elementToIndex(el), (step as any).value)
					result = `Input "${(step as any).value}" into: ${(step as any).aiInput}`
					break
				}

				case 'aiKeyboardPress': {
					const el = await this.callbacks.executeAiLocate(
						(step as any).aiKeyboardPress,
						(step as any).xpath
					)
					await this.pageController.simulateKeyPress(el, (step as any).keyName)
					result = `Pressed ${(step as any).keyName} on: ${(step as any).aiKeyboardPress}`
					break
				}

				case 'aiScroll': {
					const s = step as any
					const direction = s.direction ?? 'down'
					const down = direction === 'down'
					await this.pageController.scroll({
						down,
						numPages: 0.5,
						pixels: s.distance,
					})
					result = `Scrolled ${direction}: ${s.aiScroll}`
					break
				}

				case 'aiAssert': {
					const s = step as any
					const assertResult = await this.callbacks.executeAiAssert(s.aiAssert)
					name = s.name
					expected = s.aiAssert
					actual = assertResult.reason
					if (!assertResult.passed) {
						const error = s.errorMessage || `Assertion failed: ${s.aiAssert}`
						return this.failReport(instruction, type, startTime, error, s.name, actual, expected)
					}
					result = `Assertion passed: ${s.aiAssert}`
					break
				}

				case 'aiQuery': {
					const s = step as any
					const queryResult = await this.callbacks.executeAiQuery(s.aiQuery)
					name = s.name
					context.data[s.name] = queryResult
					actual = queryResult
					result = `Query result stored as "${s.name}"`
					break
				}

				case 'aiWaitFor': {
					const s = step as any
					const timeout = s.timeout ?? 30000
					const pollInterval = 2000
					const deadline = Date.now() + timeout
					let passed = false

					while (Date.now() < deadline) {
						const assertResult = await this.callbacks.executeAiAssert(s.aiWaitFor)
						if (assertResult.passed) {
							passed = true
							break
						}
						await this.sleep(Math.min(pollInterval, deadline - Date.now()))
					}

					if (!passed) {
						return this.failReport(
							instruction,
							type,
							startTime,
							`WaitFor timed out after ${timeout}ms: ${s.aiWaitFor}`
						)
					}
					result = `Condition met: ${s.aiWaitFor}`
					break
				}

				case 'sleep':
					await this.sleep((step as any).sleep)
					result = `Slept ${(step as any).sleep}ms`
					break

				case 'recordToReport': {
					const s = step as any
					const screenshot = await this.pageController.captureScreenshot()
					this.callbacks.onScreenshot?.(screenshot)
					result = `Screenshot recorded: ${s.recordToReport}`
					break
				}

				case 'javascript': {
					const s = step as any
					const jsResult = await this.pageController.executeJavascript(s.javascript)
					name = s.name
					if (s.name && jsResult.success) {
						context.data[s.name] = jsResult.message
					}
					result = jsResult.message
					if (!jsResult.success) {
						return this.failReport(instruction, type, startTime, jsResult.message, s.name)
					}
					break
				}

				default:
					return this.failReport(instruction, type, startTime, `Unknown step type: ${type}`)
			}

			return {
				instruction,
				type,
				status: 'passed',
				duration: Date.now() - startTime,
				result,
				actual,
				expected,
				name,
			}
		} catch (error) {
			// Capture screenshot on failure
			let screenshot: string | undefined
			try {
				screenshot = await this.pageController.captureScreenshot()
				this.callbacks.onScreenshot?.(screenshot)
			} catch {
				// Screenshot capture failure is non-critical
			}

			return {
				instruction,
				type,
				status: 'error',
				duration: Date.now() - startTime,
				error: (error as Error).message,
				screenshot,
			}
		}
	}

	private failReport(
		instruction: string,
		type: StepType,
		startTime: number,
		error: string,
		name?: string,
		actual?: unknown,
		expected?: string
	): StepReport {
		return {
			instruction,
			type,
			status: 'failed',
			duration: Date.now() - startTime,
			error,
			name,
			actual,
			expected,
		}
	}

	private instructionText(step: FlowStep): string {
		const type = getStepType(step)
		const prompt = getStepPrompt(step)
		const value = (step as any).value
		const keyName = (step as any).keyName

		if (value) return `${type}: ${prompt} (value: ${value})`
		if (keyName) return `${type}: ${prompt} (key: ${keyName})`
		return `${type}: ${prompt}`
	}

	/**
	 * Try to map an HTMLElement to its index in the selectorMap.
	 * Falls back to using the element directly if not found.
	 */
	private async elementToIndex(element: HTMLElement): Promise<number> {
		// Update tree to ensure selectorMap is fresh
		await this.pageController.updateTree()
		// We need to find the element in the selectorMap
		// This is a workaround since selectorMap is private
		// For now, we use the browser state to find the index
		const state = await this.pageController.getBrowserState()
		// The index is not directly accessible from outside, so we execute JS to find it
		const result = await this.pageController.executeJavascript(`
			(() => {
				const elements = document.querySelectorAll('[data-index]');
				for (const el of elements) {
					if (el === arguments[0] || el.contains(arguments[0])) {
						return parseInt(el.getAttribute('data-index'));
					}
				}
				return -1;
			})()
		`)

		const index = parseInt(result.message.replace('✅ Executed JavaScript. Result: ', ''))
		if (!isNaN(index) && index >= 0) return index

		// If we can't find the index, throw — the caller should use the element directly
		throw new Error(`Could not find element index for: ${element.tagName}`)
	}

	private sleep(ms: number): Promise<void> {
		return new Promise((resolve) => setTimeout(resolve, ms))
	}
}
