import type { Slots } from '../slots';

export default function Welcome({ Grove, mode, instruction }: Slots<'Grove'> & { mode: string; instruction: string }) {
  return <div className="welcome">
    <Grove />
    <h1>{mode || 'What are we working on?'}</h1>
    {mode && <p>{instruction}</p>}
  </div>
}
