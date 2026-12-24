import type { Order, Piece, Stone } from '../core/types';
import type { App } from './app';
import { fmt } from './dom';
import { play } from './sound';
import { CLIENT_LIST, wantTitle } from './wants';
import { pieceName, stoneName } from './views/names';

/** "Wanted: +120 ★★ from Captain Orla". What it pays comes first: the lowest phones cut the end off. */
export const wantedText = (o: Order): string => `Wanted: +${fmt(o.bonus)} ${'★'.repeat(o.stars)} from ${CLIENT_LIST[o.client]!.name}`;

/** Hand a gem or a piece to a client, from wherever it is on screen. Returns the coins, or null if it did not go through. */
export function deliverTo(app: App, order: Order, thing: Stone | Piece): number | null {
  const { guild } = app.game;
  const name = 'species' in thing ? stoneName(thing) : pieceName(thing);
  const before = guild.called;
  const r = guild.deliver(order.id, thing.id);
  if (!r.ok) {
    play('blocked');
    app.toast(r.message, 'bad');
    return null;
  }
  app.markTrade();
  play('coin');
  app.toast(`${name} for ${CLIENT_LIST[order.client]!.name}: ${fmt(r.coins)} coins, ${'★'.repeat(r.stars)}`, 'good', 3600);
  if (guild.called && !before) app.toast('Enough stars. The guild wants to see your masterpiece.', 'good', 5000);
  return r.coins;
}

/** What a gem would be good for once it is set: worth knowing before it is sold. */
export function settingNote(wants: readonly (Order | null)[]): string | null {
  if (!wants.length) return null;
  const [first] = wants;
  if (first === null) return 'Good enough for your masterpiece. You could keep it.';
  return `${CLIENT_LIST[first!.client]!.name} would like it set: ${wantTitle(first!.want).replace(/^./, (c) => c.toLowerCase())}.`;
}
