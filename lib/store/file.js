import { promises as fs } from "fs";
import path from "path";
import { emptyState } from "./state.js";

export function createFileStore(dir = path.join(process.cwd(), ".data")) {
  const file = path.join(dir, "state.json");
  const attachmentDir = path.join(dir, "attachments");
  let chain = Promise.resolve();

  async function read() {
    try {
      const text = await fs.readFile(file, "utf8");
      return JSON.parse(text);
    } catch (error) {
      if (error.code === "ENOENT") return emptyState();
      throw error;
    }
  }

  return {
    driver: "file",
    async read() {
      return read();
    },
    async update(mutator) {
      const run = chain.then(async () => {
        const draft = await read();
        mutator(draft);
        await fs.mkdir(dir, { recursive: true });
        const tmp = `${file}.tmp`;
        await fs.writeFile(tmp, JSON.stringify(draft));
        await fs.rename(tmp, file);
        return structuredClone(draft);
      });
      chain = run.then(() => {}, () => {});
      return run;
    },
    async putAttachment(key, buffer, meta) {
      await fs.mkdir(attachmentDir, { recursive: true });
      const safe = key.replace(/[^a-zA-Z0-9_-]/g, "");
      await fs.writeFile(path.join(attachmentDir, safe), Buffer.from(buffer));
      await fs.writeFile(
        path.join(attachmentDir, `${safe}.json`),
        JSON.stringify({ type: meta.type, name: meta.name }),
      );
    },
    async getAttachment(key) {
      const safe = key.replace(/[^a-zA-Z0-9_-]/g, "");
      try {
        const data = await fs.readFile(path.join(attachmentDir, safe));
        const meta = JSON.parse(await fs.readFile(path.join(attachmentDir, `${safe}.json`), "utf8"));
        return { data, type: meta.type, name: meta.name };
      } catch (error) {
        if (error.code === "ENOENT") return null;
        throw error;
      }
    },
  };
}
