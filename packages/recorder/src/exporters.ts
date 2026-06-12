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
   * Export to Playwright test script with enhanced features
   */
  toPlaywright(data: RecordingData): string {
    const lines: string[] = []

    lines.push("import { test, expect } from '@playwright/test'")
    lines.push('')
    lines.push("test('user recording', async ({ page }) => {")

    // Initial navigation
    lines.push(`  // Navigate to starting page`)
    lines.push(`  await page.goto('${data.session.url}')`)
    lines.push(`  await page.waitForLoadState('networkidle')`)
    lines.push('')

    // Process events with error handling
    lines.push(`  // Recorded actions (${data.session.eventCount} events)`)
    lines.push('')

    for (const event of data.events) {
      switch (event.type) {
        case 'navigation':
          if (event.url && event.url !== data.session.url) {
            lines.push(`  // Navigate to ${event.url}`)
            lines.push(`  await page.goto('${event.url}')`)
            lines.push(`  await page.waitForLoadState('networkidle')`)
            lines.push('')
          }
          break

        case 'click':
          if (event.elementInfo) {
            const selector = getBestSelector(event.elementInfo)
            lines.push(`  // Click: ${event.elementInfo.textContent || event.elementInfo.tagName}`)
            lines.push(`  await page.click('${selector}')`)
            lines.push(`  await page.waitForTimeout(100)  // Wait for UI updates`)
            lines.push('')
          }
          break

        case 'input':
          if (event.elementInfo && event.value !== undefined) {
            const selector = getBestSelector(event.elementInfo)
            lines.push(`  // Input: ${event.elementInfo.tagName}`)
            lines.push(`  await page.fill('${selector}', '${event.value}')`)
            lines.push(`  await page.waitForTimeout(100)  // Wait for input processing`)
            lines.push('')
          }
          break

        case 'scroll':
          if (event.metadata?.scrollAmount) {
            const amount = event.metadata.scrollAmount
            const direction = event.metadata.scrollDirection || 'down'
            lines.push(`  // Scroll ${direction} by ${amount}px`)
            lines.push(`  await page.evaluate(() => window.scrollBy(0, ${amount}))`)
            lines.push(`  await page.waitForTimeout(100)  // Wait for scroll to complete`)
            lines.push('')
          }
          break

        case 'keydown':
          if (event.metadata?.key) {
            lines.push(`  // Press key: ${event.metadata.key}`)
            lines.push(`  await page.keyboard.press('${event.metadata.key}')`)
            lines.push(`  await page.waitForTimeout(50)`)
            lines.push('')
          }
          break
      }
    }

    // Add assertions and completion
    lines.push(`  // Test completed successfully`)
    lines.push(`  // Total events: ${data.session.eventCount}`)
    lines.push('})')

    return lines.join('\n')
  },

  /**
   * Export to Playwright with retry logic (Phase 2 preview)
   * This method will be enhanced in Phase 2 with multi-strategy selectors
   */
  toPlaywrightWithRetry(data: RecordingData): string {
    const lines: string[] = []

    lines.push("import { test, expect } from '@playwright/test'")
    lines.push('')
    lines.push("test('user recording with retry', async ({ page }) => {")
    lines.push(`  await page.goto('${data.session.url}')`)
    lines.push(`  await page.waitForLoadState('networkidle')`)
    lines.push('')
    lines.push(`  // Configure retry logic`)
    lines.push(`  const maxRetries = 3`)
    lines.push(`  const retryDelay = 500`)
    lines.push('')

    for (const event of data.events) {
      if (event.type === 'click' && event.elementInfo) {
        const selector = getBestSelector(event.elementInfo)
        lines.push(`  // Click with retry`)
        lines.push(`  for (let attempt = 1; attempt <= maxRetries; attempt++) {`)
        lines.push(`    try {`)
        lines.push(`      await page.click('${selector}', { timeout: 5000 })`)
        lines.push(`      break  // Success, exit retry loop`)
        lines.push(`    } catch (error) {`)
        lines.push(`      if (attempt === maxRetries) throw error`)
        lines.push(`      await page.waitForTimeout(retryDelay)`)
        lines.push(`    }`)
        lines.push(`  }`)
        lines.push('')
      } else if (event.type === 'input' && event.elementInfo && event.value !== undefined) {
        const selector = getBestSelector(event.elementInfo)
        lines.push(`  await page.fill('${selector}', '${event.value}')`)
        lines.push('')
      }
      // ... other event types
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
