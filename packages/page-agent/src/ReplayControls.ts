/**
 * Replay control actions
 */
export type ReplayAction = 'play' | 'pause' | 'stop' | 'speed' | 'stepForward' | 'stepBackward'

/**
 * Replay control callback
 */
export type ReplayControlCallback = (action: ReplayAction, value?: any) => void

/**
 * ReplayControls - Manage replay control buttons and keyboard shortcuts
 *
 * Provides UI controls and keyboard shortcuts for replay playback.
 */
export class ReplayControls {
  #playPauseBtn: HTMLElement
  #stopBtn: HTMLElement
  #speedSelect: HTMLElement
  #callbacks: ReplayControlCallback
  #isPlaying: boolean = true
  #currentSpeed: number = 1

  constructor(container: HTMLElement, callbacks: ReplayControlCallback) {
    this.#callbacks = callbacks

    // Create controls
    const controls = this.#createControls()
    container.appendChild(controls)

    // Get references
    this.#playPauseBtn = controls.querySelector('[data-action="playPause"]')!
    this.#stopBtn = controls.querySelector('[data-action="stop"]')!
    this.#speedSelect = controls.querySelector('[data-action="speed"]')!

    // Setup event handlers
    this.#setupButtons()
    this.#setupKeyboardShortcuts()
  }

  /**
   * Create controls UI
   */
  #createControls(): HTMLElement {
    const container = document.createElement('div')
    container.className = 'replay-controls'

    // Play/Pause button
    const playPauseBtn = document.createElement('button')
    playPauseBtn.className = 'replay-control-btn'
    playPauseBtn.dataset.action = 'playPause'
    playPauseBtn.innerHTML = '⏸ 暂停'
    playPauseBtn.title = '暂停/继续 (Space)'

    // Stop button
    const stopBtn = document.createElement('button')
    stopBtn.className = 'replay-control-btn'
    stopBtn.dataset.action = 'stop'
    stopBtn.innerHTML = '⏹ 停止'
    stopBtn.title = '停止 (Esc)'

    // Speed select
    const speedLabel = document.createElement('span')
    speedLabel.textContent = '速度:'
    speedLabel.className = 'replay-speed-label'

    const speedSelect = document.createElement('select')
    speedSelect.className = 'replay-speed-select'
    speedSelect.dataset.action = 'speed'
    speedSelect.innerHTML = `
      <option value="0.5">0.5x</option>
      <option value="1" selected>1x</option>
      <option value="2">2x</option>
    `
    speedSelect.title = '调整播放速度 (↑/↓)'

    container.appendChild(playPauseBtn)
    container.appendChild(stopBtn)
    container.appendChild(speedLabel)
    container.appendChild(speedSelect)

    this.#applyStyles(container)

    return container
  }

  /**
   * Setup button event handlers
   */
  #setupButtons(): void {
    this.#playPauseBtn.onclick = () => this.togglePlayPause()
    this.#stopBtn.onclick = () => this.stop()
    this.#speedSelect.onchange = (e) => {
      const speed = Number.parseFloat((e.target as HTMLSelectElement).value)
      this.setSpeed(speed)
    }
  }

  /**
   * Setup keyboard shortcuts
   */
  #setupKeyboardShortcuts(): void {
    document.addEventListener('keydown', (e) => {
      // Ignore if user is typing in an input
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return
      }

      switch (e.key) {
        case ' ':
          e.preventDefault()
          this.togglePlayPause()
          break
        case 'Escape':
          e.preventDefault()
          this.stop()
          break
        case 'ArrowRight':
          e.preventDefault()
          this.stepForward()
          break
        case 'ArrowLeft':
          e.preventDefault()
          this.stepBackward()
          break
        case 'ArrowUp':
          e.preventDefault()
          this.increaseSpeed()
          break
        case 'ArrowDown':
          e.preventDefault()
          this.decreaseSpeed()
          break
      }
    })
  }

  /**
   * Toggle play/pause
   */
  togglePlayPause(): void {
    if (this.#isPlaying) {
      this.pause()
    } else {
      this.play()
    }
  }

  /**
   * Play
   */
  play(): void {
    this.#isPlaying = true
    this.#playPauseBtn.innerHTML = '⏸ 暂停'
    this.#callbacks('play')
  }

  /**
   * Pause
   */
  pause(): void {
    this.#isPlaying = false
    this.#playPauseBtn.innerHTML = '▶ 继续'
    this.#callbacks('pause')
  }

  /**
   * Stop
   */
  stop(): void {
    this.#isPlaying = false
    this.#playPauseBtn.innerHTML = '▶ 播放'
    this.#callbacks('stop')
  }

  /**
   * Set speed
   */
  setSpeed(speed: number): void {
    this.#currentSpeed = speed
    ;(this.#speedSelect as HTMLSelectElement).value = String(speed)
    this.#callbacks('speed', speed)
  }

  /**
   * Increase speed
   */
  increaseSpeed(): void {
    const speeds = [0.5, 1, 2]
    const currentIndex = speeds.indexOf(this.#currentSpeed)
    if (currentIndex < speeds.length - 1) {
      this.setSpeed(speeds[currentIndex + 1]!)
    }
  }

  /**
   * Decrease speed
   */
  decreaseSpeed(): void {
    const speeds = [0.5, 1, 2]
    const currentIndex = speeds.indexOf(this.#currentSpeed)
    if (currentIndex > 0) {
      this.setSpeed(speeds[currentIndex - 1]!)
    }
  }

  /**
   * Step forward
   */
  stepForward(): void {
    this.#callbacks('stepForward')
  }

  /**
   * Step backward
   */
  stepBackward(): void {
    this.#callbacks('stepBackward')
  }

  /**
   * Update play/pause state externally
   */
  setPlayingState(isPlaying: boolean): void {
    this.#isPlaying = isPlaying
    this.#playPauseBtn.innerHTML = isPlaying ? '⏸ 暂停' : '▶ 继续'
  }

  /**
   * Apply default styles
   */
  #applyStyles(container: HTMLElement): void {
    container.style.cssText = `
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 12px;
      background: rgba(0, 0, 0, 0.3);
      border-radius: 8px;
    `

    const buttons = container.querySelectorAll('.replay-control-btn')
    buttons.forEach((btn) => {
      ;(btn as HTMLElement).style.cssText = `
        padding: 8px 16px;
        background: rgba(255, 255, 255, 0.1);
        border: 1px solid rgba(255, 255, 255, 0.2);
        border-radius: 6px;
        color: white;
        cursor: pointer;
        font-size: 13px;
        transition: all 0.2s;
      `
    })

    const speedLabel = container.querySelector('.replay-speed-label')!
    ;(speedLabel as HTMLElement).style.cssText = `
      font-size: 12px;
      color: rgba(255, 255, 255, 0.7);
    `

    const speedSelect = container.querySelector('.replay-speed-select')!
    ;(speedSelect as HTMLElement).style.cssText = `
      padding: 6px 8px;
      background: rgba(255, 255, 255, 0.1);
      border: 1px solid rgba(255, 255, 255, 0.2);
      border-radius: 6px;
      color: white;
      cursor: pointer;
      font-size: 12px;
    `
  }

  /**
   * Dispose controls
   */
  dispose(): void {
    // Event listeners are attached to document, so they'll be cleaned up
    // when the element is removed from DOM
  }
}

/**
 * Create replay controls
 */
export function createReplayControls(
  container: HTMLElement,
  callbacks: ReplayControlCallback
): ReplayControls {
  return new ReplayControls(container, callbacks)
}

/**
 * Keyboard shortcut help text
 */
export const KEYBOARD_SHORTCUTS_HELP = `
键盘快捷键:
  Space    - 播放/暂停
  Esc      - 停止
  →        - 下一步
  ←        - 上一步
  ↑        - 加速
  ↓        - 减速
`
