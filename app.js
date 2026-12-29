(function () {
  "use strict";

  var yearElement = document.getElementById("copyright-year");
  if (yearElement) {
    yearElement.textContent = String(new Date().getFullYear());
  }

  var logic = window.FranqlinSiteLogic;
  var form = document.getElementById("verify-form");
  var input = document.getElementById("certificate-id");
  var button = document.getElementById("verify-button");
  var resultBox = document.getElementById("result");
  var requestCounter = 0;
  var latestRequest = 0;

  if (!logic || !form || !input || !button || !resultBox) {
    return;
  }

  var REGISTRY_FILE_NAMES = Object.keys(logic.OFFICIAL_FILES)
    .map(function (key) {
      return logic.OFFICIAL_FILES[key];
    })
    .concat([logic.TESTING_FILE]);

  var STATE_BADGES = {
    valid: "VALID",
    revoked: "REVOKED",
    not_found: "NOT FOUND",
    test: "TEST CERTIFICATE",
    malformed: "INVALID ID",
    unavailable: "UNAVAILABLE",
  };

  function loadRegistryCsv(fileName) {
    if (REGISTRY_FILE_NAMES.indexOf(fileName) === -1) {
      return Promise.reject(new Error("Unsupported registry file."));
    }
    requestCounter += 1;
    var url =
      encodeURIComponent(fileName) +
      "?v=" +
      Date.now() +
      "-" +
      requestCounter;
    return fetch(url, {
      cache: "no-store",
      credentials: "omit",
      referrerPolicy: "no-referrer",
    })
      .then(function (response) {
        if (!response.ok) {
          throw new Error("Registry file could not be loaded.");
        }
        return response.text();
      })
      .catch(function () {
        throw new Error("Registry file could not be loaded.");
      });
  }

  function clearElement(element) {
    while (element.firstChild) {
      element.removeChild(element.firstChild);
    }
  }

  function appendTextElement(parent, tagName, className, text) {
    var element = document.createElement(tagName);
    if (className) {
      element.className = className;
    }
    element.textContent = text;
    parent.appendChild(element);
    return element;
  }

  function appendDetail(list, label, value) {
    var row = document.createElement("div");
    row.className = "details__row";
    appendTextElement(row, "dt", "", label);
    var text =
      value === null || value === undefined || value === ""
        ? "Not provided"
        : String(value);
    appendTextElement(row, "dd", "", text);
    list.appendChild(row);
  }

  function appendDetails(parent, entries) {
    if (!entries.length) {
      return;
    }
    var list = document.createElement("dl");
    list.className = "details";
    entries.forEach(function (entry) {
      appendDetail(list, entry[0], entry[1]);
    });
    parent.appendChild(list);
  }

  function formatCheckedOn(date) {
    var formatted;
    try {
      formatted = date.toLocaleString(undefined, {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        timeZoneName: "short",
      });
    } catch (_error) {
      formatted = date.toLocaleString();
    }
    return "Checked on " + formatted;
  }

  function appendChecked(parent, date) {
    appendTextElement(
      parent,
      "p",
      "result__checked",
      formatCheckedOn(date)
    );
  }

  function appendStatus(parent, text) {
    appendTextElement(parent, "p", "result__status", text);
  }

  function renderLoading() {
    resultBox.className = "result result--loading";
    resultBox.hidden = false;
    clearElement(resultBox);
    appendStatus(resultBox, "CHECKING");
    appendTextElement(
      resultBox,
      "h2",
      "result__title",
      "Checking certificate\u2026"
    );
    appendTextElement(
      resultBox,
      "p",
      "result__message",
      "Looking up the registry."
    );
  }

  function renderResult(result) {
    var state = String(result.state || "unavailable");
    var stateClass = state.replace(/_/g, "-");
    resultBox.className = "result result--" + stateClass;
    resultBox.hidden = false;
    clearElement(resultBox);

    var badgeText =
      state === "test" && result.statusLabel
        ? String(result.statusLabel)
        : STATE_BADGES[state] || "UNAVAILABLE";
    appendStatus(resultBox, badgeText);

    var title = String(result.title || "");
    if (state !== "valid" && title && title.toUpperCase() !== badgeText) {
      appendTextElement(resultBox, "h2", "result__title", title);
    }

    if (result.message && result.message !== title) {
      appendTextElement(
        resultBox,
        "p",
        "result__message",
        String(result.message)
      );
    }

    if (state === "valid") {
      var validDetails = [
        ["Certificate ID", result.id],
        ["Name", result.name],
        ["Certificate type", result.certificateType],
      ];
      if (result.group === "PART") {
        validDetails.push(["Programme", result.programme]);
      } else {
        validDetails.push(["Designation", result.designation]);
      }
      validDetails.push(["Issue date", result.issueDate]);
      validDetails.push(["Status", result.status]);
      appendDetails(resultBox, validDetails);
      appendTextElement(
        resultBox,
        "p",
        "note result__prompt",
        String(result.prompt || "Please check the name matches the certificate.")
      );
    } else if (state === "test") {
      var testDetails = [
        ["Certificate ID", result.id],
        ["Name", result.name],
        ["Certificate type", "Test certificate"],
        ["Certificate category", result.certificateType],
      ];
      if (result.group === "PART") {
        testDetails.push(["Programme", result.programme]);
      } else {
        testDetails.push(["Designation", result.designation]);
      }
      testDetails.push(["Issue date", result.issueDate]);
      testDetails.push([
        "Verification status",
        result.verificationStatus || result.status,
      ]);
      appendDetails(resultBox, testDetails);
      if (result.status === "VALID") {
        appendTextElement(
          resultBox,
          "p",
          "note result__prompt",
          String(
            result.prompt || "Please check the name matches the certificate."
          )
        );
      }
    } else if (state === "revoked") {
      var revokedDetails = [
        ["Certificate ID", result.id],
        ["Name", result.name],
        ["Certificate type", result.certificateType],
        ["Issue date", result.issueDate],
        ["Status", result.status],
      ];
      if (result.revokedOn) {
        revokedDetails.push(["Revoked on", result.revokedOn]);
      }
      appendDetails(resultBox, revokedDetails);
    }

    appendChecked(resultBox, new Date());
  }

  async function performLookup(rawId) {
    latestRequest += 1;
    var requestId = latestRequest;
    button.disabled = true;
    button.textContent = "Checking\u2026";
    renderLoading();

    var result = await logic.lookupCertificate(rawId, loadRegistryCsv);

    if (requestId !== latestRequest) {
      return;
    }
    renderResult(result);
    button.disabled = false;
    button.textContent = "Verify";
  }

  form.addEventListener("submit", function (event) {
    event.preventDefault();
    performLookup(input.value);
  });

  var params = new URLSearchParams(window.location.search);
  if (params.has("id")) {
    var initialId = params.get("id") || "";
    input.value = initialId.trim();
    performLookup(initialId);
  }
})();
