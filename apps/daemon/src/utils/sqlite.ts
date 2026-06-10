import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export async function querySqliteJson<T>(databasePath: string, sql: string): Promise<T[]> {
  try {
    const { stdout } = await execFileAsync("sqlite3", ["-json", databasePath, sql], {
      maxBuffer: 1024 * 1024 * 8,
    });
    const trimmed = stdout.trim();
    if (!trimmed) return [];
    return JSON.parse(trimmed) as T[];
  } catch {
    return [];
  }
}
