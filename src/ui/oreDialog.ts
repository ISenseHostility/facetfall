import { cm3, metalLeft, oreSellPrice } from '../core/metal';
import type { OreLot } from '../core/types';
import { lotIcon } from './metalArt';
import { PickDialog } from './pickDialog';
import { lotName, metalName } from './views/names';

/** All the ore that is waiting at a bench, the dearest first. */
export class OreDialog {
  private dialog = new PickDialog('Choose an ore', 'Dearest first. The number is the cm³ of metal left in it.', 'ore', 'ore-dialog');
  readonly el = this.dialog.el;

  open(lots: readonly OreLot[], current: OreLot | null, onPick: (id: string) => void): void {
    this.dialog.open(
      [...lots]
        .sort((a, b) => oreSellPrice(b) - oreSellPrice(a) || a.serial - b.serial)
        .map((l) => ({
          key: l.id,
          art: lotIcon(l, 'sprite shape-icon'),
          name: metalName(l.metal, true),
          corner: l.grade,
          note: (metalLeft(l) / 1000).toFixed(2),
          label: `${lotName(l)}, grade ${l.grade}, ${cm3(metalLeft(l))} of metal left`,
          sel: l === current,
        })),
      onPick,
    );
  }

  close(): void {
    this.dialog.close();
  }
}
