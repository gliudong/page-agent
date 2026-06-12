import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ReplayEngine } from '../src/ReplayEngine.js'
import type { RecordedEvent, ReplayConfig } from '../src/types.js'

describe('ReplayEngine', () => {
  let engine: ReplayEngine
  let mockEvents: RecordedEvent[]

  beforeEach(() => {
    // Create engine with default config
    engine = new ReplayEngine()

    // Setup mock events
    mockEvents = [
      {
        type: 'click',
        timestamp: Date.now(),
        elementInfo: {
          tagName: 'BUTTON',
          id: 'submit-btn',
          textContent: 'Submit',
          cssSelector: '#submit-btn',
          xpath: '//*[@id="submit-btn"]',
        },
        url: 'http://example.com',
        viewport: { width: 1024, height: 768 },
      },
      {
        type: 'input',
        timestamp: Date.now() + 1000,
        elementInfo: {
          tagName: 'INPUT',
          id: 'username',
          className: 'form-input',
          textContent: undefined,
          cssSelector: '#username',
          xpath: '//*[@id="username"]',
        },
        value: 'testuser',
        url: 'http://example.com',
        viewport: { width: 1024, height: 768 },
      },
    ]

    // Setup DOM elements
    document.body.innerHTML = `
      <button id="submit-btn">Submit</button>
      <input type="text" id="username" class="form-input" />
    `
  })

  afterEach(() => {
    document.body.innerHTML = ''
    vi.clearAllMocks()
  })

  describe('constructor', () => {
    it('should create engine with default config', () => {
      const defaultEngine = new ReplayEngine()
      expect(defaultEngine).toBeInstanceOf(ReplayEngine)
    })

    it('should create engine with custom config', () => {
      const config: ReplayConfig = {
        maxAttempts: 5,
        retryDelay: 1000,
        failFast: true,
      }
      const customEngine = new ReplayEngine(config)
      expect(customEngine).toBeInstanceOf(ReplayEngine)
    })
  })

  describe('replay', () => {
    it('should successfully replay valid events', async () => {
      const result = await engine.replay(mockEvents)

      expect(result.success).toBe(true)
      expect(result.statistics.totalEvents).toBe(2)
      expect(result.statistics.successfulEvents).toBe(2)
      expect(result.statistics.failedEvents).toBe(0)
    })

    it('should handle empty event list', async () => {
      const result = await engine.replay([])

      expect(result.success).toBe(true)
      expect(result.statistics.totalEvents).toBe(0)
      expect(result.statistics.successfulEvents).toBe(0)
    })

    it('should return event results', async () => {
      const result = await engine.replay(mockEvents)

      expect(result.eventResults).toBeDefined()
      expect(result.eventResults?.length).toBe(2)
      expect(result.eventResults?.[0].success).toBe(true)
      expect(result.eventResults?.[1].success).toBe(true)
    })

    it('should include execution time in statistics', async () => {
      const result = await engine.replay(mockEvents)

      expect(result.statistics.executionTime).toBeDefined()
      expect(result.statistics.executionTime).toBeGreaterThan(0)
    })
  })

  describe('click events', () => {
    it('should execute click events', async () => {
      const button = document.getElementById('submit-btn') as HTMLButtonElement
      const clickSpy = vi.spyOn(button, 'click')

      const result = await engine.replay([mockEvents[0]])

      expect(result.success).toBe(true)
      expect(clickSpy).toHaveBeenCalled()
    })

    it('should fail when element not found', async () => {
      const invalidEvent: RecordedEvent = {
        type: 'click',
        timestamp: Date.now(),
        elementInfo: {
          tagName: 'BUTTON',
          id: 'non-existent',
          cssSelector: '#non-existent',
        },
      }

      const result = await engine.replay([invalidEvent])

      expect(result.success).toBe(false)
      expect(result.error).toBeDefined()
      expect(result.error?.message).toContain('not found')
    })
  })

  describe('input events', () => {
    it('should execute input events for text inputs', async () => {
      const input = document.getElementById('username') as HTMLInputElement
      const inputSpy = vi.spyOn(input, 'dispatchEvent')

      const result = await engine.replay([mockEvents[1]])

      expect(result.success).toBe(true)
      expect(input.value).toBe('testuser')
      expect(inputSpy).toHaveBeenCalledWith(expect.any(Event))
    })

    it('should handle checkbox inputs', async () => {
      document.body.innerHTML = `<input type="checkbox" id="agree" />`

      const event: RecordedEvent = {
        type: 'input',
        timestamp: Date.now(),
        elementInfo: {
          tagName: 'INPUT',
          id: 'agree',
        },
        value: 'checked',
      }

      const result = await engine.replay([event])
      const checkbox = document.getElementById('agree') as HTMLInputElement

      expect(result.success).toBe(true)
      expect(checkbox.checked).toBe(true)
    })

    it('should fail when value is missing', async () => {
      const invalidEvent: RecordedEvent = {
        type: 'input',
        timestamp: Date.now(),
        elementInfo: {
          tagName: 'INPUT',
          id: 'username',
        },
        // value is missing
      }

      const result = await engine.replay([invalidEvent])

      expect(result.success).toBe(false)
      expect(result.error?.message).toContain('missing value')
    })
  })

  describe('scroll events', () => {
    it('should execute window scroll events', async () => {
      const scrollEvent: RecordedEvent = {
        type: 'scroll',
        timestamp: Date.now(),
        metadata: {
          scrollTarget: 'window',
          scrollAmount: 100,
          scrollDirection: 'down',
        },
      }

      const result = await engine.replay([scrollEvent])

      expect(result.success).toBe(true)
    })

    it('should execute element scroll events', async () => {
      document.body.innerHTML = `<div id="scrollable" style="height: 100px; overflow: scroll;"></div>`

      const scrollEvent: RecordedEvent = {
        type: 'scroll',
        timestamp: Date.now(),
        elementInfo: {
          tagName: 'DIV',
          id: 'scrollable',
        },
        metadata: {
          scrollAmount: 50,
        },
      }

      const result = await engine.replay([scrollEvent])

      expect(result.success).toBe(true)
    })
  })

  describe('keydown events', () => {
    it('should execute keydown events', async () => {
      const keyEvent: RecordedEvent = {
        type: 'keydown',
        timestamp: Date.now(),
        metadata: {
          key: 'Enter',
        },
      }

      const result = await engine.replay([keyEvent])

      expect(result.success).toBe(true)
    })

    it('should fail when key is missing', async () => {
      const invalidEvent: RecordedEvent = {
        type: 'keydown',
        timestamp: Date.now(),
        // key is missing
      }

      const result = await engine.replay([invalidEvent])

      expect(result.success).toBe(false)
      expect(result.error?.message).toContain('missing key')
    })
  })

  describe('retry logic', () => {
    it('should retry failed events', async () => {
      const config: ReplayConfig = {
        maxAttempts: 3,
        retryDelay: 100,
      }
      const retryEngine = new ReplayEngine(config)

      const invalidEvent: RecordedEvent = {
        type: 'click',
        timestamp: Date.now(),
        elementInfo: {
          tagName: 'BUTTON',
          id: 'non-existent',
        },
      }

      const result = await retryEngine.replay([invalidEvent])

      expect(result.success).toBe(false)
      expect(result.statistics.retryCount).toBe(3) // Tried 3 times
      expect(result.eventResults?.[0].attempts).toBe(3)
    })

    it('should stop on first failure with failFast', async () => {
      const config: ReplayConfig = {
        failFast: true,
        maxAttempts: 2,
      }
      const failFastEngine = new ReplayEngine(config)

      const events = [
        mockEvents[0], // Valid
        {
          ...mockEvents[0],
          elementInfo: {
            ...mockEvents[0].elementInfo!,
            id: 'non-existent',
          },
        }, // Invalid
        mockEvents[1], // Should not execute
      ]

      const result = await failFastEngine.replay(events)

      expect(result.success).toBe(false)
      expect(result.statistics.successfulEvents).toBe(1) // Only first event
    })
  })

  describe('error recovery', () => {
    it('should handle element not found errors', async () => {
      const invalidEvent: RecordedEvent = {
        type: 'click',
        timestamp: Date.now(),
        elementInfo: {
          tagName: 'BUTTON',
          id: 'missing',
        },
      }

      const result = await engine.replay([invalidEvent])

      expect(result.success).toBe(false)
      expect(result.failedEvent).toBeDefined()
      expect(result.error?.message).toContain('not found')
    })

    it('should provide detailed error information', async () => {
      const invalidEvent: RecordedEvent = {
        type: 'input',
        timestamp: Date.now(),
        elementInfo: {
          tagName: 'INPUT',
          id: 'missing',
        },
        value: 'test',
      }

      const result = await engine.replay([invalidEvent])

      expect(result.success).toBe(false)
      expect(result.error).toBeDefined()
      expect(result.failedEvent).toEqual(invalidEvent)
      expect(result.eventResults?.[0].error).toBeDefined()
    })
  })
})
