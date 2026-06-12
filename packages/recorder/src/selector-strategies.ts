import type { SelectorStrategy, UtilityClassPatterns } from './types.js'

/**
 * Default utility class patterns
 */
export const DEFAULT_UTILITY_PATTERNS: UtilityClassPatterns = {
  tailwind: [
    // Spacing
    /^m?[lrtb]?-?\d+/, // ml-4, mr-2, mt-1, mb-2, m-4, p-2...
    /^p?[lrtb]?-?\d+/, // pl-4, pr-2, pt-1, pb-2...

    // Layout
    /^flex$/,
    /^grid$/,
    /^block$/,
    /^inline-/,
    /^flex-\w+/,
    /^grid-\w+/,
    /^items-\w+/,
    /^justify-\w+/,

    // Typography
    /^text-\w+/, // text-center, text-lg, text-sm...
    /^font-\w+/, // font-bold, font-light...

    // Sizing
    /^w-\d+/,
    /^w-\w+/, // w-64, w-full...
    /^h-\d+/,
    /^h-\w+/, // h-32, h-screen...

    // Colors (background, text, border)
    /^bg-\w+/,
    /^text-\w+/,
    /^border-\w+/,

    // Other utilities
    /^rounded\w*/,
    /^shadow\w*/,
    /^opacity-\d+/,
  ],

  bootstrap: [
    /^btn-/, // btn-primary, btn-secondary...
    /^col-/, // col-6, col-md-4...
    /^row$/,
    /^container$/,
    /^d-\w+/,
    /^m-\d+/,
    /^p-\d+/, // d-flex, d-block...
    /^text-\w+/,
    /^bg-\w+/,
    /^border-\w+/,
  ],

  custom: [
    // Framework-specific patterns
    /^jc-/, // jc-button, jc-input...
    /^blueLink$/,
    /^textEllipsis$/,
    /^inline-block$/,
    /^align-middle$/,
    /^ant-/, // Ant Design classes
    /^el-/, // Element UI classes
    /^mat-/, // Angular Material classes
    /^v-/, // Vue specific classes
  ],
}

/**
 * Flatten all utility patterns into a single array
 */
export function getAllUtilityPatterns(customPatterns?: RegExp[]): RegExp[] {
  const patterns: RegExp[] = []

  const addPatterns = (patternList?: RegExp[]) => {
    if (patternList) {
      patterns.push(...patternList)
    }
  }

  addPatterns(DEFAULT_UTILITY_PATTERNS.tailwind)
  addPatterns(DEFAULT_UTILITY_PATTERNS.bootstrap)
  addPatterns(DEFAULT_UTILITY_PATTERNS.custom)
  addPatterns(customPatterns)

  return patterns
}

/**
 * Check if a class name is a utility class
 */
export function isUtilityClass(className: string, customPatterns?: RegExp[]): boolean {
  const patterns = getAllUtilityPatterns(customPatterns)
  return patterns.some((pattern) => pattern.test(className))
}

/**
 * Filter out utility classes from an array of class names
 */
export function filterUtilityClasses(classes: string[], customPatterns?: RegExp[]): string[] {
  return classes.filter((className) => !isUtilityClass(className, customPatterns))
}

/**
 * Get semantic (non-utility) class names from an element
 */
export function getSemanticClasses(element: HTMLElement, customPatterns?: RegExp[]): string[] {
  if (!element.className) {
    return []
  }

  const classes = element.className.split(' ').filter((c) => c.trim())

  return filterUtilityClasses(classes, customPatterns)
}

/**
 * Generate a short class selector using only the last N classes
 */
export function generateShortClassSelector(
  element: HTMLElement,
  maxClasses: number = 2,
  customPatterns?: RegExp[]
): string | null {
  const semanticClasses = getSemanticClasses(element, customPatterns)

  if (semanticClasses.length === 0) {
    return null
  }

  // Use only the last N classes
  const classesToUse = semanticClasses.slice(-maxClasses)
  const tagName = element.tagName.toLowerCase()

  return `${tagName}.${classesToUse.join('.')}`
}

/**
 * Generate a structural selector with depth limit
 */
export function generateStructuralSelector(
  element: HTMLElement,
  maxDepth: number = 3,
  customPatterns?: RegExp[]
): string {
  const parts: string[] = []
  let current: HTMLElement | null = element
  let depth = 0

  while (current && current !== document.body && depth < maxDepth) {
    let selector = current.tagName.toLowerCase()

    // Add semantic classes if available
    const semanticClasses = getSemanticClasses(current, customPatterns)
    if (semanticClasses.length > 0) {
      // Use only the last class for brevity
      selector += '.' + semanticClasses.slice(-1)[0]
    }

    parts.unshift(selector)
    current = current.parentElement!
    depth++
  }

  return parts.join(' > ')
}

/**
 * Score a selector strategy based on robustness
 * Higher score = more robust
 */
export function scoreSelectorStrategy(strategy: SelectorStrategy): number {
  let score = 100

  // Base score by type
  switch (strategy.type) {
    case 'data-testid':
      score = 100
      break
    case 'aria':
      score = 95
      break
    case 'name':
      score = 90
      break
    case 'id':
      score = 85
      break
    case 'text':
      score = 70
      break
    case 'class':
      score = 60
      break
    case 'structural':
      score = 40
      break
    default:
      score = 30
  }

  // Deductions
  const selector = strategy.selector

  // Deduction 1: Depth (each layer reduces score by 5)
  const depth = (selector.match(/>/g) || []).length
  score -= depth * 5

  // Deduction 2: Positional indices (very fragile)
  if (/\[\d+\]/.test(selector)) {
    score -= 15
  }

  // Deduction 3: Universal/generic tag names
  if (/^(div|span)\s*>\s*/.test(selector)) {
    score -= 5
  }

  // Deduction 4: Long selectors
  if (selector.length > 100) {
    score -= 10
  }

  // Deduction 5: Contains utility classes
  const hasUtilityClass = DEFAULT_UTILITY_PATTERNS.tailwind?.some((pattern) =>
    pattern.test(selector)
  )
  if (hasUtilityClass) {
    score -= 10
  }

  return Math.max(0, score)
}

/**
 * Sort selector strategies by priority and score
 */
export function sortSelectorStrategies(strategies: SelectorStrategy[]): SelectorStrategy[] {
  return [...strategies].sort((a, b) => {
    // First sort by priority (lower number = higher priority)
    if (a.priority !== b.priority) {
      return a.priority - b.priority
    }

    // Then sort by score (higher score = better)
    const scoreA = scoreSelectorStrategy(a)
    const scoreB = scoreSelectorStrategy(b)
    return scoreB - scoreA
  })
}

/**
 * Validate if a selector is likely to be robust
 */
export function isSelectorRobust(selector: string): boolean {
  // Check for positive indicators
  if (selector.startsWith('[data-')) return true
  if (selector.startsWith('[aria-')) return true
  if (selector.startsWith('[name=')) return true
  if (selector.startsWith('#') && !selector.includes(' > ')) return true

  // Check for negative indicators
  if (selector.includes(' > ')) {
    const depth = (selector.match(/>/g) || []).length
    if (depth > 5) return false
  }

  if (/\[\d+\]/.test(selector)) return false
  if (/^(div|span)$/.test(selector)) return false

  // Default to true for unknown cases
  return true
}
