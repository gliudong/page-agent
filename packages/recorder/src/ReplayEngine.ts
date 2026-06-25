import type {
  EnhancedElementInfo,
  EventExecutionResult,
  ExtendedReplayConfig,
  RecordedEvent,
  ReplayConfig,
  ReplayProgress,
  ReplayResult,
  ReplayStatistics,
  SelectorStrategy,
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
 * Extended for Phase 4: Progress callbacks and pause/resume support
 */
export class ReplayEngine {
  private config: Required<ExtendedReplayConfig>
  #isPaused: boolean = false
  #abortController: AbortController | null = null

  constructor(config: ReplayConfig = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config } as Required<ExtendedReplayConfig>
  }

  /**
   * Replay a sequence of recorded events with progress callbacks
   */
  async replay(events: RecordedEvent[]): Promise<ReplayResult> {
    const startTime = Date.now()
    const eventResults: EventExecutionResult[] = []
    let successfulEvents = 0
    let totalRetryCount = 0

    for (let i = 0; i < events.length; i++) {
      const event = events[i]!

      // Check pause state
      await this.#waitIfPaused()

      // Notify event start
      this.config.onEventStart?.(event, i)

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

          // Notify event failed
          this.config.onEventFailed?.(lastError, event, attempts)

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
      const result: EventExecutionResult = {
        event,
        success: eventSuccess,
        attempts,
        error: eventSuccess ? undefined : lastError,
        duration: eventDuration,
      }
      eventResults.push(result)

      // Notify event complete
      this.config.onEventComplete?.(result)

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

      // Update progress
      this.config.onProgress?.({
        totalEvents: events.length,
        completedEvents: i + 1,
        currentEventIndex: i,
        elapsedTime: Date.now() - startTime,
        estimatedTimeRemaining: this.#estimateRemaining(events, i, startTime),
        speedMultiplier: 1,
      })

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
   * Pause replay execution
   */
  pause(): void {
    this.#isPaused = true
  }

  /**
   * Resume replay execution
   */
  resume(): void {
    this.#isPaused = false
  }

  /**
   * Stop replay execution
   */
  stop(): void {
    this.#abortController?.abort()
  }

  /**
   * Wait if paused
   */
  async #waitIfPaused(): Promise<void> {
    while (this.#isPaused) {
      await new Promise((resolve) => setTimeout(resolve, 100))
    }
  }

  /**
   * Estimate remaining time
   */
  #estimateRemaining(events: RecordedEvent[], currentIndex: number, startTime: number): number {
    const elapsed = Date.now() - startTime
    const avgTimePerEvent = elapsed / (currentIndex + 1)
    const remaining = (events.length - currentIndex - 1) * avgTimePerEvent
    return remaining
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

    // Try multi-strategy selectors if available
    if (this.hasSelectorStrategies(event.elementInfo)) {
      await this.executeWithStrategies(event, 'click')
      return
    }

    // Fall back to legacy single selector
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

    // Try multi-strategy selectors if available
    if (this.hasSelectorStrategies(event.elementInfo)) {
      await this.executeWithStrategies(event, 'input', event.value)
      return
    }

    // Fall back to legacy single selector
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
      const result = document.evaluate(
        xpath,
        document,
        null,
        XPathResult.FIRST_ORDERED_NODE_TYPE,
        null
      )
      return result.singleNodeValue as HTMLElement | null
    }

    // Try text selector
    if (selector.includes(':has-text(')) {
      const regex = /:has-text\("(.+?)"\)/
      const match = regex.exec(selector)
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
   * Check if elementInfo has selector strategies
   */
  private hasSelectorStrategies(
    elementInfo: EnhancedElementInfo | Record<string, unknown>
  ): elementInfo is EnhancedElementInfo & { selectorStrategies: SelectorStrategy[] } {
    return (
      'selectorStrategies' in elementInfo &&
      Array.isArray(elementInfo.selectorStrategies) &&
      elementInfo.selectorStrategies.length > 0
    )
  }

  /**
   * Execute event using multiple selector strategies
   */
  private async executeWithStrategies(
    event: RecordedEvent,
    actionType: 'click' | 'input',
    value?: string
  ): Promise<void> {
    if (!event.elementInfo || !this.hasSelectorStrategies(event.elementInfo)) {
      throw new Error('No selector strategies available')
    }

    const strategies = event.elementInfo.selectorStrategies
    const errors: Error[] = []

    // Try each strategy in priority order
    for (const strategy of strategies) {
      try {
        const element = this.findElement(strategy.selector)

        if (!element) {
          errors.push(
            new Error(`Strategy ${strategy.type} (${strategy.selector}): Element not found`)
          )
          continue
        }

        // Execute the action
        if (actionType === 'click') {
          if (!this.isElementClickable(element)) {
            throw new Error(`Element not clickable: ${strategy.selector}`)
          }
          element.click()
        } else if (actionType === 'input') {
          if (value === undefined) {
            throw new Error('Input value is required')
          }
          this.setInputValue(element, value)
        }

        // Wait for stability
        await this.delay(this.config.waitForStability)

        // Success! Don't try other strategies
        return
      } catch (error) {
        errors.push(error as Error)
        // Try next strategy
      }
    }

    // All strategies failed
    const errorMessages = errors.map((e, i) => `${i + 1}. ${e.message}`).join('; ')
    throw new Error(`All selector strategies failed: ${errorMessages}`)
  }

  /**
   * Set input value for different input types
   */
  private setInputValue(element: HTMLElement, value: string): void {
    if (element instanceof HTMLInputElement) {
      const inputType = element.type

      if (inputType === 'checkbox' || inputType === 'radio') {
        const checked = value === 'checked'
        if (element.checked !== checked) {
          element.checked = checked
          element.dispatchEvent(new Event('change', { bubbles: true }))
        }
      } else {
        element.value = value
        element.dispatchEvent(new Event('input', { bubbles: true }))
        element.dispatchEvent(new Event('change', { bubbles: true }))
      }
    } else if (element instanceof HTMLTextAreaElement) {
      element.value = value
      element.dispatchEvent(new Event('input', { bubbles: true }))
      element.dispatchEvent(new Event('change', { bubbles: true }))
    } else if (element instanceof HTMLSelectElement) {
      element.value = value
      element.dispatchEvent(new Event('change', { bubbles: true }))
    } else {
      throw new Error(`Element is not an input element: ${element.tagName}`)
    }
  }

  /**
   * Delay helper
   */
  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms))
  }
}
