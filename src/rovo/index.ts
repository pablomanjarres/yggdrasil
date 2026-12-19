import { forgeServices } from '../resolvers/services';
import { createActions } from './actions';

const actions = createActions(forgeServices);

/** Rovo action functions. Forge passes the action inputs first and the invocation context second. */
export const listTools = (payload: unknown, context: unknown) => actions.listTools(payload, context);
export const draftChange = (payload: unknown, context: unknown) => actions.draftChange(payload, context);
export const runTool = (payload: unknown, context: unknown) => actions.runTool(payload, context);
