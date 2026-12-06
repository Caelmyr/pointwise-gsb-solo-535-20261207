import {fold, metrics, tokens} from './fold.mjs';
import {physical} from './journal.mjs';
import {meets} from './orders.mjs';
import {docks, localPlate, readOrder, receiptLimits} from './stock.mjs';

export function mount(session,dock) {
  if (!session.signing || !docks.includes(dock)) throw new Error('Attach a sealed actual tree to a receiving stand.');
  return {dock,source:session.signing.seal,reads:[]};
}

export function inspect(session,run) {
  if (session.signing?.seal !== run.source) throw new Error('This stand holds a different original seal.');
  const gap = readOrder[run.reads.length];
  if (gap === undefined) throw new Error('All local gaps have been visited.');
  const reading = localPlate(session.kind,run.dock,gap);
  return {...run,reads:[...run.reads,{step:run.reads.length+1,...reading}]};
}

export function receive(session,run) {
  if (session.signing?.seal !== run.source) throw new Error('This stand holds a different original seal.');
  let current = tokens();
  const traces = physical(session).map(gap => {
    const reading = run.reads.find(r=>r.gap===gap);
    const change = fold(current,gap,reading?.op ?? null);
    current = change.groups;
    return {gap,op:reading?.op ?? null,left:change.left,right:change.right,result:change.result};
  });
  const result = metrics(traces.map(r=>r.result.value));
  const complete = !traces.some(row => row.result.value === null);
  return {traces,...result,verdict:!complete?'Pending':meets(result,receiptLimits)?'Accepted':'Rejected'};
}

export function verifyRun(session,raw) {
  let run = mount(session,raw?.dock);
  if (!Array.isArray(raw.reads)) throw new Error('Actual local read log required.');
  for (const _ of raw.reads) run = inspect(session,run);
  if (JSON.stringify(raw)!==JSON.stringify(run)) throw new Error('A local read, gap, stand, or original seal was altered.');
  return run;
}
