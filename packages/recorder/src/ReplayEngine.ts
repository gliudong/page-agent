/**
 * Copyright (C) 2025 Alibaba Group Holding Limited
 * All rights reserved.
 *
 * Replay Engine - Executes recorded events
 */
import type {
	RecordedEvent,
	ReplayConfig,
	ReplayResult,
	ReplayStatistics,
	EventExecutionResult,
} from './types.js'

/**
 * Default replay configuration
 */
const DEFAULT_CONFIG: Required<ReplayConfig> = {
	maxAttempts: 3,
	retryDelay: 500,
	enableFallback: true,
	waitForStability: 100,
	failFast: false,
}

/**
 * ReplayEngine - Executes recorded events with retry and error recovery
 */
export class ReplayEngine {
	private config: Required<ReplayConfig>

	constructor(config: ReplayConfig = {}) {
		this.config = { ...DEFAULT_CONFIG, ...config }
	}

	/**
	 * Replay a sequence of recorded events
	 */
	async replay(events: RecordedEvent[]): Promise<ReplayResult> {
		const startTime = Date.now()
		const eventResults: EventExecutionResult[] = []

		let successfulEvents = 0
		let totalRetryCount = 0

		for (const event of events) {
			const eventStartTime = Date.now()
			let eventSuccess = false
			let attempts = 0
			let lastError: Error | undefined

			// Try to execute the event with retries
			for (let attempt = 1; attempt <= this.config.maxAttempts; attempt++) {
				attempts++
				totalRetryCount++

				try {
					await this.executeEvent(event)
					eventSuccess = true
					break
				} catch (error) {
					lastError = error as Error

					// If failFast is enabled, throw immediately
					if (this.config.failFast) {
						const executionTime = Date.now() - startTime
						return {
							success: false,
							failedEvent: event,
							error: lastError,
							statistics: {
								totalEvents: events.length,
								successfulEvents,
								failedEvents: events.length - successfulEvents,
								retryCount: totalRetryCount,
								executionTime,
							},
							eventResults,
						}
					}

					// If not the last attempt, wait and retry
					if (attempt < this.config.maxAttempts) {
						await this.delay(this.config.retryDelay)
					}
				}
			}

			const eventDuration = Date.now() - eventStartTime

			// Record event result
			eventResults.push({
				event,
				success: eventSuccess,
				attempts,
				error: eventSuccess ? undefined : lastError,
				duration: eventDuration,
			})

			if (eventSuccess) {
				successfulEvents++
			} else {
				// Event failed after all retries
				const executionTime = Date.now() - startTime
				return {
					success: false,
					failedEvent: event,
					error: lastError,
					statistics: {
						totalEvents: events.length,
						successfulEvents,
						failedEvents: events.length - successfulEvents,
						retryCount: totalRetryCount,
						executionTime,
					},
					eventResults,
				}
			}

			// Wait for DOM stability after each event
			if (this.config.waitForStability > 0) {
				await this.delay(this.config.waitForStability)
			}
		}

		const executionTime = Date.now() - startTime

		// All events executed successfully
		return {
			success: true,
			statistics: {
				totalEvents: events.length,
				successfulEvents,
				failedEvents: events.length - successfulEvents,
				retryCount: totalRetryCount,
				executionTime,
			},
			eventResults,
		}
	}

	/**
	 * Execute a single recorded event
	 */
	private async executeEvent(event: RecordedEvent): Promise<void> {
		switch (event.type) {
			case 'click':
				await this.executeClick(event)
				break

			case 'input':
				await this.executeInput(event)
				break

			case 'scroll':
				await this.executeScroll(event)
				break

			case 'navigation':
				await this.executeNavigation(event)
				break

			case 'keydown':
				await this.executeKeydown(event)
				break

			default:
				throw new Error(`Unsupported event type: ${(event as any).type}`)
		}
	}

	/**
	 * Execute a click event
	 */
	private async executeClick(event: RecordedEvent): Promise<void> {
		if (!event.elementInfo) {
			throw new Error('Click event missing elementInfo')
		}

		const selector = this.getBestSelector(event.elementInfo)
		const element = this.findElement(selector)

		if (!element) {
			throw new Error(`Element not found: ${selector}`)
		}

		// Check if element is clickable
		if (!this.isElementClickable(element)) {
			throw new Error(`Element not clickable: ${selector}`)
		}

		// Click the element
		element.click()

		// Wait a bit for any UI changes
		await this.delay(this.config.waitForStability)
	}

	/**
	 * Execute an input event
	 */
	private async executeInput(event: RecordedEvent): Promise<void> {
		if (!event.elementInfo) {
			throw new Error('Input event missing elementInfo')
		}

		if (event.value === undefined) {
			throw new Error('Input event missing value')
		}

		const selector = this.getBestSelector(event.elementInfo)
		const element = this.findElement(selector)

		if (!element) {
			throw new Error(`Element not found: ${selector}`)
		}

		// Handle different input types
		if (element instanceof HTMLInputElement) {
			const inputType = element.type

			if (inputType === 'checkbox' || inputType === 'radio') {
				// For checkbox/radio, set checked property
				const checked = event.value === 'checked'
				if (element.checked !== checked) {
					element.checked = checked
					element.dispatchEvent(new Event('change', { bubbles: true }))
				}
			} else {
				// For text inputs, set value
				element.value = event.value
				element.dispatchEvent(new Event('input', { bubbles: true }))
				element.dispatchEvent(new Event('change', { bubbles: true }))
			}
		} else if (element instanceof HTMLTextAreaElement) {
			element.value = event.value
			element.dispatchEvent(new Event('input', { bubbles: true }))
			element.dispatchEvent(new Event('change', { bubbles: true }))
		} else if (element instanceof HTMLSelectElement) {
			element.value = event.value
			element.dispatchEvent(new Event('change', { bubbles: true }))
		} else {
			throw new Error(`Element is not an input element: ${selector}`)
		}

		// Wait for UI updates
		await this.delay(this.config.waitForStability)
	}

	/**
	 * Execute a scroll event
	 */
	private async executeScroll(event: RecordedEvent): Promise<void> {
		const scrollTarget = event.metadata?.scrollTarget
		const scrollAmount = event.metadata?.scrollAmount || 0

		if (scrollTarget === 'window' || !event.elementInfo) {
			// Scroll the window
			window.scrollBy({
				top: scrollAmount,
				behavior: 'smooth',
			})
		} else {
			// Scroll a specific element
			const selector = this.getBestSelector(event.elementInfo)
			const element = this.findElement(selector)

			if (!element) {
				throw new Error(`Scroll target not found: ${selector}`)
			}

			element.scrollTop = scrollAmount
		}

		// Wait for scroll to complete
		await this.delay(this.config.waitForStability)
	}

	/**
	 * Execute a navigation event
	 */
	private async executeNavigation(event: RecordedEvent): Promise<void> {
		if (!event.url) {
			throw new Error('Navigation event missing URL')
		}

		// Navigate to the URL
		window.location.href = event.url

		// Wait for page to load
		await this.waitForPageLoad()
	}

	/**
	 * Execute a keydown event
	 */
	private async executeKeydown(event: RecordedEvent): Promise<void> {
		const key = event.metadata?.key

		if (!key) {
			throw new Error('Keydown event missing key')
		}

		// Create and dispatch keyboard event
		const keyboardEvent = new KeyboardEvent('keydown', {
			key,
			bubbles: true,
		})

		document.activeElement?.dispatchEvent(keyboardEvent)

		// Wait for any UI changes
		await this.delay(this.config.waitForStability)
	}

	/**
	 * Get the best selector for an element
	 * Priority: ID > text content > CSS selector > XPath
	 */
	private getBestSelector(elementInfo: {
		id?: string
		textContent?: string
		cssSelector?: string
		xpath?: string
	}): string {
		// Prefer ID
		if (elementInfo.id) {
			return `#${elementInfo.id}`
		}

		// Use text content if available and short
		if (elementInfo.textContent && elementInfo.textContent.length < 50) {
			const text = elementInfo.textContent.trim().slice(0, 20)
			return `:has-text("${text}")`
		}

		// Fall back to CSS selector
		if (elementInfo.cssSelector) {
			return elementInfo.cssSelector
		}

		// Last resort: use XPath
		if (elementInfo.xpath) {
			return elementInfo.xpath
		}

		throw new Error('No valid selector found for element')
	}

	/**
	 * Find an element by selector
	 * Supports CSS selectors and basic XPath
	 */
	private findElement(selector: string): HTMLElement | null {
		// Try as CSS selector first
		if (!selector.startsWith('/')) {
			const element = document.querySelector<HTMLElement>(selector)
			if (element) {
				return element
			}
		}

		// Try as XPath (basic support)
		if (selector.startsWith('/') || selector.startsWith('xpath=')) {
			const xpath = selector.startsWith('xpath=') ? selector.slice(6) : selector
			const result = document.evaluate(xpath, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null)
			return result.singleNodeValue as HTMLElement | null
		}

		// Try text selector
		if (selector.includes(':has-text(')) {
			const match = selector.match(/:has-text\("(.+?)"\)/)
			if (match) {
				const text = match[1]
				const elements = document.querySelectorAll<HTMLElement>('*')
				for (const element of elements) {
					if (element.textContent?.includes(text)) {
						return element
					}
				}
			}
		}

		return null
	}

	/**
	 * Check if an element is clickable
	 */
	private isElementClickable(element: HTMLElement): boolean {
		const rect = element.getBoundingClientRect()

		// Check if element is visible
		if (rect.width === 0 || rect.height === 0) {
			return false
		}

		// Check if element is not hidden
		const style = window.getComputedStyle(element)
		if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
			return false
		}

		return true
	}

	/**
	 * Wait for page load after navigation
	 */
	private async waitForPageLoad(): Promise<void> {
		return new Promise((resolve) => {
			if (document.readyState === 'complete') {
				resolve()
			} else {
				window.addEventListener('load', () => resolve(), { once: true })
			}
		})
	}

	/**
	 * Delay helper
	 */
	private delay(ms: number): Promise<void> {
		return new Promise((resolve) => setTimeout(resolve, ms))
	}
}
