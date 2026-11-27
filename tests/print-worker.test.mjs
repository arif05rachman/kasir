import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { once } from 'node:events';

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
test('penghubung mengirim ESC/POS hanya sekali ke printer bridge yang dipetakan', { timeout: 15000 }, async t => {
  let physical = Buffer.alloc(0), connections = 0, sent = false, errors = '';
  const printer = net.createServer(socket => {
    connections++;
    socket.on('data', data => { physical = Buffer.concat([physical, data]); });
  });
  printer.listen(0, '127.0.0.1'); await once(printer, 'listening');
  const api = http.createServer(async (req, res) => {
    let raw = ''; for await (const chunk of req) raw += chunk;
    res.setHeader('Content-Type', 'application/json');
    if (req.url === '/api/login') { res.setHeader('Set-Cookie', 'sid=test; HttpOnly'); res.end('{}'); return; }
    assert.match(req.headers.cookie || '', /sid=test/);
    if (req.url === '/api/state') {
      res.end(JSON.stringify({ printers: [{ id: 'p1', connection: 'bridge' }, { id: 'p2', connection: 'browser' }], printJobs: [
        { id: 'j1', printerId: 'p1', status: sent ? 'sent' : 'pending', attempts: 0 },
        { id: 'j2', printerId: 'p2', status: 'pending', attempts: 0 },
      ] })); return;
    }
    if (req.url === '/api/print-jobs/j1/document') { res.setHeader('Content-Type', 'text/html'); res.end('<style>hidden</style><h1>BAC-001</h1><p>Seblak &amp; kuah Kencur</p><p>Level 3</p>'); return; }
    if (req.url === '/api/print-jobs/j1/status') { assert.equal(JSON.parse(raw).status, 'sent'); sent = true; res.end('{}'); return; }
    res.statusCode = 404; res.end('{}');
  });
  api.listen(0, '127.0.0.1'); await once(api, 'listening');
  const child = spawn(process.execPath, ['tools/print-worker.mjs'], { env: { ...process.env,
    AKA_URL: `http://127.0.0.1:${api.address().port}`, AKA_PRINT_USERNAME: 'test', AKA_PRINT_PASSWORD: 'secret',
    AKA_PRINTER_ROUTES: JSON.stringify({ p1: { host: '127.0.0.1', port: printer.address().port }, p2: { host: '127.0.0.1', port: printer.address().port } }),
  }, stdio: ['ignore', 'ignore', 'pipe'] });
  child.stderr.on('data', data => { errors += data; });
  t.after(async () => {
    child.kill(); await Promise.race([once(child, 'exit'), sleep(3000)]);
    api.closeAllConnections(); api.close(); printer.close();
  });
  for (let i = 0; !sent && i < 100; i++) await sleep(50);
  assert.ok(sent, errors || 'Job tidak mendapat status terkirim');
  await sleep(2700);
  assert.equal(connections, 1, 'browser job dilewati dan job terkirim tidak dicetak dua kali');
  assert.deepEqual([...physical.subarray(0, 2)], [0x1b, 0x40]);
  assert.match(physical.toString('ascii'), /BAC-001/);
  assert.match(physical.toString('ascii'), /Seblak & kuah Kencur/);
  assert.ok(!physical.toString('ascii').includes('hidden'));
});
