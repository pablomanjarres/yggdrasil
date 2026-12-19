import type { Slots } from '../slots';

export default function App({ Sidebar, Topbar, Content, Tools }: Slots<'Sidebar' | 'Topbar' | 'Content' | 'Tools'>) {
  return <>
    <Sidebar />
    <main>
      <Topbar />
      <Tools />
      <Content />
    </main>
  </>
}
