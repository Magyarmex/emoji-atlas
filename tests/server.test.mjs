import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createServer } from '../server.mjs';

let server;
let baseUrl;

before(async () => {
  server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

test('health endpoint reports the app and grid size', async () => {
  const response = await fetch(`${baseUrl}/api/health`);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'application/json; charset=utf-8');
  const body = await response.json();
  assert.equal(body.ok, true);
  assert.equal(body.app, 'emoji-atlas');
  assert.equal(body.grid, 8);
});

test('static UI, atlas, source modules, and sample are served', async () => {
  const checks = [
    ['/', 'text/html', 'Emoji Atlas'],
    ['/data/emoji-atlas.json', 'application/json', '"grid":8'],
    ['/src/matcher.mjs', 'text/javascript', 'prepareAtlas'],
    ['/samples/sample.png', 'image/png', null],
    ['/fonts/NotoColorEmoji.ttf', 'font/ttf', null],
  ];
  for (const [path, type, needle] of checks) {
    const response = await fetch(`${baseUrl}${path}`);
    assert.equal(response.status, 200, path);
    assert.match(response.headers.get('content-type') ?? '', new RegExp(type));
    if (needle) assert.ok((await response.text()).includes(needle), path);
  }
});

test('missing files and traversal attempts do not leak files', async () => {
  for (const path of ['/missing.html', '/%2e%2e/package.json', '/..%2fpackage.json', '/src/%2e%2e/package.json']) {
    const response = await fetch(`${baseUrl}${path}`);
    assert.ok([403, 404].includes(response.status), `${path} returned ${response.status}`);
  }
});
