import { expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { copyFileSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openDb } from "../src/server/db";
import { backupDb } from "../scripts/backup_db";

function setup() {
  const root = mkdtempSync(join(tmpdir(), "backup-"));
  const path = join(root, "lunch.db");
  const db = openDb(path);
  db.exec("pragma journal_mode=WAL; create table t(x); insert into t values (1),(2)");
  return { path, dir: join(root, "backups"), db };
}
const day = (n: number) => new Date(Date.parse("2026-12-01T20:00:00Z") + n * 86400_000);

test("备份含 WAL 中未合并的数据，文件仅本人可读", () => {
  const { path, dir } = setup(); // 写入连接仍开着，数据还在 WAL 里
  const out = backupDb(path, dir, 7, day(0));
  expect(out.endsWith("lunch-2026-12-02.db")).toBe(true); // 按北京时间命名
  expect((new Database(out, { readonly: true }).query("select count(*) n from t").get() as any).n).toBe(2);
  expect(statSync(out).mode & 0o777).toBe(0o600);
});

test("只留最近 7 份，不动目录里的其它文件", () => {
  const { path, dir } = setup();
  for (let i = 0; i < 10; i++) backupDb(path, dir, 7, day(i));
  writeFileSync(join(dir, "note.txt"), "x");
  backupDb(path, dir, 7, day(10));
  const files = readdirSync(dir).sort();
  expect(files.filter((f) => f.endsWith(".db"))).toEqual([6, 7, 8, 9, 10, 11, 12].map((d) => `lunch-2026-12-${String(d).padStart(2, "0")}.db`));
  expect(files).toContain("note.txt");
});

test("同一天重跑覆盖当天那份；源库不存在时报错且不删旧备份", () => {
  const { path, dir, db } = setup();
  backupDb(path, dir, 7, day(0));
  db.exec("insert into t values (3)");
  const out = backupDb(path, dir, 7, day(0));
  expect((new Database(out, { readonly: true }).query("select count(*) n from t").get() as any).n).toBe(3);
  expect(() => backupDb(path + ".none", dir, 7, day(1))).toThrow();
  expect(existsSync(path + ".none")).toBe(false); // 打开源库不顺手建出空文件
  expect(readdirSync(dir)).toEqual(["lunch-2026-12-02.db"]);
});

for (const problem of ["零字节", "缺表"]) {
  test(problem + "源库不能覆盖当天备份或触发历史清理", () => {
    const { path, dir, db } = setup();
    const yesterday = backupDb(path, dir, 7, day(0));
    const today = backupDb(path, dir, 7, day(1));
    const originals = [readFileSync(yesterday), readFileSync(today)];
    if (problem === "缺表") db.exec("drop table exclusions");
    db.close();
    if (problem === "零字节") writeFileSync(path, "");
    expect(() => backupDb(path, dir, 1, day(1))).toThrow(problem === "零字节" ? "零字节" : "缺少必要表");
    expect([readFileSync(yesterday), readFileSync(today)]).toEqual(originals);
    expect(readdirSync(dir)).toHaveLength(2);
  });
}

// 有一个饭局的库；reopen 模拟数据盘没挂上、路径配错或文件被删后服务重启，openDb 自动建出五张空表
function roomDb() {
  const root = mkdtempSync(join(tmpdir(), "backup-room-"));
  const path = join(root, "lunch.db");
  const db = openDb(path);
  db.query("insert into rooms (id, name, center_lat, center_lng, created_at, last_active_at) values ('r1', '午饭', 30, 120, 0, 0)").run();
  const reopenEmpty = () => {
    db.close();
    for (const suffix of ["", "-wal", "-shm"]) rmSync(path + suffix, { force: true });
    openDb(path).close();
  };
  return { path, dir: join(root, "backups"), db, reopenEmpty };
}
const roomCount = (file: string) => (new Database(file, { readonly: true }).query("select count(*) n from rooms").get() as any).n;

test("openDb 重建的空表库不能覆盖有饭局的备份，也不触发清理", () => {
  const { path, dir, reopenEmpty } = roomDb();
  const kept = backupDb(path, dir, 2, day(0));
  const original = readFileSync(kept);
  reopenEmpty();
  expect(() => backupDb(path, dir, 2, day(0))).toThrow("一个饭局都没有"); // 同一天重跑不覆盖
  expect(() => backupDb(path, dir, 2, day(1))).toThrow("一个饭局都没有");
  expect(readdirSync(dir)).toEqual(["lunch-2026-12-02.db"]);
  expect(readFileSync(kept)).toEqual(original);
  expect(roomCount(kept)).toBe(1);
});

test("连续多天都是空库，有饭局的备份一直留着", () => {
  const { path, dir, reopenEmpty } = roomDb();
  backupDb(path, dir, 2, day(0));
  backupDb(path, dir, 2, day(1));
  reopenEmpty();
  for (let i = 2; i < 10; i++) expect(() => backupDb(path, dir, 2, day(i))).toThrow("一个饭局都没有");
  expect(readdirSync(dir)).toEqual(["lunch-2026-12-02.db", "lunch-2026-12-03.db"]);
  expect(roomCount(join(dir, "lunch-2026-12-03.db"))).toBe(1);
});

test("新部署：目录里没有带饭局的备份时，空库照常备份和轮换", () => {
  const root = mkdtempSync(join(tmpdir(), "backup-new-"));
  const path = join(root, "lunch.db");
  openDb(path).close();
  const dir = join(root, "backups");
  for (let i = 0; i < 4; i++) backupDb(path, dir, 2, day(i));
  expect(readdirSync(dir)).toEqual(["lunch-2026-12-04.db", "lunch-2026-12-05.db"]);
});

test("显式允许空快照时照常覆盖和清理", () => {
  const { path, dir, reopenEmpty } = roomDb();
  backupDb(path, dir, 1, day(0));
  reopenEmpty();
  const out = backupDb(path, dir, 1, day(1), { allowEmpty: true });
  expect(readdirSync(dir)).toEqual(["lunch-2026-12-03.db"]);
  expect(roomCount(out)).toBe(0);
  backupDb(path, dir, 1, day(2)); // 最近一份已是空库，之后不用再设
  expect(readdirSync(dir)).toEqual(["lunch-2026-12-04.db"]);
});

test("命令行：空库被拒时非零退出，设 BACKUP_ALLOW_EMPTY=1 才放行", () => {
  const { path, dir, reopenEmpty } = roomDb();
  backupDb(path, dir, 7, day(0));
  reopenEmpty();
  const run = (extra: Record<string, string>) => Bun.spawnSync([process.execPath, "scripts/backup_db.ts"], {
    cwd: join(import.meta.dir, ".."),
    env: { ...process.env, DB_PATH: path, BACKUP_DIR: dir, ...extra },
    stderr: "pipe", stdout: "pipe"
  });
  const refused = run({});
  expect(refused.exitCode).not.toBe(0);
  expect(refused.stderr.toString()).toContain("BACKUP_ALLOW_EMPTY");
  expect(readdirSync(dir)).toEqual(["lunch-2026-12-02.db"]);
  expect(run({ BACKUP_ALLOW_EMPTY: "1" }).exitCode).toBe(0);
});

test("只有 -wal、没有 -shm 的库也能备份到最新数据", () => {
  const { path, dir, db } = roomDb();
  db.exec("pragma wal_autocheckpoint = 0");
  db.query("insert into rooms (id, name, center_lat, center_lng, created_at, last_active_at) values ('r2', '晚饭', 30, 120, 0, 0)").run();
  const copy = path.replace("lunch.db", "copy.db");
  copyFileSync(path, copy);
  copyFileSync(path + "-wal", copy + "-wal");
  expect(existsSync(copy + "-shm")).toBe(false);
  expect(roomCount(backupDb(copy, dir, 7, day(0)))).toBe(2);
});
