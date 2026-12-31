import type { Input } from '../game/input';

export type TouchAction = 'interact' | 'pet' | 'bag';

const DEADZONE = 0.12;

/**
 * Virtual joystick + action buttons + smooth camera rotate buttons
 * for touch / tablet / kid-friendly play.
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
  private onAction: (action: TouchAction) => void;
  private onRotate: (dir: number, dt: number) => void;
  private rotateDir = 0;
  private rotateRaf = 0;
  private rotateLastTime = 0;
  private rotatePointerId: number | null = null;

  constructor(
    parent: HTMLElement,
    input: Input,
    onAction: (action: TouchAction) => void,
    onRotate: (dir: number, dt: number) => void = () => {},
  ) {
    this.input = input;
    this.onAction = onAction;
    this.onRotate = onRotate;
    this.root = document.createElement('div');
    this.root.className = 'touch-controls';
    this.root.setAttribute('aria-label', 'Touch controls');
    this.root.innerHTML = `
      <div class="touch-stick" role="application" aria-label="Move joystick">
        <div class="touch-stick-base"></div>
        <div class="touch-stick-knob"></div>
      </div>
      <div class="touch-right-cluster">
        <div class="touch-rotate-row">
          <button type="button" class="touch-rotate-btn" data-rotate="1" aria-label="Turn camera left">⟲</button>
          <button type="button" class="touch-rotate-btn" data-rotate="-1" aria-label="Turn camera right">⟳</button>
        </div>
        <div class="touch-actions">
          <button type="button" class="touch-btn pet" data-action="pet" aria-label="Pet squishy">💕</button>
          <button type="button" class="touch-btn interact" data-action="interact" aria-label="Interact">✨</button>
          <button type="button" class="touch-btn bag" data-action="bag" aria-label="Open bag">🎒</button>
        </div>
      </div>
    `;
    parent.appendChild(this.root);
    this.stick = this.root.querySelector('.touch-stick') as HTMLElement;
    this.knob = this.root.querySelector('.touch-stick-knob') as HTMLElement;

    this.stick.addEventListener('pointerdown', this.onStickDown);
    window.addEventListener('pointermove', this.onStickMove);
    window.addEventListener('pointerup', this.onPointerEnd);
    window.addEventListener('pointercancel', this.onPointerEnd);
    window.addEventListener('blur', this.onWindowBlur);
    document.addEventListener('visibilitychange', this.onVisibilityChange);

    this.root.querySelectorAll('[data-action]').forEach((btn) => {
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const action = (btn as HTMLElement).dataset.action as TouchAction;
        this.onAction(action);
      });
    });

    this.root.querySelectorAll('[data-rotate]').forEach((btn) => {
      btn.addEventListener('pointerdown', (e) => {
        const pe = e as PointerEvent;
        pe.preventDefault();
        pe.stopPropagation();
        const dir = Number((btn as HTMLElement).dataset.rotate) || 0;
        this.startRotate(dir, pe.pointerId);
      });
      btn.addEventListener('pointerleave', () => this.stopRotate());
      btn.addEventListener('pointercancel', () => this.stopRotate());
    });
  }

  /** Stop active joystick drag and camera rotation cleanly. */
  reset(): void {
    this.activeId = null;
    this.knob.style.transform = 'translate(-50%, -50%)';
    this.stick.classList.remove('active');
    this.input.setExternalMove(0, 0);
    this.stopRotate();
  }

  dispose(): void {
    this.reset();
    this.stick.removeEventListener('pointerdown', this.onStickDown);
    window.removeEventListener('pointermove', this.onStickMove);
    window.removeEventListener('pointerup', this.onPointerEnd);
    window.removeEventListener('pointercancel', this.onPointerEnd);
    window.removeEventListener('blur', this.onWindowBlur);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    this.root.remove();
  }

  private onWindowBlur = () => {
    this.reset();
  };

  private onVisibilityChange = () => {
    if (document.visibilityState === 'hidden') this.reset();
  };

  private startRotate(dir: number, pointerId: number): void {
    this.stopRotate();
    if (!dir) return;
    this.rotateDir = dir;
    this.rotatePointerId = pointerId;
    this.rotateLastTime = performance.now();
    // Immediate small nudge so quick taps feel responsive
    this.onRotate(dir, 0.08);
    const step = (now: number) => {
      if (!this.rotateDir) return;
      const dt = Math.min((now - this.rotateLastTime) / 1000, 0.05);
      this.rotateLastTime = now;
      this.onRotate(this.rotateDir, dt);
      this.rotateRaf = requestAnimationFrame(step);
    };
    this.rotateRaf = requestAnimationFrame(step);
  }

  private stopRotate(): void {
    this.rotateDir = 0;
    this.rotatePointerId = null;
    if (this.rotateRaf) {
      cancelAnimationFrame(this.rotateRaf);
      this.rotateRaf = 0;
    }
  }

  private onStickDown = (e: PointerEvent) => {
    if (this.activeId !== null) return;
    e.preventDefault();
    e.stopPropagation();
    this.activeId = e.pointerId;
    this.stick.classList.add('active');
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

  private onPointerEnd = (e: PointerEvent) => {
    if (e.pointerId === this.activeId) {
      this.activeId = null;
      this.stick.classList.remove('active');
      this.knob.style.transform = 'translate(-50%, -50%)';
      this.input.setExternalMove(0, 0);
    }
    if (e.pointerId === this.rotatePointerId) {
      this.stopRotate();
    }
  };

  private apply(cx: number, cy: number): void {
    let dx = cx - this.baseX;
    let dy = cy - this.baseY;
    const len = Math.hypot(dx, dy);
    if (len < 0.0001) {
      this.knob.style.transform = 'translate(-50%, -50%)';
      this.input.setExternalMove(0, 0);
      return;
    }
    const clamped = Math.min(len, this.radius);
    const vx = (dx / len) * clamped;
    const vy = (dy / len) * clamped;
    this.knob.style.transform = `translate(calc(-50% + ${vx}px), calc(-50% + ${vy}px))`;

    const rawMag = clamped / this.radius;
    if (rawMag < DEADZONE) {
      this.input.setExternalMove(0, 0);
      return;
    }
    const scaledMag = (rawMag - DEADZONE) / (1 - DEADZONE);
    const nx = (dx / len) * scaledMag;
    const nz = (dy / len) * scaledMag;
    this.input.setExternalMove(nx, nz);
  }
}
