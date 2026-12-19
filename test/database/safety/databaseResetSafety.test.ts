import { expect, test } from "bun:test"
import * as fs from "node:fs/promises"

const packageJson = JSON.parse(await Bun.file(new URL("../../../package.json", import.meta.url)).text()) as {
  scripts: Record<string, string>
}
const resetScript = await Bun.file(new URL("../../../scripts/dbReset.ts", import.meta.url)).text()
const seedScript = await Bun.file(new URL("../../../scripts/dbSeed.ts", import.meta.url)).text()
const resetLockScript = await Bun.file(
  new URL("../../../scripts/managedDatabaseResetLockRun.ts", import.meta.url),
).text()
const openCodeSkillsPath = new URL("../../../.opencode/skills", import.meta.url).pathname

test("the repository OpenCode skills link uses the checked-in skills directory", async () => {
  expect(await fs.readlink(openCodeSkillsPath)).toBe("../.agents/skills")
})

test("direct reset deletes the SQLite database and sidecars", () => {
  expect(resetScript).not.toContain("managedPostgresTargetAssert")
  expect(resetScript).not.toContain("managedPostgresServiceEnsure")
  expect(resetScript).not.toContain("postgres(")
  expect(resetScript).not.toContain("managedDatabaseConsumersStop")
  expect(resetScript).toContain("databasePath")
  expect(resetScript).toMatch(/`\$\{databaseFilePath\}-wal`/)
  expect(resetScript).toMatch(/`\$\{databaseFilePath\}-shm`/)

  expect(packageJson.scripts["db:reset"]).toBe("bun scripts/dbReset.ts")
  expect(packageJson.scripts["db:seed"]).toContain("bun scripts/managedDatabaseResetLockRun.ts --")
  expect(packageJson.scripts["db:seed"]).toContain("bun run db:migrate")
  expect(packageJson.scripts["db:seed"]).toContain('bun scripts/dbSeed.ts "$@"')
  expect(packageJson.scripts["db:reset-seed"]).toContain("bun scripts/managedDatabaseResetLockRun.ts --")
  expect(packageJson.scripts["db:reset-seed"]).toContain("bun run db:migrate")
  expect(packageJson.scripts["db:reset-seed"]).toContain("bun scripts/dbSeed.ts --reset")
  expect(packageJson.scripts["db:migrate"]).toBe("bun scripts/dbMigrate.ts")
})

test("reset workflows use a nonblocking managed-database lock", () => {
  expect(resetLockScript).not.toContain("managedPostgresTargetAssert")
  expect(resetLockScript).toContain('"managed-sqlite"')
  expect(resetLockScript).toContain("path.resolve(databaseFilePath)")
  expect(resetLockScript).toContain('"--nonblock"')
  expect(resetLockScript).toContain('"--conflict-exit-code"')
  expect(resetLockScript).toContain("Another managed database reset/bootstrap command")
  expect(resetLockScript).toContain("CODELINE_MANAGED_DATABASE_RESET_LOCK_HELD")
  expect(resetScript).toContain("managedDatabaseResetLockRun(")
  expect(seedScript).toContain("managedDatabaseResetLockRun(")
})
