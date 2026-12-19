import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

test("workspace media migration removes browser UPDATE without changing insert/select policies", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      CREATE ROLE authenticated NOLOGIN;
      CREATE SCHEMA storage;
      CREATE TABLE storage.objects (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        bucket_id text NOT NULL,
        name text NOT NULL
      );
      ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
      CREATE POLICY workspace_media_insert ON storage.objects
        FOR INSERT TO authenticated WITH CHECK (bucket_id = 'workspace-media');
      CREATE POLICY workspace_media_select ON storage.objects
        FOR SELECT TO authenticated USING (bucket_id = 'workspace-media');
      CREATE POLICY workspace_media_update ON storage.objects
        FOR UPDATE TO authenticated
        USING (bucket_id = 'workspace-media')
        WITH CHECK (bucket_id = 'workspace-media');
    `);

    const migration = readFileSync(
      new URL("../../supabase/migrations/20261220010000_workspace_media_immutable_storage.sql", import.meta.url),
      "utf8",
    );
    await db.exec(migration);

    const policies = await db.query(`
      SELECT policyname, cmd
      FROM pg_policies
      WHERE schemaname = 'storage' AND tablename = 'objects'
      ORDER BY policyname
    `);
    assert.deepEqual(policies.rows, [
      { policyname: "workspace_media_insert", cmd: "INSERT" },
      { policyname: "workspace_media_select", cmd: "SELECT" },
    ]);
  } finally {
    await db.close();
  }
});
