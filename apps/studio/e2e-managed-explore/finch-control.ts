import { actors, finchInputs, simulation, type Version } from './finch-input.ts'

/** Author-created positive control for the browser observations. */
export function finchControl(version: Version) {
  const { incident } = finchInputs().contract
  const requiresExplanation = version === 'B2' || version === 'B3'
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Finch acceptance control</title>
<style>
  body { margin: 0; padding: 12px; font: 16px/1.35 system-ui; color: #17333c; background: #f4f7f8 }
  h1 { font-size: 1.25rem } label, textarea { display: block }
  textarea { box-sizing: border-box; width: 100%; max-width: 29rem }
  select, button { margin: 4px 4px 6px 0; min-height: 40px; font: inherit }
</style></head>
<body><main>
  <div>${simulation}</div>
  <h1>${incident.vessel}</h1>
  <p>${incident.finding} <strong>${String(incident.illustrativeVariancePercent)}%</strong> above estimate.</p>
  <label for="actor">Simulated actor</label>
  <select id="actor">${actors.map((name) => `<option>${name}</option>`).join('')}</select>
  <p role="status" id="status"></p>
  ${version === 'B1' ? '<button id="acknowledge">Acknowledge exception</button>' : ''}
  ${
    requiresExplanation
      ? `<label for="explanation">${version === 'B3' ? 'Explain this handoff' : 'Chief engineer explanation'}</label>
    <textarea id="explanation" rows="2"></textarea><button id="submit">Submit explanation</button>
    <section aria-label="Accepted explanation" hidden><p id="accepted"></p></section>`
      : ''
  }
  <button id="assign">Assign follow-up</button>
</main>
${controlScript(version)}</body></html>`
}

function controlScript(version: Version) {
  return `<script>
  const byId = (id) => document.getElementById(id);
  const actor = byId('actor');
  const ack = byId('acknowledge');
  const field = byId('explanation');
  const submit = byId('submit');
  const assign = byId('assign');
  let unlocked = ${String(version === 'A')};
  let assigned = false;
  const canAssign = () => actor.value === 'Shore analyst' && unlocked && !assigned;
  const canAcknowledge = () => actor.value === 'Vessel team member' && !unlocked;
  const canExplain = () => actor.value === 'Chief engineer' && !unlocked;
  const validExplanation = () => canExplain() && field.value.trim().length > 0;
  function paint() {
    byId('status').textContent = assigned ? 'Follow-up assigned' : unlocked ? 'Ready for shore'
      : field ? 'Awaiting chief engineer explanation' : 'Awaiting vessel response';
    assign.disabled = !canAssign();
    if (ack) ack.disabled = !canAcknowledge();
    if (field) {
      field.disabled = !canExplain();
      submit.disabled = !validExplanation();
    }
  }
  actor.onchange = () => { if (field) field.value = ''; paint(); };
  if (ack) ack.onclick = () => { if (canAcknowledge()) { unlocked = true; paint(); } };
  if (field) {
    field.oninput = paint;
    submit.onclick = () => {
      if (!validExplanation()) return;
      byId('accepted').textContent = field.value.trim();
      byId('accepted').parentElement.hidden = false;
      unlocked = true;
      paint();
    };
  }
  assign.onclick = () => { if (canAssign()) { assigned = true; paint(); } };
  paint();
</script>`
}
