import type { EnhancedElementInfo } from './types.js'

/**
 * Element similarity score
 */
export interface SimilarityScore {
  element: HTMLElement
  score: number
  matchedProperties: string[]
}

/**
 * Semantic Matcher - Find elements by semantic properties
 */
export class SemanticMatcher {
  /**
   * Find element by role
   */
  findByRole(role: string, root: HTMLElement | Document = document): HTMLElement | null {
    const elements = root.querySelectorAll(`[role="${role}"]`)
    if (elements.length > 0) {
      return elements[0] as HTMLElement
    }
    return null
  }

  /**
   * Find element by label text
   */
  findByLabelText(text: string, root: HTMLElement | Document = document): HTMLElement | null {
    // Try aria-label first
    const byAriaLabel = root.querySelector(`[aria-label="${text}"]`)
    if (byAriaLabel) {
      return byAriaLabel as HTMLElement
    }

    // Try label element
    const labels = root.querySelectorAll('label')
    for (const label of labels) {
      if (label.textContent?.includes(text)) {
        const forAttr = label.getAttribute('for')
        if (forAttr) {
          const input = document.getElementById(forAttr)!
          if (input) return input
        }
      }
    }

    // Try placeholder
    const byPlaceholder = root.querySelector(`[placeholder="${text}"]`)
    if (byPlaceholder) {
      return byPlaceholder as HTMLElement
    }

    return null
  }

  /**
   * Find element by text content
   */
  findByText(text: string, root: HTMLElement | Document = document): HTMLElement | null {
    const elements = root.querySelectorAll('*')
    for (const element of elements) {
      const el = element as HTMLElement
      if (el.textContent?.includes(text)) {
        return el
      }
    }
    return null
  }

  /**
   * Calculate similarity between two elements
   */
  calculateSimilarity(element1: HTMLElement, element2: HTMLElement): SimilarityScore {
    let score = 0
    const matchedProperties: string[] = []

    // Compare tag names
    if (element1.tagName === element2.tagName) {
      score += 30
      matchedProperties.push('tagName')
    }

    // Compare roles
    const role1 = element1.getAttribute('role')
    const role2 = element2.getAttribute('role')
    if (role1 && role1 === role2) {
      score += 25
      matchedProperties.push('role')
    }

    // Compare text content
    const text1 = element1.textContent?.trim().slice(0, 50) || ''
    const text2 = element2.textContent?.trim().slice(0, 50) || ''
    if (text1 && text2 && text1 === text2) {
      score += 20
      matchedProperties.push('textContent')
    } else if ((text1 && text2 && text1.includes(text2)) || text2.includes(text1)) {
      score += 10
      matchedProperties.push('partialText')
    }

    // Compare classes (semantic only)
    const classes1 = this.getSemanticClasses(element1)
    const classes2 = this.getSemanticClasses(element2)
    const commonClasses = classes1.filter((c) => classes2.includes(c))
    if (commonClasses.length > 0) {
      score += Math.min(20, commonClasses.length * 5)
      matchedProperties.push(`classes(${commonClasses.length})`)
    }

    // Compare attributes
    const attrs1 = this.getSemanticAttributes(element1)
    const attrs2 = this.getSemanticAttributes(element2)
    const commonAttrs = Object.keys(attrs1).filter((key) => attrs1[key] === attrs2[key])
    if (commonAttrs.length > 0) {
      score += commonAttrs.length * 5
      matchedProperties.push(`attrs(${commonAttrs.length})`)
    }

    return {
      element: element2,
      score,
      matchedProperties,
    }
  }

  /**
   * Find most similar element to a reference
   */
  findMostSimilar(
    reference: HTMLElement,
    candidates: HTMLElement[],
    threshold: number = 50
  ): HTMLElement | null {
    let bestMatch: SimilarityScore | null = null

    for (const candidate of candidates) {
      if (candidate === reference) continue

      const similarity = this.calculateSimilarity(reference, candidate)

      if (!bestMatch || similarity.score > bestMatch.score) {
        bestMatch = similarity
      }
    }

    if (bestMatch && bestMatch.score >= threshold) {
      return bestMatch.element
    }

    return null
  }

  /**
   * Generate candidate elements when main selector fails
   */
  generateCandidates(
    elementInfo: EnhancedElementInfo,
    root: HTMLElement | Document = document
  ): HTMLElement[] {
    const candidates: HTMLElement[] = []

    // 1. Find by role
    if (elementInfo.role) {
      const byRole = this.findByRole(elementInfo.role, root)
      if (byRole) candidates.push(byRole)
    }

    // 2. Find by label
    if (elementInfo.textContent) {
      const byText = this.findByText(elementInfo.textContent.slice(0, 30), root)
      if (byText) candidates.push(byText)
    }

    // 3. Find by placeholder
    if (elementInfo.placeholder) {
      const byPlaceholder = this.findByLabelText(elementInfo.placeholder, root)
      if (byPlaceholder) candidates.push(byPlaceholder)
    }

    // 4. Find by name
    if (elementInfo.name) {
      const byName = root.querySelector(`[name="${elementInfo.name}"]`)
      if (byName) candidates.push(byName as HTMLElement)
    }

    // 5. Find by tag name + partial text
    if (elementInfo.tagName && elementInfo.textContent) {
      const sameTag = root.querySelectorAll(elementInfo.tagName)
      sameTag.forEach((el) => {
        if (el.textContent?.includes(elementInfo.textContent!)) {
          candidates.push(el as HTMLElement)
        }
      })
    }

    // Remove duplicates
    return Array.from(new Set(candidates))
  }

  /**
   * Get semantic (non-utility) class names
   */
  private getSemanticClasses(element: HTMLElement): string[] {
    if (!element.className) {
      return []
    }

    const utilityPatterns = [
      /^ml-?\d/,
      /^mr-?\d/,
      /^mt-?\d/,
      /^mb-?\d/,
      /^pl-?\d/,
      /^pr-?\d/,
      /^pt-?\d/,
      /^pb-?\d/,
      /^flex$/,
      /^grid$/,
      /^text-\w+/,
      /^w-\d+/,
      /^h-\d+/,
    ]

    return element.className
      .split(' ')
      .filter((c) => c.trim() && !utilityPatterns.some((p) => p.test(c)))
  }

  /**
   * Get semantic attributes
   */
  private getSemanticAttributes(element: HTMLElement): Record<string, string> {
    const attrs: Record<string, string> = {}
    const semanticAttrs = ['id', 'name', 'role', 'aria-label', 'placeholder', 'href']

    semanticAttrs.forEach((attr) => {
      const value = element.getAttribute(attr)
      if (value) {
        attrs[attr] = value
      }
    })

    return attrs
  }
}

/**
 * Singleton instance
 */
export const defaultSemanticMatcher = new SemanticMatcher()
