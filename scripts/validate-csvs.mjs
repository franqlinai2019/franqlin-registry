#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);
const logic = require("../site-logic.js");

export const OFFICIAL_FILES = Object.freeze([
  Object.freeze({ group: "PART", fileName: "Participation.csv" }),
  Object.freeze({ group: "EMP", fileName: "ExcellenceEmployees.csv" }),
  Object.freeze({ group: "HON", fileName: "ExcellenceNonEmployees.csv" }),
]);

export const TESTING_FILE = "Testing.csv";
const TESTING_GROUPS = Object.freeze(["PART", "EMP", "HON"]);

export function isValidIsoDate(value) {
  if (typeof value !== "string") {
    return false;
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) {
    return false;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1) {
    return false;
  }
  const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysInMonth = [
    31,
    leapYear ? 29 : 28,
    31,
    30,
    31,
    30,
    31,
    31,
    30,
    31,
    30,
    31,
  ];
  return day <= daysInMonth[month - 1];
}

export function isValidUtcTimestamp(value) {
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2}):(\d{2})Z$/.exec(
    typeof value === "string" ? value : ""
  );
  if (!match) {
    return false;
  }
  if (!isValidIsoDate(match[1])) {
    return false;
  }
  const hour = Number(match[2]);
  const minute = Number(match[3]);
  const second = Number(match[4]);
  return hour <= 23 && minute <= 59 && second <= 59;
}

function columnIndexes(header) {
  const indexes = {};
  header.forEach((name, index) => {
    indexes[name] = index;
  });
  return indexes;
}

export function validateOfficialCsvText(
  fileName,
  csvText,
  seenIds = new Set()
) {
  const spec = OFFICIAL_FILES.find((item) => item.fileName === fileName);
  const errors = [];
  if (!spec) {
    return {
      errors: [`${fileName}: not an official registry file.`],
      rowCount: 0,
    };
  }
  const expectedHeader = logic.OFFICIAL_HEADERS[spec.group];
  const idPattern = logic.OFFICIAL_ID_PATTERNS[spec.group];

  let rows;
  try {
    rows = logic.parseCsv(csvText);
  } catch (error) {
    return {
      errors: [
        `${fileName}: CSV could not be parsed: ${String(
          error && error.message ? error.message : error
        )}`,
      ],
      rowCount: 0,
    };
  }

  if (rows.length === 0) {
    return {
      errors: [`${fileName}: exact header row is missing.`],
      rowCount: 0,
    };
  }
  if (!logic.headersMatch(rows[0], expectedHeader)) {
    return {
      errors: [
        `${fileName}: header must exactly match: ${expectedHeader.join(",")}`,
      ],
      rowCount: 0,
    };
  }

  const indexes = columnIndexes(expectedHeader);
  const dataRows = rows.slice(1);
  dataRows.forEach((row, rowIndex) => {
    const rowNumber = rowIndex + 2;
    const prefix = `${fileName}: row ${rowNumber}`;
    if (
      !Array.isArray(row) ||
      row.length !== expectedHeader.length
    ) {
      errors.push(
        `${prefix}: expected ${expectedHeader.length} columns, found ${row.length}.`
      );
      return;
    }

    const rawId = row[indexes.certificate_id];
    const id = rawId.trim();
    if (!id) {
      errors.push(`${prefix}: certificate_id is required.`);
    } else if (id.startsWith("TEST-")) {
      errors.push(
        `${prefix}: TEST- IDs are not allowed in official files (${rawId}).`
      );
    } else if (!idPattern.test(rawId)) {
      errors.push(
        `${prefix}: certificate_id "${rawId}" must use code ${spec.group} in ${fileName} (FTS-YYYY-${spec.group}-NNNNNN).`
      );
    }
    if (id) {
      if (seenIds.has(id)) {
        errors.push(`${prefix}: duplicate certificate_id "${id}".`);
      } else {
        seenIds.add(id);
      }
    }

    const status = row[indexes.status];
    if (!logic.ALLOWED_STATUSES.includes(status)) {
      errors.push(
        `${prefix}: status "${status}" is not allowed (expected VALID, REVOKED, RESERVED or VOID).`
      );
    }

    const issueDate = row[indexes.issue_date];
    if (!issueDate) {
      errors.push(`${prefix}: issue_date is required.`);
    } else if (!isValidIsoDate(issueDate)) {
      errors.push(
        `${prefix}: issue_date "${issueDate}" is not a valid YYYY-MM-DD date.`
      );
    }

    const revokedOn = row[indexes.revoked_on];
    if (revokedOn && !isValidIsoDate(revokedOn)) {
      errors.push(
        `${prefix}: revoked_on "${revokedOn}" is not a valid YYYY-MM-DD date.`
      );
    }

    const createdAt = row[indexes.created_at_utc];
    if (createdAt && !isValidUtcTimestamp(createdAt)) {
      errors.push(
        `${prefix}: created_at_utc "${createdAt}" is not a valid ISO 8601 UTC timestamp.`
      );
    }
  });

  return { errors, rowCount: dataRows.length };
}

export function validateTestingCsvText(csvText) {
  const errors = [];
  let rows;
  try {
    rows = logic.parseCsv(csvText);
  } catch (error) {
    return {
      errors: [
        `${TESTING_FILE}: CSV could not be parsed: ${String(
          error && error.message ? error.message : error
        )}`,
      ],
      rowCount: 0,
    };
  }

  const expectedHeader = logic.TESTING_HEADER;
  if (rows.length === 0) {
    return {
      errors: [`${TESTING_FILE}: exact header row is missing.`],
      rowCount: 0,
    };
  }
  if (!logic.headersMatch(rows[0], expectedHeader)) {
    return {
      errors: [
        `${TESTING_FILE}: header must exactly match: ${expectedHeader.join(",")}`,
      ],
      rowCount: 0,
    };
  }

  const indexes = columnIndexes(expectedHeader);
  const seenIds = new Set();
  const dataRows = rows.slice(1);
  dataRows.forEach((row, rowIndex) => {
    const rowNumber = rowIndex + 2;
    const prefix = `${TESTING_FILE}: row ${rowNumber}`;
    if (!Array.isArray(row) || row.length !== expectedHeader.length) {
      errors.push(
        `${prefix}: expected ${expectedHeader.length} columns, found ${row.length}.`
      );
      return;
    }

    const rawId = row[indexes.certificate_id];
    const id = String(rawId || "").trim();
    const idMatch = logic.TEST_ID_PATTERN.exec(id);
    if (!id) {
      errors.push(`${prefix}: certificate_id is required.`);
    } else if (!idMatch) {
      errors.push(
        `${prefix}: certificate_id "${rawId}" must use format TEST-FTS-YYYY-(PART|EMP|HON)-XXXXXX.`
      );
    }
    if (id) {
      if (seenIds.has(id)) {
        errors.push(`${prefix}: duplicate certificate_id "${id}".`);
      } else {
        seenIds.add(id);
      }
    }

    const group = row[indexes.group];
    if (!TESTING_GROUPS.includes(group)) {
      errors.push(
        `${prefix}: group "${group}" is not allowed (expected PART, EMP or HON).`
      );
    } else if (idMatch && idMatch[1] !== group) {
      errors.push(
        `${prefix}: group "${group}" does not match certificate_id "${id}".`
      );
    }

    const status = row[indexes.status];
    if (!logic.ALLOWED_STATUSES.includes(status)) {
      errors.push(
        `${prefix}: status "${status}" is not allowed (expected VALID, REVOKED, RESERVED or VOID).`
      );
    }

    const issueDate = row[indexes.issue_date];
    if (!issueDate) {
      errors.push(`${prefix}: issue_date is required.`);
    } else if (!isValidIsoDate(issueDate)) {
      errors.push(
        `${prefix}: issue_date "${issueDate}" is not a valid YYYY-MM-DD date.`
      );
    }

    const createdAt = row[indexes.created_at_utc];
    if (createdAt && !isValidUtcTimestamp(createdAt)) {
      errors.push(
        `${prefix}: created_at_utc "${createdAt}" is not a valid ISO 8601 UTC timestamp.`
      );
    }
  });

  return { errors, rowCount: dataRows.length };
}

export function validateOfficialFiles(directory) {
  const root = path.resolve(directory);
  const errors = [];
  const seenIds = new Set();
  let totalRows = 0;

  for (const spec of OFFICIAL_FILES) {
    const filePath = path.join(root, spec.fileName);
    let text;
    try {
      text = fs.readFileSync(filePath, "utf8");
    } catch (error) {
      errors.push(
        `${spec.fileName}: could not be read (${error && error.code ? error.code : "read error"}).`
      );
      continue;
    }
    const result = validateOfficialCsvText(spec.fileName, text, seenIds);
    totalRows += result.rowCount;
    errors.push(...result.errors);
  }

  return { ok: errors.length === 0, errors, totalRows };
}

export function validateTestingFile(directory) {
  const filePath = path.join(path.resolve(directory), TESTING_FILE);
  let text;
  try {
    text = fs.readFileSync(filePath, "utf8");
  } catch (error) {
    return {
      errors: [
        `${TESTING_FILE}: could not be read (${error && error.code ? error.code : "read error"}).`,
      ],
      rowCount: 0,
    };
  }
  return validateTestingCsvText(text);
}

export function validateRegistryFiles(directory) {
  const official = validateOfficialFiles(directory);
  const testing = validateTestingFile(directory);
  const errors = [...official.errors, ...testing.errors];
  return {
    ok: errors.length === 0,
    errors,
    totalRows: official.totalRows + testing.rowCount,
    officialRows: official.totalRows,
    testingRows: testing.rowCount,
  };
}

function main() {
  const directory = process.argv[2] ? process.argv[2] : process.cwd();
  const result = validateRegistryFiles(directory);
  if (!result.ok) {
    for (const error of result.errors) {
      console.error(error);
    }
    console.error(
      `CSV validation failed with ${result.errors.length} error(s).`
    );
    process.exitCode = 1;
    return;
  }
  console.log(
    `Validated 3 official CSV files and ${TESTING_FILE} (${result.totalRows} data row(s)) in ${path.resolve(directory)}.`
  );
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
  main();
}
