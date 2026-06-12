import { IntentRecognizer } from './IntentRecognizer.js'
import type {
  AIIntentResult,
  IntentLabel,
  IntentRecognizerConfig,
  IntentType,
  RecordedEvent,
  TaskParameters,
} from './types.js'

/**
 * Configuration for AIIntentRecognizer
 */
export interface AIIntentRecognizerConfig extends IntentRecognizerConfig {
  /** LLM client for intent analysis */
  llmClient: any
  /** Maximum tokens for LLM response (default: 500) */
  maxTokens?: number
  /** Timeout for LLM call in ms (default: 5000) */
  timeout?: number
}

/**
 * Default configuration
 */
const DEFAULT_CONFIG = {
  maxTokens: 500,
  timeout: 5000,
  minConfidence: 0.7,
}

/**
 * AIIntentRecognizer - LLM-driven intent analysis
 *
 * Uses LLM to analyze user actions and generate semantic task names.
 * Falls back to keyword-based recognition if LLM fails.
 */
export class AIIntentRecognizer {
  private config: Required<AIIntentRecognizerConfig>
  private fallbackRecognizer: IntentRecognizer

  constructor(config: AIIntentRecognizerConfig) {
    this.config = { ...DEFAULT_CONFIG, ...config } as Required<AIIntentRecognizerConfig>
    this.fallbackRecognizer = new IntentRecognizer(config)
  }

  /**
   * Main entry point - analyze events and return AI-enhanced intent
   */
  async recognizeWithAI(events: RecordedEvent[]): Promise<AIIntentResult> {
    if (events.length === 0) {
      return this.#createFallbackResult(events, 'No events to analyze')
    }

    try {
      // Build prompt for LLM
      const prompt = this.#buildIntentPrompt(events)

      // Create analysis tool schema
      const analysisSchema = this.#createAnalysisSchema()

      // Call LLM (this will be integrated with the actual LLM client)
      const result = await this.#callLLM(prompt, analysisSchema)

      // Generate task name
      const taskName = await this.generateTaskName(events, result)

      // Extract parameters
      const parameters = await this.extractParameters(events, result)

      return {
        ...result,
        taskName,
        parameters,
        description: (result as any).description || '',
      }
    } catch (error) {
      console.warn('[AIIntentRecognizer] LLM failed, falling back to keyword matching:', error)
      return this.#fallbackToKeyword(events)
    }
  }

  /**
   * Generate semantic task name
   */
  async generateTaskName(events: RecordedEvent[], intent: IntentLabel): Promise<string> {
    // For now, use a simple mapping. This can be enhanced with LLM calls later.
    const actionNames: Record<IntentType, string> = {
      login: '登录系统',
      search: '搜索内容',
      fill_form: '填写表单',
      navigate: '浏览页面',
      data_entry: '录入数据',
      batch_operation: '批量操作',
      verification: '验证操作',
      download: '下载文件',
      upload: '上传文件',
      select: '选择选项',
      scroll: '滚动页面',
      input_text: '输入文本',
      click_button: '点击按钮',
      other: '其他操作',
    }

    const baseName = actionNames[intent.action] || '录制任务'

    // Add context from events
    const context = this.#extractContext(events)
    if (context) {
      return `${baseName}: ${context}`
    }

    return baseName
  }

  /**
   * Extract parameters with sensitive data masking
   */
  async extractParameters(events: RecordedEvent[], intent: IntentLabel): Promise<TaskParameters> {
    const values: Record<string, string | number | boolean> = {}
    const sensitiveFields: string[] = []
    const types: Record<string, 'text' | 'email' | 'password' | 'number' | 'date' | 'url'> = {}

    // Analyze input events
    for (const event of events) {
      if (event.type === 'input' && event.elementInfo && event.value !== undefined) {
        const fieldName = this.#getFieldName(event.elementInfo)
        const inputType = this.#detectInputType(event.elementInfo)

        // Check if sensitive
        if (inputType === 'password' || this.#isSensitiveField(fieldName)) {
          sensitiveFields.push(fieldName)
          values[fieldName] = '***'
        } else {
          values[fieldName] = event.value
        }

        types[fieldName] = inputType
      }
    }

    // Generate template
    const template: Record<string, string> = {}
    for (const key of Object.keys(values)) {
      template[key] = `{${key}}`
    }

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
   * Build prompt for LLM with few-shot examples
   */
  #buildIntentPrompt(events: RecordedEvent[]): string {
    const eventsFormatted = events
      .map((e, i) => {
        const action = this.#formatEventForPrompt(e)
        return `${i + 1}. ${action}`
      })
      .join('\n')

    return `You are a user intent analysis expert. Analyze this action sequence and return JSON.

Action sequence:
${eventsFormatted}

Examples:
1. Click on input "Username" → Input "admin" → Click on input "Password" → Input "***" → Click on button "Login"
   {"action": "login", "confidence": 0.95, "context": {"formType": "login", "targetElement": "button"}}

2. Click on input "Search" → Input "iPhone 15" → Click on button "Search"
   {"action": "search", "confidence": 0.90, "context": {"formType": "search", "targetElement": "button"}}

3. Select dropdown "Country" → Input "Name" → Input "Email" → Click on button "Submit"
   {"action": "fill_form", "confidence": 0.85, "context": {"formType": "general"}}

Now analyze the action sequence above and return ONLY JSON (no markdown):
`
  }

  /**
   * Create Zod schema for LLM response
   */
  #createAnalysisSchema(): any {
    // This would use Zod in the actual implementation
    // For now, returning a placeholder structure
    return {
      action: 'string',
      confidence: 'number',
      context: {
        formType: 'string',
        targetElement: 'string',
        semanticContext: 'string',
      },
      description: 'string',
    }
  }

  /**
   * Call LLM for intent analysis
   */
  async #callLLM(prompt: string, schema: any): Promise<IntentLabel> {
    // This is a placeholder for the actual LLM integration
    // In the actual implementation, this would use the LLM client

    // For now, return a simulated result
    return {
      action: 'other',
      confidence: 0.7,
      context: {
        semanticContext: 'Intent analysis pending LLM integration',
      },
    }
  }

  /**
   * Fallback to keyword-based recognition
   */
  #fallbackToKeyword(events: RecordedEvent[]): AIIntentResult {
    const intent = this.fallbackRecognizer.analyzeEvents(events)

    return {
      ...intent,
      taskName: intent.context.semanticContext || '录制的操作',
      parameters: {
        values: {},
        metadata: {
          sensitiveFields: [],
          types: {},
        },
      },
      description: intent.context.semanticContext || '',
    }
  }

  /**
   * Create fallback result
   */
  #createFallbackResult(events: RecordedEvent[], reason: string): AIIntentResult {
    return {
      action: 'other',
      confidence: 0.5,
      context: {
        semanticContext: reason,
      },
      taskName: '无法识别的任务',
      parameters: {
        values: {},
        metadata: {
          sensitiveFields: [],
          types: {},
        },
      },
      description: reason,
    }
  }

  /**
   * Format event for prompt
   */
  #formatEventForPrompt(event: RecordedEvent): string {
    switch (event.type) {
      case 'click': {
        const clickText = event.elementInfo?.textContent
        return `Click on ${event.elementInfo?.tagName.toLowerCase()}${clickText ? ` "${clickText}"` : ''}`
      }
      case 'input': {
        const inputText = event.elementInfo?.textContent || event.elementInfo?.id || 'field'
        const maskedValue = this.#isSensitiveField(inputText) ? '***' : event.value
        return `Input "${maskedValue}" into ${event.elementInfo?.tagName.toLowerCase()} "${inputText}"`
      }
      case 'scroll':
        return `Scroll ${event.metadata?.scrollDirection || 'down'}`
      case 'navigation':
        return `Navigate to ${event.url || 'new page'}`
      default:
        return `${event.type} event`
    }
  }

  /**
   * Get field name from element info
   */
  #getFieldName(elementInfo: any): string {
    return (
      elementInfo?.attributes?.name ||
      elementInfo?.id ||
      elementInfo?.placeholder ||
      elementInfo?.ariaLabel ||
      'field'
    )
  }

  /**
   * Detect input type from element
   */
  #detectInputType(elementInfo: any): 'text' | 'email' | 'password' | 'number' | 'date' | 'url' {
    const inputType = elementInfo?.attributes?.type?.toLowerCase()
    const fieldName = this.#getFieldName(elementInfo).toLowerCase()

    if (inputType === 'password') return 'password'
    if (inputType === 'email') return 'email'
    if (inputType === 'number') return 'number'
    if (inputType === 'date') return 'date'
    if (inputType === 'url') return 'url'

    // Check field name
    if (fieldName.includes('email')) return 'email'
    if (fieldName.includes('password') || fieldName.includes('pass')) return 'password'
    if (fieldName.includes('phone') || fieldName.includes('number')) return 'number'

    return 'text'
  }

  /**
   * Check if field is sensitive
   */
  #isSensitiveField(fieldName: string): boolean {
    const sensitive = fieldName.toLowerCase()
    return (
      sensitive.includes('password') ||
      sensitive.includes('pass') ||
      sensitive.includes('token') ||
      sensitive.includes('secret') ||
      sensitive.includes('api') ||
      sensitive.includes('key')
    )
  }

  /**
   * Extract context from events
   */
  #extractContext(events: RecordedEvent[]): string {
    // Find first meaningful text content
    for (const event of events) {
      if (event.elementInfo?.textContent && event.elementInfo.textContent.length < 50) {
        return event.elementInfo.textContent.trim()
      }
    }
    return ''
  }
}

/**
 * Singleton instance (requires LLM client config)
 */
export function createAIIntentRecognizer(config: AIIntentRecognizerConfig): AIIntentRecognizer {
  return new AIIntentRecognizer(config)
}
