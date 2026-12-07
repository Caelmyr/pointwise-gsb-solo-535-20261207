import {calculate} from './fold.mjs';
import {operands} from './stock.mjs';

// Central modular ruler arithmetic.
// m is the odd modulus actually calibrated by the ruler face at a gap.
// The unique central representative lies in [-(m-1)/2, (m-1)/2].
// The signed carry q is the true Euclidean quotient (raw - out) / m,
// computed on the signed raw value directly: never abs() and re-sign.
export function central(raw, m) {
  if (!Number.isInteger(m) || m < 3 || m % 2 !== 1) throw new Error('A ruler needs an odd modulus of at least 3.');
  if (!Number.isInteger(raw)) throw new Error('A ruler only measures whole raw values.');
  const half = (m - 1) / 2;
  const residue = ((raw % m) + m) % m; // 0..m-1 even for negative raw
  const out = residue > half ? residue - m : residue;
  const q = (raw - out) / m;
  if (out < -half || out > half || raw !== out + m * q) throw new Error('Central representative calibration failed.');
  return {m, raw, out, q};
}

export function rulerTokens() {
  // Leaves keep every true recorded leaf value; they are never pre-reduced.
  return operands.map((value, i) => ({first: i, last: i, value, tree: String(value)}));
}

export function adjacentGaps(groups) {
  return groups.slice(0, -1).map(group => group.last);
}

export function modularFold(groups, gap, op, m) {
  const i = groups.findIndex((group, j) => group.last === gap && groups[j + 1]?.first === gap + 1);
  if (i < 0) throw new Error('Choose a gap between two adjacent current groups.');
  const left = groups[i];
  const right = groups[i + 1];
  const raw = calculate(op, left.value, right.value); // next layer uses true child representatives
  const measure = central(raw, m);
  const result = {first: left.first, last: right.last, value: measure.out, tree: `(${left.tree} ${op} ${right.tree})`};
  return {groups: [...groups.slice(0, i), result, ...groups.slice(i + 2)], left, right, result, ...measure};
}

// Replay a fixed physical order from tokens using an op lookup and a per-gap modulus lookup.
// A missing modulus means the ruler is unread: that step and everything after stay unknown.
// Unread rulers never inherit a source modulus and never get a zero fill.
export function replayOrder(order, opAt, modulusAt) {
  let current = rulerTokens();
  const traces = [];
  let blocked = false;
  for (const gap of order) {
    if (blocked) {
      traces.push({gap, m: null, op: opAt(gap) ?? null, left: null, right: null, raw: null, q: null, out: null, result: null, unknown: true});
      continue;
    }
    const m = modulusAt(gap);
    const op = opAt(gap);
    if (m === null || m === undefined || op === null || op === undefined) {
      traces.push({gap, m: m ?? null, op: op ?? null, left: null, right: null, raw: null, q: null, out: null, result: null, unknown: true});
      blocked = true;
      continue;
    }
    const change = modularFold(current, gap, op, m);
    current = change.groups;
    traces.push({gap, m, op, left: change.left, right: change.right, raw: change.raw, q: change.q, out: change.out, result: change.result, unknown: false});
  }
  const lastKnown = [...traces].reverse().find(trace => !trace.unknown);
  return {traces, final: lastKnown ? lastKnown.out : null, complete: !blocked};
}

export const totalCarry = steps => steps.reduce((sum, step) => sum + Math.abs(step.q ?? 0), 0);
