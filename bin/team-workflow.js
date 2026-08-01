#!/usr/bin/env node
/**
 * team-workflow CLI
 *
 * Commands:
 *   team-workflow install-global      Install schemas machine-wide (user-level)
 *   team-workflow init [path]         One-key init of a new project
 *   team-workflow --version           Show version
 *   team-workflow --help              Show help
 */
"use strict";

const fs = require("fs");
const path = require("path");
const os = require("os");
const { spawnSync } = require("child_process");

const PKG_ROOT = path.resolve(__dirname, "..");
const SCHEMAS_SRC = path.join(PKG_ROOT, "openspec", "schemas");
const CONFIG_TEMPLATE = path.join(PKG_ROOT, "config", "openspec-config.yaml");
const STANDARDS_WRAPPER = path.join(PKG_ROOT, "config", "dev-standards-wrapper.md");
const SCHEMA_NAMES = ["team-workflow", "team-project"];
const DEV_STANDARDS_URL =
  "https://raw.githubusercontent.com/dhllovew/Development-Guidelines/main/%E9%87%91%E7%A7%91%E5%9B%A2%E9%98%9FAgent%E5%BC%80%E5%8F%91%E8%A7%84%E8%8C%83.md";

function userSchemasDir() {
  if (process.env.XDG_DATA_HOME) {
    return path.join(process.env.XDG_DATA_HOME, "openspec", "schemas");
  }
  if (process.platform === "win32") {
    const local = process.env.LOCALAPPDATA;
    if (local) return path.join(local, "openspec", "schemas");
    return path.join(os.homedir(), "AppData", "Local", "openspec", "schemas");
  }
  return path.join(os.homedir(), ".local", "share", "openspec", "schemas");
}

function run(cmd, args, opts = {}) {
  const res = spawnSync(cmd, args, {
    encoding: "utf8",
    shell: process.platform === "win32",
    ...opts,
  });
  if (res.stdout) process.stdout.write(res.stdout);
  if (res.stderr) process.stderr.write(res.stderr);
  return res.status;
}

function checkOpenspec() {
  const res = spawnSync("openspec", ["--version"], {
    encoding: "utf8",
    shell: process.platform === "win32",
  });
  if (res.status !== 0) {
    console.error(
      "OpenSpec CLI not found. Install it first: npm install -g @fission-ai/openspec"
    );
    process.exit(1);
  }
}

function copySchemaDir(name, destBase, force) {
  const src = path.join(SCHEMAS_SRC, name);
  const dest = path.join(destBase, name);
  if (fs.existsSync(dest) && !force) {
    console.log(`  already exists, skip: ${dest}`);
    return;
  }
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.cpSync(src, dest, { recursive: true, force: true });
  console.log(`  + ${dest}`);
}

async function download(url) {
  const res = await fetch(url, { redirect: "follow" });
  if (!res.ok) throw new Error(`Download failed: HTTP ${res.status}`);
  return await res.text();
}

async function cmdInstallGlobal() {
  const destBase = userSchemasDir();
  for (const name of SCHEMA_NAMES) {
    const src = path.join(SCHEMAS_SRC, name);
    if (!fs.existsSync(src)) {
      console.error(`Schema bundle not found: ${src}`);
      process.exit(1);
    }
    copySchemaDir(name, destBase, true);
    console.log(`Installed schema: ${name} -> ${path.join(destBase, name)}`);
  }
  console.log("\nVerify with: openspec schema which --all");
  console.log(
    "Use in any project: set 'schema: team-workflow' in openspec/config.yaml,"
  );
  console.log("or create a project bootstrap change with --schema team-project.");
}

async function cmdInit(projectPath, tools) {
  checkOpenspec();
  if (!projectPath) projectPath = process.cwd();
  fs.mkdirSync(projectPath, { recursive: true });

  console.log(`[1/6] openspec init --tools ${tools}`);
  if (run("openspec", ["init", "--tools", tools], { cwd: projectPath }) !== 0) {
    process.exit(1);
  }

  console.log("[2/6] Install schemas (project-local)");
  const projSchemas = path.join(projectPath, "openspec", "schemas");
  for (const name of SCHEMA_NAMES) copySchemaDir(name, projSchemas, false);

  console.log("[3/6] Write openspec/config.yaml");
  const cfgContent = fs.readFileSync(CONFIG_TEMPLATE, "utf8");
  fs.writeFileSync(path.join(projectPath, "openspec", "config.yaml"), cfgContent);
  console.log(`  + ${path.join(projectPath, "openspec", "config.yaml")}`);

  console.log("[4/6] Download dev standards");
  const guidesDir = path.join(projectPath, "docs", "guides");
  fs.mkdirSync(guidesDir, { recursive: true });
  const downloaded = await download(DEV_STANDARDS_URL);
  const wrapper = fs.readFileSync(STANDARDS_WRAPPER, "utf8");
  const final = wrapper.replace("{{CONTENT}}", downloaded);
  const standardsFile = path.join(guidesDir, "\u5F00\u53D1\u89C4\u8303.md");
  fs.writeFileSync(standardsFile, final);
  console.log(`  + ${standardsFile} (downloaded)`);

  console.log("[5/6] Create project bootstrap change (schema: team-project)");
  const bootstrapDir = path.join(projectPath, "openspec", "changes", "project-bootstrap");
  if (fs.existsSync(bootstrapDir)) {
    console.log("  already exists, skip: openspec/changes/project-bootstrap");
  } else {
    if (
      run("openspec", ["new", "change", "project-bootstrap", "--schema", "team-project"], {
        cwd: projectPath,
      }) !== 0
    ) {
      process.exit(1);
    }
  }

  console.log("[6/6] Validate schemas");
  run("openspec", ["schema", "validate", "team-workflow"], { cwd: projectPath });
  run("openspec", ["schema", "validate", "team-project"], { cwd: projectPath });

  console.log("\nDone. Next steps:");
  console.log("  1) Generate project-level documents (requirements -> tech-stack -> roadmap -> specs):");
  console.log("     Codex:  $openspec-propose project-bootstrap");
  console.log("     Claude: /opsx:propose project-bootstrap");
  console.log("     Trae:   /opsx-propose project-bootstrap");
  console.log("  2) Review the artifacts, then archive:");
  console.log("     $openspec-archive-change project-bootstrap");
  console.log("  3) Feature work then uses team-workflow automatically:");
  console.log("     $openspec-propose 'your feature idea'");
}

function printHelp() {
  console.log(`team-workflow v${require(path.join(PKG_ROOT, "package.json")).version}`);
  console.log("");
  console.log("Usage: team-workflow <command> [options]");
  console.log("");
  console.log("Commands:");
  console.log("  install-global                 Install schemas machine-wide (user-level)");
  console.log("  init [path] [--tools tools]    One-key init of a new project (default tools: codex,claude,trae)");
  console.log("  --version                      Show version");
  console.log("  --help                         Show this help");
}

async function main() {
  const args = process.argv.slice(2);
  const cmd = args[0];
  if (!cmd || cmd === "--help" || cmd === "-h") return printHelp();
  if (cmd === "--version" || cmd === "-v") {
    console.log(require(path.join(PKG_ROOT, "package.json")).version);
    return;
  }
  if (cmd === "install-global") return cmdInstallGlobal();
  if (cmd === "init") {
    const toolsIdx = args.indexOf("--tools");
    const tools = toolsIdx >= 0 ? args[toolsIdx + 1] : "codex,claude,trae";
    const projectPath = args.find((a, i) => i > 0 && a !== "--tools" && a !== tools);
    return cmdInit(projectPath, tools);
  }
  console.error(`Unknown command: ${cmd}`);
  printHelp();
  process.exit(1);
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
