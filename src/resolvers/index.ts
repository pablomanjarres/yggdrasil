import Resolver, { type Request } from '@forge/resolver';
import { createHandlers, type Handlers } from './handlers';
import { forgeServices } from './services';
import { discover } from './discover';
import { recovery } from './recovery';

const handlers = createHandlers(forgeServices);
const resolver = new Resolver();
resolver.define('discover', ({ payload, context }: Request<unknown>) => discover(payload, context));
resolver.define('recovery', ({ payload, context }: Request<unknown>) => recovery(payload, context));
const names: (keyof Handlers)[] = ['load', 'read', 'preview', 'apply', 'discard', 'undo', 'saveSource', 'saveCode'];

for (const name of names) {
  resolver.define(name, ({ payload, context }: Request<unknown>) => handlers[name](payload, context));
}

/** Resolver entry point for the issue sidebar and the global page. */
export const handler = resolver.getDefinitions();
