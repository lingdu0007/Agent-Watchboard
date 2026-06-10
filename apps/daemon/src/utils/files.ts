import { readdir, readFile, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

export function expandHome(inputPath: string): string {
  if (inputPath === "~") return os.homedir();
  if (inputPath.startsWith("~/")) {
    return path.join(os.homedir(), inputPath.slice(2));
  }
  return inputPath;
}

export async function fileExists(targetPath: string): Promise<boolean> {
  try {
    await stat(targetPath);
    return true;
  } catch {
    return false;
  }
}

export async function readJsonFile<T>(targetPath: string): Promise<null | T> {
  try {
    const content = await readFile(targetPath, "utf8");
    return JSON.parse(content) as T;
  } catch {
    return null;
  }
}

export async function readJsonLines<T>(targetPath: string): Promise<T[]> {
  try {
    const content = await readFile(targetPath, "utf8");
    return content
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .flatMap((line) => {
        try {
          return [JSON.parse(line) as T];
        } catch {
          return [];
        }
      });
  } catch {
    return [];
  }
}

export async function listFilesRecursive(rootPath: string): Promise<string[]> {
  const entries = await readdir(rootPath, { withFileTypes: true }).catch(() => []);
  const nested = await Promise.all(
    entries.map(async (entry) => {
      const nextPath = path.join(rootPath, entry.name);
      if (entry.isDirectory()) {
        return listFilesRecursive(nextPath);
      }
      return [nextPath];
    }),
  );
  return nested.flat();
}

export function truncateText(value: string, maxLength = 180): string {
  const compact = value.replace(/\s+/g, " ").trim();
  if (compact.length <= maxLength) return compact;
  return `${compact.slice(0, maxLength - 3)}...`;
}

export function basename(inputPath: string): string {
  const parts = inputPath.split("/").filter(Boolean);
  return parts[parts.length - 1] ?? inputPath;
}

export function toIsoFromEpochMs(epochMs: number): string {
  return new Date(epochMs).toISOString();
}
