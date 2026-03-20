/**
 * Copyright (C) 2025 Alibaba Group Holding Limited
 * All rights reserved.
 *
 * Export functionality for recorded events
 */
import type { ExportFormat, RecordingData } from './types.js'

/**
 * Export recording data to different formats
 */
export const RecordingExporter = {
	/**
	 * Export to JSON format
	 */
	toJSON(data: RecordingData): string {
		return JSON.stringify(data, null, 2)
	},

	/**
	 * Export to Markdown format
	 */
	toMarkdown(data: RecordingData): string {
		const lines: string[] = []

		// Header
		lines.push('# User Action Recording')
		lines.push('')
		lines.push(`**Start Time**: ${new Date(data.session.startTime).toISOString()}`)
		lines.push(`**End Time**: ${new Date(data.session.endTime).toISOString()}`)
		lines.push(`**URL**: ${data.session.url}`)
		lines.push(`**Events**: ${data.session.eventCount}`)
		lines.push('')

		// Actions
		if (data.events.length > 0) {
			lines.push('## Actions')
			lines.push('')

			data.events.forEach((event, index) => {
				const num = index + 1
				lines.push(`${num}. **${capitalize(event.type)}**`)

				if (event.elementInfo) {
					const info = event.elementInfo
					const desc = [info.tagName.toLowerCase()]

					if (info.textContent) {
						desc.push(`"${info.textContent.slice(0, 50)}"`)
					}
					if (info.id) {
						desc.push(`#${info.id}`)
					}

					lines.push(`   - Element: ${desc.join(' ')}`)
				}

				if (event.value !== undefined) {
					lines.push(`   - Value: "${event.value}"`)
				}

				if (event.url && event.url !== data.session.url) {
					lines.push(`   - URL: ${event.url}`)
				}

				if (event.metadata?.key) {
					lines.push(`   - Key: ${event.metadata.key}`)
				}

				if (event.metadata?.scrollAmount) {
					const dir = event.metadata.scrollDirection || 'down'
					lines.push(`   - Scroll: ${dir} ${event.metadata.scrollAmount}px`)
				}

				lines.push('')
			})
		}

		return lines.join('\n')
	},

	/**
	 * Export to Playwright test script
	 */
	toPlaywright(data: RecordingData): string {
		const lines: string[] = []

		lines.push("import { test, expect } from '@playwright/test'")
		lines.push('')
		lines.push("test('user recording', async ({ page }) => {")

		// Initial navigation
		lines.push(`	await page.goto('${data.session.url}')`)
		lines.push('')

		// Process events
		for (const event of data.events) {
			switch (event.type) {
				case 'navigation':
					if (event.url && event.url !== data.session.url) {
						lines.push(`	await page.goto('${event.url}')`)
						lines.push('')
					}
					break

				case 'click':
					if (event.elementInfo) {
						const selector = getBestSelector(event.elementInfo)
						lines.push(`	await page.click('${selector}')`)
						lines.push('')
					}
					break

				case 'input':
					if (event.elementInfo && event.value !== undefined) {
						const selector = getBestSelector(event.elementInfo)
						lines.push(`	await page.fill('${selector}', '${event.value}')`)
						lines.push('')
					}
					break

				case 'scroll':
					if (event.metadata?.scrollAmount) {
						const amount = event.metadata.scrollAmount
						lines.push(`	await page.evaluate(() => window.scrollBy(0, ${amount}))`)
						lines.push('')
					}
					break

				case 'keydown':
					if (event.metadata?.key) {
						lines.push(`	await page.keyboard.press('${event.metadata.key}')`)
						lines.push('')
					}
					break
			}
		}

		lines.push('})')

		return lines.join('\n')
	},

	/**
	 * Main export method
	 */
	export(data: RecordingData, format: ExportFormat): string {
		switch (format) {
			case 'json':
				return this.toJSON(data)
			case 'markdown':
				return this.toMarkdown(data)
			case 'playwright':
				return this.toPlaywright(data)
			default:
				throw new Error(`Unsupported export format: ${format}`)
		}
	},
}

/**
 * Get the best CSS selector for an element
 */
function getBestSelector(elementInfo: {
	id?: string
	className?: string
	tagName: string
	textContent?: string
	xpath?: string
	cssSelector?: string
}): string {
	// Prefer ID if available
	if (elementInfo.id) {
		return `#${elementInfo.id}`
	}

	// Use text content selector if available
	if (elementInfo.textContent) {
		const text = elementInfo.textContent.slice(0, 50)
		return `${elementInfo.tagName.toLowerCase()}:has-text("${text}")`
	}

	// Fall back to CSS selector
	if (elementInfo.cssSelector) {
		return elementInfo.cssSelector
	}

	// Last resort: XPath
	if (elementInfo.xpath) {
		return `xpath=${elementInfo.xpath}`
	}

	return 'body'
}

/**
 * Capitalize first letter
 */
function capitalize(str: string): string {
	return str.charAt(0).toUpperCase() + str.slice(1)
}
