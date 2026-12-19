import type { Slots } from '../slots';

export default function Chat({ Widgets, Conversation, Composer }: Slots<'Widgets' | 'Conversation' | 'Composer'>) {
  return <>
    <Widgets />
    <div className="lane">
      <Conversation />
      <Composer />
    </div>
  </>
}
