import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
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
  const changed = spawnSync("git", ["diff", "--name-only", "-z"], {
    cwd: repositoryDirectory,
    encoding: "buffer",
    stdio: ["ignore", "pipe", "ignore"],
  });
  assert.equal(changed.status, 0);

  const staged = spawnSync("git", ["diff", "--cached", "--name-only", "-z"], {
    cwd: repositoryDirectory,
    encoding: "buffer",
    stdio: ["ignore", "pipe", "ignore"],
  });
  assert.equal(staged.status, 0);

  const untracked = spawnSync("git", ["ls-files", "--others", "--exclude-standard", "-z"], {
    cwd: repositoryDirectory,
    encoding: "buffer",
    stdio: ["ignore", "pipe", "ignore"],
  });
  assert.equal(untracked.status, 0);

  const intended = [changed.stdout, staged.stdout, untracked.stdout]
    .map((value) => value.toString("utf8"))
    .join("")
    .split("\0")
    .filter(Boolean);
  const ignored = spawnSync("git", ["check-ignore", "--no-index", "--stdin"], {
    cwd: repositoryDirectory,
    input: intended.join("\n") + "\n",
    encoding: "utf8",
    stdio: ["pipe", "pipe", "ignore"],
  });
  assert.ok([0, 1].includes(ignored.status));
  assert.equal(ignored.stdout, "", "current intended changes must not match ignore rules");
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
