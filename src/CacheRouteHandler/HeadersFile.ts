/**
 * Class representing headers cache file.
 */
import fs from 'node:fs';
import path from 'node:path';
import { prettifyJson, writeFileAtomically } from '../utils';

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
    await writeFileAtomically(this.path, prettifyJson(responseInfo));
  }

  private ensureDir() {
    fs.mkdirSync(path.dirname(this.path), { recursive: true });
  }

  private stat() {
    return fs.existsSync(this.path) ? fs.statSync(this.path) : null;
  }
}
