import {
  DEFAULT_UTILITY_PATTERNS,
  generateShortClassSelector,
  generateStructuralSelector,
  getSemanticClasses,
  scoreSelectorStrategy,
  sortSelectorStrategies,
} from './selector-strategies.js'
import type {
  EnhancedElementInfo,
  SelectorGeneratorConfig,
  SelectorStrategy,
  SelectorStrategyType,
} from './types.js'

/**
 * Default configuration for SelectorGenerator
 */
const DEFAULT_CONFIG: Required<SelectorGeneratorConfig> = {
  maxDepth: 3,
  maxClasses: 2,
  maxTextLength: 20,
  filterUtilityClasses: true,
  customUtilityPatterns: [],
}

/**
 * SelectorGenerator - Generate multiple selector strategies for an element
 */
export class SelectorGenerator {
  private config: Required<SelectorGeneratorConfig>

  constructor(config: SelectorGeneratorConfig = {}) {
    this.config = {
      ...DEFAULT_CONFIG,
      ...config,
    }
  }

  /**
   * Generate all selector strategies for an element
   */
  generate(element: HTMLElement): SelectorStrategy[] {
    const strategies: SelectorStrategy[] = []

    // 1. data-testid (highest priority)
    const dataTestIdStrategy = this.generateDataTestIdStrategy(element)
    if (dataTestIdStrategy) {
      strategies.push(dataTestIdStrategy)
    }

    // 2. aria-label
    const ariaStrategy = this.generateAriaStrategy(element)
    if (ariaStrategy) {
      strategies.push(ariaStrategy)
    }

    // 3. name (for form elements)
    const nameStrategy = this.generateNameStrategy(element)
    if (nameStrategy) {
      strategies.push(nameStrategy)
    }

    // 4. id
    const idStrategy = this.generateIdStrategy(element)
    if (idStrategy) {
      strategies.push(idStrategy)
    }

    // 5. text content (if short enough)
    const textStrategy = this.generateTextStrategy(element)
    if (textStrategy) {
      strategies.push(textStrategy)
    }

    // 6. class-based (short selector)
    const classStrategy = this.generateClassStrategy(element)
    if (classStrategy) {
      strategies.push(classStrategy)
    }

    // 7. structural (depth-limited)
    const structuralStrategy = this.generateStructuralStrategy(element)
    if (structuralStrategy) {
      strategies.push(structuralStrategy)
    }

    // Sort by priority and score
    return sortSelectorStrategies(strategies)
  }

  /**
   * Generate data-testid strategy
   */
  private generateDataTestIdStrategy(element: HTMLElement): SelectorStrategy | null {
    const dataTestId = element.getAttribute('data-testid')
    if (!dataTestId) {
      return null
    }

    return {
      selector: `[data-testid="${dataTestId}"]`,
      type: 'data-testid',
      priority: 1,
      robustness: 'high',
    }
  }

  /**
   * Generate aria-label strategy
   */
  private generateAriaStrategy(element: HTMLElement): SelectorStrategy | null {
    const ariaLabel = element.getAttribute('aria-label')
    if (!ariaLabel) {
      return null
    }

    return {
      selector: `[aria-label="${ariaLabel}"]`,
      type: 'aria',
      priority: 2,
      robustness: 'high',
    }
  }

  /**
   * Generate name strategy (for form elements)
   */
  private generateNameStrategy(element: HTMLElement): SelectorStrategy | null {
    const name = (element as any).name
    if (!name) {
      return null
    }

    return {
      selector: `[name="${name}"]`,
      type: 'name',
      priority: 3,
      robustness: 'high',
    }
  }

  /**
   * Generate id strategy
   */
  private generateIdStrategy(element: HTMLElement): SelectorStrategy | null {
    if (!element.id) {
      return null
    }

    return {
      selector: `#${element.id}`,
      type: 'id',
      priority: 4,
      robustness: 'high',
    }
  }

  /**
   * Generate text content strategy
   */
  private generateTextStrategy(element: HTMLElement): SelectorStrategy | null {
    const text = element.textContent?.trim()
    if (!text) {
      return null
    }

    // Only use text if it's short enough
    if (text.length > this.config.maxTextLength) {
      return null
    }

    const tagName = element.tagName.toLowerCase()
    const escapedText = this.escapeAttributeValue(text)

    return {
      selector: `${tagName}:has-text("${escapedText}")`,
      type: 'text',
      priority: 5,
      robustness: 'medium',
    }
  }

  /**
   * Generate class-based strategy
   */
  private generateClassStrategy(element: HTMLElement): SelectorStrategy | null {
    const shortSelector = generateShortClassSelector(
      element,
      this.config.maxClasses,
      this.config.customUtilityPatterns
    )

    if (!shortSelector) {
      return null
    }

    return {
      selector: shortSelector,
      type: 'class',
      priority: 6,
      robustness: 'medium',
    }
  }

  /**
   * Generate structural strategy
   */
  private generateStructuralStrategy(element: HTMLElement): SelectorStrategy | null {
    const structural = generateStructuralSelector(
      element,
      this.config.maxDepth,
      this.config.customUtilityPatterns
    )

    if (!structural) {
      return null
    }

    return {
      selector: structural,
      type: 'structural',
      priority: 7,
      robustness: 'low',
    }
  }

  /**
   * Generate enhanced element info with all strategies
   */
  generateEnhancedInfo(element: HTMLElement): EnhancedElementInfo {
    const strategies = this.generate(element)
    const shortSelector = strategies.find((s) => s.type === 'class')?.selector
    const semanticSelector = strategies.find((s) => s.type === 'structural')?.selector

    return {
      tagName: element.tagName,
      id: element.id || undefined,
      className: element.className || undefined,
      textContent: element.textContent?.trim().slice(0, 100) || undefined,
      xpath: this.generateXPath(element),
      cssSelector: this.generateCSSSelector(element),
      rect: this.getRect(element),

      // Enhanced properties
      name: (element as any).name || undefined,
      ariaLabel: element.getAttribute('aria-label') || undefined,
      dataTestId: element.getAttribute('data-testid') || undefined,
      dataCy: element.getAttribute('data-cy') || undefined,
      role: element.getAttribute('role') || undefined,
      placeholder: (element as any).placeholder || undefined,
      href: (element as any).href || undefined,

      // Generated selectors
      shortSelector,
      semanticSelector,
      selectorStrategies: strategies,
    }
  }

  /**
   * Generate XPath for element (legacy)
   */
  private generateXPath(element: HTMLElement): string {
    if (element.id) {
      return `//*[@id="${element.id}"]`
    }

    const parts: string[] = []
    let current: HTMLElement | null = element

    while (current && current !== document.body) {
      let index = 1
      let sibling = current.previousElementSibling as HTMLElement

      while (sibling) {
        if (sibling.tagName === current.tagName) {
          index++
        }
        sibling = sibling.previousElementSibling as HTMLElement
      }

      const tagName = current.tagName.toLowerCase()
      const pathIndex = index > 1 ? `[${index}]` : ''
      parts.unshift(`${tagName}${pathIndex}`)

      current = current.parentElement!
    }

    return `/${parts.join('/')}`
  }

  /**
   * Generate CSS selector for element (legacy, full path)
   */
  private generateCSSSelector(element: HTMLElement): string {
    if (element.id) {
      return `#${element.id}`
    }

    const parts: string[] = []
    let current: HTMLElement | null = element

    while (current && current !== document.body) {
      let selector = current.tagName.toLowerCase()

      if (current.className) {
        const classes = current.className.split(' ').filter((c) => c.trim())
        if (classes.length > 0) {
          selector += '.' + classes.join('.')
        }
      }

      parts.unshift(selector)
      current = current.parentElement!
    }

    return parts.join(' > ')
  }

  /**
   * Get element rect
   */
  private getRect(element: HTMLElement) {
    const rect = element.getBoundingClientRect()
    return {
      x: rect.x,
      y: rect.y,
      width: rect.width,
      height: rect.height,
    }
  }

  /**
   * Escape attribute value for use in selector
   */
  private escapeAttributeValue(value: string): string {
    return value.replace(/"/g, '\\"')
  }

  /**
   * Get utility class patterns
   */
  getUtilityPatterns(): RegExp[] {
    const patterns: RegExp[] = []

    const addPatterns = (patternList?: RegExp[]) => {
      if (patternList) {
        patterns.push(...patternList)
      }
    }

    addPatterns(DEFAULT_UTILITY_PATTERNS.tailwind)
    addPatterns(DEFAULT_UTILITY_PATTERNS.bootstrap)
    addPatterns(DEFAULT_UTILITY_PATTERNS.custom)
    addPatterns(this.config.customUtilityPatterns)

    return patterns
  }

  /**
   * Check if a class is a utility class
   */
  isUtilityClass(className: string): boolean {
    const patterns = this.getUtilityPatterns()
    return patterns.some((pattern) => pattern.test(className))
  }

  /**
   * Filter utility classes from array
   */
  filterUtilityClasses(classes: string[]): string[] {
    return classes.filter((className) => !this.isUtilityClass(className))
  }
}

/**
 * Singleton instance with default config
 */
export const defaultSelectorGenerator = new SelectorGenerator()
