#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

export const SITE_FILES = Object.freeze([
  "index.html",
  "styles.css",
  "site-logic.js",
  "app.js",
  "assets/logo.png",
  "assets/background-curves.svg",
  "assets/background-pattern.svg",
]);

export const OFFICIAL_CSV_FILES = Object.freeze([
  "Participation.csv",
  "ExcellenceEmployees.csv",
  "ExcellenceNonEmployees.csv",
]);

export const TESTING_CSV_FILE = "Testing.csv";

export const REGISTRY_CSV_FILES = Object.freeze([
  ...OFFICIAL_CSV_FILES,
  TESTING_CSV_FILE,
]);

function listRelativeFiles(directory, prefix = "") {
  const entries = fs.readdirSync(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const relativeName = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      files.push(
        ...listRelativeFiles(path.join(directory, entry.name), relativeName)
      );
    } else {
      files.push(relativeName);
    }
  }
  return files;
}

export function stageSite(sourceDir, csvDir, outDir) {
  const source = path.resolve(sourceDir);
  const csvSource = path.resolve(csvDir);
  const output = path.resolve(outDir);

  if (output === source || output === csvSource) {
    throw new Error("Output directory must differ from the source directory.");
  }

  const siteSources = SITE_FILES.map((name) => ({
    name,
    from: path.join(source, name),
  }));
  const csvSources = REGISTRY_CSV_FILES.map((name) => ({
    name,
    from: path.join(csvSource, name),
  }));

  for (const file of [...siteSources, ...csvSources]) {
    if (!fs.existsSync(file.from) || !fs.statSync(file.from).isFile()) {
      throw new Error(`Required publish file is missing: ${file.name}`);
    }
  }

  fs.rmSync(output, { recursive: true, force: true });
  fs.mkdirSync(output, { recursive: true });

  for (const file of [...siteSources, ...csvSources]) {
    const destination = path.join(output, file.name);
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.copyFileSync(file.from, destination);
  }

  const published = listRelativeFiles(output).sort();
  const expected = [...SITE_FILES, ...REGISTRY_CSV_FILES].sort();
  if (
    published.length !== expected.length ||
    published.some((name, index) => name !== expected[index])
  ) {
    throw new Error(
      `Published file set is unexpected: ${published.join(", ")}`
    );
  }
  return published;
}

function parseArgs(argv) {
  const options = {
    source: process.cwd(),
    csvDir: null,
    out: "_site",
  };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--source" || arg === "--csv-dir" || arg === "--out") {
      const value = argv[index + 1];
      if (!value) {
        throw new Error(`Missing value for ${arg}.`);
      }
      index += 1;
      if (arg === "--source") {
        options.source = value;
      } else if (arg === "--csv-dir") {
        options.csvDir = value;
      } else {
        options.out = value;
      }
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  if (!options.csvDir) {
    options.csvDir = options.source;
  }
  return options;
}

function main() {
  try {
    const options = parseArgs(process.argv.slice(2));
    const published = stageSite(
      options.source,
      options.csvDir,
      options.out
    );
    console.log(
      `Staged ${published.length} publish file(s) in ${path.resolve(
        options.out
      )}: ${published.join(", ")}.`
    );
  } catch (error) {
    console.error(String(error && error.message ? error.message : error));
    process.exitCode = 1;
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
  main();
}
