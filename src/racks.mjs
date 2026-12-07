import {replayOrder} from './modular.mjs';
import {rulerPhysical} from './ruler-journal.mjs';
import {rackFloor, rackModulus, rackNames, rackOrder, rackPlate, rulerOperator} from './ruler-stock.mjs';
import {gapName} from './stock.mjs';

export function mountRack(sealedSession, rack) {
  if (!sealedSession.signing || !rackNames.includes(rack)) throw new Error('Mount a sealed modular ribbon on a real rack.');
  return {
    rack,
    source: sealedSession.signing.seal,
    order: rulerPhysical(sealedSession), // same true parenthesization tree, replayed locally
    reads: [],
  };
}

export function inspectRack(run) {
  const gap = rackOrder[run.reads.length];
  if (gap === undefined) throw new Error('All rack rulers have been visited.');
  if (!run.order.includes(gap)) throw new Error('This gap is not part of the sealed tree.');
  const m = rackModulus(run.rack, gap);
  if (m === null) throw new Error(`The ${gapName(gap)} ruler is physically covered on this rack.`);
  const reading = {step: run.reads.length + 1, gap, plate: rackPlate(run.rack, gap), op: rulerOperator(gap), m};
  return {...run, reads: [...run.reads, reading]};
}

export function rackReplay(run) {
  const modulusAt = gap => run.reads.find(reading => reading.gap === gap)?.m ?? null;
  const opAt = gap => run.reads.find(reading => reading.gap === gap)?.op ?? null;
  const replayed = replayOrder(run.order, opAt, modulusAt);
  const verdict = !replayed.complete
    ? 'Pending'
    : replayed.final >= rackFloor
      ? 'Accepted'
      : 'Rejected';
  return {...replayed, verdict, floor: rackFloor};
}

// A rack log is rebuilt entry by entry from its own physical rulers. Any change to the
// source seal, rack, span order, reading order, plate id, operator or local modulus makes
// the true replay diverge and the record is rejected.
export function verifyRackRun(sealedSession, raw) {
  if (!raw || !rackNames.includes(raw.rack)) throw new Error('A real receiving rack is required.');
  let run = mountRack(sealedSession, raw.rack);
  if (!Array.isArray(raw.reads)) throw new Error('Actual rack ruler readings are required.');
  if (JSON.stringify(raw.order ?? null) !== JSON.stringify(run.order)) throw new Error('The rack must replay the exact sealed span order.');
  if (raw.source !== run.source) throw new Error('A rack, source, span, or reading record was altered.');
  for (const _ of raw.reads) run = inspectRack(run);
  if (JSON.stringify(raw) !== JSON.stringify(run)) throw new Error('A rack, source, span, or reading record was altered.');
  return run;
}
