/**
 * Example: Multi-Strategy Selector Generation
 *
 * This example demonstrates how the new multi-strategy selector generation
 * improves robustness and handles various UI changes.
 */
import { SelectorGenerator } from '@page-agent/recorder'
import {
  filterUtilityClasses,
  getSemanticClasses,
  isUtilityClass,
  scoreSelectorStrategy,
} from '@page-agent/recorder'

// ============================================================================
// Example 1: Basic Multi-Strategy Generation
// ============================================================================

function example1_BasicGeneration() {
  console.log('=== Example 1: Basic Multi-Strategy Generation ===\n')

  // Create a button with various attributes
  document.body.innerHTML = `
    <button
      id="submit-btn"
      data-testid="submit-button"
      aria-label="Submit the form"
      class="btn btn-primary ml-4 mr-2"
    >
      Submit
    </button>
  `

  const button = document.querySelector('button')!
  const generator = new SelectorGenerator()
  const strategies = generator.generate(button)

  console.log(`Generated ${strategies.length} selector strategies:\n`)

  strategies.forEach((strategy, index) => {
    const score = scoreSelectorStrategy(strategy)
    console.log(
      `${index + 1}. ${strategy.type.padEnd(15)} Priority: ${strategy.priority}, Score: ${score}`
    )
    console.log(`   Selector: ${strategy.selector}`)
    console.log(`   Robustness: ${strategy.robustness}\n`)
  })
}

// ============================================================================
// Example 2: Utility Class Filtering
// ============================================================================

function example2_UtilityClassFiltering() {
  console.log('\n=== Example 2: Utility Class Filtering ===\n')

  document.body.innerHTML = `
    <button class="btn btn-primary ml-4 mr-2 flex items-center justify-center">
      Click Me
    </button>
  `

  const button = document.querySelector('button')!
  const allClasses = button.className.split(' ').filter((c) => c.trim())

  console.log('All classes:', allClasses.join(', '))

  console.log('\nFiltering utility classes...')
  const semantic = getSemanticClasses(button)
  console.log('Semantic classes:', semantic.join(', '))

  console.log('\nClass-by-class check:')
  allClasses.forEach((className) => {
    const isUtility = isUtilityClass(className)
    console.log(`  ${className.padEnd(20)} ${isUtility ? '❌ Utility' : '✅ Semantic'}`)
  })
}

// ============================================================================
// Example 3: Depth Limiting
// ============================================================================

function example3_DepthLimiting() {
  console.log('\n=== Example 3: Depth Limiting ===\n')

  // Create a deeply nested button
  document.body.innerHTML = `
    <div class="app-container">
      <div class="main-content">
        <div class="content-wrapper">
          <div class="form-container">
            <div class="form-group">
              <div class="button-wrapper">
                <button id="deep-btn">Click</button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  `

  const button = document.querySelector('#deep-btn')!

  // Generate with default depth limit (3)
  const generator = new SelectorGenerator({ maxDepth: 3 })
  const strategies = generator.generate(button)
  const structuralStrategy = strategies.find((s) => s.type === 'structural')

  console.log('Button is 7 levels deep in DOM')
  console.log(`Structural selector (limited to 3 levels): ${structuralStrategy?.selector}`)

  const depth = (structuralStrategy?.selector.match(/>/g) || []).length
  console.log(`Actual depth: ${depth} levels`)
}

// ============================================================================
// Example 4: Robustness Comparison
// ============================================================================

function example4_RobustnessComparison() {
  console.log('\n=== Example 4: Robustness Comparison ===\n')

  // Before: Deep path with utility classes
  const before =
    'div.app-container > div.main-content > div.content-wrapper > div.form-container > div.form-group > div.button-wrapper > button.ml-4'

  // After: Short semantic selector
  const after = 'button#deep-btn'

  console.log('Before Phase 2:')
  console.log(`  ${before}`)
  console.log(`  Depth: ${(before.match(/>/g) || []).length} levels`)
  console.log(`  Contains utility classes: ${before.includes('ml-4') ? 'Yes' : 'No'}`)
  console.log(`  Fragile: Yes ❌`)

  console.log('\nAfter Phase 2:')
  console.log(`  ${after}`)
  console.log(`  Depth: ${(after.match(/>/g) || []).length} levels`)
  console.log(`  Contains utility classes: ${after.includes('ml-') ? 'Yes' : 'No'}`)
  console.log(`  Fragile: No ✅`)
}

// ============================================================================
// Example 5: Handling UI Changes
// ============================================================================

function example5_HandlingUIChanges() {
  console.log('\n=== Example 5: Handling UI Changes ===\n')

  // Scenario 1: Insert new element
  console.log('\nScenario 1: New button inserted before target')
  console.log('Before: <div><button id="target">Click</button></div>')
  console.log('After:  <div><button id="new">New</button><button id="target">Click</button></div>')

  console.log('\nOld selector: div > button (would fail)')
  console.log('New selector: #target (still works ✅)')

  // Scenario 2: Wrapper added
  console.log('\n\nScenario 2: Wrapper div added')
  console.log('Before: <div class="form"><button id="submit">Submit</button></div>')
  console.log(
    'After:  <div class="form"><div class="wrapper"><button id="submit">Submit</button></div></div>'
  )

  console.log('\nOld selector: .form > button (would fail)')
  console.log('New selector: #submit (still works ✅)')

  // Scenario 3: Class name change
  console.log('\n\nScenario 3: CSS framework upgrade')
  console.log('Before: <button class="jc-button">Click</button>')
  console.log('After:  <button class="btn-primary">Click</button>')

  console.log('\nOld selector: .jc-button (would fail)')
  console.log('New strategies:')
  console.log('  1. Try #id if available')
  console.log('  2. Try :has-text("Click")')
  console.log('  3. Multiple fallbacks ✅')
}

// ============================================================================
// Example 6: Scoring Different Selectors
// ============================================================================

function example6_SelectorScoring() {
  console.log('\n=== Example 6: Selector Scoring ===\n')

  const selectors = [
    { type: 'data-testid', selector: '[data-testid="submit"]' },
    { type: 'aria', selector: '[aria-label="Submit"]' },
    { type: 'id', selector: '#submit' },
    { type: 'text', selector: 'button:has-text("Submit")' },
    { type: 'class', selector: 'button.btn' },
    {
      type: 'structural',
      selector: 'div > div > div > button',
    },
    {
      type: 'structural',
      selector: 'div > div > div > div > div > button',
    },
  ]

  console.log('Selector Scoring (higher = better):\n')
  selectors.forEach(({ type, selector }) => {
    const strategy = {
      selector,
      type: type as any,
      priority: 1,
      robustness: 'high' as any,
    }
    const score = scoreSelectorStrategy(strategy)
    const depth = (selector.match(/>/g) || []).length

    console.log(`${type.padEnd(15)} Score: ${score.toString().padStart(3)} Depth: ${depth}`)
    console.log(`  ${selector}\n`)
  })
}

// ============================================================================
// Example 7: Real-World Usage
// ============================================================================

async function example7_RealWorldUsage() {
  console.log('\n=== Example 7: Real-World Usage ===\n')

  // Create a realistic form
  document.body.innerHTML = `
    <div class="login-form">
      <div class="form-group">
        <label for="username">Username</label>
        <input
          type="text"
          id="username"
          name="username"
          data-testid="username-input"
          placeholder="Enter your username"
          class="form-control ml-2 mr-2"
        />
      </div>
      <div class="form-group">
        <label for="password">Password</label>
        <input
          type="password"
          id="password"
          name="password"
          placeholder="Enter your password"
          class="form-control"
        />
      </div>
      <div class="form-actions">
        <button
          type="submit"
          class="btn btn-primary"
          data-testid="login-button"
          aria-label="Login to account"
        >
          Login
        </button>
      </div>
    </div>
  `

  // Generate strategies for different elements
  const generator = new SelectorGenerator()

  console.log('\n1. Username Input:')
  const usernameInput = document.querySelector('#username')!
  const usernameStrategies = generator.generate(usernameInput)
  usernameStrategies.slice(0, 3).forEach((s, i) => {
    console.log(`   ${i + 1}. ${s.type}: ${s.selector}`)
  })

  console.log('\n2. Login Button:')
  const loginButton = document.querySelector('[data-testid="login-button"]')!
  const buttonStrategies = generator.generate(loginButton)
  buttonStrategies.slice(0, 3).forEach((s, i) => {
    console.log(`   ${i + 1}. ${s.type}: ${s.selector}`)
  })

  // Simulate UI changes and show fallback strategies
  console.log('\n\nScenario: data-testid removed')
  console.log('Fallback strategies:')
  buttonStrategies.slice(1).forEach((s, i) => {
    console.log(`   ${i + 1}. ${s.type}: ${s.selector}`)
  })
}

// ============================================================================
// Run All Examples
// ============================================================================

export async function runMultiStrategyExamples() {
  console.log('🎯 Multi-Strategy Selector Generation Examples\n')
  console.log('='.repeat(70))

  example1_BasicGeneration()
  example2_UtilityClassFiltering()
  example3_DepthLimiting()
  example4_RobustnessComparison()
  example5_HandlingUIChanges()
  example6_SelectorScoring()
  await example7_RealWorldUsage()

  console.log('\n' + '='.repeat(70))
  console.log('✅ All examples completed!')
  console.log('\nKey Takeaways:')
  console.log('  1. Multi-strategy selectors provide robust fallback options')
  console.log('  2. Utility class filtering reduces selector noise')
  console.log('  3. Depth limiting prevents fragile deep paths')
  console.log('  4. Priority-based retry maximizes success rate')
  console.log('  5. Score-based selection ensures best strategy first')
}

// Auto-run if in browser
if (typeof window !== 'undefined') {
  console.log('🌐 Running in browser environment')
  console.log('\nTo run examples, execute in console:')
  console.log("  import { runMultiStrategyExamples } from '@page-agent/recorder/examples'")
  console.log('  await runMultiStrategyExamples()')

  // Uncomment to auto-run:
  // await runMultiStrategyExamples()
}

// Export for programmatic use
export {
  example1_BasicGeneration,
  example2_UtilityClassFiltering,
  example3_DepthLimiting,
  example4_RobustnessComparison,
  example5_HandlingUIChanges,
  example6_SelectorScoring,
  example7_RealWorldUsage,
}
