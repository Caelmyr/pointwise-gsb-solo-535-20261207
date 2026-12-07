import {carryCardPNG, carryCardSize} from './carry-png.mjs';
import {rulerCarry, rulerFinished, rulerPhysical, verifyRulerSession} from './ruler-journal.mjs';
import {validRulerLimits} from './ruler-orders.mjs';
import {rackReplay, verifyRackRun} from './racks.mjs';
import {rackNames, sourceModulus} from './ruler-stock.mjs';
import {gapName, operands} from './stock.mjs';

const span = node => `${node.first}-${node.last}`;
const row = xs => xs.map(value => value === null || value === undefined ? '' : String(value)).join(',');

export function saveRulerShift(packet) {
  return JSON.stringify({frame: null, phone: null, selectedRack: null, ...packet, format: 'clause-ruler-v1'}, null, 2) + '\n';
}

export function verifyRulerPacket(raw) {
  if (raw?.format !== 'clause-ruler-v1') throw new Error('Open a Clause Loom central ruler shift JSON.');
  if (!validRulerLimits(raw.limits) || !Array.isArray(raw.protectedGaps) || raw.protectedGaps.some(g => !Number.isInteger(g) || g < 0 || g > 4)) throw new Error('The ruler limits or protections are invalid.');
  if (new Set(raw.protectedGaps).size !== raw.protectedGaps.length) throw new Error('A gap only needs one protection.');
  const session = verifyRulerSession(raw.session);
  if (raw.adopted !== null && (!rulerPhysical(session).length || !/^[0-4]{5}$/.test(raw.adopted) || new Set(raw.adopted).size !== 5 || !raw.adopted.startsWith(rulerPhysical(session).join('')))) throw new Error('The adopted order conflicts with the physical prefix.');
  if (typeof raw.old !== 'boolean') throw new Error('Old card status is invalid.');
  const racks2 = raw.racks.map(entry => verifyRackRun(session, entry));
  if (new Set(racks2.map(r => r.rack)).size !== racks2.length) throw new Error('Receiving racks must stay independent.');
  const selectedRack = raw.selectedRack ?? null;
  if (selectedRack !== null && !racks2.some(r => r.rack === selectedRack)) throw new Error('The selected rack is not part of this packet.');
  return {
    format: raw.format,
    session,
    limits: raw.limits,
    protectedGaps: [...raw.protectedGaps],
    adopted: raw.adopted,
    old: raw.old,
    racks: racks2,
    selectedRack,
  };
}

// Full audit CSV: every step and download carries both child spans and values,
// the actual operator face, the calibrated modulus m, raw, signed q and central out.
export function rulerCSV(session) {
  const header = 'lot,seal,event,step,gap,plate,operator,m,left_interval,left_value,right_interval,right_value,raw,q,out,result_interval,tree';
  const seal = session.signing?.seal ?? '';
  const reads = session.reads.map(e => row([session.lot, seal, 'ruler-read', e.step, gapName(e.gap), e.plate, e.op, e.m]));
  const folds = session.steps.map(e => row([
    session.lot, seal, 'modular-fold', e.step, gapName(e.gap), e.plate, e.op, e.m,
    span(e.left), e.left.value, span(e.right), e.right.value, e.raw, e.q, e.out, span(e.result), e.result.tree,
  ]));
  return [header, ...reads, ...folds].join('\n') + '\n';
}

export function rackCSV(run) {
  const replayed = rackReplay(run);
  const header = 'seal,rack,event,step,gap,plate,operator,m,left_interval,left_value,right_interval,right_value,raw,q,out,verdict';
  const reads = run.reads.map(e => row([run.source, run.rack, 'rack-read', e.step, gapName(e.gap), e.plate, e.op, e.m]));
  const traces = replayed.traces.map((e, i) => row([
    run.source, run.rack, 'rack-replay', i + 1, gapName(e.gap),
    e.unknown ? '' : run.reads.find(r => r.gap === e.gap)?.plate ?? '', e.op ?? '', e.m ?? '',
    e.left ? span(e.left) : '', e.left?.value ?? '', e.right ? span(e.right) : '', e.right?.value ?? '',
    e.raw ?? '', e.q ?? '', e.out ?? '', replayed.verdict,
  ]));
  return [header, ...reads, ...traces].join('\n') + '\n';
}

// Ambiguous old card bytes: only operands, modulus and total absolute carry are encoded.
export function buildCarryCard(session) {
  if (!rulerFinished(session)) throw new Error('Finish a modular ribbon before drawing its old carry card.');
  return carryCardPNG(rulerCarry(session), sourceModulus);
}

// Opening an old PNG only keeps it as pending evidence; it never becomes a default answer.
export function recognizeCarryCard(bytes, session) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 8) throw new Error('Choose an old carry PNG.');
  const expected = buildCarryCard(session);
  if (bytes.length !== expected.length || bytes.some((value, i) => value !== expected[i])) throw new Error('The image is not this ribbon\'s ambiguous old carry card.');
  return {width: carryCardSize.width, height: carryCardSize.height, carry: rulerCarry(session)};
}

// Phone handoff: a continuation packet names the frame it may continue on.
// Racks and shifts are distinct entities and a frame mismatch is rejected on replay.
export function shiftPhonePacket(packet) {
  return {...verifyRulerPacket(packet), frame: 'shift', phone: '390px'};
}

export function rackPhonePacket(packet, rack) {
  const verified = verifyRulerPacket(packet);
  if (!rackNames.includes(rack)) throw new Error('Choose a real receiving rack.');
  if (!verified.racks.some(run => run.rack === rack)) throw new Error('Mount that rack before handing its packet to a phone.');
  return {...verified, frame: 'rack', phone: '390px', selectedRack: rack};
}

export function restorePhone(text, frame, expectedRack = null) {
  const packet = JSON.parse(text);
  if (packet?.phone !== '390px' || packet.frame !== frame) throw new Error('This continuation belongs to a different 390px frame.');
  const verified = verifyRulerPacket(packet);
  if (frame === 'rack') {
    if (!expectedRack || !rackNames.includes(expectedRack)) throw new Error('A rack frame must name its real receiving rack.');
    if (verified.selectedRack !== expectedRack || !verified.racks.some(run => run.rack === expectedRack)) throw new Error('This continuation belongs to a different rack frame.');
  }
  return verified;
}

export {gapName, operands, rackNames};
