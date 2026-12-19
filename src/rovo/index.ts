import { forgeServices } from '../resolvers/services';
import { createActions } from './actions';
import { createCodeActions } from './code';
import { createSourceActions } from './source';

const actions = createActions(forgeServices);
const source = createSourceActions(forgeServices);
const code = createCodeActions(forgeServices);

/** Rovo action functions. Forge passes the action inputs first and the invocation context second. */
export const listTools = (payload: unknown, context: unknown) => actions.listTools(payload, context);
export const draftChange = (payload: unknown, context: unknown) => actions.draftChange(payload, context);
export const runTool = (payload: unknown, context: unknown) => actions.runTool(payload, context);
export const readSource = (payload: unknown, context: unknown) => source.readSource(payload, context);
export const writeSource = (payload: unknown, context: unknown) => source.writeSource(payload, context);
export const readAppCode = (payload: unknown, context: unknown) => code.readAppCode(payload, context);
export const buildOwnerChart = (payload: unknown, context: unknown) => code.buildOwnerChart(payload, context);
export const writeAppCode = (payload: unknown, context: unknown) => code.writeAppCode(payload, context);
