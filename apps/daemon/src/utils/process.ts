import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export interface ProcessMetrics {
  pid?: number;
  cpuPercent?: number;
  memoryBytes?: number;
  childProcessCount?: number;
}

export async function inspectProcess(pid: number): Promise<ProcessMetrics> {
  if (!Number.isFinite(pid) || pid <= 0) {
    return {};
  }

  try {
    const [{ stdout: psStdout }, { stdout: pgrepStdout }] = await Promise.all([
      execFileAsync("ps", ["-o", "pcpu=,rss=", "-p", String(pid)]),
      execFileAsync("pgrep", ["-P", String(pid)]).catch(() => ({ stdout: "" })),
    ]);
    const [cpuText = "", rssText = ""] = psStdout.trim().split(/\s+/);
    const childProcessCount = pgrepStdout
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean).length;

    return {
      pid,
      cpuPercent: Number(cpuText) || 0,
      memoryBytes: (Number(rssText) || 0) * 1024,
      childProcessCount,
    };
  } catch {
    return { pid };
  }
}
