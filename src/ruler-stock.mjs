import {gapName, plates} from './stock.mjs';

// Central modular ruler mode is built for the same Cinder original ribbon.
export const rulerKind = 'Cinder';
export const sourceModulus = 13; // every source ruler calibrates to the same odd modulus once actually read
export const rulerDefaultLimits = Object.freeze({carry: 3, floor: 0});
export const rackOrder = Object.freeze([1, 2, 0, 4, 3]); // every rack actually reads G1 first, then this order
export const rackFloor = 5; // a rack accepts only a final central value >= 5

export const racks = Object.freeze({
  Exact: {modulus: 13, covered: null},
  Wide: {modulus: 15, covered: null},
  Covered: {modulus: 13, covered: 3}, // the last G3 ruler is physically covered and never read
});
export const rackNames = Object.freeze(Object.keys(racks));

export function rulerOperator(gap) {
  if (!Number.isInteger(gap) || !plates[rulerKind][gap]) throw new Error('Choose a real Cinder gap.');
  return plates[rulerKind][gap];
}

export function rulerPlate(lot, gap) {
  return `${lot}-R${gapName(gap)}`;
}

// Local rack rulers carry their own plate id and their own independently calibrated modulus.
export function rackPlate(rack, gap) {
  const prefix = {Exact: 'EX-13', Wide: 'WD-15', Covered: 'CV-13'}[rack];
  if (!prefix) throw new Error('Unknown receiving rack.');
  return `${prefix}-${gapName(gap)}`;
}

export function rackModulus(rack, gap) {
  const config = racks[rack];
  if (!config) throw new Error('Unknown receiving rack.');
  if (config.covered !== null && gap === config.covered) return null; // covered ruler stays unread, never zero-filled
  return config.modulus;
}
