import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";

const execFileAsync = promisify(execFile);

const TESTS_DIR = path.resolve(process.cwd(), "supabase/tests");
const SQL_TEST_FILES = fs.existsSync(TESTS_DIR)
  ? fs
      .readdirSync(TESTS_DIR)
      .filter((name) => name.endsWith(".test.sql"))
      .sort()
  : [];

const skipDbTests = process.env.SKIP_DB_TESTS === "1";

describe.skipIf(skipDbTests)("Supabase Postgres pgTAP suite", () => {
  it("discovers pgTAP test files under supabase/tests", () => {
    expect(SQL_TEST_FILES.length).toBeGreaterThan(0);
  });

  for (const filename of SQL_TEST_FILES) {
    it(
      `passes ${filename} against linked Postgres`,
      async () => {
        const filepath = path.join(TESTS_DIR, filename);
        const { stdout, stderr } = await execFileAsync(
          "npx",
          ["supabase", "db", "query", "--linked", "-f", filepath],
          {
            cwd: process.cwd(),
            timeout: 60_000,
            maxBuffer: 1024 * 1024,
          }
        );

        const combined = `${stdout}\n${stderr}`;
        expect(combined).not.toContain("Looks like you failed");
        expect(combined).not.toMatch(/^not ok /m);
      },
      60_000
    );
  }
});
