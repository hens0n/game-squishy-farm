import type { Input } from '../game/input';

/**
 * Virtual joystick + action buttons for touch / kid-friendly play.
 * Writes into Input's external move + action queues.
 */
export class TouchControls {
  root: HTMLElement;
  private stick: HTMLElement;
  private knob: HTMLElement;
  private activeId: number | null = null;
  private baseX = 0;
  private baseY = 0;
  private radius = 56;
  private input: Input;
  private onAction: (action: 'interact' | 'pet' | 'bag') => void;

  constructor(
    parent: HTMLElement,
    input: Input,
    onAction: (action: 'interact' | 'pet' | 'bag') => void,
  ) {
    this.input = input;
    this.onAction = onAction;
    this.root = document.createElement('div');
    this.root.className = 'touch-controls';
    this.root.innerHTML = `
      <div class="touch-stick" aria-hidden="true">
        <div class="touch-stick-base"></div>
        <div class="touch-stick-knob"></div>
      </div>
      <div class="touch-actions">
        <button type="button" class="touch-btn pet" data-action="pet" aria-label="Pet">💕</button>
        <button type="button" class="touch-btn interact" data-action="interact" aria-label="Interact">✨</button>
        <button type="button" class="touch-btn bag" data-action="bag" aria-label="Bag">🎒</button>
      </div>
    `;
    parent.appendChild(this.root);
    this.stick = this.root.querySelector('.touch-stick') as HTMLElement;
    this.knob = this.root.querySelector('.touch-stick-knob') as HTMLElement;

    this.stick.addEventListener('pointerdown', this.onStickDown);
    window.addEventListener('pointermove', this.onStickMove);
    window.addEventListener('pointerup', this.onStickUp);
    window.addEventListener('pointercancel', this.onStickUp);

    this.root.querySelectorAll('[data-action]').forEach((btn) => {
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const action = (btn as HTMLElement).dataset.action as 'interact' | 'pet' | 'bag';
        this.onAction(action);
      });
    });
  }

  dispose(): void {
    this.stick.removeEventListener('pointerdown', this.onStickDown);
    window.removeEventListener('pointermove', this.onStickMove);
    window.removeEventListener('pointerup', this.onStickUp);
    window.removeEventListener('pointercancel', this.onStickUp);
    this.root.remove();
    this.input.setExternalMove(0, 0);
  }

  private onStickDown = (e: PointerEvent) => {
    if (this.activeId !== null) return;
    e.preventDefault();
    e.stopPropagation();
    this.activeId = e.pointerId;
    this.stick.setPointerCapture?.(e.pointerId);
    const rect = this.stick.getBoundingClientRect();
    this.baseX = rect.left + rect.width / 2;
    this.baseY = rect.top + rect.height / 2;
    this.radius = rect.width * 0.38;
    this.apply(e.clientX, e.clientY);
  };

  private onStickMove = (e: PointerEvent) => {
    if (e.pointerId !== this.activeId) return;
    e.preventDefault();
    this.apply(e.clientX, e.clientY);
  };

  private onStickUp = (e: PointerEvent) => {
    if (e.pointerId !== this.activeId) return;
    this.activeId = null;
    this.knob.style.transform = 'translate(-50%, -50%)';
    this.input.setExternalMove(0, 0);
  };

  private apply(cx: number, cy: number): void {
    let dx = cx - this.baseX;
    let dy = cy - this.baseY;
    const len = Math.hypot(dx, dy) || 1;
    const clamped = Math.min(len, this.radius);
    dx = (dx / len) * clamped;
    dy = (dy / len) * clamped;
    this.knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
    // screen: up = forward = -z in our move space
    const nx = dx / this.radius;
    const nz = dy / this.radius;
    this.input.setExternalMove(nx, nz);
  }
}
