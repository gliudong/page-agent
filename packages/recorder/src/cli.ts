/**
 * CLI Tool for PageAgent Recorder
 *
 * Usage:
 *   npx @page-agent/recorder replay <file.json>
 *   npx @page-agent/recorder replay <file.json> --max-attempts 5
 *   npx @page-agent/recorder --version
 *   npx @page-agent/recorder --help
 */
import { ActionRecorder } from './ActionRecorder.js'
import type { ReplayConfig } from './types.js'

interface CLIOptions {
  file?: string
  maxAttempts?: number
  retryDelay?: number
  waitForStability?: number
  failFast?: boolean
  help?: boolean
  version?: boolean
}

const VERSION = '1.0.0'

/**
 * Show help message
 */
function showHelp(): void {
  console.log(`
PageAgent Recorder CLI - Replay recorded user actions

USAGE:
  npx @page-agent/recorder replay <file> [options]

COMMANDS:
  replay <file>    Replay actions from a JSON recording file

OPTIONS:
  --max-attempts <n>      Maximum retry attempts per event (default: 3)
  --retry-delay <ms>      Delay between retries in ms (default: 500)
  --wait-stability <ms>   Wait time after each event in ms (default: 100)
  --fail-fast            Stop on first failure
  --help                 Show this help message
  --version              Show version number

EXAMPLES:
  # Replay a recording file
  npx @page-agent/recorder replay recording.json

  # Replay with custom retry settings
  npx @page-agent/recorder replay recording.json --max-attempts 5 --retry-delay 1000

  # Replay with fail-fast mode
  npx @page-agent/recorder replay recording.json --fail-fast

  # Show version
  npx @page-agent/recorder --version

FOR BROWSER USE:
  The CLI tool is primarily for Node.js environments.
  For browser usage, use the ActionRecorder API directly:

  import { ActionRecorder } from '@page-agent/recorder'
  const recorder = new ActionRecorder()
  recorder.start()
  // ... perform actions
  const events = recorder.stop()
  const result = await recorder.replay(events)

MORE INFO:
  https://github.com/your-org/page-agent
`)
}

/**
 * Show version
 */
function showVersion(): void {
  console.log(`PageAgent Recorder v${VERSION}`)
}

/**
 * Parse CLI arguments
 */
function parseArgs(args: string[]): { command: string; options: CLIOptions } {
  const options: CLIOptions = {}
  let command = ''

  for (let i = 0; i < args.length; i++) {
    const arg = args[i]

    switch (arg) {
      case '--help':
      case '-h':
        options.help = true
        break
      case '--version':
      case '-v':
        options.version = true
        break
      case '--max-attempts':
        options.maxAttempts = parseInt(args[++i], 10)
        break
      case '--retry-delay':
        options.retryDelay = parseInt(args[++i], 10)
        break
      case '--wait-stability':
        options.waitForStability = parseInt(args[++i], 10)
        break
      case '--fail-fast':
        options.failFast = true
        break
      default:
        if (!arg.startsWith('--')) {
          command = arg
        }
    }
  }

  return { command, options }
}

/**
 * Execute replay command
 */
async function executeReplay(filePath: string, options: CLIOptions): Promise<void> {
  try {
    console.log(`📼 Loading recording from: ${filePath}`)

    // Build replay config
    const config: ReplayConfig = {
      maxAttempts: options.maxAttempts,
      retryDelay: options.retryDelay,
      waitForStability: options.waitForStability,
      failFast: options.failFast,
    }

    // Create recorder and replay
    const recorder = new ActionRecorder()
    const result = await recorder.replayFile(filePath, config)

    // Display results
    console.log('')
    console.log('━'.repeat(60))
    console.log('📊 REPLAY RESULTS')
    console.log('━'.repeat(60))

    if (result.success) {
      console.log(`✅ Success: All events replayed successfully`)
      console.log(``)
      console.log(`Statistics:`)
      console.log(`  Total events:     ${result.statistics.totalEvents}`)
      console.log(`  Successful:       ${result.statistics.successfulEvents}`)
      console.log(`  Failed:           ${result.statistics.failedEvents}`)
      console.log(`  Retry attempts:   ${result.statistics.retryCount}`)
      if (result.statistics.executionTime) {
        console.log(`  Execution time:   ${result.statistics.executionTime}ms`)
      }
    } else {
      console.log(`❌ Failed: Replay stopped at event ${result.statistics.successfulEvents + 1}`)
      console.log(``)
      console.log(`Error: ${result.error?.message}`)
      console.log(``)
      console.log(`Statistics:`)
      console.log(`  Total events:     ${result.statistics.totalEvents}`)
      console.log(`  Successful:       ${result.statistics.successfulEvents}`)
      console.log(`  Failed:           ${result.statistics.failedEvents}`)
      console.log(`  Retry attempts:   ${result.statistics.retryCount}`)

      if (result.failedEvent) {
        console.log(``)
        console.log(`Failed event:`)
        console.log(`  Type: ${result.failedEvent.type}`)
        console.log(`  URL:  ${result.failedEvent.url}`)
      }
    }

    console.log('━'.repeat(60))

    // Exit with appropriate code
    process.exit(result.success ? 0 : 1)
  } catch (error) {
    console.error(`❌ Error: ${(error as Error).message}`)
    process.exit(1)
  }
}

/**
 * Main CLI entry point
 */
export async function main(args: string[] = process.argv.slice(2)): Promise<void> {
  const { command, options } = parseArgs(args)

  // Handle flags
  if (options.help) {
    showHelp()
    return
  }

  if (options.version) {
    showVersion()
    return
  }

  // Handle commands
  switch (command) {
    case 'replay': {
      if (!options.file && args[0] !== 'replay') {
        console.error('❌ Error: No file specified')
        console.log('Run "npx @page-agent/recorder --help" for usage')
        process.exit(1)
      }
      const filePath = args.find((arg) => !arg.startsWith('--')) || options.file
      if (filePath) {
        await executeReplay(filePath, options)
      }
      break
    }

    default:
      if (command) {
        console.error(`❌ Error: Unknown command "${command}"`)
        console.log('Run "npx @page-agent/recorder --help" for usage')
      } else {
        showHelp()
      }
      process.exit(1)
  }
}

// Allow running as script
if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    console.error('Fatal error:', error)
    process.exit(1)
  })
}
