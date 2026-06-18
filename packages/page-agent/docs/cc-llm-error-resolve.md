
完整技术实现细节

1. 工具 Schema 定义层

核心类型定义 (src/Tool.ts:16-23)

export type ToolInputJSONSchema = {
  [x: string]: unknown
  type: 'object'
  properties?: {
    [x: string]: unknown
  }
}

export type Tool<
  Input extends AnyObject = AnyObject,  // Zod schema type
  Output = unknown,
  P extends ToolProgressData = ToolProgressData,
> = {
  readonly inputSchema: Input           // Zod schema 对象
  // ... 其他工具方法
}

实际工具示例 - BashTool

// packages/builtin-tools/src/tools/BashTool/BashTool.tsx

// 1. 定义完整 Schema
const fullInputSchema = lazySchema(() =>
  z.strictObject({
    command: z.string().describe('The command to execute'),
    timeout: semanticNumber(z.number().optional()).describe(
      `Optional timeout in milliseconds (max ${getMaxTimeoutMs
    ),
    description: z.string().optional().describe(`...`),
    run_in_background: semanticBoolean(z.boolean().optional())
      `Set to true to run this command in the background.`,
    ),
    dangerouslyDisableSandbox: semanticBoolean(z.boolean().optional()).describe(
      'Set this to true to dangerously override sandbox mode.'
    ),
    _simulatedSedEdit: z.object({
      filePath: z.string(),
      newContent: z.string(),
    }).optional().describe('Internal: pre-computed sed edit re
  }),
)

// 2. 动态调整 Schema（根据环境变量）
const inputSchema = lazySchema(() =>
  isBackgroundTasksDisabled
    ? fullInputSchema().omit({
        run_in_background: true,
        _simulatedSedEdit: true,
      })
    : fullInputSchema().omit({ _simulatedSedEdit: true }),
)

// 3. 导出类型
export type BashToolInput = z.infer<ReturnType<typeof fullInputSchema>>

---
2. 验证执行层 (src/services/tools/toolExecution.ts)

  Read 1 file

核心验证流程

// src/services/tools/toolExecution.ts:628-694

async function checkPermissionsAndCallTool(
  tool: Tool,
  toolUseID: string,
  input: { [key: string]: boolean | string | number },
  toolUseContext: ToolUseContext,
  // ...
): Promise<MessageUpdateLazy[]> {

  // ===== 步骤 1: Zod 验证 =====
  const parsedInput = tool.inputSchema.safeParse(input)

  // ===== 步骤 2: 处理验证失败 =====
  if (!parsedInput.success) {
    // 2.1 格式化错误信息
    let errorContent = formatZodValidationError(tool.name, parsedInput.error)

    // 2.2 添加延迟加载提示（如果适用）
    const schemaHint = buildSchemaNotSentHint(
      tool,
      toolUseContext.messages,
      toolUseContext.options.tools,
    )
    if (schemaHint) {
      errorContent += schemaHint
      logEvent('tengu_deferred_tool_schema_not_sent', {
        toolName: sanitizeToolNameForAnalytics(tool.name),
        isMcp: tool.isMcp ?? false,
      })
    }

    // 2.3 记录调试日志
    logForDebugging(
      `${tool.name} tool input error: ${errorContent.slice(0, 200)}`,
    )

    // 2.4 记录分析事件
    logEvent('tengu_tool_use_error', {
      error: 'InputValidationError',
      errorDetails: errorContent.slice(0, 2000),
      messageID: messageId,
      toolName: tool.name,
      isMcp: tool.isMcp ?? false,
      queryChainId: toolUseContext.queryTracking?.chainId,
      queryDepth: toolUseContext.queryTracking?.depth,
      mcpServerType,
      mcpServerBaseUrl,
      requestId,
    })

    // 2.5 返回错误消息给 LLM
    return [{
      message: createUserMessage({
        content: [{
          type: 'tool_result',
          content: `<tool_use_error>InputValidationError: ${er,
          is_error: true,
          tool_use_id: toolUseID,
        }],
        toolUseResult: `InputValidationError: ${parsedInput.er
        sourceToolAssistantUUID: assistantMessage.uuid,
      }),
    }]
  }

  // ===== 步骤 3: 自定义验证 =====
  const isValidCall = await tool.validateInput?.(
    parsedInput.data,
    toolUseContext,
  )
  if (isValidCall?.result === false) {
    logForDebugging(
      `${tool.name} tool validation error: ${isValidCall.messa
    )
    // 返回自定义验证错误
    return [/* ... */]
  }

  // ===== 步骤 4: 权限检查 =====
  // ... 权限检查逻辑
}

---
3. 错误格式化层 (src/utils/toolErrors.ts)

完整的错误格式化实现

  Read 1 file

错误格式化详细实现

// src/utils/toolErrors.ts:47-132

/**
 * 将 Zod 验证路径转换为可读字符串
 * ['todos', 0, 'activeForm'] => 'todos[0].activeForm'
 */
function formatValidationPath(path: PropertyKey[]): string {
  if (path.length === 0) return ''

  return path.reduce((acc, segment, index) => {
    const segmentStr = String(segment)
    if (typeof segment === 'number') {
      return `${String(acc)}[${segmentStr}]`  // 数组索引: todos[0]
    }
    return index === 0 ? segmentStr : `${String(acc)}.${segmentStr}`  // 对象属性: todos.name
  }, '') as string
}

/**
 * 核心错误格式化函数
 * 将 Zod 验证错误转换为人类可读且 LLM 友好的错误消息
 */
export function formatZodValidationError(
  toolName: string,
  error: ZodError,
): string {
  // ===== 分类 1: 缺少必需参数 =====
  const missingParams = error.issues
    .filter(err =>
      err.code === 'invalid_type' &&
      err.message.includes('received undefined')
    )
    .map(err => formatValidationPath(err.path))

  // ===== 分类 2: 意外的参数 =====
  const unexpectedParams = error.issues
    .filter(err => err.code === 'unrecognized_keys')
    .flatMap(err => err.keys)

  // ===== 分类 3: 类型不匹配 =====
  const typeMismatchParams = error.issues
    .filter(err =>
      err.code === 'invalid_type' &&
      !err.message.includes('received undefined')
    )
    .map(err => {
      const typeErr = err as { expected: string }
      const receivedMatch = err.message.match(/received (\w+)/
      const received = receivedMatch ? receivedMatch[1] : 'unknown'
      return {
        param: formatValidationPath(err.path),
        expected: typeErr.expected,
        received,
      }
    })

  // ===== 构建错误消息 =====
  let errorContent = error.message
  const errorParts = []

  // 处理缺少参数
  if (missingParams.length > 0) {
    const missingParamErrors = missingParams.map(
      param => `The required parameter \`${param}\` is missing
    )
    errorParts.push(...missingParamErrors)
  }

  // 处理意外参数
  if (unexpectedParams.length > 0) {
    const unexpectedParamErrors = unexpectedParams.map(
      param => `An unexpected parameter \`${param}\` was provi
    )
    errorParts.push(...unexpectedParamErrors)
  }

  // 处理类型不匹配
  if (typeMismatchParams.length > 0) {
    const typeErrors = typeMismatchParams.map(
      ({ param, expected, received }) =>
        `The parameter \`${param}\` type is expected as \`${expected}\` but provided as \`${received}\``
    )
    errorParts.push(...typeErrors)
  }

  // ===== 组合最终错误消息 =====
  if (errorParts.length > 0) {
    errorContent = `${toolName} failed due to the following ${es' : 'issue'}:\n${errorParts.join('\n')}`
  }

  return errorContent
}

---
4. LLM 自我修正机制 (src/query.ts)

  Searched for 3 patterns, read 1 file

LLM 自我修正循环流程

// src/query.ts:850-900 (简化流程)

// ===== 主查询循环 =====
while (needsFollowUp) {
  // 步骤 1: 发送请求到 LLM API
  const stream = await api.messages.create({...})

  // 步骤 2: 处理流式响应
  for await (const message of stream) {
    // 2.1 累积 assistant 消息（包含 tool_use 调用）
    if (message.type === 'assistant') {
      assistantMessages.push(message)

      // 2.2 提取 tool_use 块
      const msgToolUseBlocks = message.message.content.filter(
        content => content.type === 'tool_use'
      )
      if (msgToolUseBlocks.length > 0) {
        toolUseBlocks.push(...msgToolUseBlocks)
        needsFollowUp = true  // 需要执行工具
      }
    }

    // 步骤 3: 执行工具并获取结果
    if (streamingToolExecutor) {
      for (const result of streamingToolExecutor.getCompletedResults()) {
        if (result.message) {
          yield result.message  // 返回 tool_result 消息
          toolResults.push(...normalizeMessagesForAPI(
            [result.message],
            toolUseContext.options.tools,
          ).filter(_ => _.type === 'user'))
        }
      }
    }
  }

  // 步骤 4: 准备下一轮请求
  messagesForQuery = [
    ...getMessagesAfterCompactBoundary(messages),
    ...assistantMessages,  // 包含 tool_use
    ...toolResults,       // 包含 tool_result（包括错误）
  ]
}

// 关键：tool_result 错误消息格式
// 当验证失败时，返回：
{
  type: 'tool_result',
  content: '<tool_use_error>InputValidationError: Bash failed due to the following issue:\nThe parameter `command` type is expected as `string` but
provided as `number`</tool_use_error>',
  is_error: true,
  tool_use_id: 'toolu_xxx'
}

---
5. 延迟加载工具提示 (src/services/tools/toolExecution.ts:593-6

  Read 1 file

延迟加载提示完整实现

// src/services/tools/toolExecution.ts:567-611

export function buildSchemaNotSentHint(
  tool: Tool,
  messages: Message[],
  tools: readonly { name: string }[],
): string | null {
  // ===== 乐观门控检查 =====
  // 检查 1: ToolSearch 是否可用
  if (!isToolSearchEnabledOptimistic()) return null

  // 检查 2: ToolSearch 工具是否存在
  if (!isToolSearchToolAvailable(tools)) return null

  // 检查 3: 此工具是否为延迟加载
  if (!isDeferredTool(tool)) return null

  // 检查 4: 工具是否已被发现
  const discovered = extractDiscoveredToolNames(messages)
  if (discovered.has(tool.name)) return null

  // ===== 构建提示消息 =====
  const toolDisplayName = tool.userFacingName
    ? tool.userFacingName(undefined)
    : tool.name

  return (
    `\n\nTool "${toolDisplayName}" is deferred-loading and neee.\n` +
    `When using OpenAI-compatible models (DeepSeek, Ollama, etc.), follow these steps:\n` +
    `1. First discover the tool with ToolSearch: ${TOOL_SEARCH_TOOL_NAME}("select:${tool.name}")\n` +
    `2. Then call ${toolDisplayName} tool\n` +
    `\nExample:\n` +
    `${TOOL_SEARCH_TOOL_NAME}("select:${tool.name}") → ${toolDisplayName}({ ... })\n` +
    `\nImportant notes:\n` +
    `• Use camelCase parameter names (e.g., taskId), not snake
    `• All task tools (TaskGet, TaskCreate, TaskUpdate, TaskList\n` +
    `• You can discover them all at once: ${TOOL_SEARCH_TOOL_Nte,TaskUpdate,TaskList")\n` +
    `\nSee docs/openai-task-tools.md for detailed guide.`
  )
}

---
完整流程总结

数据流图

┌─────────────────────────────────────────────────────────────
│                        LLM API 请求
│  messages = [user_msg, assistant_msg_with_tool_use, ...]        │
└──────────────────────────┬──────────────────────────────────────┘
                           │
                           ▼
┌─────────────────────────────────────────────────────────────────┐
│                      工具执行入口                                │
│  checkPermissionsAndCallTool(tool, input, context)              │
└──────────────────────────┬──────────────────────────────────
                           │
                           ▼
┌─────────────────────────────────────────────────────────────
│                    步骤 1: Zod 验证
│  const parsedInput = tool.inputSchema.safeParse(input)          │
│                                                                  │
│  Zod 自动检查:
│  • 必需参数是否缺失                                              │
│  • 参数类型是否正确                                              │
│  • 是否有未知参数
│  • 嵌套对象结构是否正确                                          │
└──────────────────────────┬──────────────────────────────────────┘
                           │
              ┌────────────┴────────────┐
              │                         │
              ▼                         ▼
        验证成功                    验证失败
              │                         │
              │                         ▼
              │            ┌─────────────────────────────┐
              │            │  formatZodValidationError()    │
              │            │  • 分类错误（缺失/类型/未知） │
              │            │  • 格式化路径：todos[0].name  │
              │            │  • 提取类型信息               │
              │            └────────────┬────────────────┘
              │                         │
              │                         ▼
              │            ┌─────────────────────────────┐
              │            │  buildSchemaNotSentHint()    │
              │            │  • 检查是否延迟加载          │
              │            │  • 添加发现步骤说明          │
              │            └────────────┬────────────────┘
              │                         │
              │                         ▼
              │            ┌─────────────────────────────┐
              │            │  返回 tool_result 消息       │
              │            │  {                          │
              │            │    type: 'tool_result',      │
              │            │    content: 'InputValidationError
              │            │    is_error: true            │
              │            │  }                          │
              │            └────────────┬────────────────┘
              │                         │
              └────────────┬────────────┘
                           │
                           ▼
              ┌─────────────────────────────┐
              │   步骤 2: 自定义验证        │
              │   tool.validateInput?.()    │
              └────────────┬────────────────┘
                           │
                           ▼
              ┌─────────────────────────────┐
              │   步骤 3: 权限检查          │
              │   tool.checkPermissions()   │
              └────────────┬────────────────┘
                           │
                           ▼
              ┌─────────────────────────────┐
              │   步骤 4: 执行工具          │
              │   tool.call()               │
              └────────────┬────────────────┘
                           │
                           ▼
              ┌─────────────────────────────┐
              │   返回成功结果              │
              │   tool_result 消息          │
              └─────────────────────────────┘

LLM 自我修正循环

┌──────────────────┐
│  第 1 轮对话     │
│  用户: "帮我..." │
│  LLM: tool_use  │  ← 调用工具，格式错误
└────────┬─────────┘
         │
         ▼
┌──────────────────────────────┐
│   Zod 验证失败                │
│   返回 tool_result 错误       │
│   "Bash failed due to..."     │
└────────┬─────────────────────┘
         │
         ▼
┌──────────────────┐
│  第 2 轮对话     │
│  LLM 看到错误    │  ← 自动理解并修正
│  LLM: tool_use  │  ← 重新调用，格式正确
└────────┬─────────┘
         │
         ▼
┌──────────────────────────────┐
│   Zod 验证成功                │
│   执行工具                    │
│   返回成功结果                │
└──────────────────────────────┘

---
关键技术特性

1. 类型安全的 Schema 定义

// 使用 Zod 的 strictObject 确保没有额外参数
z.strictObject({
  command: z.string(),
  timeout: z.number().optional(),
  // ...
})

// 自动推导类型
export type BashToolInput = z.infer<typeof fullInputSchema>

2. 详细的错误分类

- 缺失参数: received undefined
- 类型错误: expected 'string' but received 'number'
- 未知参数: unrecognized_keys

3. 路径格式化

formatValidationPath(['todos', 0, 'activeForm'])
// => 'todos[0].activeForm'

formatValidationPath(['action', 'timeout'])
// => 'action.timeout'

4. 分析指标

logEvent('tengu_tool_use_error', {
  error: 'InputValidationError',
  errorDetails: errorContent.slice(0, 2000),
  toolName: tool.name,
  isMcp: tool.isMcp ?? false,
  queryChainId: toolUseContext.queryTracking?.chainId,
  queryDepth: toolUseContext.queryTracking?.depth,
})

5. 延迟加载支持

if (isDeferredTool(tool) && !discovered.has(tool.name)) {
  // 添加发现步骤提示
  errorContent += buildSchemaNotSentHint(...)
}

---
对比其他项目的优势

┌──────────┬───────────────────────────┬─────────────────┐
│   特性   │         当前项目          │  手动验证方案   │
├──────────┼───────────────────────────┼─────────────────┤
│ 类型推导 │ ✅ 自动从 Zod 推导        │ ❌ 手动维护类型 │
├──────────┼───────────────────────────┼─────────────────┤
│ 错误分类 │ ✅ 三种错误类型           │ ❌ 统一错误消息 │
├──────────┼───────────────────────────┼─────────────────┤
│ 路径信息 │ ✅ 完整路径 todos[0].name │ ⚠️ 仅字段名     │
├──────────┼───────────────────────────┼─────────────────┤
│ 类型对比 │ ✅ expected vs received   │ ❌ 仅说类型错误 │
├──────────┼───────────────────────────┼─────────────────┤
│ 分析指标 │ ✅ 完整的遥测数据         │ ❌ 无指标       │
├──────────┼───────────────────────────┼─────────────────┤
│ 延迟加载 │ ✅ 自动检测并提示         │ ❌ 无支持       │
├──────────┼───────────────────────────┼─────────────────┤
│ 自我修正 │ ✅ 通过 tool_result 循环  │ ⚠️ 需手动重试   │
└──────────┴───────────────────────────┴─────────────────┘

总结：当前项目的 Zod 验证机制提供了完整的类型安全、详细的错误  tool 格式错误的最佳实践。