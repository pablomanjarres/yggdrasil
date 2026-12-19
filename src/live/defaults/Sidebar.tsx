import type { Slots } from '../slots';

export default function Sidebar({ Brand, Create, Navigation, Shortcuts, Settings, Profile }: Slots<'Brand' | 'Create' | 'Navigation' | 'Shortcuts' | 'Settings' | 'Profile'>) {
  return <aside>
    <Brand />
    <Create />
    <Navigation />
    <Shortcuts />
    <Settings />
    <Profile />
  </aside>
}
