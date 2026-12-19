import { CheckIcon, CopyIcon, CircleNotchIcon, ArrowBendDownLeftIcon } from '@phosphor-icons/react';
import { useId, useState } from 'react';
import { words, type Result } from './engine';
import { Badge } from './Appearance';

function Scores({ row }: { row: Result }) {
  const { scores, tool } = row;
  if (!scores || tool.kind !== 'pangram') return null;
  const labels = { human: 'Human', assisted: 'AI-assisted', ai: 'AI-generated' };
  return <>
    {tool.show.map(key => <div className="meter" key={key}>
      <span>{labels[key]}</span><progress max={1} value={scores[key]}/><strong>{Number((scores[key] * 100).toFixed(1))}%</strong>
    </div>)}
    {tool.show.includes('human') && <p>{scores.human * 100 >= tool.target ? 'Reached' : 'Below'} your {tool.target}% human target.</p>}
    <p>Estimated shares of text. A score cannot establish authorship.</p>
  </>;
}

export function Trace({ row, reuse, refine }: { row: Result; reuse: (text: string) => void; refine: () => void }) {
  const { tool, output, error, count, minutes, pending } = row;
  const outputId = useId();
  const [copied, setCopied] = useState(false);
  return <article className="trace">
    <div className="section-heading">
      <Badge t={tool}/><strong>{tool.name}</strong><div className="grow"/>
      {pending ? <CircleNotchIcon className="animate-spin"/> : error ? <span>Stopped</span> : row.skipped ? <span>Skipped</span> :
        <button onClick={refine} className="small">Refine</button>}
    </div>
    {row.skipped && <p>{row.skipped}</p>}
    {error && <p role="alert">{error}</p>}
    {output && <>
      <div id={outputId} className="output">{output}</div>
      <div className="flex flex-wrap items-center gap-2">
        <small>{words(output)} words</small>
        <div className="grow"/>
        <button className="small" onClick={() => reuse(output)}><ArrowBendDownLeftIcon/>Use as input</button>
        <button className="small" onClick={async () => {
          try { await navigator.clipboard.writeText(output); setCopied(true); }
          catch { window.getSelection()?.selectAllChildren(document.getElementById(outputId)!); }
        }}>{copied ? <CheckIcon/> : <CopyIcon/>}{copied ? 'Copied' : 'Copy'}</button>
      </div>
    </>}
    {count !== undefined && tool.kind === 'length' && <>
      <h3>{count} / {tool.limit} {tool.unit}</h3>
      <p>{Math.abs(tool.limit - count)} {count > tool.limit ? 'over limit' : 'remaining'}
        {tool.readingTime && ' · ' + minutes + ' min read'}</p>
    </>}
    <Scores row={row}/>
  </article>;
}
