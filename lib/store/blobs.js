import { emptyState } from "./state.js";

/**
 * Stopgap production store. Netlify Blobs is object storage, not a database:
 * the desk state is one JSON document, last write wins, and overlapping
 * saves can drop an update. Preview deploys use a different store name so
 * they cannot overwrite production. Swap this adapter before more than one
 * person is writing at the same time.
 *
 * Region is passed on every open. A site-wide store that omits region
 * silently uses us-east-2 and will not see data written in another region.
 * Changing the region later does not move existing data.
 */
export function blobStoreName(env = process.env) {
  const context = env.CONTEXT || "local";
  if (context === "production") return "inner-turn-ops";
  const branch = String(env.BRANCH || "local").replace(/[^a-zA-Z0-9_-]/g, "-").slice(0, 24);
  return `inner-turn-${context}-${branch}`.slice(0, 64);
}

export function blobRegion(env = process.env) {
  return env.INNER_TURN_BLOBS_REGION || "ap-southeast-2";
}

export function createBlobsStore(env = process.env) {
  let opening;
  function open() {
    if (!opening) {
      opening = import("@netlify/blobs").then(({ getStore }) => getStore({
        name: blobStoreName(env),
        consistency: "strong",
        region: blobRegion(env),
      }));
    }
    return opening;
  }

  return {
    driver: "blobs",
    storeName: blobStoreName(env),
    async read() {
      const store = await open();
      const entry = await store.getWithMetadata("state", { type: "json" });
      if (entry == null || entry.data == null) return emptyState();
      return entry.data;
    },
    async update(mutator) {
      const store = await open();
      let cause;
      for (let attempt = 0; attempt < 4; attempt += 1) {
        const entry = await store.getWithMetadata("state", { type: "json" });
        const current = entry && entry.data ? entry.data : emptyState();
        const draft = structuredClone(current);
        mutator(draft);
        const options = entry && entry.etag ? { onlyIfMatch: entry.etag } : { onlyIfNew: true };
        const result = await store.setJSON("state", draft, options);
        if (result.modified) return structuredClone(draft);
        cause = new Error("The desk store was updated by someone else.");
      }
      const error = new Error("The desk store could not save. Try again.");
      error.cause = cause;
      throw error;
    },
    async putAttachment(key, buffer, meta) {
      const store = await open();
      await store.set(`attachment/${key}`, Buffer.from(buffer), {
        metadata: { type: meta.type || "", name: meta.name || "" },
      });
    },
    async getAttachment(key) {
      const store = await open();
      const entry = await store.getWithMetadata(`attachment/${key}`, { type: "arrayBuffer" });
      if (entry == null || entry.data == null) return null;
      return {
        data: Buffer.from(entry.data),
        type: entry.metadata?.type || "application/octet-stream",
        name: entry.metadata?.name || "photo",
      };
    },
  };
}
