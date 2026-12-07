import test from 'node:test';
import assert from 'node:assert/strict';
import {central, modularFold, replayOrder, rulerTokens, totalCarry} from '../src/modular.mjs';
import {
  beginRuler, joinRuler, mountBoard, readRuler, rulerCarry, rulerFinished, rulerGroups,
  rulerPhysical, signRuler, verifyRulerSession,
} from '../src/ruler-journal.mjs';
import {feasibleNextGaps, rulerMeets, rulerPlans, simulateRuler, validRulerLimits} from '../src/ruler-orders.mjs';
import {inspectRack, mountRack, rackReplay, verifyRackRun} from '../src/racks.mjs';
import {
  buildCarryCard, rackCSV, recognizeCarryCard, restorePhone,
  rackPhonePacket, rulerCSV, saveRulerShift, shiftPhonePacket, verifyRulerPacket,
} from '../src/ruler-archive.mjs';
import {carryCardPNG, carryCardSize} from '../src/carry-png.mjs';
import {rackFloor, rackNames, rackOrder, rulerDefaultLimits, sourceModulus} from '../src/ruler-stock.mjs';

const lot = '001122AABBCC';
const readAll = () => [0, 1, 2, 3, 4].reduce((s, gap) => readRuler(s, gap), mountBoard(beginRuler(lot)));
const board = (route = []) => route.reduce((s, gap) => joinRuler(s, gap), readAll());
const packetOf = (session, extra = {}) => ({
  format: 'clause-ruler-v1', session, limits: {...rulerDefaultLimits}, protectedGaps: [],
  adopted: null, old: false, racks: [], ...extra,
});
const seal = (route, limits = rulerDefaultLimits) => signRuler(board(route), limits);

test('central / negative raw keeps the true signed ring carry, never abs then re-sign', () => {
  assert.deepEqual(central(6, 13), {m: 13, raw: 6, out: 6, q: 0});
  assert.deepEqual(central(7, 13), {m: 13, raw: 7, out: -6, q: 1});
  assert.deepEqual(central(14, 13), {m: 13, raw: 14, out: 1, q: 1});
  assert.deepEqual(central(-10, 13), {m: 13, raw: -10, out: 3, q: -1});
  assert.deepEqual(central(10, 13), {m: 13, raw: 10, out: -3, q: 1});
  assert.deepEqual(central(-13, 13), {m: 13, raw: -13, out: 0, q: -1});
  // boundary representatives stay inside the symmetric interval
  for (const m of [3, 5, 13, 15]) {
    const half = (m - 1) / 2;
    for (let raw = -40; raw <= 40; raw++) {
      const r = central(raw, m);
      assert.ok(r.out >= -half && r.out <= half);
      assert.equal(r.out + r.q * m, raw);
    }
  }
  assert.throws(() => central(1, 4), /odd modulus/);
  assert.throws(() => central(1.5, 13), /whole raw/);
});

test('central / leaves are never pre-reduced and the next layer uses true representatives', () => {
  assert.deepEqual(rulerTokens().map(n => n.value), [8, 3, 2, 1, 4, 2]);
  const first = modularFold(rulerTokens(), 1, '×', 13);
  assert.equal(first.raw, 6); assert.equal(first.out, 6); assert.equal(first.q, 0);
  // second fold combines 6 (the true child representative) with 1
  const second = modularFold(first.groups, 2, '+', 13);
  assert.equal(second.raw, 7); assert.equal(second.out, -6); assert.equal(second.q, 1);
  assert.equal(second.left.value, 6); assert.equal(second.right.value, 1);
});

test('journal / board must mount and all five rulers read before any fold', () => {
  assert.throws(() => readRuler(beginRuler(lot), 0), /Mount/);
  const mounted = mountBoard(beginRuler(lot));
  const once = readRuler(mounted, 0);
  assert.throws(() => readRuler(once, 0), /already been read/);
  assert.throws(() => joinRuler(once, 0), /read all five/);
  assert.throws(() => mountBoard(mounted), /fresh/);
});

test('journal / true walk G1 G2 G0 G4 G3 records exact raw out q sequence', () => {
  const session = board([1, 2, 0, 4, 3]);
  assert.ok(rulerFinished(session));
  assert.deepEqual(session.steps.map(s => [s.gap, s.raw, s.out, s.q, s.m]), [
    [1, 6, 6, 0, 13], [2, 7, -6, 1, 13], [0, 14, 1, 1, 13], [4, 8, -5, 1, 13], [3, 6, 6, 0, 13],
  ]);
  assert.equal(rulerCarry(session), 3);
  assert.equal(session.steps.at(-1).out, 6);
  assert.equal(session.steps[2].left.value, 8);
  assert.equal(session.steps[2].right.value, -6);
});

test('journal / second true walk G1 G2 G3 G0 G4 carries a negative q on raw -10', () => {
  const session = board([1, 2, 3, 0, 4]);
  assert.deepEqual(session.steps.map(s => [s.raw, s.out, s.q]), [
    [6, 6, 0], [7, -6, 1], [-10, 3, -1], [5, 5, 0], [10, -3, 1],
  ]);
  assert.equal(rulerCarry(session), 3);
  assert.equal(session.steps.at(-1).out, -3);
});

test('journal / replay verification rejects any altered reading modulus or fold number', () => {
  const sealed = seal([1, 2, 0, 4, 3]);
  assert.match(sealed.signing.seal, /^RM-[A-F0-9]{8}$/);
  assert.deepEqual(verifyRulerSession(sealed), sealed);
  const fakeRaw = structuredClone(sealed); fakeRaw.steps[2].raw = 1;
  assert.throws(() => verifyRulerSession(fakeRaw), /altered/);
  const fakeQ = structuredClone(sealed); fakeQ.steps[1].q = 0;
  assert.throws(() => verifyRulerSession(fakeQ), /altered/);
  const fakeM = structuredClone(sealed); fakeM.reads[0].m = 15;
  assert.throws(() => verifyRulerSession(fakeM), /altered/);
  const unmounted = structuredClone(sealed); unmounted.mounted = false;
  assert.throws(() => verifyRulerSession(unmounted), /required/);
});

test('orders / G1 leaves 24 distinct physical orders, default gate leaves five', () => {
  const prefix = board([1]);
  const plans = rulerPlans(prefix, rulerDefaultLimits);
  assert.equal(plans.eligible.length, 5);
  // enumerate all 24 continuations regardless of the gate first
  const all = [];
  const visit = (left, path) => !left.length ? all.push(path.join('')) : left.forEach((g, i) => visit([...left.slice(0, i), ...left.slice(i + 1)], [...path, g]));
  visit([0, 2, 3, 4], [1]);
  assert.equal(new Set(all).size, 24);
  assert.deepEqual(plans.eligible.map(e => e.route.join('')).sort(), ['12043', '12340', '12403', '13240', '14203']);
});

test('orders / frontier is one (0,2) case and three (3,6) cases, entities never merged', () => {
  const plans = rulerPlans(board([1]), rulerDefaultLimits);
  assert.deepEqual(plans.frontier.map(f => [f.carry, f.score, f.options.length]), [[0, 2, 1], [3, 6, 3]]);
  assert.deepEqual(plans.frontier[1].options.map(o => o.route.join('')).sort(), ['12043', '12403', '14203']);
  assert.equal(plans.frontier[0].options[0].route.join(''), '13240');
});

test('orders / hard gates: 2/6 empty, 3/6 exactly three, 0/2 unique', () => {
  const prefix = board([1]);
  assert.equal(rulerPlans(prefix, {carry: 2, floor: 6}).eligible.length, 0);
  assert.equal(rulerPlans(prefix, {carry: 3, floor: 6}).eligible.length, 3);
  const only = rulerPlans(prefix, {carry: 0, floor: 2}).eligible;
  assert.equal(only.length, 1);
  assert.equal(only[0].route.join(''), '13240');
  assert.equal(rulerMeets(3, 6, {carry: 3, floor: 6}), true);
  assert.equal(rulerMeets(3, 4, {carry: 3, floor: 6}), false);
  assert.equal(validRulerLimits({carry: -1, floor: 0}), false);
});

test('orders / protection only blocks future folds and never undoes a physical step', () => {
  // protect G0 after G1: two cases remain and only the (0,2) frontier survives
  const afterG1 = board([1]);
  const protected0 = rulerPlans(afterG1, rulerDefaultLimits, [0]);
  assert.deepEqual(protected0.eligible.map(e => e.route.join('')).sort(), ['12340', '13240']);
  assert.deepEqual(protected0.frontier.map(f => [f.carry, f.score]), [[0, 2]]);
  // protect G2 leaves exactly one order
  const protected2 = rulerPlans(afterG1, rulerDefaultLimits, [2]);
  assert.deepEqual(protected2.eligible.map(e => e.route.join('')), ['13240']);
  // a physically completed carry on a protected gap is not revoked
  const done = board([1, 2, 0, 4, 3]); // G0 already carried +1
  const stillThere = rulerPlans(done, rulerDefaultLimits, [0]);
  assert.equal(stillThere.eligible.length, 1);
  assert.equal(stillThere.eligible[0].route.join(''), '12043');
  // feasibility gates the offered next gaps: only G3 can lead to the zero-carry order
  assert.deepEqual([...feasibleNextGaps(afterG1, {carry: 0, floor: 2})], [3]);
});

test('orders / every simulated order reproduces the two signed walks at m=13', () => {
  const a = simulateRuler([1, 2, 0, 4, 3]);
  assert.deepEqual(a.steps.map(s => [s.raw, s.out, s.q]), [[6, 6, 0], [7, -6, 1], [14, 1, 1], [8, -5, 1], [6, 6, 0]]);
  const b = simulateRuler([1, 2, 3, 0, 4]);
  assert.deepEqual(b.steps.map(s => [s.raw, s.out, s.q]), [[6, 6, 0], [7, -6, 1], [-10, 3, -1], [5, 5, 0], [10, -3, 1]]);
});

test('png / ambiguous old cards keep no name tree direction or result and match on equal carry', () => {
  const first = seal([1, 2, 0, 4, 3]);
  // the second finished walk ends at -3, so it is sealed under a wider floor that its true tree meets
  const second = signRuler(board([1, 2, 3, 0, 4]), {carry: 3, floor: -16});
  const pngA = Buffer.from(buildCarryCard(first));
  const pngB = Buffer.from(buildCarryCard(second));
  assert.ok(pngA.equals(pngB), 'the two distinct trees with total carry 3 produce one identical image');
  assert.ok(pngA.equals(Buffer.from(carryCardPNG(3))));
  assert.ok(!pngA.equals(Buffer.from(carryCardPNG(2))));
  // recognized as pending evidence for either matching ribbon, rejected for another carry
  assert.deepEqual(recognizeCarryCard(new Uint8Array(pngA), first), {width: carryCardSize.width, height: carryCardSize.height, carry: 3});
  const low = seal([1, 3, 2, 4, 0]);
  assert.equal(totalCarry(low.steps), 0);
  assert.throws(() => recognizeCarryCard(new Uint8Array(pngA), low), /ambiguous old carry/);
  const text = pngA.toString('latin1');
  for (const banned of [lot, 'RM-', '((', 'G1']) assert.ok(!text.includes(banned), `old card must not encode ${banned}`);
});

test('journal / a tree outside the current limits cannot be sealed', () => {
  const negativeFinal = board([1, 2, 3, 0, 4]); // carry 3, final -3
  assert.throws(() => signRuler(negativeFinal, rulerDefaultLimits), /outside the current limits/);
  const high = board([1, 2, 0, 4, 3]); // carry 3, final 6
  assert.throws(() => signRuler(high, {carry: 2, floor: 0}), /outside the current limits/);
  assert.doesNotThrow(() => signRuler(high, {carry: 3, floor: 6}));
});

test('archive / shift packet round trips and adopted prefixes are replayed', () => {
  const session = board([1, 3]);
  const packet = packetOf(session, {adopted: '13240'});
  const restored = verifyRulerPacket(JSON.parse(saveRulerShift(packet)));
  assert.deepEqual(restored.session, session);
  assert.equal(restored.adopted, '13240');
  assert.throws(() => verifyRulerPacket({...packet, adopted: '11111'}), /conflicts/);
  assert.throws(() => verifyRulerPacket({...packet, limits: {carry: 1.5, floor: 0}}), /invalid/);
});

test('archive / true CSV carries both child spans values op m raw q out', () => {
  const csv = rulerCSV(seal([1, 2, 0, 4, 3]));
  assert.match(csv, /ruler-read,2,G1,001122AABBCC-RG1,×,13/);
  assert.match(csv, /modular-fold,3,G0,001122AABBCC-RG0,−,13,0-0,8,1-3,-6,14,1,1,0-3/);
  assert.match(csv, /modular-fold,4,G4,001122AABBCC-RG4,×,13,4-4,4,5-5,2,8,1,-5,4-5/);
});

test('racks / read order is fixed G1 then G2 G0 G4 G3 and local moduli are independent', () => {
  assert.deepEqual(rackOrder, [1, 2, 0, 4, 3]);
  const sealed = seal([1, 2, 0, 4, 3]);
  for (const rack of rackNames) {
    let run = mountRack(sealed, rack);
    const seen = [];
    while (run.reads.length < 5 && !(rack === 'Covered' && rackOrder[run.reads.length] === 3)) {
      run = inspectRack(run);
      seen.push(run.reads.at(-1).gap);
    }
    if (rack === 'Covered') {
      assert.deepEqual(seen, [1, 2, 0, 4]);
      assert.throws(() => inspectRack(run), /covered/);
    } else assert.deepEqual(seen, [1, 2, 0, 4, 3]);
  }
});

test('racks / Exact m=13 accepts with final 6, Wide m=15 rejects, Covered stays pending', () => {
  const sealed = seal([1, 2, 0, 4, 3]);
  const fill = rack => {
    let run = mountRack(sealed, rack);
    while (true) {
      const gap = rackOrder[run.reads.length];
      if (gap === undefined) break;
      if (rack === 'Covered' && gap === 3) break;
      run = inspectRack(run);
    }
    return run;
  };
  const exact = fill('Exact');
  const exactResult = rackReplay(exact);
  assert.deepEqual(exactResult.traces.map(t => [t.raw, t.out, t.q]), [[6, 6, 0], [7, -6, 1], [14, 1, 1], [8, -5, 1], [6, 6, 0]]);
  assert.deepEqual(exact.reads.map(r => r.m), [13, 13, 13, 13, 13]);
  assert.equal(exactResult.final, 6);
  assert.equal(exactResult.verdict, 'Accepted');

  const wide = fill('Wide');
  const wideResult = rackReplay(wide);
  assert.deepEqual(wide.reads.map(r => r.m), [15, 15, 15, 15, 15]);
  assert.deepEqual(wideResult.traces.map(t => [t.raw, t.out, t.q]), [[6, 6, 0], [7, 7, 0], [1, 1, 0], [8, -7, 1], [8, -7, 1]]);
  assert.equal(wideResult.final, -7);
  assert.equal(wideResult.verdict, 'Rejected');
  assert.ok(-7 < rackFloor);

  const covered = fill('Covered');
  const coveredResult = rackReplay(covered);
  assert.deepEqual(coveredResult.traces.slice(0, 4).map(t => t.out), [6, -6, 1, -5]);
  assert.ok(coveredResult.traces[4].unknown);
  assert.equal(coveredResult.final, -5);
  assert.equal(coveredResult.verdict, 'Pending');
  // the unread ruler never inherits the source modulus or a zero
  assert.equal(coveredResult.traces[4].m, null);
  assert.equal(coveredResult.traces[4].raw, null);
});

test('racks / each replay emits local ruler id signed carry value and verdict in CSV', () => {
  const sealed = seal([1, 2, 0, 4, 3]);
  let run = mountRack(sealed, 'Wide');
  for (let i = 0; i < 5; i++) run = inspectRack(run);
  const csv = rackCSV(run);
  assert.match(csv, /rack-read,1,G1,WD-15-G1,×,15/);
  assert.match(csv, /rack-replay,5,G3,WD-15-G3,−,15,.*8,1,-7,Rejected/);
  const covered = mountRack(sealed, 'Covered');
  let cv = covered;
  [1, 2, 0, 4].forEach(() => { cv = inspectRack(cv); });
  const ccsv = rackCSV(cv);
  assert.match(ccsv, /rack-replay,5,G3,{11}Pending/);
});

test('racks / tampered source seal rack span order reading or modulus fails true replay', () => {
  const sealed = seal([1, 2, 0, 4, 3]);
  let run = mountRack(sealed, 'Exact');
  for (let i = 0; i < 5; i++) run = inspectRack(run);
  assert.deepEqual(verifyRackRun(sealed, run), run);
  assert.throws(() => verifyRackRun(sealed, {...run, source: 'RM-00000000'}), /altered|different/);
  assert.throws(() => verifyRackRun(sealed, {...run, order: [1, 2, 4, 0, 3]}), /span order/);
  const wrongPlate = structuredClone(run); wrongPlate.reads[0].plate = 'WD-15-G1';
  assert.throws(() => verifyRackRun(sealed, wrongPlate), /altered/);
  const wrongM = structuredClone(run); wrongM.reads[2].m = 15;
  assert.throws(() => verifyRackRun(sealed, wrongM), /altered/);
  const extraGap = structuredClone(run); extraGap.reads.push({...extraGap.reads[4]});
  assert.throws(() => verifyRackRun(sealed, extraGap), /visited|altered/);
});

test('phone / 390px frames are independent and reject the other frame or a fake packet', () => {
  const sealed = seal([1, 2, 0, 4, 3]);
  let run = mountRack(sealed, 'Wide');
  for (let i = 0; i < 5; i++) run = inspectRack(run);
  const shiftPacket = shiftPhonePacket(packetOf(sealed));
  const rackPacket = rackPhonePacket(packetOf(sealed, {racks: [run]}), 'Wide');
  assert.equal(shiftPacket.frame, 'shift');
  assert.equal(rackPacket.frame, 'rack');
  assert.equal(restorePhone(JSON.stringify(shiftPacket), 'shift').session.lot, lot);
  assert.throws(() => restorePhone(JSON.stringify(shiftPacket), 'rack'), /different 390px frame/);
  assert.throws(() => restorePhone(JSON.stringify(rackPacket), 'shift'), /different 390px frame/);
  const fake = JSON.stringify({...shiftPacket, session: {...shiftPacket.session, reads: shiftPacket.session.reads.map((r, i) => i === 0 ? {...r, op: '+'} : r)}});
  assert.throws(() => restorePhone(fake, 'shift'), /altered/);
  // the same sealed packet aimed at a different physical rack frame is rejected
  assert.doesNotThrow(() => restorePhone(JSON.stringify(rackPacket), 'rack', 'Wide'));
  assert.throws(() => restorePhone(JSON.stringify(rackPacket), 'rack', 'Exact'), /different rack frame/);
  assert.throws(() => restorePhone(JSON.stringify(rackPacket), 'rack'), /real receiving rack/);
});

test('phone / a continued shift packet seals the exact (3,6) tree through the same true prefix', () => {
  // desk does G1, phone continues G2 G0 G4 G3 using the same independently re-derived steps
  const partial = packetOf(board([1]), {adopted: '12043'});
  const continued = restorePhone(JSON.stringify(shiftPhonePacket(partial)), 'shift');
  assert.deepEqual(rulerPhysical(continued.session), [1]);
  let session = continued.session;
  for (const gap of [2, 0, 4, 3]) session = joinRuler(session, gap);
  const sealed = signRuler(session, continued.limits);
  assert.equal(rulerCarry(sealed), 3);
  assert.equal(sealed.steps.at(-1).out, 6);
  assert.deepEqual(verifyRulerSession(sealed), sealed);
});

test('phone / two independent shift frames continue the two chosen cases from the same G1 head', () => {
  const head = board([1]); // the desk's true first fold: 3x2=6, q=0
  assert.equal(head.steps[0].raw, 6);
  assert.equal(head.steps[0].q, 0);
  // frame one: G1,G3,G2,G4,G0 -> the unique (0,2) case, second gap G3
  const frameOne = restorePhone(JSON.stringify(shiftPhonePacket(packetOf(head, {adopted: '13240', limits: {carry: 0, floor: 2}}))), 'shift');
  let a = joinRuler(frameOne.session, 3);
  assert.deepEqual(rulerPhysical(a), [1, 3]);
  for (const gap of [2, 4, 0]) a = joinRuler(a, gap);
  const sealedA = signRuler(a, frameOne.limits);
  assert.equal(rulerCarry(sealedA), 0);
  assert.equal(sealedA.steps.at(-1).out, 2);
  // frame two: G1,G2,G0,G4,G3 -> a (3,6) case, second gap G2, reopened independently
  const frameTwo = restorePhone(JSON.stringify(shiftPhonePacket(packetOf(head, {adopted: '12043'}))), 'shift');
  let b = joinRuler(frameTwo.session, 2);
  assert.deepEqual(rulerPhysical(b), [1, 2]);
  assert.equal(b.steps.at(-1).q, 1);
  for (const gap of [0, 4, 3]) b = joinRuler(b, gap);
  const sealedB = signRuler(b, frameTwo.limits);
  assert.equal(rulerCarry(sealedB), 3);
  assert.equal(sealedB.steps.at(-1).out, 6);
  // both round-trip through strict verification as distinct entities
  assert.deepEqual(verifyRulerPacket(JSON.parse(saveRulerShift(packetOf(sealedA)))).session, sealedA);
  assert.deepEqual(verifyRulerPacket(JSON.parse(saveRulerShift(packetOf(sealedB)))).session, sealedB);
});

test('integration / the chosen (0,2) and (3,6) trees both start at G1 and satisfy their gates', () => {
  const low = seal([1, 3, 2, 4, 0]);
  assert.equal(rulerCarry(low), 0);
  assert.equal(low.steps.at(-1).out, 2);
  assert.deepEqual(low.steps.map(s => s.q), [0, 0, 0, 0, 0]);
  const high = seal([1, 2, 0, 4, 3]);
  assert.equal(rulerCarry(high), 3);
  assert.equal(high.steps.at(-1).out, 6);
  assert.ok(rulerMeets(rulerCarry(low), low.steps.at(-1).out, {carry: 0, floor: 2}));
  assert.ok(rulerMeets(rulerCarry(high), high.steps.at(-1).out, {carry: 3, floor: 6}));
  // groups always keep contiguous left-right spans in original order
  assert.deepEqual(rulerGroups(high).map(n => [n.first, n.last]), [[0, 5]]);
});

test('integration / replay helper leaves unknown steps after an unread ruler without zero fill', () => {
  const sealed = seal([1, 2, 0, 4, 3]);
  const order = rulerPhysical(sealed);
  const known = new Map([[1, {op: '×', m: 13}], [2, {op: '+', m: 13}]]);
  const result = replayOrder(order, gap => known.get(gap)?.op ?? null, gap => known.get(gap)?.m ?? null);
  assert.equal(result.complete, false);
  assert.deepEqual(result.traces.map(t => t.gap), [1, 2, 0, 4, 3]);
  assert.equal(result.traces[2].unknown, true);
  assert.equal(result.traces[2].out, null);
  assert.equal(result.final, -6);
});
