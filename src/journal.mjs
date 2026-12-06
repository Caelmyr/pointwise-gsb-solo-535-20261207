import {fold, metrics, tokens} from './fold.mjs';
import {meets} from './orders.mjs';
import {originalPlate, plates} from './stock.mjs';

export function begin(kind, lot) {
  if (!Object.hasOwn(plates,kind) || typeof lot !== 'string' || !/^[0-9A-F]{12}$/.test(lot)) throw new Error('Unknown original ribbon.');
  return {kind,lot,reads: [],steps: [],signing: null};
}

export function read(session,gap) {
  if (session.reads.some(e=>e.gap===gap) || session.steps.length) throw new Error('Read an unturned original gap.');
  const entry = {step: session.reads.length+1,gap,plate: `${session.lot}-G${gap}`,op: originalPlate(session.kind,gap)};
  return {...session,reads: [...session.reads,entry]};
}

export const groups = session => session.steps.at(-1)?.after ?? tokens();
export const physical = session => session.steps.map(e=>e.gap);
export const output = session => session.steps.map(e=>e.result.value);
export const finished = session => groups(session).length === 1;

export function join(session,gap) {
  if (session.signing || session.reads.length !== 5 || !Number.isInteger(gap)) throw new Error('Read all actual gaps before folding.');
  const plate = session.reads.find(e => e.gap === gap);
  if (!plate) throw new Error('Choose a real original gap.');
  const result = fold(groups(session),gap,plate.op);
  const step = {step: session.steps.length+1,gap,plate: plate.plate,op: plate.op,left:result.left,right:result.right,result:result.result,after:result.groups};
  return {...session,steps: [...session.steps,step]};
}

export function sign(session,rules) {
  if (session.signing || !finished(session) || !meets(metrics(output(session)),rules)) throw new Error('Finish the true tree within the current limits to seal it.');
  let hash = 2166136261;
  for (const letter of `${session.kind}/${session.lot}/${session.reads.map(e=>e.gap)}/${physical(session)}`) hash = Math.imul(hash^letter.charCodeAt(0),16777619);
  const seal = `CL-${(hash>>>0).toString(16).toUpperCase().padStart(8,'0')}`;
  return {...session,signing:{seal,limits:{...rules}}};
}

export function verifySession(raw) {
  let session = begin(raw?.kind,raw?.lot);
  if (!Array.isArray(raw.reads) || !Array.isArray(raw.steps)) throw new Error('Original gap and fold logs are required.');
  for (const entry of raw.reads) session = read(session,entry.gap);
  for (const step of raw.steps) session = join(session,step.gap);
  if (raw.signing !== null) session = sign(session,raw.signing?.limits);
  if (JSON.stringify(raw) !== JSON.stringify(session)) throw new Error('An original gap, ordered fold, or seal was altered.');
  return session;
}
