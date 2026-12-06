import {finished, physical, verifySession} from './journal.mjs';
import {validLimits} from './orders.mjs';
import {receive,verifyRun} from './receiver.mjs';
import {gapName,operands} from './stock.mjs';

export function save(data) { return JSON.stringify({format:'clause-loom-v1',...data},null,2)+'\n'; }

export function restore(text) {
  const packet = JSON.parse(text);
  if (packet?.format!=='clause-loom-v1' || !validLimits(packet.limits) || !Array.isArray(packet.evidence) || !Array.isArray(packet.runs)) throw new Error('Open a Clause Loom shift JSON.');
  const session = verifySession(packet.session);
  const evidence = packet.evidence.map(entry => {
    const source=verifySession(entry);
    if (!finished(source)) throw new Error('The comparison requires a true finished fold.');
    return source;
  });
  if (new Set(evidence.map(e=>e.lot)).size!==evidence.length) throw new Error('Duplicate comparison ribbon.');
  const runs = packet.runs.map(run=>verifyRun(session,run));
  if (new Set(runs.map(r=>r.dock)).size!==runs.length || (packet.selected!==null&&!runs.some(r=>r.dock===packet.selected))) throw new Error('Receiving stands must stay independent.');
  if (packet.adopted!==null && (!physical(session).length || !/^[0-4]{5}$/.test(packet.adopted) || new Set(packet.adopted).size!==5 || !packet.adopted.startsWith(physical(session).join('')))) throw new Error('The original folds conflict with the planned order.');
  if (packet.old !== false && packet.old !== true) throw new Error('Old summary status is invalid.');
  return {session,evidence,runs,selected:packet.selected,limits:packet.limits,adopted:packet.adopted,old:packet.old};
}

export function paintOld(canvas) {
  const c=canvas.getContext('2d');
  c.fillStyle='#f3e9d4';c.fillRect(0,0,canvas.width,canvas.height);
  c.fillStyle='#422a1b';c.font='bold 22px Georgia';c.fillText('Original tally ribbon',20,37);
  operands.forEach((value,i)=>{
    const x=14+i*47;
    c.fillStyle='#faf4e6';c.fillRect(x,62,35,53);
    c.strokeStyle='#896b4d';c.strokeRect(x,62,35,53);
    c.fillStyle='#39251a';c.font='bold 23px monospace';c.fillText(value,x+11,95);
    if(i<operands.length-1){c.fillStyle='#9b714a';c.fillRect(x+38,85,6,3);}
  });
}

const span = node => `${node.first}-${node.last}`;
const row = xs => xs.join(',');
export function originalCSV(session) {
  const header='lot,seal,event,step,gap,plate,operator,left_interval,left_value,right_interval,right_value,result_interval,result_value,tree';
  const seal=session.signing?.seal??'';
  return [header,...session.reads.map(e=>row([session.lot,seal,'read',e.step,gapName(e.gap),e.plate,e.op])),
    ...session.steps.map(e=>row([session.lot,seal,'fold',e.step,gapName(e.gap),e.plate,e.op,span(e.left),e.left.value,span(e.right),e.right.value,span(e.result),e.result.value,e.result.tree]))].join('\n')+'\n';
}

export function receiptCSV(session,run) {
  const received=receive(session,run);
  const ordered=run.reads.map(e=>[run.source,run.dock,'local-read',e.step,gapName(e.gap),e.plate,e.op??'','','','','','','',received.verdict]);
  const traced=received.traces.map((e,i)=>[run.source,run.dock,'local-replay',i+1,gapName(e.gap),run.reads.find(r=>r.gap===e.gap)?.plate??'',e.op??'',span(e.left),e.left.value??'',span(e.right),e.right.value??'',span(e.result),e.result.value??'',received.verdict]);
  return 'seal,stand,event,step,gap,plate,operator,left_interval,left_value,right_interval,right_value,result_interval,result_value,verdict\n'+[...ordered,...traced].map(row).join('\n')+'\n';
}
