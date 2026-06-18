/**
 * IIFE demo entry - auto-initializes with built-in demo API for testing
 */
import { PageAgent, type PageAgentConfig } from '../src/PageAgent'

const currentScript = document.currentScript as HTMLScriptElement | null
const currentScriptURL = currentScript?.src ? new URL(currentScript.src) : null
const autoInit = currentScriptURL?.searchParams.get('autoInit') !== 'false'

// Clean up existing instances to prevent multiple injections from bookmarklet
if (autoInit && window.pageAgent) {
  window.pageAgent.dispose()
}

// Mount to global window object
window.PageAgent = PageAgent

console.log('🚀 page-agent.js loaded!')

const DEMO_MODEL = 'deepseek-v4-flash'
const DEMO_BASE_URL = 'https://api.deepseek.com'
const DEMO_API_KEY = ''

/**
 * Load config from localStorage
 */
function loadConfigFromStorage(): { model: string; baseURL: string; apiKey: string } | null {
  try {
    const saved = localStorage.getItem('page-agent-demo-llm-config')
    return saved ? JSON.parse(saved) : null
  } catch {
    return null
  }
}

// in case document.x is not ready yet
if (autoInit) {
  setTimeout(() => {
    let config: PageAgentConfig
    let showPanel = true

    if (currentScriptURL) {
      const url = currentScriptURL
      const savedConfig = loadConfigFromStorage()
      const model = url.searchParams.get('model') || savedConfig?.model || DEMO_MODEL
      const baseURL = url.searchParams.get('baseURL') || savedConfig?.baseURL || DEMO_BASE_URL
      const apiKey = url.searchParams.get('apiKey') || savedConfig?.apiKey || DEMO_API_KEY
      const language = (url.searchParams.get('lang') as 'zh-CN' | 'en-US') || 'zh-CN'
      showPanel = ((url.searchParams.get('showPanel') as 'true' | 'false') || 'true') === 'true'
      config = { model, baseURL, apiKey, language }
    } else {
      const savedConfig = loadConfigFromStorage()
      console.log('🚀 page-agent.js no current script detected, using default demo config')
      config = {
        model: import.meta.env.LLM_MODEL_NAME
          ? import.meta.env.LLM_MODEL_NAME
          : savedConfig?.model || DEMO_MODEL,
        baseURL: import.meta.env.LLM_BASE_URL
          ? import.meta.env.LLM_BASE_URL
          : savedConfig?.baseURL || DEMO_BASE_URL,
        apiKey: import.meta.env.LLM_API_KEY
          ? import.meta.env.LLM_API_KEY
          : savedConfig?.apiKey || DEMO_API_KEY,
      }
    }

    // Create agent
    window.pageAgent = new PageAgent(config)
    if (showPanel) {
      window.pageAgent.panel.show()
    }

    console.log('🚀 page-agent.js initialized with config:', window.pageAgent.config)
  })
}
