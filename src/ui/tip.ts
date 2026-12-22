import type { App } from './app';
import { h } from './dom';
import type { ViewId } from './workshops';

/**
 * A view's first-time tip.
 *
 * Desktop: a card over the art that goes away with the first action. Phone: the
 * card would hide the very thing it talks about, so the tip is a strip of its own
 * above the art. There it stays until it is closed, the job is done or the view is
 * left, so nothing moves under the finger in the middle of an action.
 */
export class TipCard {
  readonly el: HTMLElement;
  private strip = false;
  private pinned = false;
  /** The strip went away with the job; its room goes to the art when the next job starts. */
  private roomLeft = false;

  constructor(
    private app: App,
    private key: ViewId,
    title: string,
    text: string,
  ) {
    const close = h('button', { class: 'tip-close', type: 'button', 'aria-label': 'Close tip' }, '✕');
    close.addEventListener('click', () => {
      this.pinned = false;
      app.tips.mark(key);
      app.refresh();
    });
    this.el = h('div', { class: 'tip-card outlined', hidden: true }, h('strong', null, title), h('span', null, text), close);
  }

  /** The view is entered: a tip that has done its job is not shown again. */
  mount(): void {
    this.roomLeft = false; // the view has just been measured
    if (this.app.tips.has(this.key)) this.pinned = false;
  }

  /** Phone: first row of the view. Desktop: on top of `art`. */
  place(mobile: boolean, view: HTMLElement, art: HTMLElement): void {
    this.strip = mobile;
    if (mobile) {
      if (view.firstChild !== this.el) view.prepend(this.el);
    } else if (this.el.parentElement !== art) art.appendChild(this.el);
  }

  /** Call on every render. `wanted`: the tip fits what the player is doing now. */
  update(wanted: boolean): void {
    const seen = this.app.tips.has(this.key);
    if (!seen) this.pinned = true;
    else if (!wanted) this.pinned = false;
    const hidden = !wanted || !(this.strip ? this.pinned : !seen);
    const changed = hidden !== this.el.hidden;
    this.el.hidden = hidden;
    if (!this.strip) return;
    // The strip takes room from the art, so the view has to be measured again. Not at
    // the moment a job is done, though: the finished gem would jump to another size.
    if (changed && !wanted) this.roomLeft = true;
    else if (changed || (wanted && this.roomLeft)) {
      this.roomLeft = false;
      queueMicrotask(() => this.app.relayout());
    }
  }
}
