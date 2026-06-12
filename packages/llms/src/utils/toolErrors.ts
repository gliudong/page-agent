/**
 * Zod 验证错误格式化工具
 *
 * 参考 cc-llm-error-resolve.md 的最佳实践
 * 将 Zod 验证错误转换为 LLM 友好的错误消息
 */
import * as z from 'zod/v4'

/**
 * 将 Zod 验证路径转换为可读字符串
 *
 * @example
 * formatValidationPath(['action', 'wait_for_condition', 'prompt'])
 * // => 'action.wait_for_condition.prompt'
 *
 * formatValidationPath(['todos', 0, 'activeForm'])
 * // => 'todos[0].activeForm'
 */
export function formatValidationPath(path: (string | number)[]): string {
  if (path.length === 0) return ''

  return path.reduce((acc: string, segment: string | number, index: number) => {
    const segmentStr = String(segment)
    if (typeof segment === 'number') {
      return `${acc}[${segmentStr}]` // 数组索引: todos[0]
    }
    return index === 0 ? segmentStr : `${acc}.${segmentStr}` // 对象属性: todos.name
  }, '')
}

/**
 * 格式化 Zod 验证错误为 LLM 友好的消息
 *
 * 分类处理三种主要错误类型：
 * 1. 缺少必需参数
 * 2. 意外的参数
 * 3. 类型不匹配
 * 4. action 字段格式错误（针对本项目问题）
 *
 * @param toolName - 工具名称
 * @param error - Zod 验证错误
 * @returns 格式化的错误消息
 */
export function formatZodValidationError(toolName: string, error: z.ZodError): string {
  // ===== 分类 1: 缺少必需参数 =====
  const missingParams = error.issues
    .filter(
      (err) =>
        err.code === 'invalid_type' &&
        (err.message.includes('required') || err.message.includes('undefined'))
    )
    .map((err) => formatValidationPath(err.path as (string | number)[]))

  // ===== 分类 2: 意外的参数 =====
  const unexpectedParams = error.issues
    .filter((err) => err.code === 'unrecognized_keys')
    .flatMap((err) => (err as { keys?: string[] }).keys || [])

  // ===== 分类 3: 类型不匹配 =====
  const typeMismatchParams = error.issues
    .filter(
      (err) =>
        err.code === 'invalid_type' &&
        !err.message.includes('required') &&
        !err.message.includes('undefined')
    )
    .map((err) => {
      const receivedMatch = /received (\w+)/.exec(err.message)
      const received = receivedMatch ? receivedMatch[1] : 'unknown'
      return {
        param: formatValidationPath(err.path as (string | number)[]),
        expected: (err as { expected?: string }).expected || 'unknown',
        received,
      }
    })

  // ===== 分类 4: action 字段格式错误（本项目特定问题）=====
  const actionStringIssues = error.issues
    .filter((err) => {
      const path = formatValidationPath(err.path as (string | number)[])
      return path === 'action' && typeof (err as { received?: unknown }).received === 'string'
    })
    .map((err) => {
      const received = (err as { received?: unknown }).received
      return {
        param: formatValidationPath(err.path as (string | number)[]),
        expected: 'object',
        received: typeof received,
        hint: `Expected format: {"action": {"tool_name": {...}}}`,
      }
    })

  // ===== 分类 5: action 内部结构问题 =====
  const actionStructureIssues = error.issues
    .filter((err) => {
      const path = formatValidationPath(err.path as (string | number)[])
      return path.startsWith('action.') && err.code === 'invalid_type'
    })
    .map((err) => {
      const receivedMatch = /received (\w+)/.exec(err.message)
      const received = receivedMatch ? receivedMatch[1] : 'unknown'
      return {
        param: formatValidationPath(err.path as (string | number)[]),
        expected: (err as { expected?: string }).expected || 'unknown',
        received,
      }
    })

  // ===== 构建错误消息 =====
  const errorParts: string[] = []

  if (missingParams.length > 0) {
    const missingText =
      missingParams.length === 1
        ? `Missing required parameter: \`${missingParams[0]}\``
        : `Missing required parameters: ${missingParams.map((p) => `\`${p}\``).join(', ')}`
    errorParts.push(missingText)
  }

  if (unexpectedParams.length > 0) {
    const unexpectedText =
      unexpectedParams.length === 1
        ? `Unexpected parameter: \`${unexpectedParams[0]}\``
        : `Unexpected parameters: ${unexpectedParams.map((p) => `\`${p}\``).join(', ')}`
    errorParts.push(unexpectedText)
  }

  if (typeMismatchParams.length > 0) {
    const typeErrors = typeMismatchParams.map(
      ({ param, expected, received }) =>
        `Parameter \`${param}\` expected \`${expected}\` but got \`${received}\``
    )
    errorParts.push(...typeErrors)
  }

  if (actionStringIssues.length > 0) {
    const issue = actionStringIssues[0]
    errorParts.push(
      `Parameter \`${issue.param}\` expected \`${issue.expected}\` but got \`${issue.received}\`. ${issue.hint}`
    )
  }

  if (actionStructureIssues.length > 0) {
    const structureErrors = actionStructureIssues.map(
      ({ param, expected, received }) =>
        `Parameter \`${param}\` expected \`${expected}\` but got \`${received}\``
    )
    errorParts.push(...structureErrors)
  }

  // ===== 组合最终错误消息 =====
  if (errorParts.length > 0) {
    const issueWord = errorParts.length === 1 ? 'issue' : 'issues'
    return `${toolName} failed due to the following ${issueWord}:\n${errorParts.map((e) => `  • ${e}`).join('\n')}`
  }

  // fallback 到原始错误消息
  return `${toolName} validation failed: ${error.message}`
}

/**
 * 获取工具使用示例
 *
 * 为常见工具提供正确使用示例，帮助 LLM 理解正确的格式
 */
export function getToolExample(toolName: string): string {
  const examples: Record<string, any> = {
    wait_for_condition: {
      wait_for_condition: {
        prompt: "描述要等待的条件，如'页面已加载完成'",
        timeout: 10000,
      },
    },
    click_element_by_index: {
      click_element_by_index: {
        index: 16,
      },
    },
    input_text: {
      input_text: {
        index: 26,
        text: '输入的文本',
      },
    },
    done: {
      done: {
        text: '任务完成描述',
        success: true,
      },
    },
    assert: {
      assert: {
        prompt: "要断言的条件，如'输入框值显示为200'",
      },
    },
    scroll: {
      scroll: {
        down: true,
        numPages: 1,
      },
    },
  }

  const example = examples[toolName]
  if (example) {
    return JSON.stringify(example, null, 2)
  }

  // 默认示例
  return `{ "${toolName}": { /* parameters */ } }`
}
