import { SHAPE_INFO } from '../core/cut';
import { bestOf } from '../core/logbook';
import { SHAPES, type Logbook, type Shape, type Species } from '../core/types';
import { shapePreview } from './art';
import { PickDialog } from './pickDialog';

/** Every cut at a glance, in this gem's own colours. */
export class CutDialog {
  private dialog = new PickDialog('Choose a cut', 'The number is how many facets you cut. ✓ is in your logbook.', 'shape');
  readonly el = this.dialog.el;

  /** `wanted`: cuts a client is waiting for in this gem. */
  open(species: Species, current: Shape | null, book: Logbook, wanted: ReadonlySet<Shape>, onPick: (shape: Shape) => void): void {
    this.dialog.open(
      SHAPES.map((sh) => {
        const { label, facets } = SHAPE_INFO[sh];
        const ticked = bestOf(book, species, sh) !== null;
        return {
          key: sh,
          art: shapePreview(species, sh, 'sprite shape-icon'),
          name: label,
          corner: String(facets),
          ticked,
          note: wanted.has(sh) ? 'Wanted' : undefined,
          noteClass: 'want',
          label: `${label}, ${facets} facets${ticked ? ', in your logbook' : ''}${wanted.has(sh) ? ', wanted by a client' : ''}`,
          sel: current === sh,
        };
      }),
      (key) => onPick(key as Shape),
    );
  }

  close(): void {
    this.dialog.close();
  }
}
