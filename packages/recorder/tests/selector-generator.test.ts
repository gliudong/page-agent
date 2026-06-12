import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { SelectorGenerator } from '../src/SelectorGenerator.js'
import {
  filterUtilityClasses,
  generateShortClassSelector,
  generateStructuralSelector,
  getSemanticClasses,
  isUtilityClass,
  scoreSelectorStrategy,
} from '../src/selector-strategies.js'
import type { SelectorStrategy } from '../src/types.js'

describe('SelectorGenerator', () => {
  let generator: SelectorGenerator

  beforeEach(() => {
    generator = new SelectorGenerator()
  })

  afterEach(() => {
    document.body.innerHTML = ''
    vi.clearAllMocks()
  })

  describe('selector generation', () => {
    it('should generate data-testid strategy', () => {
      document.body.innerHTML = '<button data-testid="submit-btn">Submit</button>'
      const button = document.querySelector('button')!

      const strategies = generator.generate(button)
      const dataTestIdStrategy = strategies.find((s) => s.type === 'data-testid')

      expect(dataTestIdStrategy).toBeDefined()
      expect(dataTestIdStrategy?.selector).toBe('[data-testid="submit-btn"]')
      expect(dataTestIdStrategy?.priority).toBe(1)
    })

    it('should generate aria-label strategy', () => {
      document.body.innerHTML = '<button aria-label="Close dialog">×</button>'
      const button = document.querySelector('button')!

      const strategies = generator.generate(button)
      const ariaStrategy = strategies.find((s) => s.type === 'aria')

      expect(ariaStrategy).toBeDefined()
      expect(ariaStrategy?.selector).toBe('[aria-label="Close dialog"]')
      expect(ariaStrategy?.priority).toBe(2)
    })

    it('should generate name strategy for form elements', () => {
      document.body.innerHTML = '<input type="text" name="username" />'
      const input = document.querySelector('input')!

      const strategies = generator.generate(input)
      const nameStrategy = strategies.find((s) => s.type === 'name')

      expect(nameStrategy).toBeDefined()
      expect(nameStrategy?.selector).toBe('[name="username"]')
      expect(nameStrategy?.priority).toBe(3)
    })

    it('should generate id strategy', () => {
      document.body.innerHTML = '<button id="submit">Submit</button>'
      const button = document.querySelector('button')!

      const strategies = generator.generate(button)
      const idStrategy = strategies.find((s) => s.type === 'id')

      expect(idStrategy).toBeDefined()
      expect(idStrategy?.selector).toBe('#submit')
      expect(idStrategy?.priority).toBe(4)
    })

    it('should generate text strategy for short text', () => {
      document.body.innerHTML = '<button>Submit</button>'
      const button = document.querySelector('button')!

      const strategies = generator.generate(button)
      const textStrategy = strategies.find((s) => s.type === 'text')

      expect(textStrategy).toBeDefined()
      expect(textStrategy?.selector).toBe('button:has-text("Submit")')
      expect(textStrategy?.priority).toBe(5)
    })

    it('should not generate text strategy for long text', () => {
      document.body.innerHTML =
        '<button>This is a very long button text that exceeds the limit</button>'
      const button = document.querySelector('button')!

      const strategies = generator.generate(button)
      const textStrategy = strategies.find((s) => s.type === 'text')

      expect(textStrategy).toBeUndefined()
    })

    it('should generate class strategy', () => {
      document.body.innerHTML = '<button class="btn btn-primary">Submit</button>'
      const button = document.querySelector('button')!

      const strategies = generator.generate(button)
      const classStrategy = strategies.find((s) => s.type === 'class')

      expect(classStrategy).toBeDefined()
      expect(classStrategy?.selector).toBe('button.btn-primary')
      expect(classStrategy?.priority).toBe(6)
    })

    it('should generate structural strategy with depth limit', () => {
      document.body.innerHTML = `
        <div class="container">
          <div class="wrapper">
            <div class="content">
              <button id="btn">Submit</button>
            </div>
          </div>
        </div>
      `
      const button = document.querySelector('#btn')!

      const strategies = generator.generate(button)
      const structuralStrategy = strategies.find((s) => s.type === 'structural')

      expect(structuralStrategy).toBeDefined()
      // Should be depth-limited to 3 levels
      expect(structuralStrategy?.selector.split(' > ').length).toBeLessThanOrEqual(3)
    })
  })

  describe('enhanced element info', () => {
    it('should include all robustness attributes', () => {
      document.body.innerHTML = `
        <button
          id="submit-btn"
          data-testid="submit"
          aria-label="Submit form"
          name="submit"
          role="button"
          class="btn-primary"
        >
          Submit
        </button>
      `
      const button = document.querySelector('button')!
      const enhancedInfo = generator.generateEnhancedInfo(button)

      expect(enhancedInfo.id).toBe('submit-btn')
      expect(enhancedInfo.dataTestId).toBe('submit')
      expect(enhancedInfo.ariaLabel).toBe('Submit form')
      expect(enhancedInfo.name).toBe('submit')
      expect(enhancedInfo.role).toBe('button')
      expect(enhancedInfo.selectorStrategies).toBeDefined()
      expect(enhancedInfo.selectorStrategies?.length).toBeGreaterThan(0)
    })

    it('should include selector strategies in enhanced info', () => {
      document.body.innerHTML = '<button id="btn">Click me</button>'
      const button = document.querySelector('button')!
      const enhancedInfo = generator.generateEnhancedInfo(button)

      expect(enhancedInfo.selectorStrategies).toBeDefined()
      expect(enhancedInfo.selectorStrategies?.length).toBeGreaterThan(0)
    })
  })

  describe('utility class filtering', () => {
    it('should filter Tailwind utility classes', () => {
      const classes = ['btn', 'ml-4', 'mr-2', 'p-4', 'text-center']
      const filtered = filterUtilityClasses(classes)

      expect(filtered).toEqual(['btn'])
    })

    it('should filter Bootstrap utility classes', () => {
      const classes = ['custom-button', 'd-flex', 'm-3', 'col-6']
      const filtered = filterUtilityClasses(classes)

      expect(filtered).toEqual(['custom-button'])
    })

    it('should filter custom framework classes', () => {
      const classes = ['semantic-btn', 'jc-button', 'el-button']
      const filtered = filterUtilityClasses(classes)

      expect(filtered).toEqual(['semantic-btn'])
    })
  })

  describe('selector scoring', () => {
    it('should score data-testid selector highest', () => {
      const strategy: SelectorStrategy = {
        selector: '[data-testid="submit"]',
        type: 'data-testid',
        priority: 1,
        robustness: 'high',
      }
      const score = scoreSelectorStrategy(strategy)

      expect(score).toBe(100)
    })

    it('should deduct points for depth', () => {
      const strategy: SelectorStrategy = {
        selector: 'div > div > div > div > button',
        type: 'structural',
        priority: 7,
        robustness: 'low',
      }
      const score = scoreSelectorStrategy(strategy)

      // Base 40 - (4 * 5) = 20
      expect(score).toBeLessThan(40)
    })

    it('should deduct points for positional indices', () => {
      const strategy: SelectorStrategy = {
        selector: '/div/button[2]',
        type: 'structural',
        priority: 7,
        robustness: 'low',
      }
      const score = scoreSelectorStrategy(strategy)

      // Should deduct 15 for positional index
      expect(score).toBeLessThan(40 - 15)
    })
  })

  describe('short class selector generation', () => {
    it('should use only last N classes', () => {
      document.body.innerHTML =
        '<button class="btn btn-primary btn-large btn-submit">Submit</button>'
      const button = document.querySelector('button')!

      const shortSelector = generateShortClassSelector(button, 2)

      expect(shortSelector).toBe('button.btn-large.btn-submit')
    })

    it('should filter utility classes from short selector', () => {
      document.body.innerHTML = '<button class="btn ml-4 mr-2 p-4">Click</button>'
      const button = document.querySelector('button')!

      const shortSelector = generateShortClassSelector(button, 2)

      expect(shortSelector).toBe('button.btn')
    })
  })

  describe('structural selector generation', () => {
    it('should limit depth to specified max', () => {
      document.body.innerHTML = `
        <div><div><div><div><div><button id="deep">Deep</button></div></div></div></div></div>
      `
      const button = document.querySelector('#deep')!

      const structural = generateStructuralSelector(button, 3)

      const depth = (structural.match(/>/g) || []).length
      expect(depth).toBeLessThanOrEqual(3)
    })

    it('should include semantic classes in structural selector', () => {
      document.body.innerHTML = `
        <div class="container">
          <div class="wrapper">
            <button class="action-btn">Click</button>
          </div>
        </div>
      `
      const button = document.querySelector('button')!

      const structural = generateStructuralSelector(button, 3)

      // Should include semantic classes like 'action-btn'
      expect(structural).toContain('action-btn')
    })
  })

  describe('custom configuration', () => {
    it('should respect maxDepth configuration', () => {
      const customGenerator = new SelectorGenerator({ maxDepth: 2 })
      document.body.innerHTML = `
        <div><div><div><button id="btn">Click</button></div></div></div>
      `
      const button = document.querySelector('#btn')!

      const strategies = customGenerator.generate(button)
      const structuralStrategy = strategies.find((s) => s.type === 'structural')

      const depth = (structuralStrategy?.selector.match(/>/g) || []).length
      expect(depth).toBeLessThanOrEqual(2)
    })

    it('should respect maxClasses configuration', () => {
      const customGenerator = new SelectorGenerator({ maxClasses: 1 })
      document.body.innerHTML = '<button class="btn btn-primary btn-large">Click</button>'
      const button = document.querySelector('button')!

      const strategies = customGenerator.generate(button)
      const classStrategy = strategies.find((s) => s.type === 'class')

      // Should only use 1 class
      expect(classStrategy?.selector.split('.').length - 1).toBe(1)
    })

    it('should respect custom utility patterns', () => {
      const customGenerator = new SelectorGenerator({
        customUtilityPatterns: [/^custom-/],
      })
      document.body.innerHTML = '<button class="btn custom-action">Click</button>'
      const button = document.querySelector('button')!

      const strategies = customGenerator.generate(button)
      const classStrategy = strategies.find((s) => s.type === 'class')

      // Should filter out custom-action
      expect(classStrategy?.selector).toBe('button.btn')
    })
  })
})
