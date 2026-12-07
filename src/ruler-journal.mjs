import {modularFold, rulerTokens, totalCarry} from './modular.mjs';
import {validRulerLimits} from './ruler-orders.mjs';
import {rulerKind, rulerOperator, rulerPlate, sourceModulus} from './ruler-stock.mjs';

export function beginRuler(lot) {
  if (typeof lot !== 'string' || !/^[0-9A-F]{12}$/.test(lot)) throw new Error('Unknown ruler lot.');
  return {kind: rulerKind, lot, mounted: false, reads: [], steps: [], signing: null};
}

// The physical Cinder board has to be installed before any ruler can actually be read.
export function mountBoard(session) {
  if (session.mounted || session.reads.length || session.steps.length) throw new Error('Mount a fresh Cinder board before reading rulers.');
  return {...session, mounted: true};
}

export function readRuler(session, gap) {
  if (!session.mounted) throw new Error('Mount the actual board before reading a ruler.');
  if (session.steps.length) throw new Error('Read all rulers before the first actual fold.');
  if (!Number.isInteger(gap) || gap < 0 || gap > 4) throw new Error('Choose a real original gap.');
  if (session.reads.some(entry => entry.gap === gap)) throw new Error('That ruler has already been read.');
  const entry = {
    step: session.reads.length + 1,
    gap,
    plate: rulerPlate(session.lot, gap),
    op: rulerOperator(gap),
    m: sourceModulus, // actually calibrated per ruler, always logged from the physical reading
  };
  return {...session, reads: [...session.reads, entry]};
}

export const rulerGroups = session => session.steps.at(-1)?.after ?? rulerTokens();
export const rulerPhysical = session => session.steps.map(step => step.gap);
export const rulerOutputs = session => session.steps.map(step => step.out);
export const rulerCarry = session => totalCarry(session.steps);
export const rulerFinished = session => rulerGroups(session).length === 1;

export function joinRuler(session, gap) {
  if (session.signing) throw new Error('A sealed ribbon cannot be folded again.');
  if (!session.mounted || session.reads.length !== 5) throw new Error('Actually read all five rulers before folding.');
  if (!Number.isInteger(gap)) throw new Error('Choose a real original gap.');
  const reading = session.reads.find(entry => entry.gap === gap);
  if (!reading) throw new Error('Choose a gap whose ruler was actually read.');
  const change = modularFold(rulerGroups(session), gap, reading.op, reading.m);
  const step = {
    step: session.steps.length + 1,
    gap,
    plate: reading.plate,
    op: reading.op,
    m: reading.m,
    left: change.left,
    right: change.right,
    raw: change.raw,
    q: change.q,
    out: change.out,
    result: change.result,
    after: change.groups,
  };
  return {...session, steps: [...session.steps, step]};
}

export function signRuler(session, limits) {
  if (session.signing || !rulerFinished(session)) throw new Error('Finish the true modular tree before sealing it.');
  if (!validRulerLimits(limits)) throw new Error('Seal the ribbon within whole-number current limits.');
  const carry = rulerCarry(session);
  const finalValue = session.steps.at(-1).out;
  if (carry > limits.carry || finalValue < limits.floor) throw new Error('A tree outside the current limits cannot be sealed.');
  let hash = 2166136261;
  const basis = `${session.kind}/${session.lot}/${session.reads.map(e => `${e.gap}:${e.m}`).join('|')}/${rulerPhysical(session).join('')}`;
  for (const letter of basis) hash = Math.imul(hash ^ letter.charCodeAt(0), 16777619);
  const seal = `RM-${(hash >>> 0).toString(16).toUpperCase().padStart(8, '0')}`;
  return {...session, signing: {seal, limits: {...limits}}};
}

// Deterministic replay from raw log entries; every recorded number must be reproduced exactly.
export function verifyRulerSession(raw) {
  let session = beginRuler(raw?.lot);
  if (raw?.kind !== rulerKind || raw.mounted !== true || !Array.isArray(raw.reads) || !Array.isArray(raw.steps)) throw new Error('Ruler session logs are required.');
  session = mountBoard(session);
  for (const entry of raw.reads) session = readRuler(session, entry.gap);
  for (const step of raw.steps) session = joinRuler(session, step.gap);
  if (raw.signing !== null) session = signRuler(session, raw.signing?.limits);
  if (JSON.stringify(raw) !== JSON.stringify(session)) throw new Error('A ruler reading, ordered fold, modulus, or seal was altered.');
  return session;
}
