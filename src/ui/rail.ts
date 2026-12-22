import { FORGE_NAV, FORGE_VIEWS, forgeCounts, type App, type ForgeView } from './app';
import { assetUrl } from './assets';
import { h, setText } from './dom';

/** The seven benches of the forge, in order, with what is waiting at each. */
export class StepRail {
  readonly el: HTMLElement;
  private badges = new Map<ForgeView, HTMLElement>();

  constructor(
    private app: App,
    current: ForgeView,
  ) {
    this.el = h('nav', { class: 'rail', 'aria-label': 'Forge benches' });
    for (const id of FORGE_VIEWS) {
      const { label, icon } = FORGE_NAV[id];
      const badge = h('span', { class: 'badge', hidden: true });
      this.badges.set(id, badge);
      this.el.appendChild(
        h(
          'button',
          {
            class: `rail-step ${id === current ? 'active' : ''}`,
            type: 'button',
            'data-step': id,
            'aria-label': label,
            'aria-current': id === current ? 'step' : null,
            onclick: () => app.go(id),
          },
          h('img', { src: assetUrl(icon), alt: '', class: 'rail-icon' }),
          h('span', { class: 'rail-label' }, label),
          badge,
        ),
      );
    }
  }

  update(): void {
    const n = forgeCounts(this.app.game);
    for (const [id, el] of this.badges) {
      el.hidden = n[id] === 0;
      setText(el, String(n[id]));
    }
  }
}
