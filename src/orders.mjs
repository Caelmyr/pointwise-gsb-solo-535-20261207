import {adjacent, fold, metrics} from './fold.mjs';

export function validLimits(rules) {
  return [rules?.peak,rules?.floor].every(Number.isInteger) && rules.peak >= 0 && rules.peak <= 2000 && Math.abs(rules.floor) <= 2000;
}

export function meets(result,rules) {
  return validLimits(rules) && result.score !== null && result.peak !== null && result.score >= rules.floor && result.peak <= rules.peak;
}

export function plans(groups, physical, results, observed, rules) {
  const eligible = [];
  if (!validLimits(rules) || !physical.length || observed.length !== 5) return {eligible,frontier: []};
  const operations = Object.fromEntries(observed.map(e => [e.gap,e.op]));
  function explore(current, route, outputs) {
    if (current.length === 1) {
      const result = metrics(outputs);
      if (meets(result,rules)) eligible.push({route, ...result});
      return;
    }
    for (const gap of adjacent(current)) {
      const next = fold(current,gap,operations[gap]);
      if (Math.abs(next.result.value) <= rules.peak) explore(next.groups,[...route,gap],[...outputs,next.result.value]);
    }
  }
  if (Math.max(0,...results.map(Math.abs)) <= rules.peak) explore(groups,physical,results);
  const distinct = [...new Set(eligible.map(row => row.peak))].sort((a,b)=>a-b);
  let greatest = -Infinity;
  const frontier = [];
  for (const peak of distinct) {
    const samePeak = eligible.filter(row => row.peak === peak);
    const score = Math.max(...samePeak.map(row => row.score));
    if (score > greatest) {
      frontier.push({peak,score,options: samePeak.filter(row=>row.score===score)});
      greatest = score;
    }
  }
  return {eligible,frontier};
}
