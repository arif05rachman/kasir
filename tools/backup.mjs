import { DatabaseSync, backup } from 'node:sqlite';
import { mkdirSync, chmodSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';

const source = resolve(process.env.DB_PATH || 'data/aka.sqlite');
const destination = resolve(process.argv[2] || `backups/aka-${new Date().toISOString().replace(/[:.]/g, '-')}.sqlite`);
if (!existsSync(source)) throw new Error('Database belum ada. Jalankan aplikasi terlebih dahulu.');
if (existsSync(destination) || destination === source) throw new Error('Tujuan backup sudah ada. Pilih nama berkas baru.');
mkdirSync(dirname(destination), { recursive: true, mode: 0o700 });
const database = new DatabaseSync(source, { readOnly: true });
try {
  await backup(database, destination);
  chmodSync(destination, 0o600);
  const copy = new DatabaseSync(destination, { readOnly: true });
  try {
    const integrity = copy.prepare('PRAGMA integrity_check').get();
    if (integrity.integrity_check !== 'ok') throw new Error('Pemeriksaan integritas backup gagal.');
  } finally { copy.close(); }
  console.log(`Backup tersimpan: ${destination}`);
  console.log('Backup mengandung data pengguna dan autentikasi. Simpan di lokasi terbatas dan terenkripsi.');
} finally { database.close(); }
