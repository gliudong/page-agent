import type { IntentLabel, RecordedEvent, TaskParameters } from './types.js'

/**
 * Configuration for TaskParameterExtractor
 */
export interface TaskParameterExtractorConfig {
  /** Whether to enable sensitive data detection (default: true) */
  enableSensitiveDetection?: boolean
  /** Custom sensitive field patterns */
  customSensitivePatterns?: RegExp[]
  /** Whether to generate templates (default: true) */
  generateTemplates?: boolean
}

/**
 * Default configuration
 */
const DEFAULT_CONFIG: Required<TaskParameterExtractorConfig> = {
  enableSensitiveDetection: true,
  generateTemplates: true,
  customSensitivePatterns: [],
}

/**
 * TaskParameterExtractor - Extract and sanitize parameters from recorded events
 *
 * Analyzes recorded events to extract meaningful parameters while detecting
 * and masking sensitive information like passwords, tokens, and API keys.
 */
export class TaskParameterExtractor {
  private config: Required<TaskParameterExtractorConfig>

  constructor(config: TaskParameterExtractorConfig = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config }
  }

  /**
   * Extract parameters from events based on intent
   */
  extractParameters(events: RecordedEvent[], intent: IntentLabel): TaskParameters {
    const values: Record<string, string | number | boolean> = {}
    const types: Record<string, 'text' | 'email' | 'password' | 'number' | 'date' | 'url'> = {}
    const sensitiveFields = this.#identifySensitiveFields(events)

    // Extract parameters from input events
    for (const event of events) {
      if (event.type === 'input' && event.elementInfo && event.value !== undefined) {
        const fieldName = this.#getFieldName(event.elementInfo)
        const paramType = this.#detectParameterType(event.elementInfo)

        // Mask sensitive values
        if (sensitiveFields.includes(fieldName)) {
          values[fieldName] = '***'
        } else {
          // Convert value based on type
          values[fieldName] = this.#convertValue(event.value, paramType)
        }

        types[fieldName] = paramType
      }

      // Extract metadata from other event types
      if (event.type === 'click' && event.elementInfo) {
        this.#extractClickMetadata(event, values)
      }

      if (event.type === 'navigation' && event.url) {
        values.url = event.url
        types.url = 'url'
      }
    }

    // Generate template for reuse
    const template = this.config.generateTemplates
      ? this.#generateTemplate(values, sensitiveFields)
      : undefined

    return {
      values,
      metadata: {
        sensitiveFields,
        types,
      },
      template,
    }
  }

  /**
   * Identify and mask sensitive fields
   */
  #identifySensitiveFields(events: RecordedEvent[]): string[] {
    const sensitive: string[] = []

    for (const event of events) {
      if (event.type === 'input' && event.elementInfo) {
        const fieldName = this.#getFieldName(event.elementInfo)
        const inputType = (event.elementInfo as any).attributes?.type
        const inputName = ((event.elementInfo as any).attributes?.name || fieldName).toLowerCase()

        // Detect password fields by type
        if (inputType === 'password') {
          if (!sensitive.includes(fieldName)) {
            sensitive.push(fieldName)
          }
          continue
        }

        // Detect sensitive fields by name patterns
        if (this.#isSensitiveFieldName(inputName)) {
          if (!sensitive.includes(fieldName)) {
            sensitive.push(fieldName)
          }
        }
      }
    }

    return sensitive
  }

  /**
   * Detect parameter type from element attributes
   */
  #detectParameterType(
    elementInfo: any
  ): 'text' | 'email' | 'password' | 'number' | 'date' | 'url' {
    const inputType = (elementInfo as any).attributes?.type?.toLowerCase()
    const fieldName = this.#getFieldName(elementInfo).toLowerCase()
    const placeholder = ((elementInfo as any).attributes?.placeholder || '').toLowerCase()
    const ariaLabel = (elementInfo?.ariaLabel || '').toLowerCase()

    // Check input type attribute
    if (inputType === 'password') return 'password'
    if (inputType === 'email') return 'email'
    if (inputType === 'number' || inputType === 'tel') return 'number'
    if (inputType === 'date') return 'date'
    if (inputType === 'url') return 'url'

    // Check field name patterns
    if (
      fieldName.includes('email') ||
      placeholder.includes('email') ||
      ariaLabel.includes('email')
    ) {
      return 'email'
    }
    if (
      fieldName.includes('password') ||
      fieldName.includes('pass') ||
      placeholder.includes('password') ||
      ariaLabel.includes('password')
    ) {
      return 'password'
    }
    if (
      fieldName.includes('phone') ||
      fieldName.includes('mobile') ||
      fieldName.includes('number') ||
      placeholder.includes('phone')
    ) {
      return 'number'
    }
    if (fieldName.includes('date') || placeholder.includes('date')) {
      return 'date'
    }
    if (fieldName.includes('url') || fieldName.includes('link') || placeholder.includes('url')) {
      return 'url'
    }

    return 'text'
  }

  /**
   * Generate parameter template for reuse
   */
  #generateTemplate(
    values: Record<string, string | number | boolean>,
    sensitiveFields: string[]
  ): Record<string, string | number | boolean> {
    const template: Record<string, string | number | boolean> = {}

    for (const [key, value] of Object.entries(values)) {
      if (sensitiveFields.includes(key)) {
        template[key] = `{${key}}`
      } else if (typeof value === 'string') {
        // For string values, use placeholder
        template[key] = `{${key}}`
      } else {
        template[key] = value
      }
    }

    return template
  }

  /**
   * Get field name from element info
   */
  #getFieldName(elementInfo: any): string {
    return (
      elementInfo?.attributes?.name ||
      elementInfo?.id ||
      elementInfo?.attributes?.dataTestId ||
      elementInfo?.placeholder ||
      elementInfo?.ariaLabel ||
      'field'
    )
  }

  /**
   * Check if field name indicates sensitive data
   */
  #isSensitiveFieldName(fieldName: string): boolean {
    const sensitivePatterns = [
      'token',
      'secret',
      'api',
      'key',
      'password',
      'pass',
      'credential',
      'auth',
      'session',
      'csrf',
      'jwt',
    ]

    const lowerFieldName = fieldName.toLowerCase()

    return sensitivePatterns.some((pattern) => lowerFieldName.includes(pattern))
  }

  /**
   * Convert value based on parameter type
   */
  #convertValue(
    value: string,
    type: 'text' | 'email' | 'password' | 'number' | 'date' | 'url'
  ): string | number | boolean {
    switch (type) {
      case 'number': {
        const num = Number.parseFloat(value)
        return Number.isNaN(num) ? value : num
      }
      case 'email':
      case 'url':
      case 'date':
        return value
      case 'password':
        return '***'
      default:
        return value
    }
  }

  /**
   * Extract metadata from click events
   */
  #extractClickMetadata(
    event: RecordedEvent,
    values: Record<string, string | number | boolean>
  ): void {
    if (!event.elementInfo) return

    // Extract button text
    if (event.elementInfo.textContent && event.elementInfo.textContent.length < 50) {
      values.buttonText = event.elementInfo.textContent.trim()
    }

    // Extract href for links
    if (event.elementInfo.tagName === 'A' && (event.elementInfo as any).attributes?.href) {
      values.linkUrl = (event.elementInfo as any).attributes.href
    }
  }

  /**
   * Validate extracted parameters
   */
  validateParameters(parameters: TaskParameters): { valid: boolean; errors: string[] } {
    const errors: string[] = []

    // Check if sensitive fields are properly masked
    for (const field of parameters.metadata.sensitiveFields) {
      const value = parameters.values[field]
      if (value !== '***' && typeof value === 'string' && value.length > 0) {
        errors.push(`Sensitive field "${field}" is not properly masked`)
      }
    }

    // Check if all values have types
    for (const key of Object.keys(parameters.values)) {
      if (!parameters.metadata.types[key]) {
        errors.push(`Parameter "${key}" is missing type information`)
      }
    }

    return {
      valid: errors.length === 0,
      errors,
    }
  }

  /**
   * Format parameters for display
   */
  formatParameters(parameters: TaskParameters): string {
    const lines: string[] = []

    for (const [key, value] of Object.entries(parameters.values)) {
      const type = parameters.metadata.types[key] || 'text'
      const isSensitive = parameters.metadata.sensitiveFields.includes(key)
      const displayValue = isSensitive ? '***' : String(value)

      lines.push(`  ${key}: ${displayValue} (${type})`)
    }

    return lines.join('\n')
  }
}

/**
 * Helper function to extract parameters from events
 */
export function extractTaskParameters(
  events: RecordedEvent[],
  intent: IntentLabel,
  config?: TaskParameterExtractorConfig
): TaskParameters {
  const extractor = new TaskParameterExtractor(config)
  return extractor.extractParameters(events, intent)
}
