import { h, setText } from './dom';

export interface HoldHandlers {
  /** A press. Return false to refuse it. `t` is on the performance.now() clock. */
  down(pointerId: number, t: number): boolean;
  up(pointerId: number, t: number): void;
  cancel(pointerId: number): void;
}

/** Pointer id of a hold that comes from the keyboard. */
const KEYS = -1;

/**
 * A big button that is held down and let go, with whatever goes above it (the bar)
 * as part of the surface. Works with a mouse, a finger, and Space or Enter.
 */
export class HoldSurface {
  readonly el: HTMLElement;
  readonly btn: HTMLButtonElement;
  /** Never the touch target itself, and the button's node is never swapped mid-press. */
  private label: HTMLElement;

  constructor(
    text: string,
    private readonly on: HoldHandlers,
    ...above: Node[]
  ) {
    this.label = h('span', { class: 'hold-label' }, text);
    this.btn = h('button', { class: 'btn btn-gold hold-btn', type: 'button' }, this.label);
    this.el = h('div', { class: 'hold-surface' }, ...above, this.btn);
  }

  text(t: string): void {
    setText(this.label, t);
  }

  held(on: boolean): void {
    this.btn.classList.toggle('held', on);
  }

  mount(signal: AbortSignal): void {
    const s = this.el;
    s.addEventListener('pointerdown', (e) => this.onDown(e), { signal });
    // The release counts wherever it lands, so it is heard on the window. Relying on
    // pointer capture here broke holds that started on the button on some phones.
    window.addEventListener('pointerup', (e) => this.on.up(e.pointerId, time(e)), { signal, capture: true });
    window.addEventListener('pointercancel', (e) => this.on.cancel(e.pointerId), { signal, capture: true });
    // Without this a phone treats the hold as its own long press (text selection,
    // callout, vibration) and takes the finger away from the button.
    s.addEventListener('touchstart', (e) => e.cancelable && e.preventDefault(), { signal, passive: false });
    s.addEventListener('contextmenu', (e) => e.preventDefault(), { signal });
    this.btn.addEventListener(
      'keydown',
      (e) => {
        if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
          e.preventDefault();
          this.on.down(KEYS, performance.now());
        }
      },
      { signal },
    );
    this.btn.addEventListener(
      'keyup',
      (e) => {
        if (e.key === ' ' || e.key === 'Enter') {
          e.preventDefault();
          this.on.up(KEYS, performance.now());
        }
      },
      { signal },
    );
  }

  private onDown(e: PointerEvent): void {
    if (!e.isTrusted) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (!this.on.down(e.pointerId, time(e))) return;
    e.preventDefault();
    // a finger always reports back to the page; a mouse let go outside the window needs capture
    if (e.pointerType !== 'mouse') return;
    try {
      this.el.setPointerCapture(e.pointerId);
    } catch {
      /* pointer already gone */
    }
  }
}

const time = (e: PointerEvent): number => (e.timeStamp > 0 ? e.timeStamp : performance.now());
