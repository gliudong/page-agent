/**
 * Example: How to use PageAgent Recorder for recording and replaying user actions
 *
 * This example demonstrates:
 * 1. Starting and stopping recording
 * 2. Exporting recordings to different formats
 * 3. Replaying recorded actions
 * 4. Handling errors and retries
 * 5. Working with recordings from files
 */
import { ActionRecorder } from '@page-agent/recorder'
import type { ReplayConfig } from '@page-agent/recorder'

// ============================================================================
// Example 1: Basic Recording and Replay
// ============================================================================

async function basicExample() {
  console.log('=== Example 1: Basic Recording and Replay ===\n')

  // Create a recorder instance
  const recorder = new ActionRecorder()

  // Start recording
  console.log('📼 Starting recording...')
  recorder.start()

  // Simulate user actions (in real usage, these would be actual user interactions)
  // For this example, we'll assume the user performs some actions

  // Wait a bit for user to perform actions
  await new Promise((resolve) => setTimeout(resolve, 5000))

  // Stop recording
  console.log('⏹️  Stopping recording...')
  const events = recorder.stop()

  console.log(`✅ Recorded ${events.length} events\n`)

  // Replay the recorded events
  console.log('🔄 Replaying events...')
  const result = await recorder.replay(events)

  if (result.success) {
    console.log('✅ Replay successful!')
    console.log(
      `   ${result.statistics.successfulEvents}/${result.statistics.totalEvents} events executed`
    )
  } else {
    console.log('❌ Replay failed!')
    console.log(`   Error: ${result.error?.message}`)
  }
}

// ============================================================================
// Example 2: Recording with Export
// ============================================================================

async function exportExample() {
  console.log('\n=== Example 2: Recording with Export ===\n')

  const recorder = new ActionRecorder()

  // Start recording
  recorder.start()

  // User performs actions...

  // Stop recording
  const events = recorder.stop()

  // Export to different formats
  console.log('📄 Exporting recordings...')

  // JSON format
  const jsonExport = recorder.export('json', events)
  console.log('\nJSON Export:')
  console.log(jsonExport.slice(0, 200) + '...')

  // Playwright format
  const playwrightExport = recorder.export('playwright', events)
  console.log('\nPlaywright Export:')
  console.log(playwrightExport.slice(0, 200) + '...')

  // Markdown format
  const markdownExport = recorder.export('markdown', events)
  console.log('\nMarkdown Export:')
  console.log(markdownExport.slice(0, 200) + '...')

  // Save to file (in browser environment, you'd use download)
  // In Node.js:
  // import { writeFileSync } from 'fs'
  // writeFileSync('recording.json', jsonExport)
}

// ============================================================================
// Example 3: Replay with Custom Configuration
// ============================================================================

async function customReplayExample() {
  console.log('\n=== Example 3: Replay with Custom Configuration ===\n')

  const recorder = new ActionRecorder()
  recorder.start()

  // User performs actions...
  await new Promise((resolve) => setTimeout(resolve, 3000))

  const events = recorder.stop()

  // Configure replay with custom settings
  const config: ReplayConfig = {
    maxAttempts: 5, // Retry up to 5 times per event
    retryDelay: 1000, // Wait 1 second between retries
    waitForStability: 200, // Wait 200ms after each event
    failFast: false, // Don't stop on first failure
  }

  console.log('🔄 Replaying with custom config...')
  console.log(`   Max attempts: ${config.maxAttempts}`)
  console.log(`   Retry delay: ${config.retryDelay}ms`)
  console.log(`   Stability wait: ${config.waitForStability}ms`)

  const result = await recorder.replay(events, config)

  console.log('\n📊 Results:')
  console.log(`   Total events: ${result.statistics.totalEvents}`)
  console.log(`   Successful: ${result.statistics.successfulEvents}`)
  console.log(`   Failed: ${result.statistics.failedEvents}`)
  console.log(`   Retries: ${result.statistics.retryCount}`)
}

// ============================================================================
// Example 4: Loading and Replaying from File
// ============================================================================

async function fileReplayExample() {
  console.log('\n=== Example 4: Loading and Replaying from File ===\n')

  const recorder = new ActionRecorder()

  // Replay from a JSON file
  const filePath = './recording.json'

  console.log(`📂 Loading recording from ${filePath}...`)

  try {
    const result = await recorder.replayFile(filePath)

    if (result.success) {
      console.log('✅ Replay from file successful!')
    } else {
      console.log('❌ Replay from file failed!')
      console.log(`   Failed at event: ${result.failedEvent?.type}`)
    }
  } catch (error) {
    console.error(`❌ Error loading file: ${(error as Error).message}`)
  }
}

// ============================================================================
// Example 5: Error Handling and Recovery
// ============================================================================

async function errorHandlingExample() {
  console.log('\n=== Example 5: Error Handling and Recovery ===\n')

  const recorder = new ActionRecorder()
  recorder.start()

  // User performs actions...
  await new Promise((resolve) => setTimeout(resolve, 3000))

  const events = recorder.stop()

  // Configure replay with failFast disabled to continue on errors
  const config: ReplayConfig = {
    maxAttempts: 3,
    retryDelay: 500,
    failFast: false, // Continue even if some events fail
  }

  console.log('🔄 Replaying with error recovery...')
  const result = await recorder.replay(events, config)

  if (result.success) {
    console.log('✅ All events replayed successfully!')
  } else {
    console.log('⚠️  Some events failed, but replay continued')
    console.log(`   Successful: ${result.statistics.successfulEvents}`)
    console.log(`   Failed: ${result.statistics.failedEvents}`)

    // Check detailed event results
    if (result.eventResults) {
      console.log('\n📋 Detailed Results:')
      result.eventResults.forEach((eventResult, index) => {
        const status = eventResult.success ? '✅' : '❌'
        console.log(
          `   ${status} Event ${index + 1}: ${eventResult.event.type} (${eventResult.attempts} attempts)`
        )
        if (!eventResult.success && eventResult.error) {
          console.log(`      Error: ${eventResult.error.message}`)
        }
      })
    }
  }
}

// ============================================================================
// Example 6: Integration with Web Page
// ============================================================================

async function webIntegrationExample() {
  console.log('\n=== Example 6: Integration with Web Page ===\n')

  // This example shows how to integrate recording into a web page
  const recorder = new ActionRecorder()

  // Add recording controls to the page
  const controls = document.createElement('div')
  controls.style.cssText = `
    position: fixed;
    bottom: 20px;
    right: 20px;
    background: #333;
    color: white;
    padding: 10px;
    border-radius: 5px;
    z-index: 10000;
    font-family: sans-serif;
  `

  controls.innerHTML = `
    <div style="margin-bottom: 5px;">
      <button id="record-start">Start Recording</button>
      <button id="record-stop" disabled>Stop</button>
      <button id="record-replay" disabled>Replay</button>
    </div>
    <div id="record-status">Ready</div>
  `

  document.body.appendChild(controls)

  const startBtn = document.getElementById('record-start')!
  const stopBtn = document.getElementById('record-stop')!
  const replayBtn = document.getElementById('record-replay')!
  const statusDiv = document.getElementById('record-status')!

  startBtn.addEventListener('click', () => {
    recorder.start()
    startBtn.disabled = true
    stopBtn.disabled = false
    statusDiv.textContent = 'Recording...'
  })

  stopBtn.addEventListener('click', async () => {
    const events = recorder.stop()
    startBtn.disabled = false
    stopBtn.disabled = true
    replayBtn.disabled = false
    statusDiv.textContent = `Recorded ${events.length} events`
  })

  replayBtn.addEventListener('click', async () => {
    statusDiv.textContent = 'Replaying...'
    const result = await recorder.replay()
    statusDiv.textContent = result.success ? 'Replay successful!' : 'Replay failed!'
  })

  console.log('✅ Recording controls added to page')
  console.log('   Use the buttons in the bottom-right corner to control recording')
}

// ============================================================================
// Example 7: Advanced: Recording with Metadata
// ============================================================================

async function advancedExample() {
  console.log('\n=== Example 7: Advanced Recording with Metadata ===\n')

  const recorder = new ActionRecorder()

  // Start recording
  recorder.start()

  // User performs actions...
  await new Promise((resolve) => setTimeout(resolve, 3000))

  // Stop and get events
  const events = recorder.stop()

  // Add custom metadata to events
  const enrichedEvents = events.map((event) => ({
    ...event,
    metadata: {
      ...event.metadata,
      customField: 'custom value',
      timestamp: new Date().toISOString(),
    },
  }))

  // Export with custom metadata
  console.log('📄 Exporting with custom metadata...')
  const jsonExport = recorder.export('json', enrichedEvents)
  console.log(jsonExport.slice(0, 300) + '...')

  // Replay with enriched events
  console.log('\n🔄 Replaying with enriched events...')
  const result = await recorder.replay(enrichedEvents)

  console.log(`✅ Replay completed: ${result.success ? 'Success' : 'Failed'}`)
}

// ============================================================================
// Run Examples
// ============================================================================

// Check if running in browser or Node.js
if (typeof window !== 'undefined') {
  // Browser environment
  console.log('🌐 Running in browser environment')
  console.log('Available examples:')
  console.log('  1. basicExample()')
  console.log('  2. exportExample()')
  console.log('  3. customReplayExample()')
  console.log('  5. errorHandlingExample()')
  console.log('  6. webIntegrationExample()')
  console.log('  7. advancedExample()')
  console.log('\nTo run an example, open the browser console and type:')
  console.log('  await basicExample()')

  // Auto-run web integration example
  // webIntegrationExample()
} else {
  // Node.js environment
  console.log('🖥️  Running in Node.js environment')
  console.log('Available examples:')
  console.log('  1. basicExample()')
  console.log('  2. exportExample()')
  console.log('  3. customReplayExample()')
  console.log('  4. fileReplayExample()')
  console.log('  5. errorHandlingExample()')
  console.log('  7. advancedExample()')
  console.log('\nTo run an example, execute:')
  console.log('  npm run example')
}

// Export examples for programmatic use
export {
  basicExample,
  exportExample,
  customReplayExample,
  fileReplayExample,
  errorHandlingExample,
  webIntegrationExample,
  advancedExample,
}
