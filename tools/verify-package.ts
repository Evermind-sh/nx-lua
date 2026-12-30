// Checks the package `nx build` wrote before anyone packs it: its only requirement is the @nx/devkit peer (no
// dependencies of any kind), and every file Nx and the executors load at run time is there, including each
// implementation and schema executors.json and generators.json name.
//
//   node tools/verify-package.ts <built package dir>
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const dir = process.argv[2];
if (!dir) throw new Error("usage: node tools/verify-package.ts <built package dir>");

const read = (file: string): Record<string, unknown> =>
  JSON.parse(readFileSync(join(dir, file), "utf8")) as Record<string, unknown>;
const manifest = read("package.json");
const problems: string[] = [];
for (const field of [
  "dependencies",
  "devDependencies",
  "optionalDependencies",
  "bundleDependencies",
  "bundledDependencies",
]) {
  const value = manifest[field];
  if (value && (typeof value !== "object" || Object.keys(value).length > 0)) {
    problems.push(`package.json has "${field}"; the package ships none`);
  }
}
const peers = Object.keys((manifest["peerDependencies"] as Record<string, string> | undefined) ?? {});
if (peers.join() !== "@nx/devkit")
  problems.push(`peerDependencies are ${peers.join(", ") || "none"}; expected @nx/devkit`);

const required = [
  "src/index.js",
  "src/index.d.ts",
  "executors.json",
  "generators.json",
  "lua/compile.lua",
  "lua/busted-helper.lua",
  "lua/coverage-check.lua",
  "lua/load-check.lua",
  "types/busted.d.tl",
  "types/luassert.d.tl",
  "types/bit.d.tl",
  "types/ffi.d.tl",
  "README.md",
  "LICENSE",
];
const entries = (file: string, key: string, impl: string): string[] =>
  Object.values((existsSync(join(dir, file)) ? read(file)[key] : {}) as Record<string, Record<string, string>>).flatMap(
    (e) => [`${e[impl]}.js`, e["schema"] ?? ""],
  );
for (const file of [
  ...required,
  ...entries("executors.json", "executors", "implementation"),
  ...entries("generators.json", "generators", "factory"),
]) {
  if (!existsSync(join(dir, file))) problems.push(`${file} is missing`);
}
if (problems.length) {
  console.error(problems.map((p) => `${dir}: ${p}`).join("\n"));
  process.exit(1);
}
console.log(`verify-package: ${dir} needs only @nx/devkit and has every runtime file`);
