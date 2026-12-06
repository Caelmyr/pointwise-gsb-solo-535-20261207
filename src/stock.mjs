export const operands = Object.freeze([8, 3, 2, 1, 4, 2]);
export const plates = Object.freeze({Cinder: ['−', '×', '+', '−', '×'], Chalk: ['−', '×', '+', '+', '×']});
export const docks = Object.freeze(['Ink', 'Flip', 'Veil']);
export const readOrder = Object.freeze([0, 1, 2, 4, 3]);
export const defaultLimits = Object.freeze({peak: 16, floor: -16});
export const receiptLimits = Object.freeze({peak: 8, floor: 6});
export const defaultRoute = Object.freeze([1, 3, 4, 2, 0]);
export const gapName = gap => `G${gap}`;

export function originalPlate(kind, gap) {
  if (!Object.hasOwn(plates,kind) || !Number.isInteger(gap) || !plates[kind][gap]) throw new Error('Choose an original gap.');
  return plates[kind][gap];
}

export function localPlate(kind, dock, gap) {
  const index = docks.indexOf(dock);
  if (index < 0) throw new Error('Unknown receiving stand.');
  const original = originalPlate(kind,gap);
  const op = gap !== 3 ? original : dock === 'Veil' ? null : dock === 'Flip' ? (original === '−' ? '+' : '−') : original;
  return {gap, plate: `${['IK-16', 'FL-24', 'VL-32'][index]}-${gapName(gap)}`, op};
}
