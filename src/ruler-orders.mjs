import {adjacentGaps, modularFold, rulerTokens, totalCarry} from './modular.mjs';
import {rulerGroups, rulerPhysical} from './ruler-journal.mjs';
import {rulerOperator, sourceModulus} from './ruler-stock.mjs';

export function validRulerLimits(rules) {
  return [rules?.carry, rules?.floor].every(Number.isInteger) && rules.carry >= 0 && rules.carry <= 20 && Math.abs(rules.floor) <= 2000;
}

export function rulerMeets(carry, finalValue, rules) {
  return validRulerLimits(rules) && finalValue !== null && finalValue >= rules.floor && carry <= rules.carry;
}

function allGapPermutations() {
  const gaps = [0, 1, 2, 3, 4];
  const out = [];
  const visit = (left, path) => {
    if (!left.length) {out.push(path); return;}
    left.forEach((gap, i) => visit([...left.slice(0, i), ...left.slice(i + 1)], [...path, gap]));
  };
  visit(gaps, []);
  return out;
}

// Enumerate a full physical order from tokens with every ruler at the source modulus.
export function simulateRuler(order, m = sourceModulus) {
  let current = rulerTokens();
  const steps = [];
  for (const gap of order) {
    const change = modularFold(current, gap, rulerOperator(gap), m);
    current = change.groups;
    steps.push({gap, m, raw: change.raw, q: change.q, out: change.out});
  }
  return {route: order, steps, final: current[0].value, carry: totalCarry(steps)};
}

// Options compatible with the folds already physically made. Each distinct entity order
// stays separate even when it shares the same carry/score target.
export function rulerPlans(session, rules, protectedGaps = []) {
  const eligible = [];
  const prefix = rulerPhysical(session);
  if (!prefix.length || !validRulerLimits(rules)) return {eligible, frontier: []};
  const blocked = new Set(protectedGaps);
  const full = allGapPermutations().filter(order => prefix.every((gap, i) => order[i] === gap)).map(order => simulateRuler(order));
  for (const candidate of full) {
    // Protection only blocks future action: folds already physically performed are never undone.
    const protectedViolation = candidate.steps.some((step, i) => i >= prefix.length && blocked.has(step.gap) && step.q !== 0);
    if (protectedViolation) continue;
    if (rulerMeets(candidate.carry, candidate.final, rules)) {
      // Prefix steps must also match what was physically recorded, including signed carries.
      const prefixOk = prefix.every((gap, i) => {
        const actual = session.steps[i];
        const planned = candidate.steps[i];
        return planned.gap === gap && planned.raw === actual.raw && planned.q === actual.q && planned.out === actual.out && planned.m === actual.m;
      });
      if (prefixOk) eligible.push(candidate);
    }
  }
  // Two objectives: fewer total absolute carries first, then higher final central value.
  const byCarry = new Map();
  for (const row of eligible) {
    const list = byCarry.get(row.carry) ?? [];
    list.push(row);
    byCarry.set(row.carry, list);
  }
  let greatest = -Infinity;
  const frontier = [];
  for (const carry of [...byCarry.keys()].sort((a, b) => a - b)) {
    const options = byCarry.get(carry);
    const score = Math.max(...options.map(row => row.final));
    if (score > greatest) {
      frontier.push({carry, score, options: options.filter(row => row.final === score)});
      greatest = score;
    }
  }
  return {eligible, frontier};
}

// A proposed next gap is only legal when some still-feasible order continues through it.
export function feasibleNextGaps(session, rules, protectedGaps = []) {
  const prefix = rulerPhysical(session);
  const {eligible} = rulerPlans(session, rules, protectedGaps);
  return new Set(eligible.map(row => row.route[prefix.length]));
}

export {rulerGroups, adjacentGaps};
