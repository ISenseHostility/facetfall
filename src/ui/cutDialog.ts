import { SHAPE_INFO } from '../core/cut';
import { SHAPES, type Shape, type Species } from '../core/types';
import { shapePreview } from './art';
import { PickDialog } from './pickDialog';

/** Every cut at a glance, in this gem's own colours. */
export class CutDialog {
  private dialog = new PickDialog('Choose a cut', 'The number is how many facets you cut.', 'shape');
  readonly el = this.dialog.el;

  open(species: Species, current: Shape | null, onPick: (shape: Shape) => void): void {
    this.dialog.open(
      SHAPES.map((sh) => {
        const { label, facets } = SHAPE_INFO[sh];
        return { key: sh, art: shapePreview(species, sh, 'sprite shape-icon'), name: label, corner: String(facets), label: `${label}, ${facets} facets`, sel: current === sh };
      }),
      (key) => onPick(key as Shape),
    );
  }

  close(): void {
    this.dialog.close();
  }
}
