import type { Score } from '@pianomg/score-model';
import { diagnose, type Diagnosis, type Finding, type Severity } from './diagnose.js';
import { SCAN_TOOLS, SCANNING_TIPS } from './guide.js';

/** Details of the `bar` event: the learner wants to hear or see a bar with a finding. */
export interface BarRequest {
  measureIndex: number;
  action: 'listen' | 'show';
}

const LABEL: Record<Diagnosis['verdict'], string> = { ready: 'Ready', check: 'Worth a check', problems: 'Needs fixing' };
const SEVERITY_LABEL: Record<Severity, string> = { problem: 'Fix', check: 'Check', note: 'Note' };

const CSS = `
:host{
  --_ink:var(--pianomg-ink,light-dark(#16161d,#f1f1f5));
  --_muted:var(--pianomg-muted,light-dark(#5d5d6b,#a4a4b4));
  --_surface:var(--pianomg-surface,light-dark(#ffffff,#121218));
  --_panel:var(--pianomg-panel,light-dark(#f4f4f7,#1c1c25));
  --_edge:var(--pianomg-edge,light-dark(#dedee6,#2e2e3b));
  --_accent:var(--pianomg-accent,light-dark(#f2542d,#ff7a57));
  --_on-accent:var(--pianomg-on-accent,#ffffff);
  --_focus:var(--pianomg-focus,light-dark(#3b48d1,#7d88ff));
  --_good:var(--pianomg-good,light-dark(#1f7a3f,#5fd38a));
  --_warn:var(--pianomg-warn,light-dark(#9a5b00,#f2b04a));
  --_bad:var(--pianomg-bad,light-dark(#b42318,#ff8a80));
  --_radius:var(--pianomg-radius,14px);
  --_target:var(--pianomg-target-size,48px);
  display:block;box-sizing:border-box;color:var(--_ink);
  font:var(--pianomg-font,500 16px/1.45 system-ui,sans-serif);
}
:host([hidden]){display:none}
*{box-sizing:border-box;min-width:0}
.card{background:var(--_panel);border:1px solid var(--_edge);border-radius:var(--_radius);padding:16px}
.card + .card{margin-top:12px}
h2{font-size:21px;margin:0 0 4px;font-weight:700;overflow-wrap:anywhere}
h3{font-size:16px;margin:0;font-weight:650}
p{margin:6px 0 0}
.muted{color:var(--_muted)}
.badge{display:inline-block;border-radius:999px;padding:2px 10px;font-size:14px;font-weight:700;border:1.5px solid currentColor}
.ready{color:var(--_good)} .check{color:var(--_warn)} .problems,.problem{color:var(--_bad)} .note{color:var(--_muted)}
.headline{font-size:17px;font-weight:600;margin:10px 0 0}
.strip{display:flex;flex-wrap:wrap;gap:3px;margin-top:12px}
.strip button{width:22px;height:22px;min-height:0;padding:0;border-radius:5px;border:1px solid var(--_edge);background:var(--_surface);font-size:0}
.strip button.problem{background:var(--_bad);border-color:var(--_bad)}
.strip button.check{background:var(--_warn);border-color:var(--_warn)}
.bar{border-top:1px solid var(--_edge);padding:12px 0}
.bar:first-of-type{border-top:0;padding-top:4px}
.bar-head{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;justify-content:space-between}
.finding{margin-top:8px}
.finding .tag{font-size:13px;font-weight:700;text-transform:uppercase;letter-spacing:.04em;margin-right:6px}
.finding .fix{color:var(--_muted);margin-top:2px}
button,a.button{font:inherit;font-weight:650;cursor:pointer;color:var(--_ink);background:var(--_surface);border:1px solid var(--_edge);border-radius:calc(var(--_radius) - 2px);min-height:40px;padding:0 14px;text-decoration:none;display:inline-flex;align-items:center;touch-action:manipulation}
button:hover{border-color:var(--_muted)}
button:focus-visible,a:focus-visible,summary:focus-visible{outline:3px solid var(--_focus);outline-offset:2px}
button.primary{background:var(--_accent);border-color:var(--_accent);color:var(--_on-accent);min-height:var(--_target);font-size:18px;padding:0 22px}
.actions{display:flex;flex-wrap:wrap;gap:10px;margin-top:14px}
.row{display:flex;flex-wrap:wrap;gap:8px}
summary{cursor:pointer;font-weight:650;min-height:32px;display:flex;align-items:center}
ol,ul{padding-left:20px;margin:8px 0 0}
li{margin-top:6px}
a{color:var(--_focus)}
`;

/**
 * `<pianomg-score-doctor>`: the import check screen. Set `score` (or `diagnosis`) and it shows
 * whether the piece is ready, each bar worth a look with buttons to hear or see it, and how to get
 * a good scan.
 *
 * Events: `bar` (detail `{ measureIndex, action: 'listen' | 'show' }`), `practise` and `choose-file`.
 * Add the `no-choose-file` attribute to hide that button.
 */
export class ScoreDoctorElement extends HTMLElement {
  private _diagnosis: Diagnosis | undefined;
  private readonly root: ShadowRoot;

  constructor() {
    super();
    this.root = this.attachShadow({ mode: 'open' });
    this.root.addEventListener('click', (event) => this.clicked(event));
  }

  set score(score: Score | undefined) {
    this.diagnosis = score ? diagnose(score) : undefined;
  }

  get diagnosis(): Diagnosis | undefined {
    return this._diagnosis;
  }

  set diagnosis(diagnosis: Diagnosis | undefined) {
    this._diagnosis = diagnosis;
    this.render();
  }

  connectedCallback() {
    // A property set before the element was upgraded sits on the instance; move it to the setter.
    for (const key of ['score', 'diagnosis'] as const) {
      if (Object.prototype.hasOwnProperty.call(this, key)) {
        const value = (this as Record<string, unknown>)[key];
        delete (this as Record<string, unknown>)[key];
        (this as Record<string, unknown>)[key] = value;
      }
    }
    this.render();
  }

  private render() {
    const d = this._diagnosis;
    if (!d) {
      this.root.innerHTML = `<style>${CSS}</style><div class="card muted">Choose a piece to check it.</div>`;
      return;
    }
    const f = d.facts;
    const facts = [
      f.composer,
      `${f.bars} bar${f.bars === 1 ? '' : 's'}`,
      f.hands.length === 2 ? 'both hands' : f.hands.length ? `${f.hands[0]} hand only` : 'no notes',
      f.range ? `${f.range[0]} to ${f.range[1]}` : '',
      f.timeSignature,
    ].filter(Boolean);
    const worstOf = new Map(d.bars.map((b) => [b.measureIndex, b.worst]));
    const strip = d.facts.bars > 1 && d.bars.some((b) => b.worst !== 'note')
      ? `<div class="strip" part="strip" aria-label="Bars with something to check">${Array.from({ length: d.facts.bars }, (_, i) => {
          const worst = worstOf.get(i);
          const cls = worst === 'problem' || worst === 'check' ? worst : '';
          const n = esc(d.facts.barNumbers[i] ?? String(i + 1));
          return `<button class="${cls}" data-bar="${i}" data-action="show" title="Bar ${n}${cls ? `: ${SEVERITY_LABEL[worst!].toLowerCase()}` : ''}" aria-label="Bar ${n}">${n}</button>`;
        }).join('')}</div>`
      : '';
    const bars = d.bars
      .filter((b) => b.worst !== 'note' || b.findings.length)
      .map(
        (b) => `<section class="bar" part="bar"><div class="bar-head"><h3>Bar ${esc(b.measureNumber)}</h3>
          <div class="row"><button data-bar="${b.measureIndex}" data-action="listen">Listen</button>
          <button data-bar="${b.measureIndex}" data-action="show">Show</button></div></div>
          ${b.findings.map(finding).join('')}</section>`,
      )
      .join('');
    const general = d.findings.filter((x) => x.measureIndex === undefined);
    const chooseFile = this.hasAttribute('no-choose-file') ? '' : '<button data-action="choose-file">Choose another file</button>';
    this.root.innerHTML = `<style>${CSS}</style>
      <div class="card" part="summary">
        <span class="badge ${d.verdict}" part="badge">${LABEL[d.verdict]}</span>
        <h2>${esc(f.title)}</h2>
        <div class="muted">${facts.map(esc).join(' · ')}</div>
        <p class="headline">${esc(d.headline)}</p>
        ${strip}
        <div class="actions"><button class="primary" data-action="practise">${d.verdict === 'problems' ? 'Practise anyway' : 'Start practising'}</button>${chooseFile}</div>
      </div>
      ${bars ? `<div class="card" part="bars">${bars}</div>` : ''}
      ${general.length ? `<div class="card" part="general"><h3>About this piece</h3>${general.map(finding).join('')}</div>` : ''}
      <div class="card" part="guide"><details ${d.verdict === 'problems' ? 'open' : ''}><summary>How to get a good scan</summary>
        <ol>${SCANNING_TIPS.map((t) => `<li><strong>${esc(t.title)}.</strong> ${esc(t.detail)}</li>`).join('')}</ol>
        <p>Apps that turn printed music into a MusicXML file:</p>
        <ul>${SCAN_TOOLS.map((t) => `<li><a href="${esc(t.url)}" target="_blank" rel="noopener">${esc(t.name)}</a>: ${esc(t.about)}</li>`).join('')}</ul>
      </details></div>`;
  }

  private clicked(event: Event) {
    const target = (event.target as Element | null)?.closest?.('button[data-action]') as HTMLButtonElement | null;
    if (!target) return;
    const action = target.dataset.action!;
    if (target.dataset.bar !== undefined) {
      const detail: BarRequest = { measureIndex: Number(target.dataset.bar), action: action as BarRequest['action'] };
      this.dispatchEvent(new CustomEvent('bar', { detail, bubbles: true, composed: true }));
    } else {
      this.dispatchEvent(new CustomEvent(action, { bubbles: true, composed: true }));
    }
  }
}

function finding(f: Finding): string {
  return `<div class="finding"><div><span class="tag ${f.severity}">${SEVERITY_LABEL[f.severity]}</span><strong>${esc(f.title)}</strong></div>
    <p>${esc(f.detail)}</p><p class="fix">${esc(f.fix)}</p></div>`;
}

function esc(text: string | undefined): string {
  return (text ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/** Register `<pianomg-score-doctor>`. Safe to call more than once. */
export function defineScoreDoctor(registry: CustomElementRegistry = customElements): void {
  if (!registry.get('pianomg-score-doctor')) registry.define('pianomg-score-doctor', ScoreDoctorElement);
}
