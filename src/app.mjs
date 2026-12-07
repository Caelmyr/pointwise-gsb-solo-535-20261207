import {originalCSV, paintOld, receiptCSV, restore, save} from './archive.mjs';
import {adjacent, metrics} from './fold.mjs';
import {begin, finished, groups, join, output, physical, read, sign} from './journal.mjs';
import {meets, plans, validLimits} from './orders.mjs';
import {inspect, mount, receive} from './receiver.mjs';
import {defaultLimits, docks, gapName, operands, plates, readOrder, receiptLimits} from './stock.mjs';
import {bindRuler, renderRuler} from './ruler-app.mjs';

const q = id => document.getElementById(id);
const lot = () => Array.from(crypto.getRandomValues(new Uint8Array(6)),n=>n.toString(16).padStart(2,'0')).join('').toUpperCase();
const formats = n => n === null ? 'unread' : String(n).replace(/^-/,'−');
const route = steps => steps.map(gapName).join(' → ');
const tag = node => `${node.first}–${node.last}`;
const btn = (action,value,title,extra='') => `<button type="button" data-action="${action}" data-value="${value}" ${extra}>${title}</button>`;
let data = {session: begin('Cinder',lot()),evidence:[],runs:[],selected:null,limits:{...defaultLimits},adopted:null,old:false};

function notify(message,error=false) {
  q('notice').textContent=message;
  q('notice').classList.toggle('error',error);
}

function ribbon(session) {
  const current=groups(session), available=adjacent(current);
  const signatures=Object.fromEntries(session.reads.map(e=>[e.gap,e.op]));
  q('lot').textContent=session.signing?.seal ?? session.lot;
  q('facings').innerHTML=`<div class="face-strip" aria-label="Original operator faces">${operands.slice(0,-1).map((_,gap)=>signatures[gap]?
    `<span class="face" data-face="${gap}">${gapName(gap)} · ${signatures[gap]}</span>`:btn('read',gap,`Read ${gapName(gap)}`)).join('')}</div>`;
  q('loom').innerHTML=`<div class="track" aria-label="Current physical groups">${current.map((node,i)=>{
    const gap=available[i];
    const opening=gap===undefined?'':session.reads.length===5 ? btn('join',gap,`Fold ${gapName(gap)}`,'class="primary"') : '<span class="opening">·</span>';
    return `<div class="piece" title="${node.tree}"><strong>${formats(node.value)}</strong><small>${tag(node)}</small></div>${opening}`;
  }).join('')}</div>${current.length===1?`<p class="readout trace" data-tree="${current[0].tree}">${current[0].tree} = <strong>${formats(current[0].value)}</strong></p>`:session.reads.length!==5?'<p class="explain">Read the five actual faces before folding two adjacent groups.</p>':''}`;
  q('original').disabled=!session.reads.length;
  q('retain').disabled=!finished(session)||data.evidence.some(e=>e.lot===session.lot);
  q('old-status').textContent=data.old?'Pending · This card fits Cinder and Chalk. The original operator faces are still needed.':'';
  q('old-status').dataset.oldStatus=data.old?'Pending':'';
}

function planner(session) {
  const done=finished(session), actual=physical(session), result=metrics(output(session));
  const signed=session.signing;
  if (signed) {q('planner').innerHTML=`<p class="readout" data-seal="${signed.seal}">Sealed ${signed.seal} · peak ${result.peak} · score ${formats(result.score)}</p>`;return;}
  if (!actual.length) {q('planner').innerHTML='<p class="explain">Make the first true fold to find continuations from its physical groups.</p>';return;}
  const choices=done?null:plans(groups(session),actual,output(session),session.reads,data.limits);
  const line=done?`<p class="readout" data-peak="${result.peak}" data-score="${result.score}">Actual peak ${result.peak} · final ${formats(result.score)}</p>${btn('seal','','Seal completed ribbon',`class="primary" ${meets(result,data.limits)?'':'disabled'}`)}`:
    `<p class="explain" data-eligible="${choices.eligible.length}">${choices.eligible.length} feasible orders from the physical prefix.</p>${choices.frontier.length?`<table aria-label="Nondominated peak and score"><thead><tr><th>Peak</th><th>Score</th><th>Orders</th></tr></thead><tbody>${choices.frontier.map(g=>`<tr class="offered" data-peak="${g.peak}" data-score="${g.score}" data-count="${g.options.length}"><td>${g.peak}</td><td>${formats(g.score)}</td><td>${g.options.length}</td></tr>`).join('')}</tbody></table><div class="control"><select id="plan" aria-label="Physical fold order">${choices.frontier.flatMap(g=>g.options).map(e=>`<option value="${e.route.join('')}">${route(e.route)} · ${e.peak} / ${formats(e.score)}</option>`).join('')}</select>${btn('adopt','','Choose order')}</div>`:''}`;
  q('planner').innerHTML=`<p class="explain">Actual prefix ${route(actual)} · peak so far ${result.peak}</p><div class="control"><label>Peak cap <input id="cap" type="number" min="0" max="2000" value="${data.limits.peak}"></label><label>Minimum score <input id="floor" type="number" min="-2000" max="2000" value="${data.limits.floor}"></label>${btn('recalc','','Recalculate')}</div>${line}${!done&&data.adopted?`<div class="readout" data-plan="${data.adopted}">${route([...data.adopted].map(Number))} · ${btn('advance','','Fold next planned gap','class="primary"')}</div>`:''}`;
}

function table(entries) {
  return `<table class="history"><thead><tr><th scope="col">Gap</th><th scope="col">Left span</th><th scope="col">Op</th><th scope="col">Right span</th><th scope="col">Value</th></tr></thead><tbody>${entries.map(e=>`<tr><td>${gapName(e.gap)}</td><td>${tag(e.left)} · ${formats(e.left.value)}</td><td>${e.op??'?'}</td><td>${tag(e.right)} · ${formats(e.right.value)}</td><td>${formats(e.result.value)}</td></tr>`).join('')}</tbody></table>`;
}

function history(session) {
  q('history').innerHTML=session.steps.length?table(session.steps):'<p class="explain">No physical folds yet.</p>';
  q('compare').innerHTML=data.evidence.map(entry=>{
    const result=metrics(output(entry));
    return `<p class="small comparison" data-evidence="${entry.kind}">${entry.kind} · ${entry.lot} · peak ${result.peak}, score ${formats(result.score)} · ${btn('evidence',entry.lot,'Download retained CSV')}</p>`;
  }).join('');
}

function receivers(session) {
  if (!session.signing) {q('receivers').innerHTML='<p class="explain">Seal a completed physical order to replay it at each receiving stand.</p>';return;}
  const run=data.runs.find(r=>r.dock===data.selected);
  let body='';
  if (run) {
    const result=receive(session,run), next=readOrder[run.reads.length];
    body=`<div class="result ${result.verdict}" data-verdict="${result.verdict}" data-score="${result.score??'unread'}" data-peak="${result.peak??'unread'}"><strong>${result.verdict}</strong> · ${run.source} · peak ${formats(result.peak)} · score ${formats(result.score)}</div><p class="explain">Gate peak ≤ ${receiptLimits.peak}, score ≥ ${receiptLimits.floor}.</p><p class="small" data-read-count="${run.reads.length}">${run.reads.map(e=>`${e.plate} ${e.op??'covered'}`).join(' · ')||'No local readings yet.'}</p>${table(result.traces)}<div class="buttons utility">${next===undefined?'':btn('inspect','',`Read local ${gapName(next)}`,'class="primary"')}${run.reads.length?btn('receipt','','Download receiving CSV'):''}</div>`;
  }
  q('receivers').innerHTML=`<div class="seat-tabs">${docks.map(d=>btn('mount',d,d,`aria-pressed="${data.selected===d}"`)).join('')}</div>${body}`;
}

function render() {
  const {session}=data;
  q('sources').innerHTML=`<div class="buttons">${Object.keys(plates).map(kind=>btn('source',kind,kind,`aria-pressed="${kind===session.kind}"`)).join('')}</div>${btn('new','','New ribbon')}`;
  ribbon(session);planner(session);history(session);receivers(session);
}

function download(value,type,name) {
  const url=URL.createObjectURL(value instanceof Blob?value:new Blob([value],{type}));
  const anchor=document.createElement('a');anchor.href=url;anchor.download=name;anchor.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}

function shift(kind) {
  data={...data,session:begin(kind,lot()),runs:[],selected:null,adopted:null,limits:{...defaultLimits}};
}

function action(key,value) {
  const session=data.session;
  switch(key){
    case 'source': if (session.kind!==value) shift(value);break;
    case 'new': shift(session.kind);break;
    case 'read': data.session=read(session,Number(value));break;
    case 'join':
    case 'advance': {
      const gap=key==='join'?Number(value):Number(data.adopted?.[session.steps.length]);
      data.session=join(session,gap);
      if (data.adopted && Number(data.adopted[session.steps.length])!==gap) data.adopted=null;
      break;
    }
    case 'recalc': {
      const next={peak:q('cap').valueAsNumber,floor:q('floor').valueAsNumber};
      if (!validLimits(next)) throw new Error('Enter a whole-number peak and score in range.');
      data.limits=next;
      if(data.adopted&&!plans(groups(session),physical(session),output(session),session.reads,next).eligible.some(e=>e.route.join('')===data.adopted)) data.adopted=null;
      break;
    }
    case 'adopt': data.adopted=q('plan').value;break;
    case 'seal': data.session=sign(session,data.limits);break;
    case 'mount':
      if(!data.runs.some(r=>r.dock===value)) data.runs=[...data.runs,mount(session,value)];
      data.selected=value;break;
    case 'inspect':data.runs=data.runs.map(run=>run.dock===data.selected?inspect(session,run):run);break;
    case 'evidence':download(originalCSV(data.evidence.find(e=>e.lot===value)),'text/csv',`retained-${value}.csv`);break;
    case 'receipt':download(receiptCSV(session,data.runs.find(r=>r.dock===data.selected)),'text/csv',`${data.selected}-receipt.csv`);break;
    default:return;
  }
  notify('');render();
}

document.addEventListener('click',event=>{
  const button=event.target.closest('button[data-action]');
  if(!button)return;
  try{action(button.dataset.action,button.dataset.value);}catch(error){notify(error.message,true);}
});
q('save').onclick=()=>download(save(data),'application/json',`clause-${data.session.lot}.json`);
q('legacy').onclick=()=>{const card=q('old-card');paintOld(card);card.toBlob(blob=>download(blob,'image/png','tally-ribbon.png'));};
q('original').onclick=()=>download(originalCSV(data.session),'text/csv',`ribbon-${data.session.lot}.csv`);
q('retain').onclick=()=>{data.evidence=[...data.evidence,data.session];notify('Actual comparison ribbon retained.');render();};
q('load').onchange=async event=>{
  const input=event.currentTarget,file=input.files[0];if(!file)return;
  try{if(file.size>1000000)throw new Error('Shift exceeds the file limit.');data=restore(await file.text());notify('Shift opened and physical folds checked.');render();}
  catch(error){notify(error.message,true);}finally{input.value='';}
};
q('old-file').onchange=async event=>{
  const input=event.currentTarget,file=input.files[0];if(!file)return;
  const card=q('old-card'),ctx=card.getContext('2d');
  try{
    if(file.size>400000||file.type!=='image/png')throw new Error('Choose the old tally PNG.');
    const image=await createImageBitmap(file);
    if(image.width!==card.width||image.height!==card.height){image.close();throw new Error('The image is not a tally ribbon.');}
    ctx.clearRect(0,0,card.width,card.height);ctx.drawImage(image,0,0);image.close();
    const found=ctx.getImageData(0,0,card.width,card.height).data;
    paintOld(card);const expected=ctx.getImageData(0,0,card.width,card.height).data;
    if(!found.every((value,i)=>value===expected[i]))throw new Error('The image is not the original ambiguous tally.');
    data.old=true;notify('Old tally registered for further readings.');render();
  }catch(error){notify(error.message,true);}finally{input.value='';}
};
const setMode=ruler=>{
  q('mode-normal').setAttribute('aria-pressed',String(!ruler));
  q('mode-ruler').setAttribute('aria-pressed',String(ruler));
  q('normal-mode').hidden=ruler;q('ruler-mode').hidden=!ruler;
  q('normal-header').hidden=ruler;q('ruler-header').hidden=!ruler;
  if(ruler)renderRuler();
};
q('mode-normal').onclick=()=>setMode(false);
q('mode-ruler').onclick=()=>setMode(true);
bindRuler();
render();
