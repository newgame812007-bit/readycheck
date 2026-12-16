// Rovo actions. The same handlers serve the in-product Rovo agent and the
// external MCP server (rovo:mcp exposes these action keys as MCP tools).
import { __getRuntime } from '@forge/api';
import { createService } from './lib/service.js';

let service;
const svc = () => (service ||= createService());

/** For tests: swap the service. */
export function __setService(s) { service = s; }

/** Trusted caller identity: never taken from tool inputs. */
export function callerAccountId(context) {
  const fromContext = context?.principal?.accountId || context?.accountId;
  if (fromContext) return fromContext;
  try { return __getRuntime()?.aaid; } catch { return undefined; }
}

/** Issue key from input, or from the Jira issue the user is looking at. */
function issueKeyFrom(payload) {
  return payload?.issueKey || payload?.context?.jira?.issueKey;
}

function projectKeyFrom(payload) {
  return payload?.projectKey
    || payload?.context?.jira?.projectKey
    || (payload?.issueKey ? String(payload.issueKey).split('-')[0] : undefined);
}

async function run(fn) {
  try {
    return await fn();
  } catch (err) {
    console.error('ReadyCheck action failed', err?.code, err?.message);
    return { error: err?.code || 'ERROR', message: err?.code ? err.message : 'ReadyCheck hit an unexpected error. Try again.' };
  }
}

export const checkReadiness = (payload, context) => run(async () => {
  const key = issueKeyFrom(payload);
  if (!key) return { error: 'BAD_INPUT', message: 'Which issue? Provide an issue key like PROJ-123.' };
  return svc().checkReadiness(callerAccountId(context), key);
});

export const getAgentBrief = (payload, context) => run(async () => {
  const key = issueKeyFrom(payload);
  if (!key) return { error: 'BAD_INPUT', message: 'Which issue? Provide an issue key like PROJ-123.' };
  return svc().agentBrief(callerAccountId(context), key);
});

export const scanBacklog = (payload, context) => run(async () => {
  const pk = projectKeyFrom(payload);
  if (!pk) return { error: 'BAD_INPUT', message: 'Which project? Provide a project key like PROJ.' };
  const limit = Number.isFinite(Number(payload?.limit)) ? Number(payload.limit) : 20;
  return svc().scanProject(callerAccountId(context), pk, { limit, scope: payload?.scope });
});

export const markAgentReady = (payload, context) => run(async () => {
  const key = issueKeyFrom(payload);
  if (!key) return { error: 'BAD_INPUT', message: 'Which issue? Provide an issue key like PROJ-123.' };
  return svc().markReady(callerAccountId(context), key);
});

export const getDefinitionOfReady = (payload, context) => run(async () => {
  const pk = projectKeyFrom(payload);
  if (!pk) return { error: 'BAD_INPUT', message: 'Which project? Provide a project key like PROJ.' };
  if (!callerAccountId(context)) return { error: 'FORBIDDEN', message: 'No user context.' };
  const cfg = await svc().getConfig(pk);
  return { projectKey: String(pk).toUpperCase(), ...cfg };
});
