// 备份 SQLite：每天一份，只留最近 N 份。
// 用法：DB_PATH=... BACKUP_DIR=... [BACKUP_KEEP=7] [BACKUP_ALLOW_EMPTY=1] bun run scripts/backup_db.ts
// BACKUP_ALLOW_EMPTY=1：确认库里本来就没有饭局（例如手动清空过）时才设，允许空快照覆盖并照常清理旧备份。
import { Database } from "bun:sqlite";
import { chmodSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { beijingDate } from "../src/shared/rules";

const BACKUP_FILE = /^lunch-\d{4}-\d{2}-\d{2}\.db$/;

function roomCount(db: Database): number {
  return (db.query("select count(*) n from rooms").get() as { n: number }).n;
}

export function backupDb(dbPath: string, dir: string, keep: number, now: Date, opts: { allowEmpty?: boolean } = {}): string {
  if (!existsSync(dbPath)) throw new Error(`数据库不存在：${dbPath}`);
  // SQLite 会把零字节文件当空库打开，先拦下
  if (statSync(dbPath).size === 0) throw new Error(`数据库是零字节文件：${dbPath}`);
  if (!Number.isInteger(keep) || keep < 1) throw new Error("保留份数须为正整数");
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const out = join(dir, `lunch-${beijingDate(now)}.db`);
  const tmp = `${out}.tmp`;
  rmSync(tmp, { force: true });
  try {
    // VACUUM INTO 取一致快照（含 WAL），服务不用停。读写打开但不创建：只剩 -wal 没有 -shm 时也能恢复读取
    const src = new Database(dbPath, { readwrite: true, create: false });
    try { src.exec("pragma busy_timeout=10000"); src.query("vacuum into ?").run(tmp); } finally { src.close(); }
    const copy = new Database(tmp, { readonly: true });
    try {
      // 只校验表结构，允许尚未创建饭局的新库
      const tables = copy.query("select name from sqlite_master where type = 'table'").all() as { name: string }[];
      for (const name of ["rooms", "members", "shops", "rounds", "exclusions"]) {
        if (!tables.some((table) => table.name === name)) throw new Error(`备份缺少必要表：${name}`);
      }
      const r = copy.query("pragma integrity_check").get() as { integrity_check: string };
      if (r.integrity_check !== "ok") throw new Error(`备份校验未通过：${r.integrity_check}`);
      // 服务启动会自动建齐空表：数据盘没挂上、路径配错或库被删后，新快照一个饭局都没有，不能拿它顶掉有数据的备份
      if (!opts.allowEmpty && roomCount(copy) === 0) {
        const latest = readdirSync(dir).filter((f) => BACKUP_FILE.test(f)).sort().at(-1);
        if (latest) {
          const prev = new Database(join(dir, latest), { readonly: true });
          let prevRooms = 0;
          try { prevRooms = roomCount(prev); } finally { prev.close(); }
          if (prevRooms > 0) {
            throw new Error(`新快照一个饭局都没有，而最近的备份 ${latest} 有 ${prevRooms} 个饭局；先检查 DB_PATH 和数据盘。确认库本来就是空的，再设 BACKUP_ALLOW_EMPTY=1 重跑`);
          }
        }
      }
    } finally { copy.close(); }
    chmodSync(tmp, 0o600);
    renameSync(tmp, out);
  } catch (e) { rmSync(tmp, { force: true }); throw e; }
  // 新备份校验通过后才清理旧的
  const all = readdirSync(dir).filter((f) => BACKUP_FILE.test(f)).sort();
  for (const f of all.slice(0, -keep)) rmSync(join(dir, f));
  return out;
}

if (import.meta.main) {
  const { DB_PATH, BACKUP_DIR, BACKUP_KEEP, BACKUP_ALLOW_EMPTY } = process.env;
  if (!DB_PATH || !BACKUP_DIR) throw new Error("需设置 DB_PATH 与 BACKUP_DIR");
  const out = backupDb(DB_PATH, BACKUP_DIR, Number(BACKUP_KEEP ?? 7), new Date(), { allowEmpty: BACKUP_ALLOW_EMPTY === "1" });
  console.log(`已备份：${out}`);
}
