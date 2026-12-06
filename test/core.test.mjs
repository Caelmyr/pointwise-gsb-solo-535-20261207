import test from 'node:test';
import assert from 'node:assert/strict';
import {defaultLimits,defaultRoute,docks,localPlate,operands,originalPlate,readOrder} from '../src/stock.mjs';
import {adjacent,calculate,fold,metrics,tokens} from '../src/fold.mjs';
import {meets,plans,validLimits} from '../src/orders.mjs';
import {begin,finished,groups,join,output,physical,read,sign,verifySession} from '../src/journal.mjs';
import {inspect,mount,receive,verifyRun} from '../src/receiver.mjs';
import {originalCSV,receiptCSV,restore,save} from '../src/archive.mjs';
const lot='001122AABBCC';
const board=(kind='Cinder',route=[])=>{
  let session=begin(kind,lot);
  for (let gap=0;gap<5;gap++) session=read(session,gap);
  for (const gap of route) session=join(session,gap);
  return session;
};
const fixed=()=>sign(board('Cinder',defaultRoute),defaultLimits);
const completed=(session,dock)=>readOrder.reduce(run=>inspect(session,run),mount(session,dock));
const options=(session,limits=defaultLimits)=>plans(groups(session),physical(session),output(session),session.reads,limits);
const packet=(session,runs=[])=>({session,runs,evidence:[],selected:runs[0]?.dock??null,limits:{...defaultLimits},adopted:null,old:false});

test('stock / equal original operands hide a changed true operator face',()=>{
  assert.deepEqual(operands,[8,3,2,1,4,2]);
  assert.equal(originalPlate('Cinder',3),'−');assert.equal(originalPlate('Chalk',3),'+');
  assert.deepEqual(defaultRoute,[1,3,4,2,0]);
});
test('stock / permanent gap id and read order',()=>assert.deepEqual(readOrder,[0,1,2,4,3]));
test('stock / local reading has a separate registered plate',()=>assert.deepEqual(docks.map(d=>localPlate('Cinder',d,3)),[
  {gap:3,plate:'IK-16-G3',op:'−'},{gap:3,plate:'FL-24-G3',op:'+'},{gap:3,plate:'VL-32-G3',op:null}]));
test('stock / reject a missing real gap or stand',()=>{
  assert.throws(()=>originalPlate('Cinder',9),/original gap/);
  assert.throws(()=>localPlate('Chalk','Local',0),/stand/);
});
test('stock / leaf chips have contiguous singleton intervals',()=>assert.deepEqual(tokens().map(n=>[n.first,n.last,n.value]),[[0,0,8],[1,1,3],[2,2,2],[3,3,1],[4,4,4],[5,5,2]]));

test('fold / only an existing boundary can close',()=>{
  const state=fold(tokens(),1,'×').groups;
  assert.deepEqual(adjacent(state),[0,2,3,4]);
  assert.throws(()=>fold(state,1,'×'),/adjacent/);
});
test('fold / noncommuting subtraction retains left and right sign',()=>assert.deepEqual([calculate('−',1,4),calculate('−',4,1),calculate('×',-3,2)],[-3,3,-6]));
test('fold / actual changed face yields unequal tree values',()=>{
  assert.deepEqual(output(board('Cinder',defaultRoute)),[6,-3,-6,0,8]);
  assert.deepEqual(output(board('Chalk',defaultRoute)),[6,5,10,16,-8]);
});
test('fold / a hidden operator retains independent unrelated subtrees',()=>{
  const a=fold(tokens(),1,'×');const b=fold(a.groups,3,null);
  assert.equal(a.result.value,6);assert.equal(b.result.value,null);
  assert.equal(fold(b.groups,4,'×').result.value,null);
});
test('fold / peak is absolute generated value with separate unknown',()=>{
  assert.deepEqual(metrics([6,-9,2]),{peak:9,knownPeak:9,score:2});
  assert.deepEqual(metrics([6,null]),{peak:null,knownPeak:6,score:null});
});

test('orders / 24 actual same-prefix chronologies and all nondominated ties',()=>{
  const result=options(board('Cinder',[1]));assert.equal(result.eligible.length,24);
  assert.deepEqual(result.frontier.map(r=>[r.peak,r.score,r.options.length]),[[6,2,1],[8,8,1],[9,9,3],[10,10,2]]);
  assert.equal(new Set(result.eligible.map(e=>e.route.join(''))).size,24);
});
test('orders / tighter hard gate makes a true fixed prefix infeasible',()=>{
  const state=board('Cinder',[1]);
  assert.deepEqual([[6,8],[8,8],[9,8]].map(([peak,floor])=>options(state,{peak,floor}).eligible.length),[0,1,4]);
  assert.deepEqual(physical(state),[1]);
});
test('orders / after extra physical fold only compatible options survive',()=>{
  const state=board('Cinder',[1,3]);
  assert.equal(options(state).eligible.length,6);
  assert.ok(options(state).eligible.every(e=>e.route[1]===3));
});
test('orders / actual minimum and maximum use inclusive gates',()=>{
  assert.equal(meets(metrics([8,6]),{peak:8,floor:6}),true);
  assert.equal(meets(metrics([8,5]),{peak:8,floor:6}),false);
});
test('orders / reject malformed capacities or a hypothetical prefix',()=>{
  assert.equal(validLimits({peak:1.2,floor:0}),false);assert.equal(validLimits({peak:4,floor:NaN}),false);
  assert.deepEqual(options(board()).eligible,[]);
});

test('journal / actual face must be read and cannot repeat',()=>{
  const step=read(begin('Cinder',lot),0);
  assert.throws(()=>read(step,0),/unturned/);assert.throws(()=>join(step,0),/five|all actual/);
});
test('journal / first physical fold has exact original left and right ids',()=>{
  const result=board('Cinder',[1]).steps[0];
  assert.deepEqual([result.gap,result.left.first,result.right.last,result.result.value,result.plate],[1,1,2,6,'001122AABBCC-G1']);
});
test('journal / signed completion preserves true seal and original settings',()=>{
  const session=fixed();assert.equal(finished(session),true);assert.match(session.signing.seal,/^CL-[A-F0-9]{8}$/);
  assert.deepEqual(verifySession(session),session);assert.throws(()=>sign(board('Cinder',defaultRoute),{peak:7,floor:3}),/limits/);
});
test('journal / cannot fabricate a fold result, span or original read',()=>{
  const base=fixed();
  for(const mutate of [s=>{s.steps[0].result.value=22;},s=>{s.steps[1].right.last=5;},s=>{s.reads[3].op='+';}]){
    const fake=structuredClone(base);mutate(fake);assert.throws(()=>verifySession(fake),/altered/);
  }
});
test('journal / actual sign cannot happen on an unfinished tree',()=>{
  assert.throws(()=>sign(board('Cinder',[1]),defaultLimits),/Finish/);assert.throws(()=>join(fixed(),2),/Read/);
});

test('receiver / same sealed tree has accept reject and pending under local signs',()=>{
  const c=fixed();const rows=docks.map(d=>{const run=completed(c,d);const got=receive(c,run);return [run.source,got.verdict,got.peak,got.score];});
  assert.deepEqual(rows,[[c.signing.seal,'Accepted',8,8],[c.signing.seal,'Rejected',16,-8],[c.signing.seal,'Pending',null,null]]);
});
test('receiver / first plate cannot infer the sealed source operators',()=>{
  const c=fixed();const rx=inspect(c,mount(c,'Ink'));
  assert.equal(rx.reads[0].gap,0);assert.ok(receive(c,rx).traces.every(e=>e.result.value===null));
});
test('receiver / local checked subtree remains under the covered final plate',()=>{
  const c=fixed();const rx=receive(c,completed(c,'Veil'));
  assert.deepEqual(rx.traces.map(e=>e.result.value),[6,null,null,null,null]);
});
test('receiver / altered signed bridge or local plate is rejected',()=>{
  const c=fixed();const rx=completed(c,'Flip');assert.deepEqual(verifyRun(c,rx),rx);
  assert.throws(()=>verifyRun(c,{...rx,source:'CL-00000000'}),/altered/);
  const wrong=structuredClone(rx);wrong.reads[3].plate='IK-16-G4';assert.throws(()=>verifyRun(c,wrong),/altered/);
});
test('receiver / an expired local read order cannot be extended',()=>{
  const c=fixed();assert.throws(()=>inspect(c,completed(c,'Ink')),/visited/);assert.throws(()=>mount(board('Cinder',[1]),'Ink'),/sealed/);
});

test('archive / adopted order and first real folds round trip',()=>{
  const state=packet(board('Cinder',[1,3]));state.adopted='13240';state.old=true;
  assert.deepEqual(restore(save(state)),state);
});
test('archive / independently first-read local stand round trips',()=>{
  const c=fixed();const state=packet(c,[inspect(c,mount(c,'Veil'))]);
  assert.deepEqual(restore(save(state)),state);
});
test('archive / conflicting plan or duplicate stand is blocked',()=>{
  const c=fixed();const state=packet(c,[mount(c,'Ink')]);
  assert.throws(()=>restore(save({...state,adopted:'11111'})),/conflict/);
  assert.throws(()=>restore(save({...state,runs:[...state.runs,...state.runs]})),/independent/);
});
test('archive / original CSV preserves signed value and coordinates',()=>{
  assert.match(originalCSV(fixed()),/fold,2,G3,001122AABBCC-G3,−,3-3,1,4-4,4,3-4,-3/);
});
test('archive / local CSV leaves the actual obscured value empty',()=>{
  const c=fixed(), csv=receiptCSV(c,completed(c,'Veil'));
  assert.match(csv,/local-replay,1,G1,VL-32-G1,×,1-1,3,2-2,2,1-2,6,Pending/);
  assert.match(csv,/local-read,5,G3,VL-32-G3,,,,,,,,Pending/);
});
