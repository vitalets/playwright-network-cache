import fs from 'node:fs';
import { mock } from 'node:test';
import { expect } from '@playwright/test';
import { openHomePage, test } from '../fixtures';

// See: https://github.com/vitalets/playwright-network-cache/issues/10
test('no temp files left after write', async ({ page, cacheRoute, resolve }) => {
  await cacheRoute.GET('/api/cats');
  await openHomePage(page);

  const files = fs.readdirSync(resolve(`localhost/api-cats/GET`));
  expect(files.sort()).toEqual(['body.json', 'headers.json']);
});

test('retries a transient headers rename failure', async ({ page, cacheRoute, resolve }) => {
  const dir = resolve('localhost/api-cats/GET');
  const headersPath = resolve('localhost/api-cats/GET/headers.json');
  const originalRename = fs.promises.rename;
  let attempts = 0;
  const rename = mock.method(
    fs.promises,
    'rename',
    async (...[source, destination]: Parameters<typeof originalRename>) => {
      if (destination === headersPath && ++attempts === 1) {
        throw Object.assign(new Error('File is temporarily in use'), { code: 'EPERM' });
      }
      await originalRename(source, destination);
    },
  );

  try {
    await cacheRoute.GET('/api/cats');
    await openHomePage(page);

    expect(attempts).toBe(2);
    expect(fs.readdirSync(dir).sort()).toEqual(['body.json', 'headers.json']);
  } finally {
    rename.mock.restore();
  }
});

test('readers see the old body during an update', async ({ page, cacheRoute, resolve }) => {
  await cacheRoute.GET('/api/cats', { forceUpdate: true });
  await openHomePage(page);

  const bodyPath = resolve('localhost/api-cats/GET/body.json');
  const newBody = fs.readFileSync(bodyPath, 'utf8');
  fs.writeFileSync(bodyPath, '[]');

  const writeFile = fs.promises.writeFile;
  let bodyDuringWrite: string | undefined;
  const write = mock.method(
    fs.promises,
    'writeFile',
    async (...args: Parameters<typeof writeFile>) => {
      const [file, data] = args;
      if (data === newBody) {
        await writeFile(file, newBody.slice(0, 1));
        bodyDuringWrite = fs.readFileSync(bodyPath, 'utf8');
      }
      await writeFile(...args);
    },
  );

  try {
    await openHomePage(page);
    expect(bodyDuringWrite).toBe('[]');
    expect(fs.readFileSync(bodyPath, 'utf8')).toBe(newBody);
  } finally {
    write.mock.restore();
  }
});
