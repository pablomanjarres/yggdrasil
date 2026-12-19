import type { Slots } from '../slots';

export default function Topbar({ Navigation, Context, Project, Actions }: Slots<'Navigation' | 'Context' | 'Project' | 'Actions'>) {
  return <header>
    <Navigation />
    <Context />
    <div className="flex-1" />
    <Project />
    <Actions />
  </header>
}
