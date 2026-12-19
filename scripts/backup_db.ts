// 备份 SQLite：每天一份，只留最近 N 份。用法：DB_PATH=... BACKUP_DIR=... [BACKUP_KEEP=7] bun run scripts/backup_db.ts
import { Database } from "bun:sqlite";
import { chmodSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";
import { beijingDate } from "../src/shared/rules";

export function backupDb(dbPath: string, dir: string, keep: number, now: Date): string {
  if (!existsSync(dbPath)) throw new Error(`数据库不存在：${dbPath}`);
  if (!Number.isInteger(keep) || keep < 1) throw new Error("保留份数须为正整数");
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const out = join(dir, `lunch-${beijingDate(now)}.db`);
  const tmp = `${out}.tmp`;
  rmSync(tmp, { force: true });
  try {
    // VACUUM INTO 取一致快照（含 WAL），服务不用停
    const src = new Database(dbPath, { readonly: true });
    try { src.exec("pragma busy_timeout=10000"); src.query("vacuum into ?").run(tmp); } finally { src.close(); }
    const copy = new Database(tmp, { readonly: true });
    try {
      // SQLite 也接受零字节文件。只校验表结构，允许尚未创建饭局的新库。
      const tables = copy.query("select name from sqlite_master where type = 'table'").all() as { name: string }[];
      for (const name of ["rooms", "members", "shops", "rounds", "exclusions"]) {
        if (!tables.some((table) => table.name === name)) throw new Error(`备份缺少必要表：${name}`);
      }
      const r = copy.query("pragma integrity_check").get() as { integrity_check: string };
      if (r.integrity_check !== "ok") throw new Error(`备份校验未通过：${r.integrity_check}`);
    } finally { copy.close(); }
    chmodSync(tmp, 0o600);
    renameSync(tmp, out);
  } catch (e) { rmSync(tmp, { force: true }); throw e; }
  // 新备份校验通过后才清理旧的
  const all = readdirSync(dir).filter((f) => /^lunch-\d{4}-\d{2}-\d{2}\.db$/.test(f)).sort();
  for (const f of all.slice(0, -keep)) rmSync(join(dir, f));
  return out;
}

if (import.meta.main) {
  const { DB_PATH, BACKUP_DIR, BACKUP_KEEP } = process.env;
  if (!DB_PATH || !BACKUP_DIR) throw new Error("需设置 DB_PATH 与 BACKUP_DIR");
  console.log(`已备份：${backupDb(DB_PATH, BACKUP_DIR, Number(BACKUP_KEEP ?? 7), new Date())}`);
}
