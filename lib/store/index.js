import { createBlobsStore } from "./blobs.js";
import { createFileStore } from "./file.js";
import { createMemoryStore } from "./memory.js";

export function storeDriver(env = process.env) {
  if (env.STORE_DRIVER) return env.STORE_DRIVER;
  if (env.NETLIFY) return "blobs";
  return "file";
}

export function createStore(env = process.env) {
  const driver = storeDriver(env);
  if (driver === "memory") return createMemoryStore();
  if (driver === "blobs") return createBlobsStore(env);
  if (driver === "file") return createFileStore(env.STORE_FILE_DIR);
  throw new Error(`Unknown STORE_DRIVER "${driver}". Use memory, file, or blobs.`);
}

let singleton;
export function getStore() {
  if (!singleton) singleton = createStore();
  return singleton;
}

export function resetStoreForTests() {
  singleton = null;
}
