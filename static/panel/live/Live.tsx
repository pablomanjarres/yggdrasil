import { createContext, createElement, useContext, useMemo, useState, type ComponentType, type ReactNode } from 'react';
import App from '../../../src/live/defaults/App';
import Sidebar from '../../../src/live/defaults/Sidebar';
import Topbar from '../../../src/live/defaults/Topbar';
import Welcome from '../../../src/live/defaults/Welcome';
import Chat from '../../../src/live/defaults/Chat';
import Composer from '../../../src/live/defaults/Composer';
import Jira from '../../../src/live/defaults/Jira';
import type { Data, Program } from './machine';
import { render, type Parts } from './render';
import { slots, type Programs } from './programs';

const layouts = { App, Sidebar, Topbar, Chat, Welcome, Composer, Jira };
const PartsContext = createContext<Parts>({});
export const LiveContext = createContext<{ programs: Programs; data: Data }>({ programs: {}, data: {} });

function makeSlot(name: string) {
  return function Part() { return useContext(PartsContext)[name]; };
}
const bindings = Object.fromEntries(Object.entries(slots).map(([name,keys]) =>
  [name, Object.fromEntries(keys.map(key => [key,makeSlot(key)]))]));

type Props = { name: keyof typeof layouts; parts: Parts; values?: Data };
export function Live({ name, parts, values }: Props) {
  const { programs, data } = useContext(LiveContext);
  const fn = programs[name + '.tsx'];
  const fallback = <PartsContext.Provider value={parts}>
    {createElement(layouts[name] as ComponentType, { ...bindings[name], ...values })}
  </PartsContext.Provider>;
  return fn ? <Guest fn={fn} data={{ ...data, ...values }} parts={parts} fallback={fallback}/> : fallback;
}

const none = {};
export function Guest({ fn, data, parts = none, fallback }: {
  fn: Program; data: Data; parts?: Parts; fallback?: ReactNode;
}) {
  const [last, save] = useState<{ fn: Program; state: unknown[]; error?: string }>();
  const state = last?.fn === fn ? last.state : undefined;
  const output = useMemo(() => {
    try { return fn(data, Object.keys(parts), state); }
    catch (error) { return { error: String(error) }; }
  }, [fn, data, parts, state]);
  try {
    if ('error' in output) throw Error(output.error);
    if (last?.fn === fn && last.error) throw Error(last.error);
    return render(output.tree, parts, event => {
      try {
        const result = fn(data, Object.keys(parts), output.state, event);
        save({ fn, state: result.state });
      } catch (error) { save({ fn, state: [], error: String(error) }); }
    });
  } catch (error) {
    return <><div role="alert">Component paused. {String(error).slice(0,180)}
      <button onClick={() => save(undefined)}>Reset</button></div>{fallback}</>;
  }
}
