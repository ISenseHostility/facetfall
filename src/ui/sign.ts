import { assetUrl } from './assets';
import { h, replay } from './dom';
import { setBadge } from './widgets';
import { BENCHES, NAV, WORKSHOPS, type BenchId, type WorkshopId } from './workshops';

/** A workshop's benches in working order, on a board that hangs from the ceiling. */
export class Sign {
  readonly el: HTMLElement;
  private steps = new Map<BenchId, { btn: HTMLButtonElement; badge: HTMLElement }>();

  constructor(shop: WorkshopId, go: (id: BenchId) => void) {
    const board = h('div', { class: 'sign-board' });
    for (const id of WORKSHOPS[shop]) {
      const { label, icon } = BENCHES[id];
      const badge = h('span', { class: 'badge', hidden: true });
      const btn = h(
        'button',
        { class: 'sign-step', type: 'button', 'data-step': id, 'aria-label': label, onclick: () => go(id) },
        h('img', { src: assetUrl(icon), alt: '', class: 'sign-icon' }),
        h('span', { class: 'sign-label' }, label),
        badge,
      );
      this.steps.set(id, { btn, badge });
      board.appendChild(btn);
    }
    const chain = (side: string) => h('span', { class: `sign-chain ${side}`, 'aria-hidden': 'true' });
    const name = NAV.find((n) => n.id === shop)!.label;
    this.el = h('nav', { class: `sign sign-${shop}`, 'aria-label': `${name} benches` }, chain('left'), chain('right'), board);
  }

  select(current: BenchId): void {
    for (const [id, { btn }] of this.steps) {
      btn.classList.toggle('active', id === current);
      if (id === current) btn.setAttribute('aria-current', 'step');
      else btn.removeAttribute('aria-current');
    }
  }

  /** The board was tapped: it swings a little on its chains. */
  sway(): void {
    replay(this.el, 'sway');
  }

  update(waiting: Record<BenchId, number>): void {
    for (const [id, { badge }] of this.steps) setBadge(badge, waiting[id]);
  }
}
