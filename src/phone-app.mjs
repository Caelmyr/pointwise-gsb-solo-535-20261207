import {rackCSV, rulerCSV, saveRulerShift, restorePhone} from './ruler-archive.mjs';
import {joinRuler, rulerPhysical} from './ruler-journal.mjs';
import {rulerPlans} from './ruler-orders.mjs';
import {inspectRack, rackReplay} from './racks.mjs';
import {rackOrder, racks} from './ruler-stock.mjs';
import {gapName} from './stock.mjs';

// Standalone 390px continuation client. It opens a true packet produced by the desk,
// continues only the frame it belongs to, and downloads an updated packet whose every
// entry is re-derived so tampering fails when the desk or a rack reopens it.
const q = id => document.getElementById(id);
const frame = document.body.dataset.frame; // 'shift' or 'rack'
const expectedRack = new URLSearchParams(location.search).get('rack'); // rack frame identity
if (frame === 'rack' && !['Exact', 'Wide', 'Covered'].includes(expectedRack)) {
  document.body.innerHTML = '<main class="phone-shell"><p class="explain">Open this frame as rack-phone.html?rack=Exact|Wide|Covered so each rack stays an independent 390px frame.</p></main>';
  throw new Error('Unknown rack frame.');
}
const signed = n => String(n).replace(/^-/, '−');
const tag = node => `${node.first}–${node.last}`;
let state = null;

function notify(message, error = false) {
  q('notice').textContent = message;
  q('notice').classList.toggle('error', error);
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
    frame,
    phone: '390px',
  };
}

function renderShift() {
  const session = state.session;
  q('frame-title').textContent = `Shift frame · ${session.signing?.seal ?? session.lot}`;
  q('steps').innerHTML = session.steps.map(e =>
    `<tr><td>${gapName(e.gap)}</td><td>${tag(e.left)} ${signed(e.left.value)} ${e.op} ${tag(e.right)} ${signed(e.right.value)}</td><td>m${e.m}</td><td>${signed(e.raw)}</td><td>${signed(e.q)}</td><td>${signed(e.out)}</td></tr>`).join('');
  const prefix = rulerPhysical(session);
  const next = state.adopted ? Number(state.adopted[prefix.length]) : null;
  const feasible = new Set(rulerPlans(session, state.limits, state.protectedGaps).eligible.map(option => option.route[prefix.length]));
  q('actions').innerHTML = session.signing
    ? '<p class="explain">This ribbon is already sealed.</p>'
    : prefix.length >= 5
      ? '<p class="explain">The ribbon is finished; seal it back on the desk.</p>'
      : [...feasible].map(gap => `<button type="button" data-paction="fold" data-value="${gap}" ${gap === next ? 'class="primary"' : ''}>Fold ${gapName(gap)}</button>`).join('');
}

function renderRack() {
  const run = state.racks.find(r => r.rack === state.selectedRack);
  if (!run) throw new Error('The packet does not carry this rack frame.');
  q('frame-title').textContent = `Rack frame · ${run.rack} · source ${run.source}`;
  const result = rackReplay(run);
  const nextGap = rackOrder[run.reads.length];
  const covered = nextGap !== undefined && racks[run.rack].covered === nextGap;
  q('steps').innerHTML = result.traces.map(e => e.unknown
    ? `<tr class="unknown"><td>${gapName(e.gap)}</td><td colspan="5">unread local ruler · unknown, never zero-filled</td></tr>`
    : `<tr><td>${gapName(e.gap)}</td><td>${tag(e.left)} ${signed(e.left.value)} ${e.op} ${tag(e.right)} ${signed(e.right.value)}</td><td>m${e.m}</td><td>${signed(e.raw)}</td><td>${signed(e.q)}</td><td>${signed(e.out)}</td></tr>`).join('');
  q('verdict').innerHTML = `<strong data-verdict="${result.verdict}">${result.verdict}</strong> · local final ${result.final === null ? 'unknown' : signed(result.final)} · gate ≥ 5`;
  q('actions').innerHTML = nextGap === undefined
    ? '<p class="explain">All readable rulers visited.</p>'
    : covered
      ? '<button type="button" disabled>G3 is physically covered</button>'
      : `<button type="button" class="primary" data-paction="inspect" data-value="${nextGap}">Read local ${gapName(nextGap)}</button>`;
  q('download-csv').hidden = !run.reads.length;
  return run;
}

function render() {
  if (!state) return;
  if (frame === 'shift') renderShift();
  else {
    const run = renderRack();
    q('download-csv').onclick = () => download(rackCSV(run), 'text/csv', `${run.rack}-phone.csv`);
  }
  q('download').onclick = () => download(saveRulerShift(packet()), 'application/json', `phone-${frame}-${state.session.lot}.json`);
}

document.addEventListener('click', event => {
  const button = event.target.closest('button[data-paction]');
  if (!button || !state) return;
  try {
    if (frame === 'shift' && button.dataset.paction === 'fold') {
      const gap = Number(button.dataset.value);
      const session = joinRuler(state.session, gap);
      const adopted = state.adopted && Number(state.adopted[rulerPhysical(session).length - 1]) === gap ? state.adopted : null;
      state = {...state, session, adopted};
    } else if (frame === 'rack' && button.dataset.paction === 'inspect') {
      const gap = Number(button.dataset.value);
      const expected = rackOrder[state.racks.find(r => r.rack === state.selectedRack).reads.length];
      if (gap !== expected) throw new Error('Rack readings must follow the fixed physical read order.');
      state = {...state, racks: state.racks.map(run => run.rack === state.selectedRack ? inspectRack(run) : run)};
    }
    notify('');
    render();
  } catch (error) {notify(error.message, true);}
});

q('open').onchange = async event => {
  const input = event.currentTarget, file = input.files[0];
  if (!file) return;
  try {
    state = restorePhone(await file.text(), frame, expectedRack);
    if (frame === 'rack' && !state.racks.some(r => r.rack === state.selectedRack)) throw new Error('This continuation belongs to a different rack frame.');
    notify('Continuation opened and replayed from its true logs.');
    render();
  } catch (error) {state = null; notify(error.message, true);} finally {input.value = '';}
};
q('download-ruler-csv').onclick = () => state && download(rulerCSV(state.session), 'text/csv', `phone-ruler-${state.session.lot}.csv`);
q('frame-badge').textContent = frame === 'shift' ? '390px shift frame' : `390px rack frame · ${expectedRack}`;
