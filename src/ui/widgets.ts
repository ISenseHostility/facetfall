import type { Grade } from '../core/balance';
import { gradeOf } from '../core/score';
import { assetUrl } from './assets';
import { fmt, h, replay, setText } from './dom';

export function gradeClass(g: Grade | string): string {
  return `grade grade-${String(g).toLowerCase()}`;
}

export function coin(n: number | string, cls = ''): HTMLSpanElement {
  return h('span', { class: `coins ${cls}` }, h('img', { src: assetUrl('coin8'), alt: '', class: 'coin-icon' }), h('span', { class: 'num' }, typeof n === 'number' ? fmt(n) : n));
}

export function button(
  label: string,
  opts: { kind?: 'gold' | 'dark'; onClick?: (e: MouseEvent) => void; cls?: string; title?: string } = {},
): HTMLButtonElement {
  const b = h('button', { class: `btn ${opts.kind === 'gold' ? 'btn-gold' : 'btn-dark'} ${opts.cls ?? ''}`, type: 'button', title: opts.title ?? null }, label);
  if (opts.onClick) {
    // one action per press: ignore synthetic and repeated clicks while disabled
    b.addEventListener('click', (e) => {
      if (b.disabled) return;
      opts.onClick!(e);
    });
  }
  return b;
}

/** Opens the dialog with everything that is waiting at a bench. */
export class ChangeButton {
  readonly el: HTMLButtonElement;
  private count = h('span', { class: 'choice-act' });
  constructor(text: string, onClick: () => void) {
    this.el = h('button', { class: 'btn btn-dark change-btn', type: 'button', 'aria-haspopup': 'dialog', hidden: true }, h('span', null, text), this.count);
    this.el.addEventListener('click', onClick);
  }
  /** `more` is how many are waiting besides the one on the bench. With none there is nothing to choose. */
  set(more: number): void {
    this.el.hidden = more <= 0;
    setText(this.count, `${more} more`);
  }
}

export function panel(cls: string, ...children: (Node | string | null)[]): HTMLDivElement {
  return h('div', { class: `panel ${cls}` }, ...children);
}

/** The number on a tab or a bench. It hops when there is more to do than before. */
export function setBadge(el: HTMLElement, n: number): void {
  const more = el.textContent !== '' && n > Number(el.textContent);
  el.hidden = n === 0;
  setText(el, String(n));
  if (more) replay(el, 'hop');
}

export class Bar {
  readonly el: HTMLDivElement;
  private fill: HTMLDivElement;
  private ceil: HTMLDivElement | null = null;
  private last = -1;
  constructor(kind: 'gold' | 'green' | 'violet', cls = '', withCeiling = false) {
    this.fill = h('div', { class: `bar-fill fill-${kind}` });
    this.el = h('div', { class: `bar ${cls}` }, this.fill);
    if (withCeiling) {
      this.ceil = h('div', { class: 'bar-ceiling' });
      this.el.appendChild(this.ceil);
    }
  }
  set(fraction: number, ceiling?: number): void {
    const f = Math.max(0, Math.min(1, fraction));
    if (f !== this.last) {
      this.fill.style.width = `${(f * 100).toFixed(2)}%`;
      this.last = f;
    }
    if (this.ceil && ceiling !== undefined) this.ceil.style.left = `${Math.max(0, Math.min(1, ceiling)) * 100}%`;
  }
}

/** "SCORE 85 / 90 · A" line used on every workshop view. */
export class ScoreLine {
  readonly el: HTMLDivElement;
  private score = h('span', { class: 'num score-now' });
  private ceil = h('span', { class: 'num score-ceil' });
  private grade = h('span', { class: 'grade' });
  private bar = new Bar('green', 'score-bar', true);
  constructor(label = 'Score') {
    this.el = h(
      'div',
      { class: 'score-line' },
      h('span', { class: 'label' }, label),
      h('span', { class: 'score-nums' }, this.score, h('span', { class: 'slash' }, ' / '), this.ceil),
      this.grade,
      this.bar.el,
    );
  }
  set(score: number, ceiling: number): void {
    setText(this.score, String(score));
    setText(this.ceil, String(ceiling));
    const g = gradeOf(score);
    setText(this.grade, g);
    this.grade.className = gradeClass(g);
    this.bar.set(score / 100, ceiling / 100);
  }
}

export function label(text: string, cls = ''): HTMLSpanElement {
  return h('span', { class: `label ${cls}` }, text);
}
