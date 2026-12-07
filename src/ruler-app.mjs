import {buildCarryCard, rackCSV, rackPhonePacket, recognizeCarryCard, rulerCSV, saveRulerShift, verifyRulerPacket} from './ruler-archive.mjs';
import {adjacentGaps} from './modular.mjs';
import {
  beginRuler, joinRuler, mountBoard, readRuler, rulerCarry, rulerFinished, rulerGroups,
  rulerPhysical, signRuler,
} from './ruler-journal.mjs';
import {feasibleNextGaps, rulerMeets, rulerPlans, validRulerLimits} from './ruler-orders.mjs';
import {inspectRack, mountRack, rackReplay} from './racks.mjs';
import {rackFloor, rackNames, rulerDefaultLimits, sourceModulus} from './ruler-stock.mjs';
import {gapName} from './stock.mjs';

const q = id => document.getElementById(id);
const lot = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), n => n.toString(16).padStart(2, '0')).join('').toUpperCase();
const signed = n => String(n).replace(/^-/, '−');
const format = n => n === null || n === undefined ? 'unknown' : signed(n);
const tag = node => `${node.first}–${node.last}`;
const routeText = steps => steps.map(gapName).join(' → ');
const btn = (action, value, title, extra = '') => `<button type="button" data-raction="${action}" data-value="${value}" ${extra}>${title}</button>`;
const rackReadOrder = [1, 2, 0, 4, 3];

export function blankRulerState() {
  return {
    session: beginRuler(lot()),
    limits: {...rulerDefaultLimits},
    protectedGaps: [],
    adopted: null,
    old: false,
    racks: [],
    selectedRack: null,
  };
}

let state = blankRulerState();

export function currentRulerState() {
  return state;
}
// Strict restore path: the whole packet is rebuilt and replayed from its logs.
export function replaceRulerState(packet) {
  state = verifyRulerPacket(packet);
  state.selectedRack = state.racks[0]?.rack ?? null;
  return state;
}

function notify(message, error = false) {
  q('r-notice').textContent = message;
  q('r-notice').classList.toggle('error', error);
}

// Lightweight interaction update. The session itself is always produced by the pure
// journal functions (which re-derive every number); adopted/limits are re-checked here.
function refresh(patch = {}) {
  const next = {...state, ...patch};
  if (!validRulerLimits(next.limits)) throw new Error('The ruler limits are invalid.');
  if (new Set(next.protectedGaps).size !== next.protectedGaps.length) throw new Error('A gap only needs one protection.');
  const prefix = rulerPhysical(next.session).join('');
  if (next.adopted !== null && (!/^[0-4]{5}$/.test(next.adopted) || new Set(next.adopted).size !== 5 || !next.adopted.startsWith(prefix))) throw new Error('The adopted order conflicts with the true physical prefix.');
  if (next.adopted !== null) {
    const feasible = rulerPlans(next.session, next.limits, next.protectedGaps).eligible.some(option => option.route.join('') === next.adopted);
    if (!feasible) next.adopted = null;
  }
  state = next;
  return state;
}

function renderRibbon() {
  const session = state.session;
  q('r-lot').textContent = session.signing?.seal ?? session.lot;
  const readGaps = new Set(session.reads.map(e => e.gap));
  const readButtons = [0, 1, 2, 3, 4].map(gap => readGaps.has(gap)
    ? `<span class="face" data-face="${gap}">${gapName(gap)} · ${session.reads.find(e => e.gap === gap).op} · m${sourceModulus}</span>`
    : btn('read', gap, `Read ${gapName(gap)}`)).join('');
  q('r-facings').innerHTML = session.mounted
    ? `<div class="face-strip">${readButtons}</div>`
    : `<p class="explain">Mount the physical Cinder board before any ruler is read.</p>${btn('mount', '', 'Mount Cinder board', 'class="primary"')}`;
  const current = rulerGroups(session);
  const available = adjacentGaps(current);
  const feasible = session.reads.length === 5 && !session.signing ? feasibleNextGaps(session, state.limits, state.protectedGaps) : new Set();
  const pieces = current.map((node, i) => {
    const gap = available[i];
    let opening = '<span class="opening">·</span>';
    if (gap !== undefined && session.reads.length === 5 && !session.signing) {
      opening = feasible.has(gap)
        ? btn('join', gap, `Fold ${gapName(gap)}`, 'class="primary"')
        : `<button type="button" disabled title="No feasible order survives the current limits and protections.">${gapName(gap)} blocked</button>`;
    }
    return `<div class="piece" title="${node.tree}"><strong>${format(node.value)}</strong><small>${tag(node)}</small></div>${opening}`;
  }).join('');
  const trace = rulerFinished(session)
    ? `<p class="readout trace" data-tree="${current[0].tree}">${current[0].tree} = <strong>${signed(current[0].value)}</strong></p>`
    : session.reads.length !== 5 ? '<p class="explain">Actually read all five rulers; unread rulers stay unknown and are archived.</p>' : '';
  q('r-loom').innerHTML = `<div class="track">${pieces}</div>${trace}`;
  q('r-csv').disabled = !session.reads.length;
  q('r-card').disabled = !rulerFinished(session);
  q('r-old-status').textContent = state.old
    ? 'Pending evidence · this ambiguous card fits the finished ribbon; it is never treated as a default answer.'
    : '';
  q('r-old-status').dataset.oldStatus = state.old ? 'pending' : '';
}

function renderPlanner() {
  const session = state.session;
  const physical = rulerPhysical(session);
  const carry = rulerCarry(session);
  const done = rulerFinished(session);
  if (session.signing) {
    q('r-planner').innerHTML = `<p class="readout" data-seal="${session.signing.seal}">Sealed ${session.signing.seal} · total absolute carry ${carry} · final ${format(session.steps.at(-1).out)}</p>`;
    return;
  }
  if (!physical.length) {
    q('r-planner').innerHTML = '<p class="explain">Make the first true fold (the table starts at G1) to see the 24 physical continuations.</p>';
    return;
  }
  const plans = rulerPlans(session, state.limits, state.protectedGaps);
  const finalValue = done ? session.steps.at(-1).out : null;
  const sealable = done && rulerMeets(carry, finalValue, state.limits);
  const frontierRows = plans.frontier.map(group =>
    `<tr class="offered" data-carry="${group.carry}" data-score="${group.score}" data-count="${group.options.length}"><td>${group.carry}</td><td>${signed(group.score)}</td><td>${group.options.length}</td></tr>`).join('');
  const options = plans.frontier.flatMap(group => group.options)
    .map(option => `<option value="${option.route.join('')}">${routeText(option.route)} · ${option.carry} / ${signed(option.final)}</option>`).join('');
  q('r-planner').innerHTML =
    `<p class="explain" data-prefix="${physical.join('')}">Actual prefix ${routeText(physical)} · carry so far ${carry}${done ? ` · final ${signed(finalValue)}` : ''}</p>
    <div class="control">
      <label>Total carry cap <input id="r-cap" type="number" min="0" max="20" value="${state.limits.carry}"></label>
      <label>Minimum final <input id="r-floor" type="number" min="-2000" max="2000" value="${state.limits.floor}"></label>
      ${btn('recalc', '', 'Recalculate')}
    </div>
    <div class="control">${[0, 1, 2, 3, 4].map(gap => btn(state.protectedGaps.includes(gap) ? 'unprotect' : 'protect', gap, `Protect ${gapName(gap)}`, state.protectedGaps.includes(gap) ? 'aria-pressed="true"' : '')).join('')}</div>
    <p class="explain" data-eligible="${plans.eligible.length}">${plans.eligible.length} distinct entity orders feasible from the true prefix. Same target, different order: never merged.</p>
    ${frontierRows ? `<table aria-label="Nondominated carry and final value"><thead><tr><th>Carry</th><th>Final</th><th>Orders</th></tr></thead><tbody>${frontierRows}</tbody></table>
    <div class="control"><select id="r-plan" aria-label="Physical ruler order">${options}</select>${btn('adopt', '', 'Choose order')}</div>` : ''}
    ${state.adopted ? `<div class="readout" data-plan="${state.adopted}">${routeText([...state.adopted].map(Number))} · ${btn('advance', '', 'Fold next planned gap', 'class="primary"')}</div>` : ''}
    ${done ? btn('seal', '', 'Seal completed modular ribbon', sealable ? 'class="primary"' : 'disabled') : ''}`;
}

function stepTable(steps) {
  return `<table class="history"><thead><tr><th>Gap</th><th>Left span</th><th>Op</th><th>Right span</th><th>m</th><th>raw</th><th>q</th><th>out</th></tr></thead><tbody>${
    steps.map(e => `<tr><td>${gapName(e.gap)}</td><td>${tag(e.left)} · ${signed(e.left.value)}</td><td>${e.op}</td><td>${tag(e.right)} · ${signed(e.right.value)}</td><td>${e.m}</td><td>${signed(e.raw)}</td><td>${signed(e.q)}</td><td>${signed(e.out)}</td></tr>`).join('')
  }</tbody></table>`;
}

function renderHistory() {
  const session = state.session;
  q('r-history').innerHTML = session.steps.length ? stepTable(session.steps) : '<p class="explain">No physical modular folds yet.</p>';
}

function renderRacks() {
  const session = state.session;
  if (!session.signing) {
    q('r-racks').innerHTML = '<p class="explain">Seal a finished modular ribbon to replay it on the three independent racks.</p>';
    return;
  }
  const run = state.racks.find(r => r.rack === state.selectedRack);
  let body = '';
  if (run) {
    const result = rackReplay(run);
    const nextGap = rackReadOrder[run.reads.length];
    const covered = nextGap !== undefined && run.rack === 'Covered' && nextGap === 3;
    body = `<div class="result ${result.verdict}" data-verdict="${result.verdict}" data-final="${result.final ?? 'unread'}"><strong>${result.verdict}</strong> · rack ${run.rack} · local final ${format(result.final)} · gate final ≥ ${rackFloor}</div>
      <p class="small" data-read-count="${run.reads.length}">${run.reads.map(e => `${e.plate} m${e.m} ${e.op}`).join(' · ') || 'No local ruler readings yet.'}</p>
      ${result.traces.map(e => e.unknown
        ? `<p class="small" data-unknown="${e.gap}">${gapName(e.gap)} · ruler unread on this rack · unknown, never zero-filled</p>`
        : `<p class="small" data-trace="${e.gap}">${gapName(e.gap)} · m${e.m} · ${tag(e.left)} ${signed(e.left.value)} ${e.op} ${tag(e.right)} ${signed(e.right.value)} · raw ${signed(e.raw)} · q ${signed(e.q)} · out ${signed(e.out)}</p>`).join('')}
      <div class="buttons utility">${nextGap === undefined ? '' : covered ? `<button type="button" disabled title="The G3 ruler is physically covered">G3 covered</button>` : btn('inspect', '', `Read local ${gapName(nextGap)}`, 'class="primary"')}${btn('rack-phone', run.rack, 'Download 390px rack packet')}${run.reads.length ? btn('rack-csv', '', 'Download rack CSV') : ''}</div>`;
  }
  q('r-racks').innerHTML = `<div class="seat-tabs">${rackNames.map(name => btn('mount-rack', name, name, `aria-pressed="${state.selectedRack === name}"`)).join('')}</div>${body}`;
}

export function renderRuler() {
  renderRibbon(); renderPlanner(); renderHistory(); renderRacks();
}

function download(value, type, name) {
  const url = URL.createObjectURL(value instanceof Blob ? value : new Blob([value], {type}));
  const anchor = document.createElement('a');
  anchor.href = url; anchor.download = name; anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function packet() {
  return {
    format: 'clause-ruler-v1',
    session: state.session,
    limits: state.limits,
    protectedGaps: state.protectedGaps,
    adopted: state.adopted,
    old: state.old,
    racks: state.racks,
  };
}

export function rulerAction(key, value) {
  const session = state.session;
  switch (key) {
    case 'new': state = blankRulerState(); break;
    case 'mount': refresh({session: mountBoard(session)}); break;
    case 'read': refresh({session: readRuler(session, Number(value))}); break;
    case 'join':
    case 'advance': {
      const gap = key === 'join' ? Number(value) : Number(state.adopted?.[rulerPhysical(session).length]);
      if (!Number.isInteger(gap)) throw new Error('Choose a real next gap.');
      const next = joinRuler(session, gap);
      const adopted = state.adopted && Number(state.adopted[rulerPhysical(next).length - 1]) === gap ? state.adopted : null;
      refresh({session: next, adopted});
      break;
    }
    case 'recalc': {
      const next = {carry: q('r-cap').valueAsNumber, floor: q('r-floor').valueAsNumber};
      if (!validRulerLimits(next)) throw new Error('Enter a whole-number carry cap and final floor in range.');
      refresh({limits: next}); // refresh drops an adopted plan that no longer survives the limits
      break;
    }
    case 'protect':
    case 'unprotect': {
      const gap = Number(value);
      const protectedGaps = key === 'protect' ? [...state.protectedGaps, gap] : state.protectedGaps.filter(g => g !== gap);
      refresh({protectedGaps}); // protection only constrains future folds; the physical prefix is untouched
      break;
    }
    case 'adopt': refresh({adopted: q('r-plan').value}); break;
    case 'seal': refresh({session: signRuler(session, state.limits)}); break;
    case 'mount-rack': {
      const racks2 = state.racks.some(r => r.rack === value) ? state.racks : [...state.racks, mountRack(session, value)];
      refresh({racks: racks2, selectedRack: value});
      break;
    }
    case 'inspect': {
      const run = state.racks.find(r => r.rack === state.selectedRack);
      refresh({racks: state.racks.map(r => r.rack === run.rack ? inspectRack(r) : r)});
      break;
    }
    case 'rack-csv': {
      const run = state.racks.find(r => r.rack === state.selectedRack);
      download(rackCSV(run), 'text/csv', `${run.rack}-rack-${run.source}.csv`);
      break;
    }
    case 'rack-phone': {
      const run = state.racks.find(r => r.rack === value);
      const handoff = rackPhonePacket(packet(), run.rack);
      download(saveRulerShift(handoff), 'application/json', `ruler-rack-${run.rack}-${state.session.lot}.json`);
      break;
    }
    default: return;
  }
  notify('');
  renderRuler();
}

export function bindRuler(root = document) {
  root.addEventListener('click', event => {
    const button = event.target.closest('button[data-raction]');
    if (!button) return;
    try {rulerAction(button.dataset.raction, button.dataset.value);}
    catch (error) {notify(error.message, true);}
  });
  q('r-new').onclick = () => {state = blankRulerState(); notify('New ruler ribbon started.'); renderRuler();};
  q('r-save').onclick = () => download(saveRulerShift(packet()), 'application/json', `ruler-${state.session.lot}.json`);
  q('r-phone').onclick = () => download(saveRulerShift({...packet(), frame: 'shift', phone: '390px'}), 'application/json', `ruler-phone-${state.session.lot}.json`);
  q('r-csv').onclick = () => download(rulerCSV(state.session), 'text/csv', `ruler-${state.session.lot}.csv`);
  q('r-card').onclick = () => download(new Blob([buildCarryCard(state.session)], {type: 'image/png'}), 'image/png', 'old-carry-card.png');
  q('r-load').onchange = async event => {
    const input = event.currentTarget, file = input.files[0];
    if (!file) return;
    try {
      if (file.size > 1000000) throw new Error('Shift exceeds the file limit.');
      replaceRulerState(JSON.parse(await file.text()));
      notify('Ruler shift opened and every physical fold replayed.');
      renderRuler();
    } catch (error) {notify(error.message, true);} finally {input.value = '';}
  };
  q('r-old-file').onchange = async event => {
    const input = event.currentTarget, file = input.files[0];
    if (!file) return;
    try {
      if (file.size > 400000 || file.type !== 'image/png') throw new Error('Choose an old carry PNG.');
      const bytes = new Uint8Array(await file.arrayBuffer());
      recognizeCarryCard(bytes, state.session);
      refresh({old: true});
      notify('Ambiguous old carry card registered as pending evidence.');
      renderRuler();
    } catch (error) {notify(error.message, true);} finally {input.value = '';}
  };
}
