import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const appRoot = path.resolve(__dirname, "..");
const repoRoot = path.resolve(appRoot, "..", "..");
const prototypeRoot = path.join(repoRoot, "fronted");
const publicRoot = path.join(appRoot, "public");

const syncPairs = [
  ["template.html", "template.html"],
  ["dashboard.html", "dashboard.html"],
  ["session-detail.html", "session-detail.html"],
  ["hook-gateway.html", "hook-gateway.html"],
  ["data.json", "data.json"],
  ["artifact.json", "artifact.json"],
  ["provenance.json", "provenance.json"],
];

await mkdir(appRoot, { recursive: true });
await rm(publicRoot, { recursive: true, force: true });
await mkdir(publicRoot, { recursive: true });

for (const [sourceName, targetName] of syncPairs) {
  const sourcePath = path.join(prototypeRoot, sourceName);
  const targetPath = path.join(appRoot, targetName);
  await cp(sourcePath, targetPath, { force: true });
}

const templatePath = path.join(prototypeRoot, "template.html");
const dataPath = path.join(prototypeRoot, "data.json");
const renderedIndexPath = path.join(appRoot, "index.html");

const template = await readFile(templatePath, "utf8");
const data = JSON.parse(await readFile(dataPath, "utf8"));

function resolvePath(root, dottedPath) {
  return dottedPath.split(".").reduce((value, segment) => {
    if (value == null) return undefined;
    return value[segment];
  }, root);
}

const renderedIndex = template.replace(/\{\{\s*data\.([^\}]+)\s*\}\}/g, (_match, dottedPath) => {
  const value = resolvePath(data, dottedPath.trim());
  return value == null ? "" : String(value);
});

await writeFile(renderedIndexPath, renderedIndex, "utf8");
await cp(path.join(prototypeRoot, "data.json"), path.join(publicRoot, "data.json"), { force: true });
await cp(path.join(prototypeRoot, "artifact.json"), path.join(publicRoot, "artifact.json"), { force: true });
await cp(path.join(prototypeRoot, "provenance.json"), path.join(publicRoot, "provenance.json"), { force: true });

console.log(`Synced prototype assets from ${prototypeRoot} to ${appRoot}`);
