import { expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { createClient } from "@libsql/client"
import * as v from "valibot"
import { agentConfigurationSchema } from "../../../src/agents/schema/agentConfigurationSchema.js"
import { databaseMigrate } from "../../../src/database/databaseMigrate.js"
import { providerAgentCatalogConfigurationCompile } from "../../../src/providers/catalog/providerAgentCatalogConfigurationCompile.js"
import { providerAgentCatalogLoad } from "../../../src/providers/catalog/providerAgentCatalogLoad.js"

test("the legacy provider migration upgrades configurations without changing other agents", async () => {
  const directoryPath = await mkdtemp(path.join(os.tmpdir(), "codeline-provider-migrate."))
  const filePath = path.join(directoryPath, "db.sqlite")
  const client = createClient({ url: `file://${filePath}` })
  try {
    expect((await databaseMigrate(filePath)).success).toBe(true)
    await client.execute("DELETE FROM __drizzle_migrations WHERE created_at = 1791528364397")
    await client.execute("INSERT INTO identity_organization (id, external_id, name) VALUES ('org', 'org', 'Org')")
    await client.execute(
      "INSERT INTO server (id, organization_id, name, endpoint) VALUES ('server', 'org', 'Server', 'http://localhost')",
    )
    const legacy = {
      provider: "codex-lb",
      model: "gpt-5.6-luna",
      baseUrl: "https://codex.contentoren.de/v1",
      apiKey: "$CODEX_LB_API_TOKEN",
      tools: { bash: true },
      generation: { reasoningEffort: "high" },
    }
    const custom = { ...legacy, model: "gpt-5.6-sol", baseUrl: "https://custom.example/v1" }
    const catalog = await providerAgentCatalogLoad(path.resolve(import.meta.dir, "../../.."))
    if (!catalog.success) throw new Error(catalog.errorMessage)
    const compiled = providerAgentCatalogConfigurationCompile(catalog.data)
    if (!compiled.success) throw new Error(compiled.errorMessage)
    const build = compiled.data.find(({ agent }) => agent.id === "build")?.configuration
    if (build?.provider !== "multisub" || !build.modelMetadata) throw new Error("Missing build fixture")
    const metadata = {
      ...build,
      provider: "codex-lb",
      model: "gpt-5.6-luna",
      baseUrl: legacy.baseUrl,
      apiKey: legacy.apiKey,
      modelMetadata: {
        ...build.modelMetadata,
        id: "gpt-5.6-luna",
        name: "GPT 5.6 Luna (codex-lb)",
        family: "gpt-5.6",
        providerId: "codex-lb",
        connection: {
          ...build.modelMetadata.connection,
          endpoint: { ...build.modelMetadata.connection.endpoint, url: legacy.baseUrl },
          provider: "codex-lb",
          baseUrl: legacy.baseUrl,
          apiKey: legacy.apiKey,
          env: ["$CODEX_LB_API_TOKEN"],
        },
      },
    }
    const customNested = {
      ...metadata,
      modelMetadata: {
        ...metadata.modelMetadata,
        connection: {
          ...metadata.modelMetadata.connection,
          endpoint: { ...metadata.modelMetadata.connection.endpoint, url: "https://custom.example/v1" },
        },
      },
    }
    const unknown = { ...legacy, model: "private-model" }
    const customSecret = { ...legacy, apiKey: "$CUSTOM_KEY" }
    const unrelated = { provider: "deterministic", model: "test", tools: { bash: false } }
    for (const [id, configuration] of Object.entries({
      legacy,
      custom,
      customNested,
      metadata,
      unknown,
      customSecret,
      unrelated,
    })) {
      await client.execute({
        sql: "INSERT INTO agent (id, server_id, name, role, configuration) VALUES (?, 'server', ?, 'coding', ?)",
        args: [id, id, JSON.stringify(configuration)],
      })
    }
    expect((await databaseMigrate(filePath)).success).toBe(true)
    const rows = await client.execute("SELECT id, configuration FROM agent ORDER BY id")
    const configs = Object.fromEntries(rows.rows.map((row) => [row.id, JSON.parse(String(row.configuration))]))
    expect(configs.legacy).toEqual({
      ...legacy,
      provider: "multisub",
      model: "gpt-6-luna",
      baseUrl: "https://multisub.contentoren.de/v1",
      apiKey: "$MULTISUB_API_KEY",
    })
    expect(configs.custom).toEqual(custom)
    expect(configs.customNested).toEqual(customNested)
    expect(configs.unknown).toEqual(unknown)
    expect(configs.customSecret).toEqual(customSecret)
    expect(configs.metadata.model).toBe("gpt-6-luna")
    expect(configs.metadata.modelMetadata).toEqual(build.modelMetadata)
    expect(v.safeParse(agentConfigurationSchema, configs.metadata).success).toBe(true)
    expect(configs.unrelated).toEqual(unrelated)
    expect(v.safeParse(agentConfigurationSchema, configs.legacy).success).toBe(true)
    expect((await databaseMigrate(filePath)).success).toBe(true)
    expect((await client.execute("SELECT id, configuration FROM agent ORDER BY id")).rows).toEqual(rows.rows)
  } finally {
    client.close()
    await rm(directoryPath, { recursive: true, force: true })
  }
})

test("database migrations apply the checked-in SQLite baseline", async () => {
  const directoryPath = await mkdtemp(path.join(os.tmpdir(), "codeline-migrate."))
  const filePath = path.join(directoryPath, "db.sqlite")
  const client = createClient({ url: `file://${filePath}` })

  try {
    const result = await databaseMigrate(filePath)
    expect(result.success).toBe(true)

    const migrations = await client.execute(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name = '__drizzle_migrations'",
    )
    expect(migrations.rows).toHaveLength(1)

    const tables = await client.execute("SELECT name FROM sqlite_master WHERE type = 'table'")
    const tableNames = tables.rows.map((row) => row.name)
    expect(tableNames).toContain("identity_user")
    expect(tableNames).toContain("journal_event")
    expect(tableNames).toContain("run_active_state")
    expect(tableNames).toContain("run_finalized_detail")
    expect(tableNames).toContain("session_execution_selection_default")
    expect(tableNames).toContain("session_history_entry")

    const sessionColumns = await client.execute("PRAGMA table_info('session')")
    const executionSelection = sessionColumns.rows.find((row) => row.name === "execution_selection")
    expect(executionSelection).toMatchObject({ name: "execution_selection", notnull: 0, type: "TEXT" })

    const historyColumns = await client.execute("PRAGMA table_info('session_history_entry')")
    expect(historyColumns.rows.map((row) => row.name)).toContain("message_role")
  } finally {
    client.close()
    await rm(directoryPath, { recursive: true, force: true })
  }
})

test("the bounded history migration creates position and ownership indexes", async () => {
  const directoryPath = await mkdtemp(path.join(os.tmpdir(), "codeline-bounded-history-migrate."))
  const filePath = path.join(directoryPath, "db.sqlite")
  const client = createClient({ url: `file://${filePath}` })

  try {
    const result = await databaseMigrate(filePath)
    expect(result.success).toBe(true)

    const sessionColumns = await client.execute("PRAGMA table_info('session')")
    expect(sessionColumns.rows.map((row) => row.name)).toContain("next_history_position")

    const historyIndexes = await client.execute("PRAGMA index_list('session_history_entry')")
    expect(
      historyIndexes.rows
        .map((row) => row.name)
        .filter((name): name is string => typeof name === "string" && name.startsWith("session_history_entry_"))
        .sort(),
    ).toEqual([
      "session_history_entry_session_change_position_idx",
      "session_history_entry_session_kind_message_role_position_idx",
      "session_history_entry_session_position_unique",
      "session_history_entry_session_source_unique",
    ])

    const activeIndexes = await client.execute("PRAGMA index_list('run_active_state')")
    expect(
      activeIndexes.rows
        .map((row) => row.name)
        .filter((name): name is string => typeof name === "string" && name.startsWith("run_active_state_"))
        .sort(),
    ).toEqual(["run_active_state_session_change_position_idx", "run_active_state_user_session_idx"])

    const finalizedIndexes = await client.execute("PRAGMA index_list('run_finalized_detail')")
    expect(
      finalizedIndexes.rows
        .map((row) => row.name)
        .filter((name): name is string => typeof name === "string" && name.startsWith("run_finalized_detail_")),
    ).toEqual(["run_finalized_detail_session_idx"])
  } finally {
    client.close()
    await rm(directoryPath, { recursive: true, force: true })
  }
})

test("the bounded history migration enforces source, position, and session ownership", async () => {
  const directoryPath = await mkdtemp(path.join(os.tmpdir(), "codeline-bounded-history-constraints."))
  const filePath = path.join(directoryPath, "db.sqlite")
  const client = createClient({ url: `file://${filePath}` })

  try {
    const result = await databaseMigrate(filePath)
    expect(result.success).toBe(true)
    await client.execute("PRAGMA foreign_keys = ON")
    await client.execute("INSERT INTO identity_user (id, display_name) VALUES ('history-user', 'History User')")
    await client.execute("INSERT INTO identity_user (id, display_name) VALUES ('other-user', 'Other User')")
    await client.execute(
      "INSERT INTO identity_organization (id, external_id, name) VALUES ('history-organization', 'history-organization', 'History Organization')",
    )
    await client.execute(
      "INSERT INTO server (id, organization_id, name, endpoint) VALUES ('history-server', 'history-organization', 'History Server', 'http://history.test')",
    )
    await client.execute(
      "INSERT INTO agent (id, server_id, name, role) VALUES ('history-agent', 'history-server', 'History Agent', 'coding')",
    )
    await client.execute(
      "INSERT INTO session (id, user_id, server_id, primary_agent_id, title, client_request_id) VALUES ('history-session', 'history-user', 'history-server', 'history-agent', 'History Session', 'history-request')",
    )

    const entryInsert =
      "INSERT INTO session_history_entry (id, user_id, session_id, kind, source_type, source_id, source_detail_id, position, change_position, payload) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
    await client.execute({
      sql: entryInsert,
      args: ["history-entry-1", "history-user", "history-session", "message", "message", "message-1", "", 1, 1, "{}"],
    })
    await expect(
      client.execute({
        sql: entryInsert,
        args: ["history-entry-2", "history-user", "history-session", "message", "message", "message-1", "", 2, 2, "{}"],
      }),
    ).rejects.toThrow()
    await expect(
      client.execute({
        sql: entryInsert,
        args: ["history-entry-2", "history-user", "history-session", "run", "run", "run-1", "", 1, 2, "{}"],
      }),
    ).rejects.toThrow()
    await expect(
      client.execute({
        sql: entryInsert,
        args: ["history-entry-3", "other-user", "history-session", "message", "message", "message-2", "", 2, 2, "{}"],
      }),
    ).rejects.toThrow()
  } finally {
    client.close()
    await rm(directoryPath, { recursive: true, force: true })
  }
})

test("the session selection migration preserves sessions created before the column existed", async () => {
  const directoryPath = await mkdtemp(path.join(os.tmpdir(), "codeline-session-selection-migrate."))
  const filePath = path.join(directoryPath, "db.sqlite")
  const client = createClient({ url: `file://${filePath}` })

  try {
    const baseline = await Bun.file(
      new URL("../../../src/database/migrations/0000_sqlite_baseline.sql", import.meta.url),
    ).text()
    // Set up the old schema in one transaction rather than syncing the fixture to disk per statement.
    await client.executeMultiple(`BEGIN;\n${baseline}\nCOMMIT;`)

    await client.execute("INSERT INTO identity_user (id, display_name) VALUES ('migration-user', 'Migration User')")
    await client.execute(
      "INSERT INTO identity_organization (id, external_id, name) VALUES ('migration-organization', 'migration-organization', 'Migration Organization')",
    )
    await client.execute(
      "INSERT INTO server (id, organization_id, name, endpoint) VALUES ('migration-server', 'migration-organization', 'Migration Server', 'http://migration.test')",
    )
    await client.execute(
      "INSERT INTO agent (id, server_id, name, role) VALUES ('migration-agent', 'migration-server', 'Migration Agent', 'coding')",
    )
    await client.execute(
      "INSERT INTO session (id, user_id, server_id, primary_agent_id, title, client_request_id) VALUES ('migration-session', 'migration-user', 'migration-server', 'migration-agent', 'Migration Session', 'migration-request')",
    )

    const migration = await Bun.file(
      new URL("../../../src/database/migrations/0002_slimy_randall_flagg.sql", import.meta.url),
    ).text()
    for (const statement of migration.split("--> statement-breakpoint")) {
      if (statement.trim() !== "") await client.execute(statement)
    }

    const selection = await client.execute("SELECT execution_selection FROM session WHERE id = 'migration-session'")
    expect(selection.rows).toHaveLength(1)
    expect(selection.rows[0]?.execution_selection).toBeNull()
  } finally {
    client.close()
    await rm(directoryPath, { recursive: true, force: true })
  }
})

test("the default execution selection migration adds a user/project scoped table", async () => {
  const directoryPath = await mkdtemp(path.join(os.tmpdir(), "codeline-selection-default-migrate."))
  const filePath = path.join(directoryPath, "db.sqlite")
  const client = createClient({ url: `file://${filePath}` })

  try {
    const result = await databaseMigrate(filePath)
    expect(result.success).toBe(true)
    const columns = await client.execute("PRAGMA table_info('session_execution_selection_default')")
    expect(columns.rows.map((row) => row.name)).toEqual([
      "id",
      "user_id",
      "project_path",
      "execution_selection",
      "revision",
      "created_at",
      "updated_at",
    ])
  } finally {
    client.close()
    await rm(directoryPath, { recursive: true, force: true })
  }
})
