import { expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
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
    expect(() => backupDb(path, dir, 1, day(1))).toThrow();
    expect([readFileSync(yesterday), readFileSync(today)]).toEqual(originals);
    expect(readdirSync(dir)).toHaveLength(2);
  });
}
