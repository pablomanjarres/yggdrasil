import { BugIcon, FileTextIcon, GitBranchIcon, GaugeIcon, ChatCircleTextIcon, CodeIcon, CheckIcon,
  SparkleIcon, LightningIcon, TextAlignLeftIcon, CheckCircleIcon } from '@phosphor-icons/react';
import { ProductMark } from '../ProductMark';
import type { Tool, ToolUI } from '../../../src/core/tools';
import { Options } from '../Options';
import { appearance } from './layout';

const marks = {
  linkedin: () => <ProductMark product="linkedin"/>, pangram: () => <ProductMark product="pangram"/>,
  type: TextAlignLeftIcon, sparkles: SparkleIcon, code: CodeIcon, branch: GitBranchIcon,
  gauge: GaugeIcon, check: CheckCircleIcon, file: FileTextIcon, zap: LightningIcon, bug: BugIcon, message: ChatCircleTextIcon,
} satisfies Record<ToolUI['icon'], unknown>;

function Mark({ icon }: { icon: ToolUI['icon'] }) {
  const Icon = marks[icon];
  return <Icon weight="bold"/>;
}

export function Badge({ t }: { t: Tool }) {
  const ui = appearance(t);
  return <span className="badge" data-icon={ui.icon} data-tint={ui.color} aria-hidden="true"><Mark icon={ui.icon}/></span>;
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
          aria-pressed={ui.color === color} onClick={() => patch({ color })}>{ui.color === color && <CheckIcon weight="bold"/>}</button>)}
    </div></fieldset>
    <Options label="Floating widget" value={ui.widget} choices={{ none: 'Hidden', compact: 'Compact', wide: 'Expanded' }}
      select={widget => patch({ widget })}/>
    <label><input type="checkbox" checked={ui.shortcut} onChange={() => patch({ shortcut: !ui.shortcut })}/> Pin to sidebar</label>
    <label><input type="checkbox" checked={ui.standalone} onChange={() => patch({ standalone: !ui.standalone })}/>
      Run manually only · skip in workflow</label>
  </div>;
}
