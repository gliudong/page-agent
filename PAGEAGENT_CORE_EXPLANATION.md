# 🧠 PageAgentCore: The Autonomous Browser Pilot

## 🎯 Everyday Analogy

Imagine you're **video calling a friend** and guiding them to use a website:

- **You** (the user) give your friend a task: "Book me a flight to Tokyo"
- **Your friend** (PageAgentCore) is blind to the screen, but can describe what they see
- Your friend **must explain their thinking** before each action:
  - *"I see a search form, I'll click the destination field"*
  - *"I typed 'Tokyo' and see autocomplete suggestions"*
  - *"I'll select the first option"*
- Your friend keeps a **notebook** (history) of everything done
- You can **interrupt** at any time to take control or provide guidance

The key difference? Your friend is **actually an AI** that processes the page structure, not screenshots!

---

## 📊 Architecture Flow

```
┌─────────────────────────────────────────────────────────────────────────┐
│                         PAGE AGENT CORE                                  │
│                       (The Brain & Coordinator)                          │
└─────────────────────────────────────────────────────────────────────────┘
                                    │
        ┌───────────────────────────┼───────────────────────────┐
        │                           │                           │
        ▼                           ▼                           ▼
┌───────────────┐          ┌───────────────┐          ┌───────────────┐
│ PageController│          │      LLM      │          │    Tools      │
│   (Hands)     │          │   (Brain)     │          │  (Abilities)  │
│               │          │               │          │               │
│ • getTree()   │          │ • OpenAI      │          │ • click()     │
│ • click()     │          │ • Anthropic   │          │ • type()      │
│ • type()      │          │ • Reflection  │          │ • scroll()    │
│ • scroll()    │          │   before      │          │ • wait()      │
│               │          │   action      │          │ • ask_user()  │
└───────────────┘          └───────────────┘          └───────────────┘
        ▲                           │                           ▲
        │                           │                           │
        └───────────    ┌───────────┴───────────────┐           └
                        │   Main Execution Loop     │
                        │                           │
                        │   ┌───────────────────┐   │
                        │   │  1. OBSERVE       │   │
                        │   │  Get page state   │   │
                        │   └─────────┬─────────┘   │
                        │             ▼             │
                        │   ┌───────────────────┐   │
                        │   │  2. ASSEMBLE      │   │
                        │   │  Build prompt     │   │
                        │   └─────────┬─────────┘   │
                        │             ▼             │
                        │   ┌───────────────────┐   │
                        │   │  3. THINK         │   │
                        │   │  LLM reasoning    │   │
                        │   └─────────┬─────────┘   │
                        │             ▼             │
                        │   ┌───────────────────┐   │
                        │   │  4. ACT           │   │
                        │   │  Execute tool     │   │
                        │   └─────────┬─────────┘   │
                        │             │             │
                        │   ◀─────────┴───────────▶ │
                        │      (repeat 40x max)     │
                        └───────────────────────────┘

                           Event Broadcasting
                        ┌─────────────────────┐
                        │  • statuschange     │
                        │  • historychange    │
                        │  • activity         │
                        │  • dispose          │
                        └─────────────────────┘
                                 │
                                 ▼
                          ┌──────────┐
                          │   UI     │
                          │  Panel   │
                          └──────────┘
```

---

## 🚶 Step-by-Step Code Walkthrough

### **Part 1: Setup & Initialization**

```typescript
export class PageAgentCore extends EventTarget {
  readonly id = uid()
  readonly config: PageAgentCoreConfig & { maxSteps: number }
  readonly tools: typeof tools
  readonly pageController: PageController

  task = ''
  history: HistoricalEvent[] = []
  disposed = false

  #status: AgentStatus = 'idle'
  #llm: LLM
  #abortController = new AbortController()
```

**What's happening:**
- Each agent gets a **unique ID** (like a session ID)
- Stores **configuration** (max 40 steps by default)
- Holds **all available tools** (click, type, scroll, etc.)
- Maintains **task history** (everything done so far)
- Has **private state** (LLM connection, abort controller, status)

---

### **Part 2: The Constructor**

```typescript
constructor(config: PageAgentCoreConfig) {
  super()

  this.config = { ...config, maxSteps: config.maxSteps ?? 40 }
  this.#llm = new LLM(this.config)
  this.tools = new Map(tools)  // Clone the tools map
  this.pageController = config.pageController

  // Listen for LLM retry events
  this.#llm.addEventListener('retry', (e) => {
    const { attempt, maxAttempts } = e.detail
    this.#emitActivity({ type: 'retrying', attempt, maxAttempts })
    this.history.push({
      type: 'retry',
      message: `LLM retry attempt ${attempt} of ${maxAttempts}`,
      attempt, maxAttempts
    })
    this.#emitHistoryChange()
  })

  // Allow custom tools to override built-ins
  if (this.config.customTools) {
    for (const [name, tool] of Object.entries(this.config.customTools)) {
      if (tool === null) {
        this.tools.delete(name)  // Remove tool
      } else {
        this.tools.set(name, tool)  // Add/override tool
      }
    }
  }
}
```

**Key points:**
- Creates **LLM client** (OpenAI/Anthropic/etc.)
- **Clones** the tools map (so modifications don't affect global)
- Sets up **event listeners** for LLM retries/errors
- Allows **custom tools** to extend or replace built-ins
- Can disable `execute_javascript` tool if not explicitly enabled

---

### **Part 3: Main Execution Loop - The Heart of the Agent**

```typescript
async execute(task: string): Promise<ExecutionResult> {
  if (this.disposed) throw new Error('PageAgent has been disposed')

  this.task = task
  this.taskId = uid()

  // Reset state
  this.history = []
  this.#setStatus('running')
  this.#observations = []
  this.#states = { totalWaitTime: 0, lastURL: '', browserState: null }

  let step = 0

  // ========================================
  // THE MAIN LOOP - Re-act Pattern
  // ========================================
  while (true) {
    try {
      // ──────────────────────────────────────
      // PHASE 1: OBSERVE 👀
      // ──────────────────────────────────────
      console.log(chalk.blue.bold('👀 Observing...'))

      this.#states.browserState = await this.pageController.getBrowserState()
      await this.#handleObservations(step)  // System observations

      // ──────────────────────────────────────
      // PHASE 2: ASSEMBLE PROMPT 📝
      // ──────────────────────────────────────
      const messages = [
        { role: 'system', content: this.#getSystemPrompt() },
        { role: 'user', content: await this.#assembleUserPrompt() }
      ]

      const macroTool = { AgentOutput: this.#packMacroTool() }

      // ──────────────────────────────────────
      // PHASE 3: THINK 🧠
      // ──────────────────────────────────────
      console.log(chalk.blue.bold('🧠 Thinking...'))
      this.#emitActivity({ type: 'thinking' })

      const result = await this.#llm.invoke(messages, macroTool, signal, {
        toolChoiceName: 'AgentOutput',
        normalizeResponse: (res) => normalizeResponse(res, this.tools)
      })

      // ──────────────────────────────────────
      // PHASE 4: RECORD & CHECK ✅
      // ──────────────────────────────────────
      const macroResult = result.toolResult as MacroToolResult
      const { input, output } = macroResult

      const actionName = Object.keys(input.action)[0]

      this.history.push({
        type: 'step',
        stepIndex: step,
        reflection: {
          evaluation_previous_goal: input.evaluation_previous_goal,
          memory: input.memory,
          next_goal: input.next_goal,
        },
        action: {
          name: actionName,
          input: input.action[actionName],
          output: output,
        },
        usage: result.usage,
      })
      this.#emitHistoryChange()

      // ──────────────────────────────────────
      // CHECK: Are we done?
      // ──────────────────────────────────────
      if (actionName === 'done') {
        const success = action.input?.success ?? false
        const text = action.input?.text || 'no text provided'
        console.log(chalk.green.bold('Task completed'), success, text)
        this.#onDone(success)
        return { success, data: text, history: this.history }
      }

    } catch (error) {
      console.error('Task failed', error)
      this.#onDone(false)
      return { success: false, data: String(error), history: this.history }
    }

    // ──────────────────────────────────────
    // CHECK: Step limit
    // ──────────────────────────────────────
    step++
    if (step > this.config.maxSteps) {
      const errorMessage = 'Step count exceeded maximum limit'
      this.#onDone(false)
      return { success: false, data: errorMessage, history: this.history }
    }

    await waitFor(this.config.stepDelay ?? 0.4)  // Brief pause between steps
  }
}
```

---

### **Part 4: The Clever MacroTool Pattern**

```typescript
#packMacroTool(): Tool<MacroToolInput, MacroToolResult> {
  const tools = this.tools

  // Build a union of ALL tool schemas
  const actionSchemas = Array.from(tools.entries()).map(([name, tool]) => {
    return z.object({ [name]: tool.inputSchema }).describe(tool.description)
  })

  const actionSchema = z.union(actionSchemas)

  const macroToolSchema = z.object({
    evaluation_previous_goal: z.string().optional(),  // ✅ Reflection
    memory: z.string().optional(),                    // 💾 Memory
    next_goal: z.string().optional(),                 // 🎯 Planning
    action: actionSchema,                             // ⚡ Action
  })

  return {
    description: 'You MUST call this tool every step!',
    inputSchema: macroToolSchema,
    execute: async (input: MacroToolInput) => {
      // Extract the specific action
      const toolName = Object.keys(input.action)[0]
      const toolInput = input.action[toolName]

      // Log reflection
      if (input.evaluation_previous_goal)
        console.log(`✅: ${input.evaluation_previous_goal}`)
      if (input.memory)
        console.log(`💾: ${input.memory}`)
      if (input.next_goal)
        console.log(`🎯: ${input.next_goal}`)

      // Execute the specific tool
      const tool = tools.get(toolName)
      const result = await tool.execute.bind(this)(toolInput)

      return { input, output: result }
    }
  }
}
```

---

### **Part 5: Building the Prompt**

```typescript
async #assembleUserPrompt(): Promise<string> {
  let prompt = ''

  // 1. Instructions (site-specific rules)
  prompt += await this.#getInstructions()

  // 2. Agent State
  prompt += '<agent_state>\n'
  prompt += '<user_request>\n' + this.task + '\n</user_request>\n'
  prompt += '<step_info>\n'
  prompt += `Step ${stepCount + 1} of ${this.config.maxSteps}\n`
  prompt += `Current time: ${new Date().toLocaleString()}\n`
  prompt += '</step_info>\n'
  prompt += '</agent_state>\n\n'

  // 3. Agent History (journal)
  prompt += '<agent_history>\n'
  for (const event of this.history) {
    if (event.type === 'step') {
      prompt += `<step_${event.stepIndex}>\n`
      prompt += `Evaluation: ${event.reflection.evaluation_previous_goal}\n`
      prompt += `Memory: ${event.reflection.memory}\n`
      prompt += `Next Goal: ${event.reflection.next_goal}\n`
      prompt += `Action Results: ${event.action.output}\n`
      prompt += `</step_${event.stepIndex}>\n`
    } else if (event.type === 'observation') {
      prompt += `<sys>${event.content}</sys>\n`
    }
  }
  prompt += '</agent_history>\n\n'

  // 4. Browser State (current page)
  prompt += '<browser_state>\n'
  prompt += browserState.header + '\n'
  prompt += pageContent + '\n'
  prompt += browserState.footer + '\n'
  prompt += '</browser_state>\n\n'

  return prompt
}
```

---

## ⚠️ GOTCHA: The Two Memory Systems

This is the **most important** thing to understand:

### **1. History Events (Persistent Memory)**
```typescript
this.history.push({
  type: 'step',
  stepIndex: 5,
  reflection: { ... },
  action: { ... },
  usage: { ... },
})
```
- **Purpose**: Agent's **long-term memory**
- **Included in LLM context** ✅
- **Survives across steps**
- **Affects future decisions**
- Types: `step`, `observation`, `user_takeover`

### **2. Activity Events (Transient Feedback)**
```typescript
this.#emitActivity({
  type: 'executing',
  tool: 'click',
  input: { element: 42 },
})
```
- **Purpose**: **Real-time UI feedback** only
- **NOT included in LLM context** ❌
- **Ephemeral** (not stored)
- **Does NOT affect reasoning**
- Types: `thinking`, `executing`, `executed`, `retrying`, `error`

**Why the split?**

Imagine you're watching a chef cook:
- **History** = The recipe they're following (affects the outcome)
- **Activity** = "Chef is currently chopping onions" (just visual feedback)

If you included "chopping onions" in the recipe, it would clutter it and confuse the chef!

---

## 🎯 Key Design Patterns

### **1. Reflection-Before-Action**
The agent **cannot** just execute tools randomly. It must:
1. Reflect on what happened
2. Update its memory
3. Plan the next goal
4. **THEN** choose an action

This prevents "mindless clicking" and encourages intentional behavior.

### **2. AbortController Pattern**
```typescript
this.#abortController = new AbortController()

// Later, can stop mid-execution
this.#abortController.abort()  // Cancels in-flight LLM requests
```

### **3. Event-Driven Architecture**
```typescript
this.dispatchEvent(new Event('statuschange'))
this.dispatchEvent(new CustomEvent('activity', { detail: activity }))
```

Allows UI components to react to agent state changes without tight coupling.

---

## 🔥 Common Mistakes to Avoid

### ❌ **Mistake 1: Thinking history and activity are the same**

```typescript
// WRONG: Thinking activity events affect the agent
this.#emitActivity({ type: 'error', message: 'Network error' })
// This does NOT affect the agent's reasoning!

// CORRECT: Understanding history affects the agent
this.history.push({ type: 'observation', content: 'Network error' })
// This WILL be included in the next LLM prompt!
```

### ❌ **Mistake 2: Thinking the agent sees visual screenshots**

```typescript
// WRONG: The agent "sees" the page visually
// The agent actually gets a TEXT representation of the DOM tree!

// CORRECT: Understanding the agent gets structured text
"<button>Submit</button>"
"<input type='text' placeholder='Email'>"
```

The agent processes **semantic HTML structure**, not pixels!

### ❌ **Mistake 3: Assuming tools execute directly on DOM**

```typescript
// WRONG: Tools directly manipulate DOM
// Tools actually delegate to PageController!

// CORRECT: Tools → PageController → DOM
tool.click() → pageController.click() → DOM operation
```

This separation allows:
- **Testing** without a real browser
- **Different implementations** (puppeteer, playwright, etc.)
- **Visual feedback** (SimulatorMask)

---

## 🎓 Summary

**PageAgentCore** is a sophisticated Re-act agent that:

1. **Observes** the page through PageController (DOM structure)
2. **Thinks** using LLM with full context (history + current state)
3. **Acts** through tools (click, type, scroll, etc.)
4. **Reflects** before each action (evaluation, memory, planning)
5. **Records** everything in persistent history
6. **Repeats** until done, error, or step limit

The **MacroTool pattern** enforces structured reflection, ensuring the agent maintains context and makes intelligent decisions rather than acting randomly.

**Key insight:** This isn't a script executor—it's a **reasoning engine** that maintains memory, learns from actions, and makes autonomous decisions about web automation! 🚀

---

## 📚 Related Files

- `packages/page-controller/src/PageController.ts` - DOM operations
- `packages/core/src/tools/index.ts` - Available tools
- `packages/core/src/prompts/system_prompt.md` - Agent's system prompt
- `packages/llms/src/index.ts` - LLM client implementation
