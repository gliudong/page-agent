import type { IntentLabel, IntentRecognizerConfig, IntentType, RecordedEvent } from './types.js'

/**
 * Default configuration for IntentRecognizer
 */
const DEFAULT_CONFIG: Required<IntentRecognizerConfig> = {
  minConfidence: 0.7,
  enableKeywordMatching: true,
  customKeywords: {},
}

/**
 * Keyword patterns for intent recognition
 */
const KEYWORD_PATTERNS: Record<string, Record<string, string[]>> = {
  login: {
    button: ['login', 'sign in', 'sign-in', 'signin', 'log in', 'log-in', '登录', '登入'],
    input: ['username', 'password', 'email', 'user', 'pass', '用户名', '密码', '邮箱'],
  },
  search: {
    button: ['search', 'find', 'go', 'submit', '搜索', '查找', '提交'],
    input: ['search', 'query', 'keyword', '搜索', '查询', '关键词'],
  },
  fill_form: {
    button: [
      'submit',
      'save',
      'send',
      'register',
      'create',
      '提交',
      '保存',
      '发送',
      '注册',
      '创建',
    ],
    select: ['select', 'choose', 'option', 'dropdown', '选择', '选项', '下拉'],
  },
  navigate: {
    link: ['home', 'about', 'contact', 'profile', 'settings', 'menu', '导航', '主页', '关于'],
    button: ['next', 'previous', 'back', 'forward', '继续', '上一步', '返回'],
  },
}

/**
 * Intent Recognizer - Analyze user actions and identify intent
 */
export class IntentRecognizer {
  private config: Required<IntentRecognizerConfig>

  constructor(config: IntentRecognizerConfig = {}) {
    this.config = {
      ...DEFAULT_CONFIG,
      ...config,
    }

    // Merge custom keywords with default patterns
    if (config.customKeywords) {
      Object.assign(KEYWORD_PATTERNS, config.customKeywords)
    }
  }

  /**
   * Analyze a sequence of events and identify the overall intent
   */
  analyzeEvents(events: RecordedEvent[]): IntentLabel {
    if (events.length === 0) {
      return {
        action: 'other',
        confidence: 0.5,
        context: {},
      }
    }

    // Analyze different aspects
    const loginScore = this.analyzeLoginIntent(events)
    const searchScore = this.analyzeSearchIntent(events)
    const fillFormScore = this.analyzeFillFormIntent(events)
    const navigateScore = this.analyzeNavigateIntent(events)

    // Find the highest scoring intent
    const scores = [
      { intent: 'login' as IntentType, score: loginScore },
      { intent: 'search' as IntentType, score: searchScore },
      { intent: 'fill_form' as IntentType, score: fillFormScore },
      { intent: 'navigate' as IntentType, score: navigateScore },
    ]

    const best = scores.reduce((prev, current) => (current.score > prev.score ? current : prev))

    if (best.score < this.config.minConfidence) {
      return {
        action: 'other',
        confidence: best.score,
        context: { semanticContext: 'Unknown intent' },
      }
    }

    return this.buildIntentLabel(best.intent, best.score, events)
  }

  /**
   * Analyze if events represent a login intent
   */
  private analyzeLoginIntent(events: RecordedEvent[]): number {
    let score = 0
    const matchedKeywords: string[] = []

    // Check for username input
    const hasUsernameInput = events.some(
      (e) => e.type === 'input' && this.matchesKeywords(e.elementInfo, KEYWORD_PATTERNS.login.input)
    )
    if (hasUsernameInput) {
      score += 0.3
      matchedKeywords.push('username input')
    }

    // Check for password input
    const hasPasswordInput = events.some(
      (e) => e.type === 'input' && this.matchesKeywords(e.elementInfo, KEYWORD_PATTERNS.login.input)
    )
    if (hasPasswordInput) {
      score += 0.4
      matchedKeywords.push('password input')
    }

    // Check for login button
    const hasLoginButton = events.some(
      (e) =>
        e.type === 'click' && this.matchesKeywords(e.elementInfo, KEYWORD_PATTERNS.login.button)
    )
    if (hasLoginButton) {
      score += 0.3
      matchedKeywords.push('login button')
    }

    return matchedKeywords.length > 0 ? score : 0
  }

  /**
   * Analyze if events represent a search intent
   */
  private analyzeSearchIntent(events: RecordedEvent[]): number {
    let score = 0
    const matchedKeywords: string[] = []

    // Check for search input
    const hasSearchInput = events.some(
      (e) =>
        e.type === 'input' && this.matchesKeywords(e.elementInfo, KEYWORD_PATTERNS.search.input)
    )
    if (hasSearchInput) {
      score += 0.5
      matchedKeywords.push('search input')
    }

    // Check for search button
    const hasSearchButton = events.some(
      (e) =>
        e.type === 'click' && this.matchesKeywords(e.elementInfo, KEYWORD_PATTERNS.search.button)
    )
    if (hasSearchButton) {
      score += 0.3
      matchedKeywords.push('search button')
    }

    // Check if input is followed quickly by button click
    for (let i = 0; i < events.length - 1; i++) {
      if (
        events[i].type === 'input' &&
        events[i + 1].type === 'click' &&
        events[i + 1].timestamp - events[i].timestamp < 1000
      ) {
        score += 0.2
        matchedKeywords.push('quick submit')
        break
      }
    }

    return matchedKeywords.length > 0 ? score : 0
  }

  /**
   * Analyze if events represent a form fill intent
   */
  private analyzeFillFormIntent(events: RecordedEvent[]): number {
    let score = 0
    const matchedKeywords: string[] = []

    // Count input events
    const inputCount = events.filter((e) => e.type === 'input').length
    if (inputCount >= 2) {
      score += 0.3
      matchedKeywords.push(`multiple inputs (${inputCount})`)
    }

    // Check for submit button
    const hasSubmitButton = events.some(
      (e) =>
        e.type === 'click' && this.matchesKeywords(e.elementInfo, KEYWORD_PATTERNS.fill_form.button)
    )
    if (hasSubmitButton) {
      score += 0.4
      matchedKeywords.push('submit button')
    }

    // Check for select events
    const hasSelect = events.some((e) => e.type === 'input' && e.metadata?.inputType === 'select')
    if (hasSelect) {
      score += 0.2
      matchedKeywords.push('select dropdown')
    }

    // Check if multiple different inputs are filled
    const uniqueInputs = new Set()
    events
      .filter((e) => e.type === 'input')
      .forEach((e) => {
        if (e.elementInfo?.id) {
          uniqueInputs.add(e.elementInfo.id)
        }
      })

    if (uniqueInputs.size >= 2) {
      score += 0.1
      matchedKeywords.push(`multiple fields (${uniqueInputs.size})`)
    }

    return matchedKeywords.length > 0 ? score : 0
  }

  /**
   * Analyze if events represent a navigation intent
   */
  private analyzeNavigateIntent(events: RecordedEvent[]): number {
    let score = 0
    const matchedKeywords: string[] = []

    // Check for navigation clicks
    const navClicks = events.filter(
      (e) =>
        e.type === 'click' && this.matchesKeywords(e.elementInfo, KEYWORD_PATTERNS.navigate.button)
    )

    if (navClicks.length > 0) {
      score += 0.5
      matchedKeywords.push(`navigation clicks (${navClicks.length})`)
    }

    // Check for links
    const linkClicks = events.filter((e) => e.type === 'click' && e.elementInfo?.tagName === 'A')
    if (linkClicks.length > 0) {
      score += 0.4
      matchedKeywords.push(`link clicks (${linkClicks.length})`)
    }

    // Check for navigation events
    const navEvents = events.filter((e) => e.type === 'navigation')
    if (navEvents.length > 0) {
      score += 0.1
      matchedKeywords.push(`navigation events (${navEvents.length})`)
    }

    return matchedKeywords.length > 0 ? score : 0
  }

  /**
   * Check if element info matches any keywords
   */
  private matchesKeywords(elementInfo: any, keywords: string[]): boolean {
    if (!elementInfo || !this.config.enableKeywordMatching) {
      return false
    }

    const searchText = [
      elementInfo.textContent,
      elementInfo.id,
      elementInfo.className,
      elementInfo.placeholder,
      elementInfo.ariaLabel,
      elementInfo.name,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase()

    return keywords.some((keyword) => searchText.includes(keyword.toLowerCase()))
  }

  /**
   * Build an intent label with context
   */
  private buildIntentLabel(
    action: IntentType,
    confidence: number,
    events: RecordedEvent[]
  ): IntentLabel {
    const context: Record<string, unknown> = {}

    // Add context based on intent type
    switch (action) {
      case 'login': {
        context.formType = 'login'
        context.semanticContext = 'User attempting to log in'
        break
      }
      case 'search': {
        context.formType = 'search'
        context.semanticContext = 'User searching for content'
        break
      }
      case 'fill_form': {
        context.formType = 'general'
        context.semanticContext = 'User filling out a form'
        break
      }
      case 'navigate': {
        context.semanticContext = 'User navigating through pages'
        break
      }
    }

    // Add target element info
    if (events.length > 0) {
      const lastEvent = events[events.length - 1]
      context.targetElement = lastEvent.elementInfo?.tagName.toLowerCase()
    }

    return {
      action,
      confidence,
      context: context as IntentLabel['context'],
    }
  }

  /**
   * Generate a human-readable description of the recorded actions
   */
  generateDescription(events: RecordedEvent[], intent?: IntentLabel): string {
    if (events.length === 0) {
      return 'No actions recorded'
    }

    const lines: string[] = []

    // Add intent-based description
    if (intent) {
      lines.push(`**Intent:** ${this.formatIntent(intent)}`)
      lines.push('')
    }

    // Add action summary
    const clickCount = events.filter((e) => e.type === 'click').length
    const inputCount = events.filter((e) => e.type === 'input').length
    const scrollCount = events.filter((e) => e.type === 'scroll').length

    lines.push(`**Actions:**`)
    lines.push(`- Clicks: ${clickCount}`)
    lines.push(`- Inputs: ${inputCount}`)
    lines.push(`- Scrolls: ${scrollCount}`)
    lines.push('')

    // Add step-by-step description
    lines.push(`**Step-by-step:**`)
    events.forEach((event, index) => {
      const num = index + 1
      const action = this.formatEvent(event)
      lines.push(`${num}. ${action}`)
    })

    return lines.join('\n')
  }

  /**
   * Format intent as readable text
   */
  private formatIntent(intent: IntentLabel): string {
    const actionNames: Record<IntentType, string> = {
      login: 'Login to account',
      search: 'Search for content',
      fill_form: 'Fill out form',
      navigate: 'Navigate pages',
      data_entry: 'Data entry',
      batch_operation: 'Batch operation',
      verification: 'Verification',
      download: 'Download',
      upload: 'Upload',
      select: 'Make selection',
      scroll: 'Scroll page',
      input_text: 'Input text',
      click_button: 'Click button',
      other: 'Other action',
    }

    return (
      actionNames[intent.action] || intent.action.charAt(0).toUpperCase() + intent.action.slice(1)
    )
  }

  /**
   * Format a single event as readable text
   */
  private formatEvent(event: RecordedEvent): string {
    switch (event.type) {
      case 'click':
        if (event.elementInfo) {
          const text = event.elementInfo.textContent
          return `Click on ${event.elementInfo.tagName.toLowerCase()}${text ? ` "${text}"` : ''}`
        }
        return 'Click'
      case 'input':
        if (event.elementInfo && event.value) {
          return `Input "${event.value}" into ${event.elementInfo.tagName.toLowerCase()}`
        }
        return 'Input'
      case 'scroll': {
        const amount = event.metadata?.scrollAmount || 0
        const direction = event.metadata?.scrollDirection || 'down'
        return `Scroll ${direction} by ${amount}px`
      }
      case 'navigation':
        return event.url ? `Navigate to ${event.url}` : 'Navigate'
      case 'keydown':
        return `Press key: ${event.metadata?.key || 'unknown'}`
      default:
        return event.type
    }
  }
}

/**
 * Singleton instance with default config
 */
export const defaultIntentRecognizer = new IntentRecognizer()
