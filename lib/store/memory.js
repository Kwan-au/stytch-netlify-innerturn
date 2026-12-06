import { emptyState } from "./state.js";

export function createMemoryStore(initial) {
  let state = initial ? structuredClone(initial) : emptyState();
  const attachments = new Map();
  return {
    driver: "memory",
    async read() {
      return structuredClone(state);
    },
    async update(mutator) {
      const draft = structuredClone(state);
      mutator(draft);
      state = draft;
      return structuredClone(state);
    },
    async putAttachment(key, buffer, meta) {
      attachments.set(key, {
        data: Buffer.from(buffer),
        type: meta.type || "application/octet-stream",
        name: meta.name || "photo",
      });
    },
    async getAttachment(key) {
      const hit = attachments.get(key);
      if (!hit) return null;
      return { data: Buffer.from(hit.data), type: hit.type, name: hit.name };
    },
  };
}
