import { SelectorGenerator } from './SelectorGenerator.js'
import type { ElementInfo, EnhancedElementInfo, RecordedEvent } from './types.js'

// Singleton selector generator
const selectorGenerator = new SelectorGenerator()

/**
 * Generate XPath for an element
 */
export function generateXPath(element: HTMLElement): string {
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
 * Generate CSS selector for an element
 */
export function generateCSSSelector(element: HTMLElement): string {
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
 * Extract element information (legacy, returns ElementInfo)
 */
export function extractElementInfo(element: HTMLElement): ElementInfo {
  const rect = element.getBoundingClientRect()
  return {
    tagName: element.tagName,
    id: element.id || undefined,
    className: element.className || undefined,
    textContent: element.textContent?.trim().slice(0, 100) || undefined,
    xpath: generateXPath(element),
    cssSelector: generateCSSSelector(element),
    rect: {
      x: rect.x,
      y: rect.y,
      width: rect.width,
      height: rect.height,
    },
  }
}

/**
 * Extract enhanced element information with multi-strategy selectors
 */
export function extractEnhancedElementInfo(element: HTMLElement): EnhancedElementInfo {
  return selectorGenerator.generateEnhancedInfo(element)
}

/**
 * Handle click event
 */
export function handleClick(event: MouseEvent): RecordedEvent | null {
  const target = event.target as HTMLElement

  // Ignore clicks on non-interactive elements and Page Agent UI
  if (
    target.tagName === 'HTML' ||
    target.tagName === 'BODY' ||
    target.closest('[data-page-agent-panel]') ||
    target.closest('[data-page-agent-ignore]') ||
    target.closest('[data-browser-use-ignore]')
  ) {
    return null
  }

  return {
    type: 'click',
    timestamp: Date.now(),
    elementInfo: extractElementInfo(target),
    url: window.location.href,
    viewport: {
      width: window.innerWidth,
      height: window.innerHeight,
    },
  }
}

/**
 * Handle input event
 */
export function handleInput(event: Event): RecordedEvent | null {
  const target = event.target as HTMLElement

  // Ignore inputs from Page Agent UI
  if (
    target.closest('[data-page-agent-panel]') ||
    target.closest('[data-page-agent-ignore]') ||
    target.closest('[data-browser-use-ignore]')
  ) {
    return null
  }

  // Handle different input element types
  if (target instanceof HTMLInputElement) {
    let value: string | undefined

    switch (target.type) {
      case 'checkbox':
      case 'radio':
        value = target.checked ? 'checked' : 'unchecked'
        break
      default:
        if (!target.value) return null
        value = target.value
    }

    return {
      type: 'input',
      timestamp: Date.now(),
      elementInfo: extractElementInfo(target),
      value,
      url: window.location.href,
      viewport: {
        width: window.innerWidth,
        height: window.innerHeight,
      },
      metadata: {
        inputType: target.type,
      },
    }
  }

  if (target instanceof HTMLTextAreaElement) {
    if (!target.value) return null

    return {
      type: 'input',
      timestamp: Date.now(),
      elementInfo: extractElementInfo(target),
      value: target.value,
      url: window.location.href,
      viewport: {
        width: window.innerWidth,
        height: window.innerHeight,
      },
      metadata: {
        inputType: 'textarea',
      },
    }
  }

  if (target instanceof HTMLSelectElement) {
    return {
      type: 'input',
      timestamp: Date.now(),
      elementInfo: extractElementInfo(target),
      value: target.value || target.selectedIndex.toString(),
      url: window.location.href,
      viewport: {
        width: window.innerWidth,
        height: window.innerHeight,
      },
      metadata: {
        inputType: 'select',
      },
    }
  }

  return null
}

/**
 * Handle scroll event
 */
export function handleScroll(event: Event): RecordedEvent {
  const target = event.target as HTMLElement
  const isWindow = target === document.documentElement

  return {
    type: 'scroll',
    timestamp: Date.now(),
    elementInfo: isWindow ? undefined : extractElementInfo(target),
    url: window.location.href,
    viewport: {
      width: window.innerWidth,
      height: window.innerHeight,
    },
    metadata: {
      scrollTarget: isWindow ? 'window' : generateCSSSelector(target),
      scrollAmount: isWindow ? window.scrollY : target.scrollTop,
    },
  }
}

/**
 * Handle keydown event
 */
export function handleKeydown(event: KeyboardEvent): RecordedEvent | null {
  // Filter out modifier keys and common navigation keys
  const modifierKeys = ['Shift', 'Control', 'Alt', 'Meta']
  if (modifierKeys.includes(event.key)) {
    return null
  }

  return {
    type: 'keydown',
    timestamp: Date.now(),
    url: window.location.href,
    viewport: {
      width: window.innerWidth,
      height: window.innerHeight,
    },
    metadata: {
      key: event.key,
    },
  }
}
