import { readLinks } from '../jira';
import { createStore } from '../store';
import { forgeStorage } from '../store/forge';
import type { Services } from './handlers';

/** Production services shared by the panel resolvers and the Rovo actions. */
export const forgeServices: Services = {
  store: createStore(forgeStorage),
  read: readLinks,
};
