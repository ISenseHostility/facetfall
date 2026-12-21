import { SHAPE_INFO } from '../core/cut';
import { SHAPES, type Shape, type Species } from '../core/types';
import { shapePreview } from './art';
import { clear, h } from './dom';

/** Every cut at a glance: a grid in a modal dialog. Picking a cut closes it. */
export class CutDialog {
  readonly el: HTMLDialogElement;
  private grid = h('div', { class: 'cut-grid', role: 'group', 'aria-label': 'Cuts' });

  constructor() {
    const close = h('button', { class: 'menu-btn dialog-close', type: 'button', 'aria-label': 'Close' }, '✕');
    close.addEventListener('click', () => this.close());
    this.el = h(
      'dialog',
      { class: 'cut-dialog panel', 'aria-labelledby': 'cut-dialog-title' },
      h('div', { class: 'dialog-head' }, h('h2', { id: 'cut-dialog-title' }, 'Choose a cut'), close),
      h('p', { class: 'dialog-note' }, 'The number is how many facets you cut.'),
      this.grid,
    );
    // a press on the backdrop lands on the dialog element itself
    this.el.addEventListener('click', (e) => {
      if (e.target !== this.el) return;
      const r = this.el.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) this.close();
    });
    this.el.addEventListener('close', () => clear(this.grid));
  }

  /** Show every cut in this gem's own colours. */
  open(species: Species, current: Shape | null, onPick: (shape: Shape) => void): void {
    if (this.el.open) return;
    clear(this.grid);
    for (const sh of SHAPES) {
      const { label, facets } = SHAPE_INFO[sh];
      const card = h(
        'button',
        {
          class: `shape-card ${current === sh ? 'sel' : ''}`,
          type: 'button',
          'data-shape': sh,
          'aria-label': `${label}, ${facets} facets`,
          'aria-pressed': current === sh ? 'true' : 'false',
        },
        h('span', { class: 'shape-slot' }, shapePreview(species, sh, 'sprite shape-icon'), h('span', { class: 'shape-count num' }, facets)),
        h('span', { class: 'shape-name' }, label),
      );
      card.addEventListener('click', () => {
        this.close();
        onPick(sh);
      });
      this.grid.appendChild(card);
    }
    this.el.showModal();
    (this.grid.querySelector<HTMLElement>('.sel') ?? (this.grid.firstElementChild as HTMLElement)).focus();
  }

  close(): void {
    if (this.el.open) this.el.close();
  }
}
