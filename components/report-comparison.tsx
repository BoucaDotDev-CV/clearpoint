'use client';
import {useState} from 'react';
import {GitCompareArrows,Plus,Minus,Equal,Info} from 'lucide-react';
import {compareReports} from '../lib/report-utils';
import type {Report} from '../lib/audit';

export function ReportComparison({report,history}:{report:Report;history:Report[]}){
 const [baselineId,setBaselineId]=useState('');
 const options=history.filter(r=>r.id!==report.id);
 const baseline=options.find(r=>r.id===baselineId);
 const delta=baseline?compareReports(report,baseline):null;
 return <details className="compare-panel">
  <summary><GitCompareArrows size={17}/><span>Compare with a previous audit</span><span className="compare-hint">See what changed</span></summary>
  <div className="compare-body">{options.length?<><label htmlFor="compare-baseline">Baseline report</label>
   <select id="compare-baseline" value={baselineId} onChange={e=>setBaselineId(e.target.value)}>
    <option value="">Choose an earlier audit…</option>
    {options.map(r=><option key={r.id} value={r.id}>{r.title} · {new Date(r.date).toLocaleString()} · {r.source}{r.viewport?` ${r.viewport.width}px`:''}</option>)}
   </select>
   {delta&&<>
    {!delta.sameScope&&<p className="comparison-warning"><Info size={15}/>{delta.live?'The browser runs have different coverage. Only matching captured states are compared.':'These reports have different pages, methods, targets, or viewports. Differences may reflect coverage rather than fixes.'}</p>}
    {delta.notRetested.length>0&&<div className="comparison-states"><b>Not retested</b><ul>{delta.notRetested.map(s=><li key={s.id}>{s.label} · {s.issues} issue results, {s.reviews} need review in the baseline</li>)}</ul></div>}
    {delta.withoutBaseline.length>0&&<div className="comparison-states"><b>No matching baseline state</b><ul>{delta.withoutBaseline.map(s=><li key={s.id}>{s.label} · {s.issues} issue results, {s.reviews} need review in this audit</li>)}</ul></div>}
    {!delta.live||delta.comparedStates>0?<><div className="delta-stats">
     <div><Plus size={16}/><strong>{delta.added.length}</strong><span>Newly flagged</span></div>
     <div><Equal size={16}/><strong>{delta.remaining.length}</strong><span>Still flagged</span></div>
     <div><Minus size={16}/><strong>{delta.removed.length}</strong><span>No longer flagged</span></div>
    </div>
    {[{label:'Newly flagged',items:delta.added},{label:'No longer flagged',items:delta.removed}].map(group=>group.items.length?<details key={group.label} className="delta-list"><summary>{group.label} ({group.items.length})</summary><ul>{group.items.slice(0,100).map((f,i)=><li key={i}><b>{f.state?f.state+' · ':''}{f.criterion} · {f.title}</b><code>{f.selector}</code></li>)}</ul>{group.items.length>100&&<p>Showing the first 100 differences.</p>}</details>:null)}
    <p className="footnote">Comparison matches rule, criterion, and selector for stored evidence (up to 40 elements per rule). “No longer flagged” is not proof of a fix.</p></>:<p>No comparable browser states were captured.</p>}
   </>}</>:<p>Run a second audit or restore a saved report to compare results.</p>}</div>
 </details>;
}
