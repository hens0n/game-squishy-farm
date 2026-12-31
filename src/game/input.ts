const MOUSE_TAP_THRESHOLD_PX = 6;
const MOUSE_ORBIT_THRESHOLD_PX = 8;
const TOUCH_TAP_THRESHOLD_PX = 14;

export class Input {
  keys = new Set<string>();
  pointerLocked = false;

  private canvas: HTMLElement;
  private lookDx = 0;
  private lookDy = 0;
  private leftDown = false;
  private leftDragging = false;
  private rightDown = false;
  private middleDown = false;
  private externalMove = { x: 0, z: 0 };
  private movedWhileDown = false;
  private downX = 0;
  private downY = 0;
  private lastMouseX = 0;
  private lastMouseY = 0;
  private activeTouchId: number | null = null;
  private touchDownX = 0;
  private touchDownY = 0;
  private touchLastX = 0;
  private touchLastY = 0;
  private touchDragging = false;
  private tapHandler: ((x: number, y: number) => void) | null = null;

  constructor(canvas: HTMLElement) {
    this.canvas = canvas;
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    document.addEventListener('pointerlockchange', this.onPointerLock);
    canvas.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('mousemove', this.onMouseMove);
    canvas.addEventListener('contextmenu', this.onContextMenu);
    canvas.addEventListener('pointerdown', this.onPointerDown, { passive: false });
    canvas.addEventListener('pointermove', this.onPointerMove, { passive: false });
    canvas.addEventListener('pointerup', this.onPointerUp, { passive: false });
    canvas.addEventListener('pointercancel', this.onPointerCancel);
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    document.removeEventListener('pointerlockchange', this.onPointerLock);
    this.canvas.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('mousemove', this.onMouseMove);
    this.canvas.removeEventListener('contextmenu', this.onContextMenu);
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    this.canvas.removeEventListener('pointermove', this.onPointerMove);
    this.canvas.removeEventListener('pointerup', this.onPointerUp);
    this.canvas.removeEventListener('pointercancel', this.onPointerCancel);
    if (document.pointerLockElement === this.canvas && typeof document.exitPointerLock === 'function') {
      try {
        document.exitPointerLock();
      } catch {
        // ignore
      }
    }
  }

  setExternalMove(x: number, z: number): void {
    this.externalMove.x = x;
    this.externalMove.z = z;
  }

  setTapHandler(fn: ((x: number, y: number) => void) | null): void {
    this.tapHandler = fn;
  }

  resetMovement(): void {
    this.keys.clear();
    this.externalMove.x = 0;
    this.externalMove.z = 0;
    this.leftDown = false;
    this.leftDragging = false;
    this.rightDown = false;
    this.middleDown = false;
    this.movedWhileDown = false;
    this.activeTouchId = null;
    this.touchDragging = false;
    this.lookDx = 0;
    this.lookDy = 0;
  }

  consumeLook(): { x: number; y: number } {
    const x = this.lookDx;
    const y = this.lookDy;
    this.lookDx = 0;
    this.lookDy = 0;
    return { x, y };
  }

  private fireTap(clientX: number, clientY: number): void {
    if (!this.tapHandler) return;
    const rect = this.canvas.getBoundingClientRect();
    this.tapHandler(clientX - rect.left, clientY - rect.top);
  }

  private onPointerDown = (e: PointerEvent) => {
    if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
    e.preventDefault();
    if (this.activeTouchId !== null) return;
    this.activeTouchId = e.pointerId;
    this.touchDownX = e.clientX;
    this.touchDownY = e.clientY;
    this.touchLastX = e.clientX;
    this.touchLastY = e.clientY;
    this.touchDragging = false;
    this.movedWhileDown = false;
  };

  private onPointerMove = (e: PointerEvent) => {
    if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
    if (e.pointerId !== this.activeTouchId) return;
    e.preventDefault();
    const totalDist = Math.hypot(e.clientX - this.touchDownX, e.clientY - this.touchDownY);
    if (totalDist >= TOUCH_TAP_THRESHOLD_PX) {
      this.touchDragging = true;
      this.movedWhileDown = true;
    }
    if (this.touchDragging) {
      this.lookDx += e.clientX - this.touchLastX;
      this.lookDy += e.clientY - this.touchLastY;
    }
    this.touchLastX = e.clientX;
    this.touchLastY = e.clientY;
  };

  private onPointerUp = (e: PointerEvent) => {
    if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
    if (e.pointerId !== this.activeTouchId) return;
    e.preventDefault();
    const dist = Math.hypot(e.clientX - this.touchDownX, e.clientY - this.touchDownY);
    const shouldTap = dist < TOUCH_TAP_THRESHOLD_PX && !this.touchDragging;
    this.activeTouchId = null;
    this.touchDragging = false;
    this.movedWhileDown = false;
    if (shouldTap) this.fireTap(e.clientX, e.clientY);
  };

  private onPointerCancel = (e: PointerEvent) => {
    if (e.pointerId === this.activeTouchId) {
      this.activeTouchId = null;
      this.touchDragging = false;
      this.movedWhileDown = false;
    }
  };

  private onKeyDown = (e: KeyboardEvent) => {
    const tag = (e.target as HTMLElement)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    this.keys.add(e.code);
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
      e.preventDefault();
    }
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
  };

  private onBlur = () => {
    this.resetMovement();
  };

  private onPointerLock = () => {
    this.pointerLocked = document.pointerLockElement === this.canvas;
  };

  private requestSafePointerLock(): void {
    const req = this.canvas.requestPointerLock;
    if (typeof req !== 'function') return;
    try {
      const maybePromise = req.call(this.canvas) as unknown as Promise<void> | undefined;
      if (maybePromise && typeof maybePromise.catch === 'function') {
        maybePromise.catch(() => {});
      }
    } catch {
      // Pointer lock unavailable or rejected
    }
  }

  private onMouseDown = (e: MouseEvent) => {
    this.downX = e.clientX;
    this.downY = e.clientY;
    this.lastMouseX = e.clientX;
    this.lastMouseY = e.clientY;
    this.movedWhileDown = false;
    this.leftDragging = false;

    if (e.button === 2) {
      this.rightDown = true;
      e.preventDefault();
    } else if (e.button === 1) {
      this.middleDown = true;
      e.preventDefault();
    } else if (e.button === 0) {
      this.leftDown = true;
      if (e.detail >= 2 && document.pointerLockElement !== this.canvas) {
        this.requestSafePointerLock();
      }
    }
  };

  private onMouseUp = (e: MouseEvent) => {
    if (e.button === 2) this.rightDown = false;
    if (e.button === 1) this.middleDown = false;
    if (e.button === 0) {
      const dist = Math.hypot(e.clientX - this.downX, e.clientY - this.downY);
      const wasTap =
        this.leftDown &&
        !this.pointerLocked &&
        !this.leftDragging &&
        !this.movedWhileDown &&
        dist < MOUSE_TAP_THRESHOLD_PX;
      this.leftDown = false;
      this.leftDragging = false;
      this.movedWhileDown = false;
      if (wasTap) this.fireTap(e.clientX, e.clientY);
    }
  };

  private onMouseMove = (e: MouseEvent) => {
    const anyDown = this.leftDown || this.rightDown || this.middleDown;
    if (anyDown) {
      const totalDist = Math.hypot(e.clientX - this.downX, e.clientY - this.downY);
      if (totalDist >= MOUSE_TAP_THRESHOLD_PX) {
        this.movedWhileDown = true;
      }
      if (this.leftDown && !this.leftDragging && totalDist >= MOUSE_ORBIT_THRESHOLD_PX) {
        this.leftDragging = true;
      }
    }

    const dx = this.pointerLocked ? e.movementX : e.clientX - this.lastMouseX;
    const dy = this.pointerLocked ? e.movementY : e.clientY - this.lastMouseY;
    this.lastMouseX = e.clientX;
    this.lastMouseY = e.clientY;

    const looking = this.pointerLocked || this.rightDown || this.middleDown || this.leftDragging;
    if (!looking) return;
    this.lookDx += dx;
    this.lookDy += dy;
  };

  private onContextMenu = (e: Event) => {
    e.preventDefault();
  };

  isDown(code: string): boolean {
    return this.keys.has(code);
  }

  /** Movement vector in camera-relative xz (forward/back, left/right) */
  moveVector(): { x: number; z: number } {
    let x = 0;
    let z = 0;
    if (this.isDown('KeyW') || this.isDown('ArrowUp')) z -= 1;
    if (this.isDown('KeyS') || this.isDown('ArrowDown')) z += 1;
    if (this.isDown('KeyA') || this.isDown('ArrowLeft')) x -= 1;
    if (this.isDown('KeyD') || this.isDown('ArrowRight')) x += 1;
    x += this.externalMove.x;
    z += this.externalMove.z;
    const len = Math.hypot(x, z);
    if (len > 1) {
      x /= len;
      z /= len;
    }
    return { x, z };
  }
}
