export class Input {
  keys = new Set<string>();
  pointerLocked = false;

  private canvas: HTMLElement;
  private lookDx = 0;
  private lookDy = 0;
  private rightDown = false;
  private middleDown = false;
  private externalMove = { x: 0, z: 0 };
  private movedWhileDown = false;
  private downX = 0;
  private downY = 0;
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
    canvas.addEventListener('pointerdown', this.onPointerDown);
    canvas.addEventListener('pointerup', this.onPointerUp);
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
    this.canvas.removeEventListener('pointerup', this.onPointerUp);
    if (document.pointerLockElement === this.canvas) {
      document.exitPointerLock();
    }
  }

  setExternalMove(x: number, z: number): void {
    this.externalMove.x = x;
    this.externalMove.z = z;
  }

  setTapHandler(fn: ((x: number, y: number) => void) | null): void {
    this.tapHandler = fn;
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
    if (e.pointerType === 'touch' || e.pointerType === 'pen') {
      this.downX = e.clientX;
      this.downY = e.clientY;
      this.movedWhileDown = false;
    }
  };

  private onPointerUp = (e: PointerEvent) => {
    if (e.pointerType === 'touch' || e.pointerType === 'pen') {
      const dist = Math.hypot(e.clientX - this.downX, e.clientY - this.downY);
      if (dist < 18) this.fireTap(e.clientX, e.clientY);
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
    this.keys.clear();
    this.rightDown = false;
    this.middleDown = false;
    this.lookDx = 0;
    this.lookDy = 0;
    this.externalMove.x = 0;
    this.externalMove.z = 0;
  };

  private onPointerLock = () => {
    this.pointerLocked = document.pointerLockElement === this.canvas;
  };

  private onMouseDown = (e: MouseEvent) => {
    this.downX = e.clientX;
    this.downY = e.clientY;
    this.movedWhileDown = false;
    if (e.button === 2) {
      this.rightDown = true;
      e.preventDefault();
    } else if (e.button === 1) {
      this.middleDown = true;
      e.preventDefault();
    } else if (e.button === 0 && e.detail >= 2) {
      // Double-click for free-look (pointer lock); single click is tap-to-interact
      if (document.pointerLockElement !== this.canvas) {
        this.canvas.requestPointerLock();
      }
    }
  };

  private onMouseUp = (e: MouseEvent) => {
    if (e.button === 2) this.rightDown = false;
    if (e.button === 1) this.middleDown = false;
    if (e.button === 0 && !this.pointerLocked) {
      const dist = Math.hypot(e.clientX - this.downX, e.clientY - this.downY);
      if (dist < 12 && !this.movedWhileDown) this.fireTap(e.clientX, e.clientY);
    }
  };

  private onMouseMove = (e: MouseEvent) => {
    if (Math.abs(e.movementX) + Math.abs(e.movementY) > 2) this.movedWhileDown = true;
    const looking = this.pointerLocked || this.rightDown || this.middleDown;
    if (!looking) return;
    this.lookDx += e.movementX;
    this.lookDy += e.movementY;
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
