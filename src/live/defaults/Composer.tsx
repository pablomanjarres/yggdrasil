import type { Slots } from '../slots';

export default function Composer({ Selection, Field, Actions, Usage, Ideas }: Slots<'Selection' | 'Field' | 'Actions' | 'Usage' | 'Ideas'>) {
  return <div className="input-area">
    <div className="message-box">
      <Selection />
      <Field />
      <div className="compose-actions"><Actions /></div>
    </div>
    <Usage />
    <Ideas />
  </div>
}
