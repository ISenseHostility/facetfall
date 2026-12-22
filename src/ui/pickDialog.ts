import { clear, h } from './dom';

export interface PickCard {
  key: string;
  art: HTMLElement;
  name: string;
  /** Read out for the whole card. */
  label: string;
  /** Small number in the corner of the picture. */
  corner?: string;
  /** Second line under the name. */
  note?: string;
  sel?: boolean;
  disabled?: boolean;
}

let serial = 0;

/** A grid of pictures in a modal dialog. Picking one closes it. */
export class PickDialog {
  readonly el: HTMLDialogElement;
  private grid: HTMLElement;

  /** `attr` is the data attribute that carries a card's key. */
  constructor(
    title: string,
    note: string,
    private readonly attr: string,
    cls = '',
  ) {
    const id = `pick-dialog-${++serial}`;
    this.grid = h('div', { class: 'cut-grid', role: 'group', 'aria-label': title });
    const close = h('button', { class: 'menu-btn dialog-close', type: 'button', 'aria-label': 'Close' }, '✕');
    close.addEventListener('click', () => this.close());
    this.el = h(
      'dialog',
      { class: `cut-dialog panel ${cls}`, 'aria-labelledby': id },
      h('div', { class: 'dialog-head' }, h('h2', { id }, title), close),
      h('p', { class: 'dialog-note' }, note),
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

  open(cards: readonly PickCard[], onPick: (key: string) => void): void {
    if (this.el.open) return;
    clear(this.grid);
    for (const c of cards) {
      const card = h(
        'button',
        {
          class: `shape-card ${c.sel ? 'sel' : ''}`,
          type: 'button',
          [`data-${this.attr}`]: c.key,
          'aria-label': c.label,
          'aria-pressed': c.sel ? 'true' : 'false',
          disabled: !!c.disabled,
        },
        h('span', { class: 'shape-slot' }, c.art, c.corner ? h('span', { class: 'shape-count num' }, c.corner) : null),
        h('span', { class: 'shape-name' }, c.name),
        c.note ? h('span', { class: 'shape-note' }, c.note) : null,
      );
      card.addEventListener('click', () => {
        if (card.disabled) return;
        this.close();
        onPick(c.key);
      });
      this.grid.appendChild(card);
    }
    this.el.showModal();
    (this.grid.querySelector<HTMLElement>('.sel') ?? this.grid.querySelector<HTMLElement>('button:not(:disabled)'))?.focus();
  }

  close(): void {
    if (this.el.open) this.el.close();
  }
}
