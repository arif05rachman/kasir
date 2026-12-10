import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

test('alur operasional, isolasi kasir, konsistensi uang dan stok', { timeout: 60000 }, async t => {
  const dir = await mkdtemp(join(tmpdir(), 'aka-test-'));
  const port = 18000 + Math.floor(Math.random() * 10000);
  const base = `http://127.0.0.1:${port}`;
  let logs = '';
  const server = spawn(process.execPath, ['server/index.mjs'], {
    cwd: process.cwd(), env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), DB_PATH: join(dir, 'test.sqlite') },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  server.stdout.on('data', data => { logs += data; });
  server.stderr.on('data', data => { logs += data; });
  t.after(async () => {
    if (server.exitCode === null) { server.kill(); await Promise.race([once(server, 'exit'), pause(3000)]); }
    await rm(dir, { recursive: true, force: true });
  });
  for (let i = 0; i < 100; i++) {
    try { await fetch(base + '/api/bootstrap'); break; } catch {
      if (server.exitCode !== null) throw new Error(`Server gagal: ${logs}`);
      if (i === 99) throw new Error(`Server tidak siap: ${logs}`);
      await pause(100);
    }
  }
  const client = () => {
    let cookie = '';
    return async (path, data, options = {}) => {
      const response = await fetch(base + path, {
        method: data === undefined ? 'GET' : 'POST',
        headers: { 'Content-Type': 'application/json', Origin: options.origin || base, ...(cookie ? { Cookie: cookie } : {}) },
        ...(data === undefined ? {} : { body: JSON.stringify(data) }),
      });
      const setCookie = response.headers.get('set-cookie');
      if (setCookie) cookie = setCookie.split(';')[0];
      const text = await response.text();
      let body; try { body = JSON.parse(text); } catch { body = text; }
      if (!options.fail) assert.ok(response.ok, `${path}: ${response.status} ${text}`);
      else assert.ok(response.status >= 400, `${path} seharusnya ditolak, mendapat ${response.status}`);
      return { body, status: response.status };
    };
  };
  const admin = client();
  const anonymous = client();
  await anonymous('/api/state', undefined, { fail: true });
  assert.equal((await admin('/api/bootstrap')).body.needsSetup, true);
  await admin('/api/setup', { name: 'Pemilik', username: 'owner', password: 'Owner-strong-2026!' });
  await admin('/api/setup', { name: 'Penyerang', username: 'other', password: 'Other-strong-2026!' }, { fail: true });
  await admin('/api/login', { username: 'owner', password: 'Owner-strong-2026!' });
  await admin('/api/settings', { taxPercent: 0, servicePercent: 0, rounding: 1, soups: ['Original', 'Kencur'], spiceLevels: ['0', '1', '2', '3'], allowCloseUnpaid: false });
  const state = async who => (await who('/api/state')).body;
  const save = async (kind, data, name) => {
    await admin('/api/manage/' + kind, data);
    const all = await state(admin);
    return all[kind].find(record => record.name === (name || data.name));
  };
  const kitchen = await save('printers', { name: 'Dapur uji', kind: 'kitchen', connection: 'browser', address: '', paperWidth: 80, active: true });
  const receipt = await save('printers', { name: 'Kasir uji', kind: 'cashier', connection: 'browser', address: '', paperWidth: 80, active: true });
  const tenant = await save('tenants', { name: 'Bacirat Uji', prefix: 'TST', kitchenPrinterId: kitchen.id, active: true });
  const category = await save('categories', { name: 'Seblak Uji', tenantId: tenant.id, active: true });
  const fixed = await save('menus', { name: 'Bakso Uji', categoryId: category.id, price: 10000, manualPrice: false, trackStock: true, stock: 0, active: true });
  const seblak = await save('menus', { name: 'Seblak Uji', categoryId: category.id, price: 0, manualPrice: true, trackStock: false, stock: 0, active: true, requireSoup: true, requireSpice: true });
  const role = await save('roles', { name: 'Kasir Uji', permissions: ['orders', 'payments', 'cash'] });
  const userData = { roleId: role.id, tenantIds: [tenant.id], categoryIds: [], printerId: receipt.id, active: true };
  await save('users', { ...userData, name: 'Kasir Satu', username: 'cashier1', password: 'Cashier-strong-2026!' });
  await save('users', { ...userData, name: 'Kasir Dua', username: 'cashier2', password: 'Cashier-strong-2026!' });
  // Satu kasir = tepat satu tenan.
  const badUser = { ...userData, name: 'Salah', username: 'badcashier', password: 'Cashier-strong-2026!' };
  const extraTenant = await save('tenants', { name: 'Tenan Ekstra', prefix: 'EXT', kitchenPrinterId: kitchen.id, active: true });
  await admin('/api/manage/users', { ...badUser, tenantIds: [tenant.id, extraTenant.id] }, { fail: true });
  await admin('/api/manage/users', { ...badUser, tenantIds: [] }, { fail: true });
  await admin('/api/manage/tables', { name: 'Meja', active: true }, { fail: true });
  const c1 = client(), c2 = client();
  await c1('/api/login', { username: 'cashier1', password: 'Cashier-strong-2026!' });
  await c2('/api/login', { username: 'cashier2', password: 'Cashier-strong-2026!' });
  await c1('/api/settings', { businessName: 'Unauthorized' }, { fail: true });
  await c1('/api/stock', { menuId: fixed.id, type: 'in', quantity: 10, reason: 'Unauthorized' }, { fail: true });
  await admin('/api/stock', { menuId: fixed.id, type: 'in', quantity: 5, reason: 'Persiapan pagi' });
  await admin('/api/cash/open', { openingCash: 0 });
  await c1('/api/cash/open', { openingCash: 100000 });
  await c2('/api/cash/open', { openingCash: 0 });
  await c1('/api/orders', { tenantId: tenant.id, tableName: 'Meja Uji', customerName: 'Salah', items: [{ menuId: seblak.id, quantity: 1, price: 18000 }], idempotencyKey: 'invalid-seblak' }, { fail: true });
  const orderRequest = { tenantId: tenant.id, tableName: 'Meja Uji', customerName: 'Pelanggan Uji', items: [
    { menuId: fixed.id, quantity: 2 },
    { menuId: seblak.id, quantity: 1, price: 18000, soup: 'Kencur', spice: '2', note: '<script>alert(1)</script>' },
  ], discountPercent: 0, idempotencyKey: 'order-unique-1' };
  await c1('/api/orders', orderRequest);
  await c1('/api/orders', orderRequest);
  let s = await state(c1);
  const orders = s.orders.filter(order => order.customerName === 'Pelanggan Uji');
  assert.equal(orders.length, 1, 'retry tidak membuat transaksi ganda');
  let order = orders[0];
  assert.ok(order.queue.startsWith('TST'));
  assert.equal(order.total, 38000);
  assert.equal(s.menus.find(menu => menu.id === fixed.id).stock, 3);
  assert.equal((await state(c2)).orders.some(o => o.id === order.id), false);
  await c2(`/api/orders/${order.id}/items`, { items: [{ menuId: fixed.id, quantity: 1 }], idempotencyKey: 'unauth-add' }, { fail: true });
  await c2(`/api/orders/${order.id}/pay`, { method: 'cash', amount: 38000, tendered: 40000, idempotencyKey: 'unauth-pay' }, { fail: true });
  await c1(`/api/orders/${order.id}/cancel`, { reason: 'Unauthorized', restock: true }, { fail: true });
  const kitchenJobs = s.printJobs.filter(job => job.orderId === order.id && job.kind === 'kitchen');
  assert.equal(kitchenJobs.length, 1);
  assert.equal(kitchenJobs[0].printerId, kitchen.id);
  const doc = (await c1(`/api/print-jobs/${kitchenJobs[0].id}/document`)).body;
  assert.match(doc, /Kencur/);
  assert.match(doc, /2/);
  assert.ok(!doc.includes('<script>alert(1)</script>'), 'catatan harus di-escape pada cetakan');
  await c2(`/api/print-jobs/${kitchenJobs[0].id}/document`, undefined, { fail: true });
  await c1(`/api/orders/${order.id}/pay`, { method: 'cash', amount: 38000, tendered: 40000, idempotencyKey: 'payment-1' });
  await c1(`/api/orders/${order.id}/pay`, { method: 'cash', amount: 38000, tendered: 40000, idempotencyKey: 'payment-1' });
  order = (await state(c1)).orders.find(o => o.id === order.id);
  assert.equal(order.paid, 38000);
  assert.equal(order.balance, 0);
  await c1(`/api/orders/${order.id}/items`, { items: [{ menuId: fixed.id, quantity: 1 }], idempotencyKey: 'addition-1' });
  s = await state(c1); order = s.orders.find(o => o.id === order.id);
  assert.equal(order.balance, 10000);
  assert.equal(s.menus.find(menu => menu.id === fixed.id).stock, 2);
  const addedJob = s.printJobs.filter(j => j.orderId === order.id && j.kind === 'kitchen').at(-1);
  assert.equal(addedJob.items.length, 1, 'tiket tambahan hanya berisi item baru');
  await c1('/api/cash/close', { actualCash: 138000, note: '' }, { fail: true });
  await c1(`/api/orders/${order.id}/pay`, { method: 'qris', amount: 10000, reference: 'QR-001', idempotencyKey: 'payment-2' });
  await admin(`/api/orders/${order.id}/refund`, { amount: 999999, method: 'cash', reason: 'Melebihi pembayaran' }, { fail: true });
  await admin(`/api/orders/${order.id}/cancel`, { itemId: order.items.at(-1).id, reason: 'Tambahan batal', restock: true });
  await admin(`/api/orders/${order.id}/refund`, { amount: 10000, method: 'qris', reason: 'Pengembalian tambahan batal' });
  s = await state(admin); order = s.orders.find(o => o.id === order.id);
  assert.equal(order.total, 38000);
  assert.equal(order.paid, 38000);
  assert.equal(order.balance, 0);
  assert.equal(s.menus.find(menu => menu.id === fixed.id).stock, 3);
  await c1(`/api/orders/${order.id}/complete`, {});
  await c1('/api/cash/entry', { type: 'out', amount: 5000, reason: 'Biaya operasional' });
  await c1('/api/cash/close', { actualCash: 133000, note: 'Sesuai' });
  s = await state(admin);
  const session = s.cashSessions.find(session => session.userId === s.users.find(user => user.username === 'cashier1').id);
  assert.equal(session.expectedCash, 133000);
  assert.equal(session.difference, 0);
  assert.ok(s.audit.length > 0);
  for (const user of s.users) { assert.equal(user.password, undefined); assert.equal(user.passwordHash, undefined); }
  await c1('/api/reports/export', undefined, { fail: true });
  const csv = (await admin('/api/reports/export')).body;
  assert.equal(typeof csv, 'string');
  assert.match(csv, /TST/);
  await admin('/api/settings', { businessName: 'CSRF' }, { fail: true, origin: 'https://evil.example' });
  // Permission scope must fail closed when no tenants are granted (non-order role, since cashiers require one tenant).
  const scopeRole = await save('roles', { name: 'Tanpa Cakupan', permissions: ['cash'] });
  await save('users', { ...userData, roleId: scopeRole.id, name: 'Tanpa Akses', username: 'noscope', password: 'NoScope-strong-2026!', tenantIds: [], categoryIds: [] });
  const none = client();
  await none('/api/login', { username: 'noscope', password: 'NoScope-strong-2026!' });
  assert.equal((await state(none)).menus.length, 0);
  await none('/api/cash/open', { openingCash: 0 });
  await none('/api/orders', { ...orderRequest, idempotencyKey: 'no-scope-order' }, { fail: true });
  assert.equal((await state(c1)).tables, undefined, 'state tidak memuat tables');
  assert.equal(s.orders.find(o => o.customerName === 'Pelanggan Uji').tableName, 'Meja Uji');
  const seatRequest = { ...orderRequest, items: [{ menuId: seblak.id, quantity: 1, price: 9000, soup: 'Original', spice: '1' }] };
  await c2('/api/orders', { ...seatRequest, tableName: '', idempotencyKey: 'empty-seat' }, { fail: true });
  await c2('/api/orders', { ...seatRequest, tableName: '   ', idempotencyKey: 'blank-seat' }, { fail: true });
  await c2('/api/orders', { ...seatRequest, tableName: undefined, idempotencyKey: 'missing-seat' }, { fail: true });
  await c2('/api/orders', { ...seatRequest, tableName: 'Lesehan 2', customerName: 'Pelanggan Lesehan', idempotencyKey: 'seat-order' });
  assert.equal((await state(c2)).orders.find(o => o.customerName === 'Pelanggan Lesehan').tableName, 'Lesehan 2');
  await c2('/api/orders', { ...orderRequest, items: [{ menuId: fixed.id, quantity: 0.5 }], idempotencyKey: 'fractional-quantity' }, { fail: true });
  // Same key with different payload cannot silently replay an unrelated order.
  await c2('/api/orders', { ...orderRequest, customerName: 'Stok terakhir', items: [{ menuId: fixed.id, quantity: 1 }], idempotencyKey: 'last-stock-order' });
  await c2('/api/orders', { ...orderRequest, customerName: 'Beda payload', items: [{ menuId: fixed.id, quantity: 1 }], idempotencyKey: 'last-stock-order' }, { fail: true });
  await admin('/api/stock', { menuId: fixed.id, type: 'adjust', quantity: 1, reason: 'Simulasi stok terakhir' });
  const raceRequest = { ...orderRequest, customerName: 'Race stock', items: [{ menuId: fixed.id, quantity: 1 }] };
  const race = await Promise.allSettled([
    c2('/api/orders', { ...raceRequest, idempotencyKey: 'race-stock-one' }),
    c2('/api/orders', { ...raceRequest, idempotencyKey: 'race-stock-two' }),
  ]);
  assert.equal(race.filter(result => result.status === 'fulfilled').length, 1, 'hanya satu pesanan boleh membeli stok terakhir');
  assert.equal((await state(admin)).menus.find(menu => menu.id === fixed.id).stock, 0);
  const printRole = await save('roles', { name: 'Pencetak Uji', permissions: ['print'] });
  await save('users', { name: 'Pencetak', username: 'printertest', password: 'Printer-strong-2026!', roleId: printRole.id, tenantIds: [tenant.id], categoryIds: [], printerId: '', active: true });
  const printing = client();
  await printing('/api/login', { username: 'printertest', password: 'Printer-strong-2026!' });
  const printingState = await state(printing);
  assert.equal(printingState.orders.length, 0, 'role printer tidak memperoleh daftar transaksi');
  assert.ok(printingState.printJobs.some(j => j.id === kitchenJobs[0].id));
  await printing(`/api/print-jobs/${kitchenJobs[0].id}/document`);
  await printing(`/api/orders/${order.id}/pay`, { method: 'cash', amount: 1, tendered: 1, idempotencyKey: 'printer-cannot-pay' }, { fail: true });
  const otherTenant = await save('tenants', { name: 'Tenant Terlarang', prefix: 'OTH', kitchenPrinterId: kitchen.id, active: true });
  const otherCategory = await save('categories', { name: 'Kategori Terlarang', tenantId: otherTenant.id, active: true });
  const otherMenu = await save('menus', { name: 'Menu Terlarang', categoryId: otherCategory.id, price: 5000, manualPrice: false, trackStock: false, stock: 0, active: true });
  await admin('/api/orders', { tenantId: otherTenant.id, tableName: 'Meja Uji', customerName: 'Di luar printer', items: [{ menuId: otherMenu.id, quantity: 1 }], idempotencyKey: 'other-tenant-order' });
  const otherJob = (await state(admin)).printJobs.find(j => j.snapshot?.customerName === 'Di luar printer');
  assert.ok(otherJob);
  await printing(`/api/print-jobs/${otherJob.id}/document`, undefined, { fail: true });
  await c2('/api/orders', { tenantId: otherTenant.id, tableName: 'A1', customerName: 'Tenan salah', items: [{ menuId: otherMenu.id, quantity: 1 }], idempotencyKey: 'cashier-other-tenant' }, { fail: true });
  await save('users', { name: 'Pencetak Multi', username: 'printmulti', password: 'Printer-strong-2026!', roleId: printRole.id, tenantIds: [tenant.id, otherTenant.id], categoryIds: [], printerId: '', active: true });
  assert.ok((await state(admin)).users.find(u => u.username === 'printmulti').tenantIds.length === 2);
  // Rounding is preserved explicitly instead of hiding a difference in ledger totals.
  await admin('/api/settings', { rounding: 100, taxPercent: 10, servicePercent: 5 });
  await c2('/api/orders', { tenantId: tenant.id, tableName: 'Meja Uji', customerName: 'Pembulatan', items: [{ menuId: seblak.id, quantity: 1, price: 10001, soup: 'Original', spice: '1' }], idempotencyKey: 'rounding-order' });
  const rounded = (await state(c2)).orders.find(o => o.customerName === 'Pembulatan');
  assert.equal(rounded.total % 100, 0);
  assert.equal(rounded.total, rounded.subtotal - rounded.discount + rounded.tax + rounded.service + rounded.roundingAdjustment);
  await admin('/api/settings', { taxPercent: 0, servicePercent: 0, rounding: 1 });
  await c2(`/api/orders/${rounded.id}/items`, { items: [{ menuId: seblak.id, quantity: 1, price: 10001, soup: 'Original', spice: '1' }], idempotencyKey: 'rounding-addition' });
  const snapshotOrder = (await state(c2)).orders.find(o => o.id === rounded.id);
  assert.equal(snapshotOrder.total, rounded.total + 10001, 'pengaturan baru tidak mengubah item batch lama');
  await admin('/api/orders', { tenantId: tenant.id, tableName: 'Meja Uji', customerName: 'Diskon nominal', items: [{ menuId: seblak.id, quantity: 1, price: 20000, soup: 'Original', spice: '1' }], discountAmount: 3000, idempotencyKey: 'fixed-discount-order' });
  const discounted = (await state(admin)).orders.find(o => o.customerName === 'Diskon nominal');
  assert.equal(discounted.discount, 3000);
  assert.equal(discounted.total, 17000);
  await admin(`/api/orders/${discounted.id}/items`, { items: [{ menuId: seblak.id, quantity: 1, price: 10000, soup: 'Original', spice: '1' }], idempotencyKey: 'fixed-discount-addition' });
  const updatedDiscount = (await state(admin)).orders.find(o => o.id === discounted.id);
  assert.equal(updatedDiscount.discount, 3000, 'diskon nominal tidak diterapkan ulang untuk tambahan');
  assert.equal(updatedDiscount.total, 27000);
  await admin(`/api/cash/${session.id}/reopen`, { reason: 'Koreksi penutupan' });
  assert.equal((await state(c1)).cashSessions.find(c => c.id === session.id).status, 'open');
  await c1('/api/cash/close', { actualCash: 133000, note: 'Tutup ulang' });
  await admin(`/api/orders/${order.id}/cancel`, { itemId: order.items[0].id, reason: 'Koreksi setelah selesai', restock: false });
  await admin(`/api/orders/${order.id}/refund`, { amount: 20000, method: 'cash', reason: 'Refund setelah selesai' });
  const corrected = (await state(admin)).orders.find(o => o.id === order.id);
  assert.equal(corrected.credit, 0);
  assert.equal(corrected.total, 18000);
  // Kas otomatis: kasir baru menjual tanpa membuka kas.
  await save('users', { ...userData, name: 'Kasir Tiga', username: 'cashier3', password: 'Cashier-strong-2026!' });
  const c3 = client();
  await c3('/api/login', { username: 'cashier3', password: 'Cashier-strong-2026!' });
  const c3id = (await state(admin)).users.find(user => user.username === 'cashier3').id;
  const mySessions = async () => (await state(c3)).cashSessions.filter(c => c.userId === c3id);
  const sell = key => c3('/api/orders', { tenantId: tenant.id, tableName: 'K3', customerName: key, items: [{ menuId: seblak.id, quantity: 1, price: 10000, soup: 'Original', spice: '1' }], idempotencyKey: 'k3-' + key });
  assert.equal((await mySessions()).length, 0);
  await sell('auto-1');
  let mine = await mySessions();
  assert.equal(mine.length, 1);
  assert.equal(mine[0].status, 'open');
  assert.equal(mine[0].openingCash, 0);
  assert.equal(mine[0].auto, true);
  await c3('/api/cash/opening', { openingCash: 50000 });
  assert.equal((await mySessions())[0].openingCash, 50000);
  await c3('/api/cash/opening', { openingCash: -1 }, { fail: true });
  await c3('/api/cash/open', { openingCash: 0 }, { fail: true });
  const none3 = client();
  await none3('/api/cash/opening', { openingCash: 1 }, { fail: true });
  const auto1 = mine[0];
  const orderAuto = (await state(c3)).orders.find(o => o.customerName === 'auto-1');
  await c3(`/api/orders/${orderAuto.id}/pay`, { method: 'cash', amount: orderAuto.total, tendered: orderAuto.total, idempotencyKey: 'auto-pay-1' });
  await c3('/api/cash/close', { actualCash: 60000, note: '' });
  await sell('auto-2');
  mine = await mySessions();
  assert.equal(mine.length, 2);
  assert.equal(mine.filter(c => c.status === 'open').length, 1);
  assert.equal(mine.find(c => c.status === 'open').auto, true);
  // Pergantian hari: geser zona waktu 25 jam sehingga sesi terbuka menjadi sesi hari lama.
  const zone = (await state(admin)).settings.timezone;
  await admin('/api/settings', { timezone: 'Pacific/Kiritimati' });
  await c3('/api/cash/entry', { type: 'in', amount: 1000, reason: 'Sinkron hari' });
  const open2 = (await mySessions()).find(c => c.status === 'open');
  await admin('/api/settings', { timezone: 'Pacific/Pago_Pago' });
  await admin('/api/stock', { menuId: fixed.id, type: 'in', quantity: 1, reason: 'Memicu sapuan kas' });
  const swept = (await mySessions()).find(c => c.id === open2.id);
  assert.equal(swept.status, 'closed');
  assert.equal(swept.autoClosed, true);
  assert.equal(swept.expectedCash, 1000);
  assert.equal(swept.actualCash, undefined);
  assert.ok((await state(admin)).audit.some(a => a.action === 'cash-autoclose' && a.detail === open2.id));
  await sell('auto-3');
  assert.equal((await mySessions()).filter(c => c.status === 'open').length, 1);
  await c3(`/api/cash/${open2.id}/count`, { actualCash: 500, note: '' }, { fail: true });
  await c2(`/api/cash/${open2.id}/count`, { actualCash: 1000, note: '' }, { fail: true });
  await c3(`/api/cash/${auto1.id}/count`, { actualCash: 1000, note: '' }, { fail: true });
  await c3(`/api/cash/${open2.id}/count`, { actualCash: 500, note: 'Kurang uang kembalian' });
  const counted = (await mySessions()).find(c => c.id === open2.id);
  assert.equal(counted.difference, -500);
  assert.equal(counted.actualCash, 500);
  assert.ok(counted.countedAt);
  await c3(`/api/cash/${open2.id}/count`, { actualCash: 1000, note: '' }, { fail: true });
  await admin('/api/settings', { timezone: zone });
  await c1('/api/logout', {});
  await c1('/api/state', undefined, { fail: true });
});
