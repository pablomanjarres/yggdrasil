import type { Slots } from '../slots';

export default function Jira({ Canvas, Toolbar, Composer, Results, Widgets }: Slots<'Canvas' | 'Toolbar' | 'Composer' | 'Results' | 'Widgets'>) {
  return <>
    <Canvas />
    <div className="live-center">
      <Toolbar />
      <Composer />
      <Results />
    </div>
    <Widgets />
  </>
}
