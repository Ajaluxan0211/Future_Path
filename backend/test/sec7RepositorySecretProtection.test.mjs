import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const backendDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repositoryDirectory = path.resolve(backendDirectory, "..");

function checkIgnore(filename) {
  const result = spawnSync("git", ["check-ignore", "-q", "--no-index", "--", filename], {
    cwd: repositoryDirectory,
    encoding: "utf8",
    stdio: ["ignore", "ignore", "ignore"],
  });
  assert.equal(result.error, undefined);
  return result.status;
}

function assertGitCommandSucceeded(result, label) {
  assert.equal(result.error, undefined, `${label} could not be launched`);
  assert.equal(result.signal, null, `${label} was terminated by a signal`);
  assert.equal(result.status, 0, `${label} failed`);
  assert.ok(Buffer.isBuffer(result.stdout), `${label} stdout must be a Buffer`);
  return result.stdout;
}

function assertIntendedPathsTrackable({
  spawn = spawnSync,
  cwd = repositoryDirectory,
} = {}) {
  const pathLists = [
    ["diff", "--name-only", "-z"],
    ["diff", "--cached", "--name-only", "-z"],
    ["ls-files", "--others", "--exclude-standard", "-z"],
  ].map((args) => {
    const result = spawn("git", args, {
      cwd,
      encoding: "buffer",
      stdio: ["ignore", "pipe", "ignore"],
    });
    return assertGitCommandSucceeded(result, `git ${args[0]} path inventory`);
  });

  const intended = pathLists
    .map((value) => value.toString("utf8"))
    .join("")
    .split("\0")
    .filter(Boolean);

  if (intended.length === 0) {
    return { intendedCount: 0, checked: false };
  }

  const ignored = spawn("git", ["check-ignore", "--no-index", "-z", "--stdin"], {
    cwd,
    input: Buffer.from(`${intended.join("\0")}\0`, "utf8"),
    encoding: "buffer",
    stdio: ["pipe", "pipe", "ignore"],
  });
  assert.equal(ignored.error, undefined, "git check-ignore could not be launched");
  assert.equal(ignored.signal, null, "git check-ignore was terminated by a signal");
  assert.equal(ignored.status, 1, "one or more intended paths match ignore rules");
  assert.ok(Buffer.isBuffer(ignored.stdout), "git check-ignore stdout must be a Buffer");
  assert.equal(ignored.stdout.length, 0, "current intended changes must not match ignore rules");

  return { intendedCount: intended.length, checked: true };
}

function mockGitResults(results) {
  const calls = [];
  return {
    calls,
    spawn(command, args, options) {
      calls.push({ command, args, options });
      assert.ok(results.length > 0, "unexpected Git subprocess invocation");
      return results.shift();
    },
  };
}

function gitResult(stdout = Buffer.alloc(0), status = 0, extra = {}) {
  return { error: undefined, signal: null, status, stdout, ...extra };
}

function findPythonRuntime() {
  const candidates = process.platform === "win32"
    ? [["python", []], ["py", ["-3"]], ["python3", []]]
    : [["python3", []], ["python", []]];
  for (const [command, prefix] of candidates) {
    const result = spawnSync(command, [...prefix, "--version"], {
      encoding: "utf8",
      stdio: ["ignore", "ignore", "ignore"],
    });
    if (result.error === undefined && result.signal === null && result.status === 0) {
      return { command, prefix };
    }
  }
  return undefined;
}

function findBashRuntime() {
  const candidates = process.platform === "win32"
    ? [
      path.join(process.env.ProgramFiles ?? "C:\\Program Files", "Git", "bin", "bash.exe"),
      path.join(process.env["ProgramFiles(x86)"] ?? "C:\\Program Files (x86)", "Git", "bin", "bash.exe"),
      "bash",
    ]
    : ["bash"];
  for (const command of candidates) {
    const result = spawnSync(command, ["--version"], {
      encoding: "utf8",
      stdio: ["ignore", "ignore", "ignore"],
    });
    if (result.error === undefined && result.signal === null && result.status === 0) {
      return { command, prefix: [] };
    }
  }
  return undefined;
}

function extractFindingIdentityParser(workflow) {
  const startMarker = "          # CI_FINDING_IDENTITY_PARSER_BEGIN";
  const endMarker = "          # CI_FINDING_IDENTITY_PARSER_END";
  const start = workflow.indexOf(startMarker);
  const end = workflow.indexOf(endMarker, start + startMarker.length);
  assert.notEqual(start, -1, "finding identity parser start marker must exist");
  assert.notEqual(end, -1, "finding identity parser end marker must exist");
  return workflow
    .slice(start + startMarker.length, end)
    .replace(/^\r?\n/u, "")
    .split(/\r?\n/u)
    .map((line) => (line.startsWith("          ") ? line.slice(10) : line))
    .join("\n");
}

function extractFinalClassificationControls(workflow) {
  const startMarker = "          classify_scan_result() {";
  const endMarker = "          run_synthetic_probe() {";
  const start = workflow.indexOf(startMarker);
  const end = workflow.indexOf(endMarker, start + startMarker.length);
  assert.notEqual(start, -1, "scanner result classification functions must exist");
  assert.notEqual(end, -1, "scanner probe function must follow the classification controls");
  return workflow
    .slice(start, end)
    .split(/\r?\n/u)
    .map((line) => (line.startsWith("          ") ? line.slice(10) : line))
    .join("\n");
}

function extractBashFunction(workflow, functionName) {
  const lines = workflow.split(/\r?\n/u);
  const start = lines.findIndex((line) => line.trim() === `${functionName}() {`);
  assert.notEqual(start, -1, `workflow Bash function ${functionName} must exist`);
  const indentation = lines[start].match(/^\s*/u)?.[0] ?? "";
  const end = lines.findIndex((line, index) => index > start && line === `${indentation}}`);
  assert.notEqual(end, -1, `workflow Bash function ${functionName} must close at its definition indentation`);
  return lines.slice(start, end + 1)
    .map((line) => (line.startsWith("          ") ? line.slice(10) : line))
    .join("\n");
}

function runSyntheticGit(repository, args, options = {}) {
  const result = spawnSync("git", ["-C", repository, ...args], {
    encoding: "utf8",
    stdio: ["pipe", "pipe", "pipe"],
    ...options,
  });
  assert.equal(result.error, undefined, `synthetic Git command could not launch: ${args[0]}`);
  assert.equal(result.signal, null, `synthetic Git command was signaled: ${args[0]}`);
  assert.equal(result.status, 0, `synthetic Git command failed: ${args[0]}`);
  return result.stdout.trim();
}

function createSyntheticRepository(root, name, files) {
  const repository = path.join(root, name);
  mkdirSync(repository);
  runSyntheticGit(repository, ["init", "--quiet"]);
  runSyntheticGit(repository, ["config", "user.name", "Synthetic CI identity test"]);
  runSyntheticGit(repository, ["config", "user.email", "identity-test@example.invalid"]);
  for (const [filename, contents] of Object.entries(files)) {
    const destination = path.join(repository, filename);
    mkdirSync(path.dirname(destination), { recursive: true });
    writeFileSync(destination, contents, "utf8");
  }
  runSyntheticGit(repository, ["add", "--all"]);
  runSyntheticGit(repository, ["commit", "--quiet", "-m", "synthetic metadata test"]);
  return repository;
}

function runFindingIdentityParser(python, script, reportPath, repository, inventoryPath, limit = 20) {
  return spawnSync(
    python.command,
    [...python.prefix, "-c", script, reportPath, repository, inventoryPath, String(limit)],
    { encoding: "utf8", maxBuffer: 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] },
  );
}

test("root and backend environment files and variants are ignored", () => {
  for (const filename of [
    ".env",
    ".env.local",
    ".env.development.local",
    ".env.production",
    "backend/.env",
    "backend/.env.test",
    "backend/.env.production.local",
    ".envrc",
    ".envrc.local",
    "backend/.envrc",
    "backend/.envrc.local",
  ]) {
    assert.equal(checkIgnore(filename), 0, `${filename} should be ignored`);
  }
});

test("approved sanitized environment template names remain eligible for tracking", () => {
  for (const filename of [
    ".env.example",
    ".env.template",
    ".env.sample",
    "backend/.env.example",
    "backend/.env.template",
    "backend/.env.sample",
  ]) {
    assert.equal(checkIgnore(filename), 1, `${filename} should not be ignored`);
  }
});

test("private key, certificate, credential, database, and backup artifacts are ignored", () => {
  for (const filename of [
    "synthetic-private.pem",
    "synthetic-private.key",
    "synthetic-private.p8",
    "synthetic-certificate.p12",
    "synthetic-certificate.pfx",
    "synthetic-keystore.jks",
    "synthetic.credentials",
    "credentials.json",
    "backend/credentials.json",
    "secrets.local.json",
    "backend/secrets.local.json",
    "backend/synthetic-private.pem",
    "backend/synthetic-private.key",
    "backend/synthetic-certificate.p12",
    "backend/synthetic-certificate.pfx",
    "db-before-migration.dump",
    "database.pgdump",
    "database.backup",
    "database.bak",
    "database.sql.gz",
    "futurepath.db",
    "futurepath.sqlite",
    "futurepath.sqlite3",
    "futurepath.mdb",
    "futurepath.db-journal",
    "futurepath.db-wal",
    "futurepath.db-shm",
    "futurepath.sqlite-journal",
    "futurepath.sqlite-wal",
    "futurepath.sqlite-shm",
    "backend/db-before-migration.dump",
    "backend/futurepath.sqlite3",
  ]) {
    assert.equal(checkIgnore(filename), 0, `${filename} should be ignored`);
  }
});

test("repository-local backup, temporary, capture, coverage, and build directories are ignored", () => {
  for (const filename of [
    "backups/synthetic.dump",
    "backend/backups/synthetic.dump",
    "backup/synthetic.dump",
    "database-backups/synthetic.dump",
    "db-backups/synthetic.dump",
    "restore-artifacts/synthetic.json",
    "backend/restore-check/synthetic.json",
    "FuturePath_Backups/synthetic.dump",
    "FuturePath_Secure_Backups/synthetic.dump",
    "backend/FuturePath_Backups/synthetic.dump",
    "backend/FuturePath_Secure_Backups/synthetic.dump",
    "tmp/synthetic.tmp",
    "temp/synthetic.tmp",
    ".tmp/synthetic.tmp",
    "backend/tmp/synthetic.tmp",
    "backend/synthetic.tmp",
    "synthetic.tmp",
    "synthetic.temp",
    "synthetic.swp",
    "synthetic.swo",
    "synthetic.orig",
    "synthetic.rej",
    "screenshots/browser.png",
    "browser-captures/browser.png",
    "browser-artifacts/browser.png",
    "playwright-report/index.html",
    "test-results/browser.png",
    "coverage/lcov.info",
    "backend/coverage/lcov.info",
    "build/generated.js",
    "backend/build/generated.js",
    "backend/dist/generated.js",
  ]) {
    assert.equal(checkIgnore(filename), 0, `${filename} should be ignored`);
  }
});

test("uploaded agency documents, logs, and dependency directories are ignored", () => {
  for (const filename of [
    "backend/uploads/verification-document.pdf",
    "backend/uploads/nested/verification-document.pdf",
    "backend/logs/runtime.log",
    "backend/runtime.log",
    "backend/node_modules/package/index.js",
    "node_modules/package/index.js",
    "dist/assets/app.js",
    "dist-ssr/server.js",
  ]) {
    assert.equal(checkIgnore(filename), 0, `${filename} should be ignored`);
  }
});

test("intended current Git-visible changes remain eligible for tracking", () => {
  assertIntendedPathsTrackable();
});

test("clean checkout with no intended paths does not send a blank path to Git", () => {
  const git = mockGitResults([
    gitResult(),
    gitResult(),
    gitResult(),
  ]);

  assert.deepEqual(assertIntendedPathsTrackable({ spawn: git.spawn, cwd: "/synthetic/repo" }), {
    intendedCount: 0,
    checked: false,
  });
  assert.equal(git.calls.length, 3, "check-ignore must not run for an empty inventory");
  assert.deepEqual(git.calls.map(({ args }) => args[0]), ["diff", "diff", "ls-files"]);
});

test("nonempty intended paths use NUL-delimited check-ignore input, including spaces", () => {
  const git = mockGitResults([
    gitResult(Buffer.from("src/file with spaces.jsx\0", "utf8")),
    gitResult(Buffer.from("backend/new test.mjs\0", "utf8")),
    gitResult(),
    gitResult(Buffer.alloc(0), 1),
  ]);

  assert.deepEqual(assertIntendedPathsTrackable({ spawn: git.spawn, cwd: "/synthetic/repo" }), {
    intendedCount: 2,
    checked: true,
  });
  const checkIgnoreCall = git.calls[3];
  assert.deepEqual(checkIgnoreCall.args, ["check-ignore", "--no-index", "-z", "--stdin"]);
  assert.deepEqual(
    checkIgnoreCall.options.input,
    Buffer.from("src/file with spaces.jsx\0backend/new test.mjs\0", "utf8"),
  );
  assert.equal(checkIgnoreCall.options.encoding, "buffer");
});

test("an ignored intended path fails the tracking assertion", () => {
  const git = mockGitResults([
    gitResult(Buffer.from("backend/new-file.mjs\0", "utf8")),
    gitResult(),
    gitResult(),
    gitResult(Buffer.from("backend/new-file.mjs\0", "utf8"), 0),
  ]);

  assert.throws(
    () => assertIntendedPathsTrackable({ spawn: git.spawn, cwd: "/synthetic/repo" }),
    /one or more intended paths match ignore rules/u,
  );
});

test("Git subprocess launch errors fail closed", () => {
  const launchError = Object.assign(new Error("synthetic launch error"), { code: "ENOENT" });
  const git = mockGitResults([
    gitResult(Buffer.alloc(0), null, { error: launchError }),
  ]);

  assert.throws(
    () => assertIntendedPathsTrackable({ spawn: git.spawn, cwd: "/synthetic/repo" }),
    /could not be launched/u,
  );
});

test("unexpected Git subprocess statuses fail closed", () => {
  const git = mockGitResults([
    gitResult(Buffer.alloc(0), 128),
  ]);

  assert.throws(
    () => assertIntendedPathsTrackable({ spawn: git.spawn, cwd: "/synthetic/repo" }),
    /git diff path inventory failed/u,
  );
});

test("synthetic Git repository inventories real space-containing and ignored intended paths", () => {
  const temporaryRoot = mkdtempSync(path.join(os.tmpdir(), "futurepath-ignore-check-"));
  try {
    const repository = createSyntheticRepository(temporaryRoot, "repo", {
      "src/tracked-file.js": "baseline source\n",
    });
    const spacedPath = path.join(repository, "src", "file with spaces.mjs");
    writeFileSync(spacedPath, "synthetic untracked source\n", "utf8");
    assert.deepEqual(assertIntendedPathsTrackable({ cwd: repository }), {
      intendedCount: 1,
      checked: true,
    });

    writeFileSync(path.join(repository, ".gitignore"), "src/tracked-file.js\n", "utf8");
    writeFileSync(path.join(repository, "src", "tracked-file.js"), "modified source\n", "utf8");
    assert.throws(
      () => assertIntendedPathsTrackable({ cwd: repository }),
      /one or more intended paths match ignore rules/u,
    );
  } finally {
    rmSync(temporaryRoot, { recursive: true, force: true });
  }
});

test("legitimate source, migrations, tests, docs, manifests, and public assets remain trackable", () => {
  for (const filename of [
    "backend/prisma/migrations/20261220120000_add_password_recovery_sessions/migration.sql",
    "backend/prisma/migrations/20261221120000_add_admin_audit_events/migration.sql",
    "backend/src/routes/auth.routes.js",
    "src/pages/Admin/AuditLogs.jsx",
    "backend/scripts/stage10-country-comparison-verification.mjs",
    "backend/test/sec7RepositorySecretProtection.test.mjs",
    "backend/docs/admin-audit-storage.md",
    "package.json",
    "package-lock.json",
    "backend/package.json",
    "backend/package-lock.json",
    ".env.example",
    ".env.template",
    ".env.sample",
    "backend/.env.example",
    "backend/.env.template",
    "backend/.env.sample",
    "public/images/synthetic-public-image.png",
    "docs/synthetic-public-guide.pdf",
  ]) {
    assert.equal(checkIgnore(filename), 1, `${filename} should remain eligible for tracking`);
  }
});

test("tracked filenames contain no sensitive credential, database, backup, or local-artifact files", () => {
  const result = spawnSync("git", ["ls-files", "-z"], {
    cwd: repositoryDirectory,
    encoding: "buffer",
    stdio: ["ignore", "pipe", "ignore"],
  });
  assert.equal(result.status, 0);
  const names = result.stdout.toString("utf8").split("\0").filter(Boolean);
  const sensitiveName = /(?:^|\/)(?:\.env(?:\..*)?|\.envrc(?:\..*)?|credentials?(?:[._-].*)?|secrets?(?:[._-].*)?|uploads?|backups?|backup|database-backups|db-backups|restore-artifacts|restore-check|screenshots|browser-captures|browser-artifacts|coverage|tmp|temp)(?:\/|$)|(?:^|\/)[^/]+\.(?:pem|key|p8|p12|pfx|jks|keystore|dump|pgdump|backup|bak|sql\.gz|db|sqlite|sqlite3|mdb|db-journal|db-wal|db-shm|sqlite-journal|sqlite-wal|sqlite-shm)$/i;
  assert.deepEqual(names.filter((name) => sensitiveName.test(name)), []);
});

test("browser capture precautions require browser-only capture or owner manual fallback", () => {
  const document = readFileSync(path.join(backendDirectory, "docs", "security-browser-capture.md"), "utf8");
  assert.match(document, /Do not capture full desktop screenshots/u);
  assert.match(document, /verify that the capture target is the intended browser window/u);
  assert.match(document, /Stop browser verification if a safe browser-only capture target is unavailable/u);
  assert.match(document, /owner-operated manual verification as the fallback/u);
});

test("history finding identity parser validates Git source objects and publishes only safe metadata", {
  skip: findPythonRuntime() ? false : "Python 3 is unavailable for the workflow parser test",
}, () => {
  const python = findPythonRuntime();
  assert.ok(python);
  const workflow = readFileSync(path.join(repositoryDirectory, ".github", "workflows", "ci.yml"), "utf8");
  const parser = extractFindingIdentityParser(workflow);
  const temporaryRoot = mkdtempSync(path.join(os.tmpdir(), "futurepath-ci-identity-"));

  try {
    const repository = createSyntheticRepository(temporaryRoot, "source", {
      "src/sample file.txt": Array.from({ length: 30 }, (_, index) => `synthetic line ${index + 1}`).join("\n") + "\n",
    });
    const commit = runSyntheticGit(repository, ["rev-parse", "HEAD"]);
    const blob = runSyntheticGit(repository, ["rev-parse", "HEAD:src/sample file.txt"]);
    const inventoryPath = path.join(temporaryRoot, "reachable-commits.txt");
    const reportPath = path.join(temporaryRoot, "synthetic-report.json");
    writeFileSync(inventoryPath, `${commit}\n`, "ascii");
    const hiddenMarker = ["SYNTHETIC", "MATCH", "NEVER", "PUBLISH"].join("-");
    const finding = {
      RuleID: "generic-api-key",
      Fingerprint: "untrusted-scanner-fingerprint",
      Secret: "REDACTED",
      File: "src/sample file.txt",
      Commit: commit,
      StartLine: 1,
      EndLine: 1,
      StartColumn: 1,
      EndColumn: 8,
      SourceBlob: "0".repeat(40),
      Match: hiddenMarker,
      Description: hiddenMarker,
      Message: hiddenMarker,
      UnexpectedField: hiddenMarker,
    };

    const runReport = (value, limit = 20) => {
      writeFileSync(reportPath, typeof value === "string" ? value : JSON.stringify(value), "utf8");
      return runFindingIdentityParser(python, parser, reportPath, repository, inventoryPath, limit);
    };
    const validRun = runReport([finding]);
    assert.equal(validRun.error, undefined);
    assert.equal(validRun.signal, null);
    assert.equal(validRun.status, 0);
    const valid = JSON.parse(validRun.stdout);
    assert.equal(valid.total, 1);
    assert.equal(valid.identified, 1);
    assert.equal(valid.withheld, 0);
    assert.equal(valid.acknowledged, 0);
    assert.equal(valid.unresolved, 1);
    assert.equal(valid.identities[0].blob, blob);
    assert.equal(valid.identities[0].source_tree, "commit");
    assert.equal(valid.identities[0].path, "src/sample file.txt");
    assert.equal(valid.identities[0].start_column, 1);
    assert.equal(valid.identities[0].end_column, 8);
    assert.match(valid.identities[0].identity, /^[0-9a-f]{64}$/u);
    assert.notEqual(valid.identities[0].blob, finding.SourceBlob);
    assert.equal(validRun.stdout.includes(hiddenMarker), false);
    assert.equal(validRun.stdout.includes("Fingerprint"), false);
    assert.equal(validRun.stdout.includes("SourceBlob"), false);
    assert.equal(runReport([finding]).stdout, validRun.stdout, "identity digest must be deterministic");

    const wrongCommit = runReport([{ ...finding, Commit: "0".repeat(40) }]);
    const wrongCommitResult = JSON.parse(wrongCommit.stdout);
    assert.equal(wrongCommitResult.identified, 0);
    assert.equal(wrongCommitResult.withheld, 1);

    const invalidColumns = JSON.parse(runReport([{ ...finding, EndColumn: null }]).stdout);
    assert.equal(invalidColumns.identified, 0);
    assert.equal(invalidColumns.withheld, 1);

    for (const unsafePath of ["../sample.txt", "/absolute/sample.txt", "src/../sample.txt", "src/unsafe|pipe.txt", `src/${hiddenMarker}\n::error::injected.txt`]) {
      const unsafe = JSON.parse(runReport([{ ...finding, File: unsafePath }]).stdout);
      assert.equal(unsafe.identified, 0);
      assert.equal(unsafe.withheld, 1);
      assert.equal(JSON.stringify(unsafe).includes(unsafePath), false);
    }

    const multiple = JSON.parse(runReport([
      { ...finding, StartLine: 1, EndLine: 1 },
      { ...finding, RuleID: "aws-access-token", StartLine: 2, EndLine: 2 },
    ]).stdout);
    assert.equal(multiple.total, 2);
    assert.equal(multiple.identified, 2);
    assert.equal(multiple.unresolved, 2);
    assert.equal(multiple.acknowledged, 0);

    const duplicate = JSON.parse(runReport([finding, finding]).stdout);
    assert.equal(duplicate.total, 2);
    assert.equal(duplicate.identified, 0);
    assert.equal(duplicate.withheld, 2);

    const overLimit = JSON.parse(runReport(
      Array.from({ length: 25 }, (_, index) => ({
        ...finding,
        RuleID: `synthetic-rule-${index}`,
        StartLine: index + 1,
        EndLine: index + 1,
      })),
      20,
    ).stdout);
    assert.equal(overLimit.total, 25);
    assert.equal(overLimit.identified, 20);
    assert.equal(overLimit.withheld, 5);
    assert.equal(overLimit.reviewed_candidate_count, 0);
    assert.equal(overLimit.unresolved, 25);

    const processingLimit = JSON.parse(runReport(
      Array.from({ length: 1001 }, () => ({
        RuleID: "generic-api-key",
        Fingerprint: "synthetic-fingerprint",
        Secret: "REDACTED",
      })),
    ).stdout);
    assert.equal(processingLimit.total, 1001);
    assert.equal(processingLimit.identified, 0);
    assert.equal(processingLimit.withheld, 1001);
    assert.equal(processingLimit.reviewed_candidate_count, null);
    assert.equal(processingLimit.unresolved, 1001);

    for (const malformed of ["{malformed", JSON.stringify({ finding }), JSON.stringify([{ ...finding, Secret: undefined }])]) {
      const invalid = runReport(malformed);
      assert.notEqual(invalid.status, 0);
      assert.equal(invalid.stdout, "");
      assert.equal(invalid.stderr, "");
    }

    const reviewedCandidateCheck = spawnSync(python.command, [...python.prefix, "-c", parser, "--self-test-reviewed-candidate"], {
      encoding: "utf8",
      maxBuffer: 1024 * 1024,
      stdio: ["ignore", "pipe", "pipe"],
    });
    assert.equal(reviewedCandidateCheck.error, undefined);
    assert.equal(reviewedCandidateCheck.signal, null);
    assert.equal(reviewedCandidateCheck.status, 0);
    assert.match(reviewedCandidateCheck.stdout, /^REVIEWED_CANDIDATE_MATCHES_EXACT_IDENTITY\r?\n$/u);

    const acknowledgmentPolicyVersion = "FuturePath-exact-finding-acknowledgments-v1";
    const acknowledgmentPolicyDigest = "ef9d93b160d5898cf55d630b3256bdb8fdbbcd6bd912b85a04e38447435d0b26";
    const acknowledgmentControlId = "exact-finding-acknowledgments-v3";
    const acknowledgmentJustification = "Synthetic invalid password used only for a loopback negative-login check; request expects 401 and verifies authentication did not succeed.";
    const acknowledgmentReviewReference = "Stage 11.2D.14";
    const acknowledgmentCheck = spawnSync(python.command, [
      ...python.prefix,
      "-c",
      parser,
      "--self-test-acknowledgments",
      acknowledgmentPolicyVersion,
      acknowledgmentPolicyDigest,
      acknowledgmentControlId,
      acknowledgmentJustification,
      acknowledgmentReviewReference,
    ], {
      encoding: "utf8",
      maxBuffer: 1024 * 1024,
      stdio: ["ignore", "pipe", "pipe"],
    });
    assert.equal(acknowledgmentCheck.error, undefined, "acknowledgment policy self-test must launch");
    assert.equal(acknowledgmentCheck.signal, null, "acknowledgment policy self-test must not be signaled");
    assert.equal(acknowledgmentCheck.status, 0, "acknowledgment policy must validate exact identities and rejection controls");
    assert.match(acknowledgmentCheck.stdout, /^ACKNOWLEDGMENT_SELF_TEST_PASS\r?\n$/u);
    const changedPolicyCheck = spawnSync(python.command, [
      ...python.prefix,
      "-c",
      parser,
      "--self-test-acknowledgments",
      `${acknowledgmentPolicyVersion}-changed`,
      acknowledgmentPolicyDigest,
      acknowledgmentControlId,
      acknowledgmentJustification,
      acknowledgmentReviewReference,
    ], {
      encoding: "utf8",
      maxBuffer: 1024 * 1024,
      stdio: ["ignore", "pipe", "pipe"],
    });
    assert.equal(changedPolicyCheck.error, undefined);
    assert.equal(changedPolicyCheck.signal, null);
    assert.notEqual(changedPolicyCheck.status, 0, "a changed acknowledgment policy version must fail closed");
    assert.equal(changedPolicyCheck.stdout, "");
    const changedJustificationCheck = spawnSync(python.command, [
      ...python.prefix,
      "-c",
      parser,
      "--self-test-acknowledgments",
      acknowledgmentPolicyVersion,
      acknowledgmentPolicyDigest,
      acknowledgmentControlId,
      `${acknowledgmentJustification} changed`,
      acknowledgmentReviewReference,
    ], {
      encoding: "utf8",
      maxBuffer: 1024 * 1024,
      stdio: ["ignore", "pipe", "pipe"],
    });
    assert.equal(changedJustificationCheck.error, undefined);
    assert.equal(changedJustificationCheck.signal, null);
    assert.notEqual(changedJustificationCheck.status, 0, "a changed shell justification must fail policy validation");
    assert.equal(changedJustificationCheck.stdout, "");
    const changedReviewReferenceCheck = spawnSync(python.command, [
      ...python.prefix,
      "-c",
      parser,
      "--self-test-acknowledgments",
      acknowledgmentPolicyVersion,
      acknowledgmentPolicyDigest,
      acknowledgmentControlId,
      acknowledgmentJustification,
      `${acknowledgmentReviewReference}-changed`,
    ], {
      encoding: "utf8",
      maxBuffer: 1024 * 1024,
      stdio: ["ignore", "pipe", "pipe"],
    });
    assert.equal(changedReviewReferenceCheck.error, undefined);
    assert.equal(changedReviewReferenceCheck.signal, null);
    assert.notEqual(changedReviewReferenceCheck.status, 0, "a changed Bash review reference must fail policy validation");
    assert.equal(changedReviewReferenceCheck.stdout, "");
  } finally {
    rmSync(temporaryRoot, { recursive: true, force: true });
  }
});

test("deleted-content identities use a unique parent blob and ambiguous merge parents are withheld", {
  skip: findPythonRuntime() ? false : "Python 3 is unavailable for the workflow parser test",
}, () => {
  const python = findPythonRuntime();
  assert.ok(python);
  const workflow = readFileSync(path.join(repositoryDirectory, ".github", "workflows", "ci.yml"), "utf8");
  const parser = extractFindingIdentityParser(workflow);
  const temporaryRoot = mkdtempSync(path.join(os.tmpdir(), "futurepath-ci-history-parents-"));

  try {
    const deletedRepo = createSyntheticRepository(temporaryRoot, "deleted", { "gone.txt": "synthetic source line\n" });
    const parentCommit = runSyntheticGit(deletedRepo, ["rev-parse", "HEAD"]);
    const parentBlob = runSyntheticGit(deletedRepo, ["rev-parse", "HEAD:gone.txt"]);
    runSyntheticGit(deletedRepo, ["rm", "--", "gone.txt"]);
    runSyntheticGit(deletedRepo, ["commit", "--quiet", "-m", "synthetic deletion"]);
    const deletedCommit = runSyntheticGit(deletedRepo, ["rev-parse", "HEAD"]);
    const deletedInventory = path.join(temporaryRoot, "deleted-inventory.txt");
    const deletedReport = path.join(temporaryRoot, "deleted-report.json");
    writeFileSync(deletedInventory, runSyntheticGit(deletedRepo, ["rev-list", "HEAD"]) + "\n", "ascii");
    writeFileSync(deletedReport, JSON.stringify([{
      RuleID: "generic-api-key",
      Fingerprint: "synthetic-fingerprint",
      Secret: "REDACTED",
      File: "gone.txt",
      Commit: deletedCommit,
      StartLine: 1,
      EndLine: 1,
    }]), "utf8");
    const deletedResult = spawnSync(python.command, [...python.prefix, "-c", parser, deletedReport, deletedRepo, deletedInventory, "20"], {
      encoding: "utf8",
      maxBuffer: 1024 * 1024,
      stdio: ["ignore", "pipe", "pipe"],
    });
    assert.equal(deletedResult.status, 0);
    const deleted = JSON.parse(deletedResult.stdout);
    assert.equal(deleted.identities.length, 1);
    assert.equal(deleted.identities[0].source_tree, "parent");
    assert.equal(deleted.identities[0].commit, deletedCommit);
    assert.equal(deleted.identities[0].blob, parentBlob);
    assert.notEqual(parentCommit, deletedCommit);

    const mergeRepo = path.join(temporaryRoot, "merge");
    mkdirSync(mergeRepo);
    runSyntheticGit(mergeRepo, ["init", "--quiet"]);
    runSyntheticGit(mergeRepo, ["config", "user.name", "Synthetic CI identity test"]);
    runSyntheticGit(mergeRepo, ["config", "user.email", "identity-test@example.invalid"]);
    writeFileSync(path.join(mergeRepo, "gone.txt"), "base source line\n", "utf8");
    runSyntheticGit(mergeRepo, ["add", "--", "gone.txt"]);
    runSyntheticGit(mergeRepo, ["commit", "--quiet", "-m", "synthetic base"]);
    const base = runSyntheticGit(mergeRepo, ["rev-parse", "HEAD"]);
    runSyntheticGit(mergeRepo, ["checkout", "--quiet", "-b", "left"]);
    writeFileSync(path.join(mergeRepo, "gone.txt"), "left parent source\n", "utf8");
    runSyntheticGit(mergeRepo, ["add", "--", "gone.txt"]);
    runSyntheticGit(mergeRepo, ["commit", "--quiet", "-m", "synthetic left"]);
    const left = runSyntheticGit(mergeRepo, ["rev-parse", "HEAD"]);
    runSyntheticGit(mergeRepo, ["checkout", "--quiet", "-b", "right", base]);
    writeFileSync(path.join(mergeRepo, "gone.txt"), "right parent source\n", "utf8");
    runSyntheticGit(mergeRepo, ["add", "--", "gone.txt"]);
    runSyntheticGit(mergeRepo, ["commit", "--quiet", "-m", "synthetic right"]);
    const right = runSyntheticGit(mergeRepo, ["rev-parse", "HEAD"]);
    const emptyTreeResult = spawnSync("git", ["-C", mergeRepo, "hash-object", "-t", "tree", "-w", "--stdin"], {
      input: Buffer.alloc(0),
      encoding: "utf8",
      maxBuffer: 1024 * 1024,
      stdio: ["pipe", "pipe", "pipe"],
    });
    assert.equal(emptyTreeResult.status, 0);
    const emptyTree = emptyTreeResult.stdout.trim();
    const mergeCommit = runSyntheticGit(mergeRepo, [
      "-c", "user.name=Synthetic CI identity test",
      "-c", "user.email=identity-test@example.invalid",
      "commit-tree", emptyTree, "-p", left, "-p", right, "-m", "synthetic merge deletion",
    ]);
    const mergeInventory = path.join(temporaryRoot, "merge-inventory.txt");
    const mergeReport = path.join(temporaryRoot, "merge-report.json");
    writeFileSync(mergeInventory, runSyntheticGit(mergeRepo, ["rev-list", mergeCommit]) + "\n", "ascii");
    writeFileSync(mergeReport, JSON.stringify([{
      RuleID: "generic-api-key",
      Fingerprint: "synthetic-fingerprint",
      Secret: "REDACTED",
      File: "gone.txt",
      Commit: mergeCommit,
      StartLine: 1,
      EndLine: 1,
    }]), "utf8");
    const mergeResult = spawnSync(python.command, [...python.prefix, "-c", parser, mergeReport, mergeRepo, mergeInventory, "20"], {
      encoding: "utf8",
      maxBuffer: 1024 * 1024,
      stdio: ["ignore", "pipe", "pipe"],
    });
    assert.equal(mergeResult.status, 0);
    const ambiguous = JSON.parse(mergeResult.stdout);
    assert.equal(ambiguous.total, 1);
    assert.equal(ambiguous.identified, 0);
    assert.equal(ambiguous.withheld, 1);
    assert.equal(ambiguous.unresolved, 1);
  } finally {
    rmSync(temporaryRoot, { recursive: true, force: true });
  }
});

test("exact historical matches require source objects and shallow checkouts fail closed", {
  skip: findPythonRuntime() ? false : "Python 3 is unavailable for the workflow parser test",
}, () => {
  const python = findPythonRuntime();
  assert.ok(python);
  const workflow = readFileSync(path.join(repositoryDirectory, ".github", "workflows", "ci.yml"), "utf8");
  const parser = extractFindingIdentityParser(workflow);
  const temporaryRoot = mkdtempSync(path.join(os.tmpdir(), "futurepath-ci-shallow-acknowledgments-"));

  try {
    const inventoryPath = path.join(temporaryRoot, "reachable-commits.txt");
    const reportPath = path.join(temporaryRoot, "synthetic-report.json");
    const approved = [
      {
        RuleID: "generic-api-key",
        Fingerprint: "synthetic-ack-control-a",
        Secret: "REDACTED",
        File: "backend/scripts/stage9-agency-verification.mjs",
        Commit: "3106a86e71b9fc9456067f82bed1b1d7bd838841",
        StartLine: 758,
        EndLine: 758,
        StartColumn: 12,
        EndColumn: 46,
      },
      {
        RuleID: "generic-api-key",
        Fingerprint: "synthetic-ack-control-b",
        Secret: "REDACTED",
        File: "backend/scripts/stage9-agency-verification.mjs",
        Commit: "ce297768f4ec97b2daf2ca40ff9ddc14e709536e",
        StartLine: 758,
        EndLine: 758,
        StartColumn: 12,
        EndColumn: 46,
      },
    ];
    const approvedCommits = approved.map((finding) => finding.Commit);
    writeFileSync(inventoryPath, `${approvedCommits.join("\n")}\n`, "ascii");

    const shallowRepository = createSyntheticRepository(temporaryRoot, "shallow-checkout", {
      "control.txt": "synthetic source without approved history\n",
    });
    const shallowInventoryPath = path.join(temporaryRoot, "shallow-reachable-commits.txt");
    const shallowReportPath = path.join(temporaryRoot, "shallow-synthetic-report.json");
    writeFileSync(shallowInventoryPath, `${approvedCommits.join("\n")}\n`, "ascii");
    writeFileSync(shallowReportPath, JSON.stringify(approved), "utf8");
    const shallowProjection = runFindingIdentityParser(python, parser, shallowReportPath, shallowRepository, shallowInventoryPath);
    assert.equal(shallowProjection.error, undefined);
    assert.equal(shallowProjection.signal, null);
    assert.equal(shallowProjection.status, 0);
    const shallowCounts = JSON.parse(shallowProjection.stdout);
    assert.deepEqual(
      [shallowCounts.total, shallowCounts.identified, shallowCounts.withheld, shallowCounts.acknowledged, shallowCounts.unresolved],
      [2, 0, 2, 0, 2],
      "missing Git source objects must be withheld and remain unresolved",
    );
    assert.deepEqual(shallowCounts.identities, []);

    const objectChecks = approvedCommits.map((commit) => {
      const sourceCheck = spawnSync("git", ["-C", repositoryDirectory, "cat-file", "-e", `${commit}^{commit}`], {
        encoding: "utf8",
        stdio: ["ignore", "ignore", "ignore"],
      });
      assert.equal(sourceCheck.error, undefined);
      assert.equal(sourceCheck.signal, null);
      return sourceCheck.status === 0;
    });
    const hasBothApprovedCommits = objectChecks.every(Boolean);
    const repository = hasBothApprovedCommits
      ? repositoryDirectory
      : createSyntheticRepository(temporaryRoot, "without-approved-history", {
        "control.txt": "synthetic source without approved history\n",
      });
    if (!hasBothApprovedCommits) {
      for (const commit of approvedCommits) {
        const sourceCheck = spawnSync("git", ["-C", repository, "cat-file", "-e", `${commit}^{commit}`], {
          encoding: "utf8",
          stdio: ["ignore", "ignore", "ignore"],
        });
        assert.equal(sourceCheck.error, undefined);
        assert.equal(sourceCheck.signal, null);
        assert.notEqual(sourceCheck.status, 0, "synthetic shallow repository must not contain approved source commits");
      }
    }
    writeFileSync(reportPath, JSON.stringify(approved), "utf8");
    const projected = runFindingIdentityParser(python, parser, reportPath, repository, inventoryPath);
    assert.equal(projected.error, undefined);
    assert.equal(projected.signal, null);
    assert.equal(projected.status, 0);
    const counts = JSON.parse(projected.stdout);
    if (hasBothApprovedCommits) {
      assert.deepEqual(
        [counts.total, counts.identified, counts.withheld, counts.acknowledged, counts.unresolved],
        [2, 2, 0, 2, 0],
        "the exact pair must be acknowledged when its source objects are present",
      );
      assert.deepEqual(
        counts.identities.map(({ identity }) => identity).sort(),
        [
          "4072e03f8dd29fda7565726ac072ab01080715f671313296be9dfacedb5ff286",
          "88526a43711de3cab5cc44ec90f30db797823c75bd698a072cfdccb29ea3a7bc",
        ].sort(),
      );
    } else {
      assert.deepEqual(
        [counts.total, counts.identified, counts.withheld, counts.acknowledged, counts.unresolved],
        [2, 0, 2, 0, 2],
        "missing Git source objects must be withheld and remain unresolved",
      );
      assert.deepEqual(counts.identities, []);
    }
  } finally {
    rmSync(temporaryRoot, { recursive: true, force: true });
  }
});

test("history result classification requires exact findings, stable references, summary, and cleanup", {
  skip: findBashRuntime() ? false : "Bash is unavailable for extracted workflow controls",
}, () => {
  const bash = findBashRuntime();
  assert.ok(bash);
  const workflow = readFileSync(path.join(repositoryDirectory, ".github", "workflows", "ci.yml"), "utf8");
  const functions = extractFinalClassificationControls(workflow);
  const result = spawnSync(bash.command, [
    ...bash.prefix,
    "-c",
    `${functions}\nrun_final_classification_controls\ncontrol_status=$?\nprintf 'CLASSIFICATION_CONTROL=%s\\n' "$CLASSIFICATION_SYNTHETIC_CONTROL_STATUS"\nexit "$control_status"`,
  ], {
    encoding: "utf8",
    maxBuffer: 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"],
  });
  assert.equal(result.error, undefined, "extracted classification controls must launch");
  assert.equal(result.signal, null, "extracted classification controls must not be signaled");
  assert.equal(result.status, 0, "valid empty and fully acknowledged results must pass while failure controls remain blocking");
  assert.match(result.stdout, /^CLASSIFICATION_CONTROL=PASS\r?\n$/u);
  assert.equal(result.stderr, "");
});

test("strict Bash initializes and validates acknowledgment policy before projection", {
  skip: findBashRuntime() && findPythonRuntime() ? false : "Bash or Python 3 is unavailable for the cross-language policy control",
}, () => {
  const bash = findBashRuntime();
  const python = findPythonRuntime();
  assert.ok(bash);
  assert.ok(python);
  const workflow = readFileSync(path.join(repositoryDirectory, ".github", "workflows", "ci.yml"), "utf8");
  const parser = extractFindingIdentityParser(workflow);
  const constants = workflow
    .split(/\r?\n/u)
    .filter((line) => /^\s+readonly ACKNOWLEDGMENT_(?:POLICY_VERSION|POLICY_DIGEST|CONTROL_ID|JUSTIFICATION|REVIEW_REFERENCE)=/u.test(line))
    .map((line) => (line.startsWith("          ") ? line.slice(10) : line));
  assert.equal(constants.length, 5, "Bash must initialize all cross-language acknowledgment policy values once");
  const pythonCommand = [python.command, ...python.prefix, "-c", '"$FP_POLICY_PARSER"',
    "--self-test-acknowledgments", '"$ACKNOWLEDGMENT_POLICY_VERSION"',
    '"$ACKNOWLEDGMENT_POLICY_DIGEST"', '"$ACKNOWLEDGMENT_CONTROL_ID"',
    '"$ACKNOWLEDGMENT_JUSTIFICATION"', '"$ACKNOWLEDGMENT_REVIEW_REFERENCE"'].map((argument) => {
    if (argument.startsWith('"$') && argument.endsWith('"')) return argument;
    return `'${argument.replace(/'/gu, "'\\''")}'`;
  }).join(" ");
  const script = [
    "set -Eeuo pipefail",
    ...constants,
    pythonCommand,
    "printf 'STRICT_BASH_ACKNOWLEDGMENT_BRIDGE=PASS\\n'",
  ].join("\n");
  const result = spawnSync(bash.command, [...bash.prefix, "-c", script], {
    encoding: "utf8",
    maxBuffer: 1024 * 1024,
    env: { ...process.env, FP_POLICY_PARSER: parser },
    stdio: ["ignore", "pipe", "pipe"],
  });
  assert.equal(result.error, undefined, "strict Bash policy bridge must launch");
  assert.equal(result.signal, null, "strict Bash policy bridge must not be signaled");
  assert.equal(result.status, 0, "strict Bash must pass the required justification to policy validation");
  assert.match(result.stdout, /^ACKNOWLEDGMENT_SELF_TEST_PASS\r?\nSTRICT_BASH_ACKNOWLEDGMENT_BRIDGE=PASS\r?\n$/u);
  assert.equal(result.stderr, "");
});

test("strict Bash builds shared projection arguments and rejects missing policy values", {
  skip: findBashRuntime() ? false : "Bash is unavailable for the shared projection argument control",
}, () => {
  const bash = findBashRuntime();
  assert.ok(bash);
  const workflow = readFileSync(path.join(repositoryDirectory, ".github", "workflows", "ci.yml"), "utf8");
  const constants = workflow
    .split(/\r?\n/u)
    .filter((line) => /^\s+readonly ACKNOWLEDGMENT_(?:POLICY_VERSION|POLICY_DIGEST|CONTROL_ID|JUSTIFICATION|REVIEW_REFERENCE)=/u.test(line))
    .map((line) => (line.startsWith("          ") ? line.slice(10) : line));
  assert.equal(constants.length, 5, "the runtime bridge must use the complete Bash policy initialization");
  const runtimeValidator = extractBashFunction(workflow, "validate_acknowledgment_runtime_policy");
  const argumentBuilder = extractBashFunction(workflow, "build_identity_projection_policy_args");
  const projectionValidator = extractBashFunction(workflow, "validate_identity_projection");
  assert.match(projectionValidator, /build_identity_projection_policy_args policy_args/u,
    "jq projection must use the shared policy argument builder");
  assert.ok(workflow.includes("run_identity_phase EMPTY_REPORT"), "synthetic projection must use the shared identity phase");
  assert.ok(workflow.includes('validate_identity_projection "$TOTAL_FINDINGS" 0 null "$identity_json_file"'),
    "actual projection must use the shared identity validator");
  assert.ok(workflow.includes('validate_identity_projection "$expected" "$required" "$expected_ack" "$output_path" "$validator_stderr"'),
    "synthetic identity phases must use the shared projection validator");

  const validScript = [
    "set -Eeuo pipefail",
    ...constants,
    runtimeValidator,
    argumentBuilder,
    "declare -a synthetic_args=()",
    "build_identity_projection_policy_args synthetic_args",
    "declare -a actual_args=()",
    "build_identity_projection_policy_args actual_args",
    "[[ ${#synthetic_args[@]} -eq 9 ]] || exit 91",
    "[[ ${synthetic_args[0]} == '--arg' && ${synthetic_args[1]} == 'ack_policy' && ${synthetic_args[2]} == \"$ACKNOWLEDGMENT_POLICY_VERSION\" ]] || exit 92",
    "[[ ${synthetic_args[3]} == '--arg' && ${synthetic_args[4]} == 'ack_justification' && ${synthetic_args[5]} == \"$ACKNOWLEDGMENT_JUSTIFICATION\" ]] || exit 93",
    "[[ ${synthetic_args[6]} == '--arg' && ${synthetic_args[7]} == 'ack_review_reference' && ${synthetic_args[8]} == \"$ACKNOWLEDGMENT_REVIEW_REFERENCE\" ]] || exit 94",
    "[[ \"${synthetic_args[*]}\" == \"${actual_args[*]}\" ]] || exit 95",
    "printf 'SHARED_SYNTHETIC_AND_ACTUAL_POLICY_ARGUMENTS=PASS\\n'",
  ].join("\n");
  const validResult = spawnSync(bash.command, [...bash.prefix, "-c", validScript], {
    encoding: "utf8",
    maxBuffer: 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"],
  });
  assert.equal(validResult.error, undefined, "shared Bash argument builder must launch");
  assert.equal(validResult.signal, null, "shared Bash argument builder must not be signaled");
  assert.equal(validResult.status, 0, "actual workflow policy initialization and builder must succeed under nounset");
  assert.equal(validResult.stdout, "SHARED_SYNTHETIC_AND_ACTUAL_POLICY_ARGUMENTS=PASS\n");
  assert.equal(validResult.stderr, "");

  for (const requiredName of [
    "ACKNOWLEDGMENT_POLICY_VERSION",
    "ACKNOWLEDGMENT_POLICY_DIGEST",
    "ACKNOWLEDGMENT_CONTROL_ID",
    "ACKNOWLEDGMENT_JUSTIFICATION",
    "ACKNOWLEDGMENT_REVIEW_REFERENCE",
  ]) {
    for (const state of ["missing", "empty"]) {
      const invalidConstants = state === "missing"
        ? constants.filter((line) => !line.startsWith(`readonly ${requiredName}=`))
        : constants.map((line) => line.startsWith(`readonly ${requiredName}=`) ? `readonly ${requiredName}=''` : line);
      assert.equal(invalidConstants.length, state === "missing" ? 4 : 5,
        `${requiredName} ${state} control must alter only its selected value`);
      const invalidScript = [
        "set -Eeuo pipefail",
        ...invalidConstants,
        runtimeValidator,
        argumentBuilder,
        "declare -a policy_args=()",
        "if build_identity_projection_policy_args policy_args; then exit 97; else status=$?; fi",
        "[[ $status -eq 70 ]] || exit 98",
        "printf 'INVALID_REQUIRED_POLICY_REJECTED=PASS\\n'",
      ].join("\n");
      const invalidResult = spawnSync(bash.command, [...bash.prefix, "-c", invalidScript], {
        encoding: "utf8",
        maxBuffer: 1024 * 1024,
        stdio: ["ignore", "pipe", "pipe"],
      });
      assert.equal(invalidResult.error, undefined, `${requiredName} ${state} fail-closed control must launch`);
      assert.equal(invalidResult.signal, null, `${requiredName} ${state} fail-closed control must not be signaled`);
      assert.equal(invalidResult.status, 0, `${requiredName} ${state} must be rejected before jq arguments are constructed`);
      assert.equal(invalidResult.stdout, "INVALID_REQUIRED_POLICY_REJECTED=PASS\n");
      assert.equal(invalidResult.stderr, "");
    }
  }
});

test("history workflow gates scanning on exact acknowledgment controls and keeps unresolved findings blocking", () => {
  const workflow = readFileSync(path.join(repositoryDirectory, ".github", "workflows", "ci.yml"), "utf8");
  assert.match(workflow, /^permissions:\r?\n  contents: read$/mu, "workflow permissions must remain read-only");
  assert.match(workflow, /SYNTHETIC_CONTROL_ID='allowlist-nonliteral-identity-projection-v2'/u, "fingerprint must bind the current scanner and identity control policy");
  assert.doesNotMatch(workflow, /SYNTHETIC_CONTROL_ID='allowlist-nonliteral-controls-v1'/u, "the superseded synthetic-control identifier must be rejected");
  assert.match(workflow, /FINDING_IDENTITY_POLICY='FuturePath-finding-identity-v1'/u, "finding identity digest policy must remain unchanged");
  assert.match(workflow, /FuturePath-history-scan-v4/u, "history fingerprint must bind acknowledgment semantics");
  assert.match(workflow, /ACKNOWLEDGMENT_POLICY_VERSION='FuturePath-exact-finding-acknowledgments-v1'/u, "exact acknowledgment policy version must be fixed");
  assert.match(workflow, /ACKNOWLEDGMENT_POLICY_DIGEST='ef9d93b160d5898cf55d630b3256bdb8fdbbcd6bd912b85a04e38447435d0b26'/u, "exact canonical acknowledgment policy digest must be fixed");
  assert.match(workflow, /ACKNOWLEDGMENT_CONTROL_ID='exact-finding-acknowledgments-v3'/u, "the shared argument control must be fingerprinted");
  assert.match(workflow, /readonly ACKNOWLEDGMENT_JUSTIFICATION='Synthetic invalid password used only for a loopback negative-login check; request expects 401 and verifies authentication did not succeed\.'/u, "the Bash justification must be initialized before strict-mode use");
  assert.match(workflow, /readonly ACKNOWLEDGMENT_REVIEW_REFERENCE='Stage 11\.2D\.14'/u, "the Bash review reference must be initialized before strict-mode use");
  assert.match(workflow, /expected_justification != ACKNOWLEDGMENT_JUSTIFICATION/u, "policy self-test must validate the Bash/Python justification bridge");
  assert.match(workflow, /expected_review_reference != ACKNOWLEDGMENT_REVIEW_REFERENCE/u, "policy self-test must validate the Bash/Python review-reference bridge");
  assert.match(workflow, /build_identity_projection_policy_args policy_args/u, "all jq projections must use the shared validated argument builder");
  assert.match(workflow, /local -n output_args="\$output_name"/u, "the argument builder must populate the caller's array without duplicating jq arguments");
  assert.equal((workflow.match(/71\) category='ACKNOWLEDGMENT_POLICY_INVALID'/gu) ?? []).length, 2,
    "synthetic and actual projection failures must report missing policy arguments as an acknowledgment-policy error");
  assert.ok(
    workflow.indexOf('if python3 "$identity_parser_file" --self-test-acknowledgments')
      < workflow.indexOf('run_identity_phase EMPTY_REPORT'),
    "acknowledgment fields must validate before the first jq projection call",
  );
  assert.match(workflow, /ACKNOWLEDGMENT_EXPECTED_IDENTITIES = frozenset\(\{/u, "only the two reviewed identity digests may be acknowledged");
  assert.match(workflow, /commit": "3106a86e71b9fc9456067f82bed1b1d7bd838841"/u, "the first reviewed commit must match exactly");
  assert.match(workflow, /commit": "ce297768f4ec97b2daf2ca40ff9ddc14e709536e"/u, "the second reviewed commit must match exactly");
  assert.match(workflow, /def match_acknowledgment\(/u, "acknowledgment matching must use the canonical identity");
  assert.match(workflow, /all\(entry\.get\(key\) == value for key, value in fields\.items\(\)\)/u, "all canonical identity fields must match exactly");
  assert.match(workflow, /len\(matches\) > 1/u, "ambiguous acknowledgment matches must fail closed");
  assert.match(workflow, /def validate_acknowledgment_policy\(/u, "acknowledgment entries must be validated before use");
  assert.match(workflow, /canonical_acknowledgment_policy_digest\(/u, "acknowledgment entries must have a deterministic policy digest");
  assert.match(workflow, /false-original .* 0 0/u, "original false-value probe must remain");
  assert.match(workflow, /false-corrected .* 3 1 generic-api-key/u, "corrected false-value probe must remain");
  assert.match(workflow, /true-corrected .* 3 1 generic-api-key/u, "corrected true-value probe must remain");
  assert.match(workflow, /null-corrected .* 3 1 generic-api-key/u, "corrected null-value probe must remain");
  assert.match(workflow, /ordinary-corrected .* 3 1 aws-access-token/u, "ordinary positive probe must remain");
  assert.match(workflow, /negative-corrected .* 0 0/u, "negative probe must remain");
  assert.match(workflow, /--redact=100/u, "full scanner redaction must remain enabled");
  assert.match(workflow, /SYNTHETIC_CONTROL_STATUS='FAIL'\s+fail SYNTHETIC_CONTROL_FAILED 1/u, "scanner controls must fail closed");
  assert.match(workflow, /IDENTITY_SYNTHETIC_CONTROL_STATUS='FAIL'/u, "identity controls must fail closed by default");
  assert.match(workflow, /run_identity_phase EMPTY_REPORT/u, "empty report identity control must run");
  assert.match(workflow, /run_identity_phase POSITIVE_REPORT/u, "positive report identity control must run");
  assert.match(workflow, /run_identity_parser "\$report_file" "\$scan_repo"/u, "actual findings must use the shared identity parser");
  assert.match(workflow, /validate_identity_projection "\$TOTAL_FINDINGS" 0 null "\$identity_json_file"/u, "actual findings must use the shared jq validator");
  assert.match(workflow, /reviewed-candidate-self-test/u, "reviewed-candidate matcher must be exercised");
  assert.match(workflow, /validate_identity_projection 1 1 0 "\$identity_control_invalid_output"/u, "inconsistent synthetic counts must be rejected");
  assert.match(workflow, /\.identified \+ \.withheld == \.total/u, "identified and withheld counts must reconcile to total findings");
  assert.match(workflow, /REPORT_VALID='valid'/u, "scanner report validity must be tracked separately");
  assert.match(workflow, /IDENTITY_VALID='valid'/u, "identity projection validity must be tracked separately");
  assert.match(workflow, /"acknowledged": acknowledged/u, "acknowledged findings must be counted from exact matches");
  assert.match(workflow, /"unresolved": total - acknowledged/u, "all findings not exactly acknowledged must remain unresolved");
  assert.match(workflow, /duplicate\["acknowledged"\] == 0/u, "duplicate controls must not inflate acknowledgment counts");
  assert.match(workflow, /duplicate\["unresolved"\] == 2/u, "duplicate identities must remain unresolved");
  assert.match(workflow, /withheld\["unresolved"\] == 1/u, "withheld identities must remain unresolved");
  assert.match(workflow, /ACKNOWLEDGED_REPORT/u, "both exact approved identities must pass a hosted positive control");
  assert.match(workflow, /MIXED_ACKNOWLEDGMENT_REPORT/u, "an unknown identity must remain unresolved in a mixed control");
  assert.match(workflow, /WITHHELD_ACKNOWLEDGMENT_REPORT/u, "withheld identities must remain unresolved");
  assert.match(workflow, /DUPLICATE_ACKNOWLEDGMENT_REPORT/u, "duplicate report identities must not count as acknowledged");
  assert.match(workflow, /FINAL_CLASSIFICATION_CONTROLS/u, "classification and mandatory failure controls must run before projection");
  assert.match(workflow, /acknowledged \+ unresolved == total/u, "acknowledged and unresolved findings must reconcile to total");
  assert.match(workflow, /withheld <= unresolved/u, "withheld findings must remain unresolved");
  assert.match(workflow, /REVIEWED_FALSE_POSITIVES/u, "fully acknowledged findings must have a distinct non-clean result");
  assert.match(workflow, /success_result_is_permitted REVIEWED_FALSE_POSITIVES 0 PASS PASS/u, "cleanup and summary gates must permit reviewed success only when passing");
  assert.match(workflow, /reviewed_candidate_count.*None if total > MAX_PROCESSED_FINDINGS/u, "oversized findings must withhold the reviewed-candidate count");
  assert.match(workflow, /reviewed_candidate_count \/\/ "UNAVAILABLE"/u, "unavailable reviewed-candidate count must remain explicit");
  assert.match(workflow, /start_column.*end_column/u, "column metadata validation must remain");
  assert.match(workflow, /columns=\\\(if \.start_column == null/u, "nullable columns must remain safely represented");
  assert.match(workflow, /\$gitleaks" git \\\s+--log-opts="\$REVISION_ARGS"/u, "the history scanner command must retain its revision arguments");
  assert.match(workflow, /CI_FINDING_IDENTITY_PARSER_BEGIN/u, "the embedded parser source marker must remain");
  assert.match(workflow, /CI_FINDING_IDENTITY_PARSER_END/u, "the embedded parser end marker must remain");
  assert.match(workflow, /acknowledgment-policy-version=%s/u, "acknowledgment policy version must bind into the reference fingerprint");
  assert.match(workflow, /acknowledgment-policy-digest=%s/u, "acknowledgment policy digest must bind into the reference fingerprint");
  assert.match(workflow, /persist-credentials: false/u, "checkout credentials must not persist");
  assert.match(workflow, /Require Linux document symlink test to execute and pass/u, "Linux symlink verification must remain mandatory");
  assert.doesNotMatch(workflow, /actions\/upload-artifact@/u, "scanner artifacts must not be uploaded");
  const actionPins = [...workflow.matchAll(/^\s+uses:\s+[^@\s]+@([0-9a-f]+)(?:\s|$)/gmu)];
  assert.ok(actionPins.length > 0, "workflow should retain pinned external actions");
  assert.ok(actionPins.every(([, sha]) => sha.length === 40), "external action references must use full commit SHAs");
  const historyJob = workflow.slice(workflow.indexOf("  history-secret-scan:"));
  assert.match(historyJob, /permissions:\r?\n      contents: read/u);
  assert.match(historyJob, /umask 077/u);
  assert.match(historyJob, /--redact=100/u);
  assert.match(historyJob, /SYNTHETIC_CONTROL_STATUS='PASS'/u);
  assert.ok(
    historyJob.indexOf("SYNTHETIC_CONTROL_STATUS='PASS'") < historyJob.indexOf('"$gitleaks" git \\\n            --log-opts="$REVISION_ARGS"'),
    "synthetic probes must pass before the real history scan",
  );
  for (const job of ["backend-ci", "frontend-ci", "history-secret-scan"]) {
    assert.match(workflow, new RegExp(`name: ${job}`, "u"));
  }
});
