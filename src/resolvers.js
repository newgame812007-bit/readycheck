// Resolvers for the UI Kit issue panel and project settings page.
import ResolverModule from '@forge/resolver';
import { createService } from './lib/service.js';
import { DEFAULT_CONFIG, RULE_META } from './lib/rules.js';

let service;
const svc = () => (service ||= createService());
export function __setService(s) { service = s; }

const safe = (fn) => async (req) => {
  try {
    return { ok: true, data: await fn(req) };
  } catch (err) {
    console.error('ReadyCheck resolver failed', err?.code, err?.message);
    return { ok: false, error: err?.code ? err.message : 'Unexpected error. Try again.' };
  }
};

const account = (req) => req.context?.accountId;
const issueKey = (req) => req.context?.extension?.issue?.key;
const projectKey = (req) => req.context?.extension?.project?.key;

export const definitions = {
  checkIssue: safe((req) => svc().checkReadiness(account(req), issueKey(req))),
  agentBrief: safe((req) => svc().agentBrief(account(req), issueKey(req))),
  markReady: safe((req) => svc().markReady(account(req), issueKey(req))),
  scanProject: safe((req) => svc().scanProject(account(req), projectKey(req), { limit: 30, scope: req.payload?.scope })),
  getConfig: safe(async (req) => ({
    config: await svc().getConfig(projectKey(req)),
    defaults: DEFAULT_CONFIG,
    meta: RULE_META,
  })),
  saveConfig: safe((req) => svc().saveConfig(account(req), projectKey(req), req.payload?.config)),
  resetConfig: safe((req) => svc().resetConfig(account(req), projectKey(req))),
};

// Works with both bundler (ESM default) and plain Node (CJS interop) imports.
const Resolver = ResolverModule.default || ResolverModule;
const resolver = new Resolver();
for (const [name, fn] of Object.entries(definitions)) resolver.define(name, fn);
export const handler = resolver.getDefinitions();
