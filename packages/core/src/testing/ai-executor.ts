import type { LLM } from '@page-agent/llms'
import type { PageController } from '@page-agent/page-controller'
import * as z from 'zod/v4'

import type { AiCallbacks } from './types'

export interface AiExecutorConfig {
	llm: LLM
	pageController: PageController
}

// ======= MacroTool schemas for structured LLM output =======

const LocateOutputSchema = z.object({
	index: z.number().int().min(0).describe('The index of the matching element'),
})

const AssertOutputSchema = z.object({
	passed: z.boolean().describe('Whether the assertion passed'),
	reason: z.string().describe('Explanation of the judgment'),
})

const QueryOutputSchema = z.object({
	data: z.record(z.string(), z.unknown()).describe('The extracted data as a JSON object'),
})

const ActionOutputSchema = z.object({
	result: z.string().describe('Description of what was done or why it failed'),
})

/**
 * Provides AI callback implementations for TestRunner.
 *
 * Uses MacroTool pattern (same as PageAgentCore) to ensure:
 * - LLM output is structured via Zod schema validation
 * - autoFixer handles format variations across models
 * - Retry logic covers transient failures
 */
export class AiExecutor implements AiCallbacks {
	private llm: LLM
	private pageController: PageController
	private abortController = new AbortController()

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
${pageState}`,
			},
			{ role: 'user' as const, content: prompt },
		]

		const actionTool = {
			ActionOutput: {
				description:
					'Report what you did on the page. If the action cannot be completed, explain why.',
				inputSchema: ActionOutputSchema,
				execute: async (input: z.infer<typeof ActionOutputSchema>) => input,
			},
		}

		const result = await this.llm.invoke(messages, actionTool, this.abortController.signal, {
			toolChoiceName: 'ActionOutput',
		})

		return (result.toolResult as { result: string }).result
	}

	async executeAiLocate(prompt: string, xpath?: string): Promise<number> {
		// If xpath provided, try it first
		if (xpath) {
			const el = await this.pageController.queryByXpath(xpath)
			if (el) {
				await this.pageController.updateTree()
				const index = this.pageController.findElementIndex(el)
				if (index >= 0) return index
			}
		}

		// AI locate via MacroTool
		const pageState = await this.getPageState()

		const messages = [
			{
				role: 'system' as const,
				content: `You are a browser element locator. Given a page state and a description, find the matching element.

Current page state:
${pageState}

Interactive elements are marked with [index] prefix. You must respond with the index number of the element that best matches the description.`,
			},
			{
				role: 'user' as const,
				content: `Find the element: ${prompt}`,
			},
		]

		const locateTool = {
			LocateOutput: {
				description:
					'Report the index of the element that matches the user description. If no element matches, set index to -1.',
				inputSchema: LocateOutputSchema,
				execute: async (input: z.infer<typeof LocateOutputSchema>) => input,
			},
		}

		const result = await this.llm.invoke(messages, locateTool, this.abortController.signal, {
			toolChoiceName: 'LocateOutput',
		})

		const { index } = result.toolResult as { index: number }
		if (index < 0) {
			throw new Error(`Could not locate element: "${prompt}"`)
		}
		return index
	}

	async executeAiAssert(prompt: string): Promise<{ passed: boolean; reason: string }> {
		const pageState = await this.getPageState()

		const messages = [
			{
				role: 'system' as const,
				content: `You are a test assertion evaluator. Given the current page state and an assertion description, determine if the assertion passes.

Current page state:
${pageState}`,
			},
			{
				role: 'user' as const,
				content: `Assertion: ${prompt}`,
			},
		]

		const assertTool = {
			AssertOutput: {
				description:
					'Evaluate the assertion against the page state. Report whether it passed and explain why.',
				inputSchema: AssertOutputSchema,
				execute: async (input: z.infer<typeof AssertOutputSchema>) => input,
			},
		}

		const result = await this.llm.invoke(messages, assertTool, this.abortController.signal, {
			toolChoiceName: 'AssertOutput',
		})

		return result.toolResult as { passed: boolean; reason: string }
	}

	async executeAiQuery(prompt: string): Promise<Record<string, unknown>> {
		const pageState = await this.getPageState()

		const messages = [
			{
				role: 'system' as const,
				content: `You are a data extraction assistant. Given the current page state and an extraction request, extract the requested data.

Current page state:
${pageState}`,
			},
			{
				role: 'user' as const,
				content: prompt,
			},
		]

		const queryTool = {
			QueryOutput: {
				description: 'Extract the requested data from the page state as a JSON object.',
				inputSchema: QueryOutputSchema,
				execute: async (input: z.infer<typeof QueryOutputSchema>) => input,
			},
		}

		const result = await this.llm.invoke(messages, queryTool, this.abortController.signal, {
			toolChoiceName: 'QueryOutput',
		})

		return (result.toolResult as { data: Record<string, unknown> }).data
	}

	private async getPageState(): Promise<string> {
		const state = await this.pageController.getBrowserState()
		return `${state.header}\n\n${state.content}\n\n${state.footer}`
	}
}
