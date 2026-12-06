import {operands} from './stock.mjs';

export function calculate(op, left, right) {
  if (!['+', '−', '×', null].includes(op)) throw new Error('Unknown operator face.');
  if (left === null || right === null || op === null) return null;
  if (op === '−') return left - right;
  return op === '+' ? left + right : left * right;
}

export function tokens() {
  return operands.map((value,i) => ({first: i,last: i,value,tree: String(value)}));
}

export function adjacent(groups) { return groups.slice(0,-1).map(group => group.last); }

export function fold(groups, gap, op) {
  const i = groups.findIndex((group,j) => group.last === gap && groups[j+1]?.first === gap+1);
  if (i < 0) throw new Error('Choose a gap between two adjacent current groups.');
  const left = groups[i], right = groups[i+1];
  const result = {first: left.first, last: right.last, value: calculate(op,left.value,right.value),tree: `(${left.tree} ${op ?? '?'} ${right.tree})`};
  return {groups: [...groups.slice(0,i),result,...groups.slice(i+2)],left,right,result};
}

export function metrics(results) {
  const known = results.filter(result => result !== null);
  return {peak: results.includes(null) ? null : Math.max(0,...known.map(Math.abs)),knownPeak: Math.max(0,...known.map(Math.abs)),score: results.at(-1) ?? null};
}
