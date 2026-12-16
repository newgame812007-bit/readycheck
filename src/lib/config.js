// Per-project Definition of Ready settings, stored in Forge Key-Value Store.
import { kvs } from '@forge/kvs';
import { mergeConfig } from './rules.js';

const keyFor = (projectKey) => `dor-config:${projectKey || 'default'}`;

export function createConfigStore({ store = kvs } = {}) {
  return {
    async get(projectKey) {
      const saved = (projectKey && await store.get(keyFor(projectKey))) || await store.get(keyFor('default'));
      return mergeConfig(saved);
    },
    async save(projectKey, partial) {
      const merged = mergeConfig(partial);
      await store.set(keyFor(projectKey), merged);
      return merged;
    },
    async reset(projectKey) {
      await store.delete(keyFor(projectKey));
      return mergeConfig();
    },
  };
}
