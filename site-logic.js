(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.FranqlinSiteLogic = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var OFFICIAL_FILES = Object.freeze({
    PART: "Participation.csv",
    EMP: "ExcellenceEmployees.csv",
    HON: "ExcellenceNonEmployees.csv",
  });

  var OFFICIAL_HEADERS = Object.freeze({
    PART: Object.freeze([
      "certificate_id",
      "recipient_name",
      "programme_name",
      "issue_date",
      "status",
      "revoked_on",
      "template_version",
      "issue_ref",
      "created_at_utc",
    ]),
    EMP: Object.freeze([
      "certificate_id",
      "recipient_name",
      "designation",
      "department",
      "issue_date",
      "status",
      "revoked_on",
      "template_version",
      "issue_ref",
      "created_at_utc",
    ]),
    HON: Object.freeze([
      "certificate_id",
      "recipient_name",
      "designation",
      "place_or_department",
      "issue_date",
      "status",
      "revoked_on",
      "template_version",
      "issue_ref",
      "created_at_utc",
    ]),
  });

  var OFFICIAL_ID_PATTERNS = Object.freeze({
    PART: /^FTS-\d{4}-PART-\d{6}$/,
    EMP: /^FTS-\d{4}-EMP-\d{6}$/,
    HON: /^FTS-\d{4}-HON-\d{6}$/,
  });

  var TESTING_FILE = "Testing.csv";

  var TESTING_HEADER = Object.freeze([
    "certificate_id",
    "group",
    "recipient_name",
    "designation",
    "place_or_department",
    "programme_name",
    "issue_date",
    "status",
    "template_version",
    "issue_ref",
    "created_at_utc",
  ]);

  var TEST_ID_PATTERN =
    /^TEST-FTS-\d{4}-(PART|EMP|HON)-[A-HJ-NP-Z2-9]{6}$/;

  var TESTING_COLUMN_INDEX = Object.freeze({
    certificate_id: 0,
    group: 1,
    recipient_name: 2,
    designation: 3,
    place_or_department: 4,
    programme_name: 5,
    issue_date: 6,
    status: 7,
    template_version: 8,
    issue_ref: 9,
    created_at_utc: 10,
  });

  var CERTIFICATE_TYPE_LABELS = Object.freeze({
    PART: "Participation",
    EMP: "Employee",
    HON: "Honored Personnel Certificate",
  });

  var ALLOWED_STATUSES = Object.freeze([
    "VALID",
    "REVOKED",
    "RESERVED",
    "VOID",
  ]);

  var TEST_VERIFICATION_STATUS_LABELS = Object.freeze({
    VALID: "VALID",
    REVOKED: "REVOKED",
    VOID: "VOID",
    RESERVED: "NOT YET VALID",
  });

  var TEST_STATUS_PRESENTATION = Object.freeze({
    VALID: Object.freeze({
      title: "Test certificate, valid",
      message:
        "This is a test certificate for system testing. It is not an official FRANQLIN certificate.",
    }),
    REVOKED: Object.freeze({
      title: "Test certificate, revoked",
      message:
        "This test certificate has been revoked. It is not an official FRANQLIN certificate.",
    }),
    VOID: Object.freeze({
      title: "Test certificate, void",
      message:
        "This test certificate is void. It is not an official FRANQLIN certificate.",
    }),
    RESERVED: Object.freeze({
      title: "Test certificate, not yet valid",
      message:
        "This test certificate is not yet valid. It is not an official FRANQLIN certificate.",
    }),
  });

  var COLUMN_INDEX = Object.freeze({
    PART: Object.freeze({
      certificate_id: 0,
      recipient_name: 1,
      programme_name: 2,
      issue_date: 3,
      status: 4,
      revoked_on: 5,
      template_version: 6,
      issue_ref: 7,
      created_at_utc: 8,
    }),
    EMP: Object.freeze({
      certificate_id: 0,
      recipient_name: 1,
      designation: 2,
      department: 3,
      issue_date: 4,
      status: 5,
      revoked_on: 6,
      template_version: 7,
      issue_ref: 8,
      created_at_utc: 9,
    }),
    HON: Object.freeze({
      certificate_id: 0,
      recipient_name: 1,
      designation: 2,
      place_or_department: 3,
      issue_date: 4,
      status: 5,
      revoked_on: 6,
      template_version: 7,
      issue_ref: 8,
      created_at_utc: 9,
    }),
  });

  var MALFORMED_MESSAGE =
    "Invalid certificate ID format. Enter the full ID printed on the certificate.";

  function normalizeId(rawId) {
    return String(rawId === null || rawId === undefined ? "" : rawId)
      .trim()
      .toUpperCase();
  }

  function classifyId(rawId) {
    var id = normalizeId(rawId);
    if (!id) {
      return { kind: "malformed", id: id, message: MALFORMED_MESSAGE };
    }
    if (id.indexOf("TEST-") === 0) {
      var test = TEST_ID_PATTERN.exec(id);
      if (!test) {
        return { kind: "malformed", id: id, message: MALFORMED_MESSAGE };
      }
      return {
        kind: "test",
        id: id,
        group: test[1],
        fileName: TESTING_FILE,
        certificateType: CERTIFICATE_TYPE_LABELS[test[1]],
      };
    }
    var official = /^FTS-\d{4}-(PART|EMP|HON)-\d{6}$/.exec(id);
    if (!official) {
      return { kind: "malformed", id: id, message: MALFORMED_MESSAGE };
    }
    var group = official[1];
    return {
      kind: "official",
      id: id,
      group: group,
      fileName: OFFICIAL_FILES[group],
      certificateType: CERTIFICATE_TYPE_LABELS[group],
    };
  }

  // Small RFC 4180-style parser: quoted commas, doubled quotes, embedded
  // newlines, UTF-8 BOM and CRLF line endings are handled.
  function parseCsv(input) {
    if (typeof input !== "string") {
      throw new TypeError("CSV text must be a string.");
    }
    var text =
      input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;
    var rows = [];
    var row = [];
    var field = "";
    var inQuotes = false;
    var rowStarted = false;
    var index = 0;
    var length = text.length;

    while (index < length) {
      var character = text.charAt(index);

      if (inQuotes) {
        if (character === '"') {
          if (index + 1 < length && text.charAt(index + 1) === '"') {
            field += '"';
            index += 2;
            continue;
          }
          inQuotes = false;
          index += 1;
          continue;
        }
        field += character;
        index += 1;
        continue;
      }

      if (character === '"' && field.length === 0) {
        inQuotes = true;
        rowStarted = true;
        index += 1;
        continue;
      }

      if (character === ",") {
        row.push(field);
        field = "";
        rowStarted = true;
        index += 1;
        continue;
      }

      if (character === "\r" || character === "\n") {
        if (
          character === "\r" &&
          index + 1 < length &&
          text.charAt(index + 1) === "\n"
        ) {
          index += 2;
        } else {
          index += 1;
        }
        if (rowStarted || field.length > 0 || row.length > 0) {
          row.push(field);
          rows.push(row);
          row = [];
          field = "";
          rowStarted = false;
        }
        continue;
      }

      field += character;
      rowStarted = true;
      index += 1;
    }

    if (inQuotes) {
      throw new Error("Unterminated quoted field in CSV.");
    }

    if (rowStarted || field.length > 0 || row.length > 0) {
      row.push(field);
      rows.push(row);
    }

    return rows;
  }

  function headersMatch(actual, expected) {
    if (!Array.isArray(actual) || !Array.isArray(expected)) {
      return false;
    }
    if (actual.length !== expected.length) {
      return false;
    }
    for (var index = 0; index < expected.length; index += 1) {
      if (actual[index] !== expected[index]) {
        return false;
      }
    }
    return true;
  }

  function notFoundResult() {
    return {
      state: "not_found",
      title: "NOT FOUND",
      message: "NOT FOUND",
    };
  }

  function unavailableResult() {
    return {
      state: "unavailable",
      title: "Unable to verify right now",
      message: "Unable to verify right now. Please try again later.",
    };
  }

  function evaluateOfficialCsv(classified, csvText) {
    if (typeof csvText !== "string") {
      return unavailableResult();
    }
    var rows;
    try {
      rows = parseCsv(csvText);
    } catch (_error) {
      return unavailableResult();
    }
    var expectedHeader = OFFICIAL_HEADERS[classified.group];
    if (!expectedHeader || rows.length === 0) {
      return unavailableResult();
    }
    if (!headersMatch(rows[0], expectedHeader)) {
      return unavailableResult();
    }

    var dataRows = rows.slice(1);
    var seenIds = new Set();
    var expectedIdPattern = OFFICIAL_ID_PATTERNS[classified.group];
    for (var index = 0; index < dataRows.length; index += 1) {
      var dataRow = dataRows[index];
      if (!Array.isArray(dataRow) || dataRow.length !== expectedHeader.length) {
        return unavailableResult();
      }
      var rowId = normalizeId(dataRow[0]);
      if (!rowId || !expectedIdPattern.test(rowId)) {
        return unavailableResult();
      }
      if (seenIds.has(rowId)) {
        return unavailableResult();
      }
      seenIds.add(rowId);
    }

    var matchingRow = null;
    for (var rowIndex = 0; rowIndex < dataRows.length; rowIndex += 1) {
      if (normalizeId(dataRows[rowIndex][0]) === classified.id) {
        matchingRow = dataRows[rowIndex];
        break;
      }
    }
    if (!matchingRow) {
      return notFoundResult();
    }

    var columns = COLUMN_INDEX[classified.group];
    var status = String(matchingRow[columns.status] || "").trim();
    if (status === "RESERVED" || status === "VOID") {
      return notFoundResult();
    }
    if (status === "REVOKED") {
      return {
        state: "revoked",
        isOfficial: true,
        source: OFFICIAL_FILES[classified.group],
        group: classified.group,
        id: String(matchingRow[columns.certificate_id]).trim(),
        name: String(matchingRow[columns.recipient_name] || ""),
        certificateType: CERTIFICATE_TYPE_LABELS[classified.group],
        issueDate: String(matchingRow[columns.issue_date] || ""),
        revokedOn: String(matchingRow[columns.revoked_on] || ""),
        status: "REVOKED",
        title: "Revoked",
        message: "This certificate has been revoked.",
      };
    }
    if (status !== "VALID") {
      return unavailableResult();
    }

    var isParticipation = classified.group === "PART";
    return {
      state: "valid",
      isOfficial: true,
      source: OFFICIAL_FILES[classified.group],
      group: classified.group,
      id: String(matchingRow[columns.certificate_id]).trim(),
      name: String(matchingRow[columns.recipient_name] || ""),
      certificateType: CERTIFICATE_TYPE_LABELS[classified.group],
      designation: isParticipation
        ? ""
        : String(matchingRow[columns.designation] || ""),
      programme: isParticipation
        ? String(matchingRow[columns.programme_name] || "")
        : "",
      issueDate: String(matchingRow[columns.issue_date] || ""),
      status: "VALID",
      title: "Valid certificate",
      prompt: "Please check the name matches the certificate.",
    };
  }

  function evaluateTestingCsv(classified, csvText) {
    if (typeof csvText !== "string") {
      return unavailableResult();
    }
    var rows;
    try {
      rows = parseCsv(csvText);
    } catch (_error) {
      return unavailableResult();
    }
    if (rows.length === 0 || !headersMatch(rows[0], TESTING_HEADER)) {
      return unavailableResult();
    }

    var dataRows = rows.slice(1);
    var seenIds = new Set();
    for (var index = 0; index < dataRows.length; index += 1) {
      var dataRow = dataRows[index];
      if (!Array.isArray(dataRow) || dataRow.length !== TESTING_HEADER.length) {
        return unavailableResult();
      }
      var rowId = normalizeId(dataRow[TESTING_COLUMN_INDEX.certificate_id]);
      if (!rowId || seenIds.has(rowId)) {
        return unavailableResult();
      }
      var idMatch = TEST_ID_PATTERN.exec(rowId);
      var rowGroup = String(
        dataRow[TESTING_COLUMN_INDEX.group] || ""
      ).trim();
      var rowStatus = String(
        dataRow[TESTING_COLUMN_INDEX.status] || ""
      ).trim();
      if (
        !idMatch ||
        !Object.prototype.hasOwnProperty.call(
          CERTIFICATE_TYPE_LABELS,
          rowGroup
        ) ||
        idMatch[1] !== rowGroup ||
        ALLOWED_STATUSES.indexOf(rowStatus) === -1
      ) {
        return unavailableResult();
      }
      seenIds.add(rowId);
    }

    var matchingRow = null;
    for (var rowIndex = 0; rowIndex < dataRows.length; rowIndex += 1) {
      if (
        normalizeId(
          dataRows[rowIndex][TESTING_COLUMN_INDEX.certificate_id]
        ) === classified.id
      ) {
        matchingRow = dataRows[rowIndex];
        break;
      }
    }
    if (!matchingRow) {
      return notFoundResult();
    }

    var columns = TESTING_COLUMN_INDEX;
    var group = String(matchingRow[columns.group] || "").trim();
    var status = String(matchingRow[columns.status] || "").trim();
    var verificationStatus = TEST_VERIFICATION_STATUS_LABELS[status];
    var isParticipation = group === "PART";
    var details = {
      state: "test",
      isOfficial: false,
      source: TESTING_FILE,
      certificateKind: "Test certificate",
      group: group,
      id: String(matchingRow[columns.certificate_id]).trim(),
      name: String(matchingRow[columns.recipient_name] || ""),
      certificateType: CERTIFICATE_TYPE_LABELS[group],
      designation: isParticipation
        ? ""
        : String(matchingRow[columns.designation] || ""),
      programme: isParticipation
        ? String(matchingRow[columns.programme_name] || "")
        : "",
      issueDate: String(matchingRow[columns.issue_date] || ""),
      status: status,
      verificationStatus: verificationStatus,
      statusLabel: "TEST CERTIFICATE \u2014 " + verificationStatus,
    };
    var presentation = TEST_STATUS_PRESENTATION[status];
    if (!presentation) {
      return unavailableResult();
    }
    Object.assign(details, {
      title: presentation.title,
      message: presentation.message,
    });
    if (status === "VALID") {
      details.prompt = "Please check the name matches the certificate.";
    }
    return details;
  }

  async function lookupCertificate(rawId, loadCsv) {
    var classified = classifyId(rawId);
    if (classified.kind === "malformed") {
      return {
        state: "malformed",
        id: classified.id,
        title: "Invalid certificate ID",
        message: classified.message,
      };
    }
    if (typeof loadCsv !== "function") {
      return unavailableResult();
    }
    var csvText;
    try {
      csvText = await loadCsv(classified.fileName, classified);
    } catch (_error) {
      return unavailableResult();
    }
    if (typeof csvText !== "string") {
      return unavailableResult();
    }
    if (classified.kind === "test") {
      return evaluateTestingCsv(classified, csvText);
    }
    return evaluateOfficialCsv(classified, csvText);
  }

  return {
    OFFICIAL_FILES: OFFICIAL_FILES,
    OFFICIAL_HEADERS: OFFICIAL_HEADERS,
    OFFICIAL_ID_PATTERNS: OFFICIAL_ID_PATTERNS,
    TESTING_FILE: TESTING_FILE,
    TESTING_HEADER: TESTING_HEADER,
    TEST_ID_PATTERN: TEST_ID_PATTERN,
    CERTIFICATE_TYPE_LABELS: CERTIFICATE_TYPE_LABELS,
    ALLOWED_STATUSES: ALLOWED_STATUSES,
    TEST_VERIFICATION_STATUS_LABELS: TEST_VERIFICATION_STATUS_LABELS,
    COLUMN_INDEX: COLUMN_INDEX,
    TESTING_COLUMN_INDEX: TESTING_COLUMN_INDEX,
    MALFORMED_MESSAGE: MALFORMED_MESSAGE,
    normalizeId: normalizeId,
    classifyId: classifyId,
    parseCsv: parseCsv,
    headersMatch: headersMatch,
    evaluateOfficialCsv: evaluateOfficialCsv,
    evaluateTestingCsv: evaluateTestingCsv,
    lookupCertificate: lookupCertificate,
  };
});
