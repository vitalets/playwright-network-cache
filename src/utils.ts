import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import { setTimeout } from 'node:timers/promises';

const renameRetryDelays = [10, 25, 50];

// Write to a temp file first so parallel workers never read a partial cache file.
// See: https://github.com/vitalets/playwright-network-cache/issues/10
export async function writeFileAtomically(filePath: string, content: string | Buffer) {
  const tmpPath = `${filePath}.${randomUUID()}.tmp`;
  try {
    await fs.promises.writeFile(tmpPath, content);
    await retry(
      () => fs.promises.rename(tmpPath, filePath),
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

/**
 * Runs an async operation immediately and returns its first successful result.
 *
 * @param operation The async operation to run on each attempt.
 * @param delays The delay in milliseconds before each retry. Each entry allows one retry.
 * @param shouldRetry Receives the error and returns whether another attempt should be made.
 * @throws The operation's error if the predicate rejects it or the retries are exhausted.
 */
async function retry<T>(
  operation: () => Promise<T>,
  delays: readonly number[],
  shouldRetry: (error: unknown) => boolean,
): Promise<T> {
  async function run(attempt: number): Promise<T> {
    try {
      return await operation();
    } catch (error) {
      const delay = delays[attempt];
      if (delay === undefined || !shouldRetry(error)) throw error;
      await setTimeout(delay);
      return run(attempt + 1);
    }
  }

  return run(0);
}

export function prettifyJson(data: string | Record<string, unknown>) {
  const obj = typeof data === 'string' ? JSON.parse(data) : data;
  return JSON.stringify(obj, null, 2);
}

const reRelativePath = /^\.+(\\|\/)|^\.+$/;
// eslint-disable-next-line no-control-regex
const filenameReservedRegex = /[<>:"/\\|?*\u0000-\u001F]/g;

/**
 * See: https://github.com/sindresorhus/filenamify
 *
 * There is implementation in Playwright, it replaces more characters with "-", compared to filenamify.
 * At least, " " and ".". But for our case, it's not suitable. We need to keep "." in dir as file extension from URL.
 * E.g. caching "example.com/index.html" creates dir "index.html", not "index-html"
 * So, just replace spaces with "-".
 * See: https://github.com/microsoft/playwright/blob/main/packages/playwright-core/src/utils/fileUtils.ts#L55
 */
export function filenamify(s: string, replacement = '-') {
  return (
    s
      .replace(reRelativePath, replacement) // prettier-ignore
      .replace(filenameReservedRegex, replacement)
      // Replace spaces with replacement, from Playwright
      .replace(/\s+/g, replacement)
  );
}

export function toArray<T>(value: T | T[]) {
  return Array.isArray(value) ? value : [value];
}

export function toFunction<T, K>(value: T | ((...args: K[]) => T)) {
  return typeof value === 'function' ? (value as (...args: K[]) => T) : () => value;
}

export function trimSlash(s: string) {
  return s.replace(/^\/+|\/+$/, '');
}
