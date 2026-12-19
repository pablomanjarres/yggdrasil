import { Bug, FileText, GitBranch, Gauge, MessageCircle, CodeXml, Check, Sparkles, Zap } from 'lucide-react';
import type { Tool, ToolUI } from '../../../src/core/tools';
import { Options } from '../Options';
import { appearance } from './layout';

const marks = {
  linkedin: 'in', pangram: 'P', type: 'Aa', sparkles: Sparkles, code: CodeXml, branch: GitBranch,
  gauge: Gauge, check: Check, file: FileText, zap: Zap, bug: Bug, message: MessageCircle,
};

function Mark({ icon }: { icon: ToolUI['icon'] }) {
  const Icon = marks[icon];
  return typeof Icon === 'string' ? <b data-icon={icon}>{Icon}</b> : <Icon/>;
}

export function Badge({ t }: { t: Tool }) {
  const ui = appearance(t);
  return <span className="badge" data-tint={ui.color} aria-hidden="true"><Mark icon={ui.icon}/></span>;
}

export function Appearance({ t, set }: { t: Tool; set: (next: Tool) => void }) {
  const ui = appearance(t);
  const patch = (change: Partial<ToolUI>) => set({ ...t, ui: { ...ui, ...change } });
  return <div className="appearance">
    <div className="face"><Badge t={t}/><strong>{t.name || 'Untitled'}</strong></div>
    <fieldset><legend>Icon</legend><div className="marks">
      {(Object.keys(marks) as ToolUI['icon'][]).map(icon =>
        <button key={icon} aria-pressed={ui.icon === icon} aria-label={icon + ' icon'} title={icon}
          onClick={() => patch({ icon })}><Mark icon={icon}/></button>)}
    </div></fieldset>
    <fieldset><legend>Color</legend><div className="swatches">
      {(['pine','blue','plum','amber','slate'] as const).map(color =>
        <button key={color} aria-label={color + ' color'} title={color} data-tint={color}
          aria-pressed={ui.color === color} onClick={() => patch({ color })}>{ui.color === color && <Check/>}</button>)}
    </div></fieldset>
    <Options label="Floating widget" value={ui.widget} choices={{ none: 'Hidden', compact: 'Compact', wide: 'Expanded' }}
      select={widget => patch({ widget })}/>
    <label><input type="checkbox" checked={ui.shortcut} onChange={() => patch({ shortcut: !ui.shortcut })}/> Pin to sidebar</label>
    <label><input type="checkbox" checked={ui.standalone} onChange={() => patch({ standalone: !ui.standalone })}/>
      Run manually only · skip in workflow</label>
  </div>;
}
