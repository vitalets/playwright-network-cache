/**
 * Class representing headers cache file.
 */
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { prettifyJson, retry } from '../utils';

const renameRetryDelays = [10, 25, 50];

export type ResponseInfo = {
  url: string;
  status: number;
  statusText: string;
  headers: Record<string, string>;
};

export class HeadersFile {
  path: string;

  constructor(dir: string) {
    this.path = path.join(dir, 'headers.json');
  }

  getLastModified() {
    return this.stat()?.mtimeMs || 0;
  }

  async read() {
    const content = await fs.promises.readFile(this.path, 'utf8');
    return JSON.parse(content) as ResponseInfo;
  }

  async save(responseInfo: ResponseInfo) {
    this.ensureDir();
    await this.writeAtomically(responseInfo);
  }

  private async writeAtomically(responseInfo: ResponseInfo) {
    // Write to temp file + rename, so parallel workers never leave a half-overwritten file.
    // See: https://github.com/vitalets/playwright-network-cache/issues/10
    const tmpPath = `${this.path}.${randomUUID()}.tmp`;
    try {
      await fs.promises.writeFile(tmpPath, prettifyJson(responseInfo));
      await retry(
        () => fs.promises.rename(tmpPath, this.path),
        renameRetryDelays,
        (error) => {
          // Windows can temporarily reject a rename when another process has the file open.
          const { code } = error as NodeJS.ErrnoException;
          return code === 'EPERM' || code === 'EBUSY';
        },
      );
    } catch (error) {
      // Preserve the original error if temporary-file cleanup also fails.
      await fs.promises.rm(tmpPath, { force: true }).catch(() => undefined);
      throw error;
    }
  }

  private ensureDir() {
    fs.mkdirSync(path.dirname(this.path), { recursive: true });
  }

  private stat() {
    return fs.existsSync(this.path) ? fs.statSync(this.path) : null;
  }
}
