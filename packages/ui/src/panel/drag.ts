import styles from './drag.module.css'

export interface DragConfig {
  element: HTMLElement
  dragHandle: HTMLElement
  storageKey?: string
  onClick?: () => void
}

export class Draggable {
  private element: HTMLElement
  private dragHandle: HTMLElement
  private storageKey: string
  private onClick?: () => void

  private isDragging = false
  private dragOffset = { x: 0, y: 0 }
  private position = { x: 0, y: 0 }
  private hasCustomPosition = false
  private dragStartPos = { x: 0, y: 0 }
  private dragDistance = 0

  private boundHandlers = {
    pointerDown: this.handlePointerDown.bind(this),
    pointerMove: this.handlePointerMove.bind(this),
    pointerUp: this.handlePointerUp.bind(this),
    pointerCancel: this.handlePointerUp.bind(this),
  }

  constructor(config: DragConfig) {
    this.element = config.element
    this.dragHandle = config.dragHandle
    this.storageKey = config.storageKey ?? 'draggable-position'
    this.onClick = config.onClick

    this.init()
  }

  private init(): void {
    this.applyStyles()
    this.loadPosition()
    this.setupEventListeners()
  }

  private applyStyles(): void {
    this.element.classList.add(styles.draggable)
    this.dragHandle.classList.add(styles.dragHandle)
  }

  private setupEventListeners(): void {
    this.dragHandle.addEventListener('pointerdown', this.boundHandlers.pointerDown, {
      capture: true,
    } as any)
  }

  private handlePointerDown(e: PointerEvent): void {
    if (e.button !== 0 && e.pointerType !== 'touch') return

    const target = e.target as HTMLElement
    if (target.closest('button')) {
      return
    }

    e.preventDefault()
    e.stopPropagation()

    this.isDragging = true
    const rect = this.element.getBoundingClientRect()
    this.dragOffset = {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    }
    this.dragStartPos = { x: e.clientX, y: e.clientY }
    this.dragDistance = 0

    target.setPointerCapture(e.pointerId)

    this.element.classList.add(styles.isDragging)
    this.dragHandle.classList.add(styles.isDragging)

    document.addEventListener('pointermove', this.boundHandlers.pointerMove)
    document.addEventListener('pointerup', this.boundHandlers.pointerUp)
    document.addEventListener('pointercancel', this.boundHandlers.pointerCancel)
  }

  private handlePointerMove(e: PointerEvent): void {
    if (!this.isDragging) return

    e.preventDefault()

    const dx = e.clientX - this.dragStartPos.x
    const dy = e.clientY - this.dragStartPos.y
    this.dragDistance = Math.sqrt(dx * dx + dy * dy)

    let newX = e.clientX - this.dragOffset.x
    let newY = e.clientY - this.dragOffset.y

    const rect = this.element.getBoundingClientRect()
    const viewport = { width: window.innerWidth, height: window.innerHeight }

    newX = Math.max(0, Math.min(newX, viewport.width - rect.width))
    newY = Math.max(0, Math.min(newY, viewport.height - rect.height))

    this.position = { x: newX, y: newY }
    this.applyPosition()
  }

  private handlePointerUp(e: PointerEvent): void {
    if (!this.isDragging) return

    this.isDragging = false
    this.hasCustomPosition = true

    const target = e.target as HTMLElement
    target.releasePointerCapture(e.pointerId)

    this.element.classList.remove(styles.isDragging)
    this.dragHandle.classList.remove(styles.isDragging)

    document.removeEventListener('pointermove', this.boundHandlers.pointerMove)
    document.removeEventListener('pointerup', this.boundHandlers.pointerUp)
    document.removeEventListener('pointercancel', this.boundHandlers.pointerCancel)

    if (this.dragDistance < 5) {
      this.onClick?.()
    } else {
      this.savePosition()
    }
  }

  private applyPosition(): void {
    if (this.hasCustomPosition) {
      this.element.style.left = `${this.position.x}px`
      this.element.style.top = `${this.position.y}px`
      this.element.style.bottom = 'auto'
      this.element.style.transform = 'none'
    }
  }

  private savePosition(): void {
    try {
      localStorage.setItem(
        this.storageKey,
        JSON.stringify({
          x: this.position.x,
          y: this.position.y,
          viewport: { width: window.innerWidth, height: window.innerHeight },
        })
      )
    } catch {
      // Silently fail
    }
  }

  private loadPosition(): void {
    try {
      const saved = localStorage.getItem(this.storageKey)
      if (!saved) return

      const data = JSON.parse(saved)
      if (!data || typeof data.x !== 'number' || typeof data.y !== 'number') return

      if (data.viewport) {
        const scaleX = window.innerWidth / data.viewport.width
        const scaleY = window.innerHeight / data.viewport.height
        if (scaleX > 0.5 && scaleX < 2 && scaleY > 0.5 && scaleY < 2) {
          data.x *= scaleX
          data.y *= scaleY
        }
      }

      if (
        data.x >= 0 &&
        data.x <= window.innerWidth - 360 &&
        data.y >= 0 &&
        data.y <= window.innerHeight - 40
      ) {
        this.position = { x: data.x, y: data.y }
        this.hasCustomPosition = true
        this.applyPosition()
      }
    } catch {
      // Silently fail
    }
  }

  dispose(): void {
    this.dragHandle.removeEventListener('pointerdown', this.boundHandlers.pointerDown, {
      capture: true,
    } as any)
    document.removeEventListener('pointermove', this.boundHandlers.pointerMove)
    document.removeEventListener('pointerup', this.boundHandlers.pointerUp)
    document.removeEventListener('pointercancel', this.boundHandlers.pointerCancel)

    this.element.classList.remove(styles.draggable, styles.isDragging)
    this.dragHandle.classList.remove(styles.dragHandle, styles.isDragging)
  }
}
