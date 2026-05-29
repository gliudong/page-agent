import type { LLM } from '@page-agent/llms'
import type { PageController } from '@page-agent/page-controller'
import type * as z from 'zod/v4'

import type { AiCallbacks } from './types'

export interface AiExecutorConfig {
	llm: LLM
	pageController: PageController
}

/**
 * Provides AI callback implementations for TestRunner.
 *
 * Uses the existing LLM instance to:
 * - Execute actions (reuse agent tool loop)
 * - Locate elements by natural language
 * - Evaluate assertions
 * - Extract structured data
 */
export class AiExecutor implements AiCallbacks {
	private llm: LLM
	private pageController: PageController

	constructor(config: AiExecutorConfig) {
		this.llm = config.llm
		this.pageController = config.pageController
	}

	async executeAiAction(prompt: string): Promise<string> {
		const pageState = await this.getPageState()

		const messages = [
			{
				role: 'system' as const,
				content: `You are a browser automation assistant. Execute the requested action on the current page.

Current page state:
${pageState}

Respond with a brief description of what you did. If the action cannot be completed, explain why.`,
			},
			{ role: 'user' as const, content: prompt },
		]

		const result = await this.llm.invoke(messages, undefined as any, undefined as any, {
			normalizeResponse: (res: any) => res,
		})
		return typeof result === 'string' ? result : JSON.stringify(result)
	}

	async executeAiLocate(prompt: string, xpath?: string): Promise<HTMLElement> {
		// If xpath provided, try it first
		if (xpath) {
			const el = await this.pageController.queryByXpath(xpath)
			if (el) return el
		}

		// Fallback to AI locating
		const pageState = await this.getPageState()

		const messages = [
			{
				role: 'system' as const,
				content: `You are a browser element locator. Given a page state and a description, find the matching element.

Current page state:
${pageState}

Respond with ONLY the index number of the element that matches the description. If no element matches, respond with -1.`,
			},
			{ role: 'user' as const, content: prompt },
		]

		const result = await this.llm.invoke(messages, undefined as any, undefined as any, {
			normalizeResponse: (res: any) => res,
		})

		const text = typeof result === 'string' ? result : JSON.stringify(result)
		const indexStr = text.trim()
		const match = /\d+/.exec(indexStr)
		const index = parseInt(match?.[0] || '-1')

		if (index < 0) {
			throw new Error(`Could not locate element: "${prompt}"`)
		}

		// Get the element via PageController
		await this.pageController.updateTree()
		const clickResult = await this.pageController.clickElement(index)
		// We clicked just to get the element — undo is not needed as we just need the reference
		// The element is already in the DOM, clickElement already found it internally

		// Re-query via xpath that we can derive from index
		// Since selectorMap is private, use a workaround: execute JS to get the indexed element
		const jsResult = await this.pageController.executeJavascript(
			`document.querySelector('[data-index="${index}"]')`
		)

		if (!jsResult.success) {
			throw new Error(`Element at index ${index} not found in DOM`)
		}

		// The executeJavascript returns a string message, but we need the actual element
		// We need to use a different approach — get the element directly
		const elResult = await this.pageController.executeJavascript(
			`(() => {
				const el = document.querySelector('[data-index="${index}"]');
				if (!el) return null;
				// Return a unique marker that we can use to find the element
				el.setAttribute('data-test-target', 'true');
				return el.tagName;
			})()`
		)

		const targetEl = document.querySelector('[data-test-target="true"]') as HTMLElement | null
		if (targetEl) {
			targetEl.removeAttribute('data-test-target')
			return targetEl
		}

		throw new Error(`Could not get DOM reference for element at index ${index}`)
	}

	async executeAiAssert(prompt: string): Promise<{ passed: boolean; reason: string }> {
		const pageState = await this.getPageState()

		const messages = [
			{
				role: 'system' as const,
				content: `You are a test assertion evaluator. Given the current page state and an assertion description, determine if the assertion passes.

Current page state:
${pageState}

Respond in the following JSON format only:
{"passed": true/false, "reason": "explanation of your judgment"}`,
			},
			{ role: 'user' as const, content: `Assertion: ${prompt}` },
		]

		const result = await this.llm.invoke(messages, undefined as any, undefined as any, {
			normalizeResponse: (res: any) => res,
		})

		try {
			const text = typeof result === 'string' ? result : JSON.stringify(result)
			const jsonMatch = /\{[\s\S]*\}/.exec(text)
			if (jsonMatch) {
				return JSON.parse(jsonMatch[0])
			}
		} catch {
			// Fall through
		}

		const rawText = typeof result === 'string' ? result : JSON.stringify(result)
		return { passed: false, reason: `Could not parse assertion result: ${rawText}` }
	}

	async executeAiQuery(prompt: string): Promise<Record<string, unknown>> {
		const pageState = await this.getPageState()

		const messages = [
			{
				role: 'system' as const,
				content: `You are a data extraction assistant. Given the current page state and an extraction request, extract the requested data.

Current page state:
${pageState}

Respond with ONLY a JSON object containing the extracted data. No other text.`,
			},
			{ role: 'user' as const, content: prompt },
		]

		const result = await this.llm.invoke(messages, undefined as any, undefined as any, {
			normalizeResponse: (res: any) => res,
		})

		try {
			const text = typeof result === 'string' ? result : JSON.stringify(result)
			const jsonMatch = /\{[\s\S]*\}/.exec(text)
			if (jsonMatch) {
				return JSON.parse(jsonMatch[0])
			}
		} catch {
			// Fall through
		}

		const rawText = typeof result === 'string' ? result : JSON.stringify(result)
		return { error: 'Could not parse extraction result', raw: rawText }
	}

	private async getPageState(): Promise<string> {
		const state = await this.pageController.getBrowserState()
		return `${state.header}\n\n${state.content}\n\n${state.footer}`
	}
}
