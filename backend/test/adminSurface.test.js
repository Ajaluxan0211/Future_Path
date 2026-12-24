import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const testDirectory = path.dirname(fileURLToPath(import.meta.url));
const repositoryRoot = path.resolve(testDirectory, "../..");

function readSource(relativePath) {
  return readFileSync(path.join(repositoryRoot, relativePath), "utf8");
}

const adminRoutes = readSource("src/routes/AdminRoutes.jsx");
const appRoutes = readSource("src/routes/AppRoutes.jsx");
const sidebar = readSource("src/components/admin/AdminSidebar.jsx");
const profileMenu = readSource("src/components/admin/AdminProfileMenu.jsx");
const topbar = readSource("src/components/admin/AdminTopbar.jsx");

test("retired admin demo URLs use the authenticated admin not-found route", () => {
  for (const route of ["analytics", "notifications", "admin-users", "settings"]) {
    assert.doesNotMatch(adminRoutes, new RegExp(`path=["']${route}["']`));
    assert.doesNotMatch(sidebar, new RegExp(`/admin/${route}`));
    assert.doesNotMatch(profileMenu, new RegExp(`/admin/${route}`));
  }

  assert.match(adminRoutes, /<Route path="\*" element={<NotFound \/>} \/>/);
});

test("real read-only audit logs page is mounted inside protected admin routes", () => {
  const auditPage = readSource("src/pages/Admin/AuditLogs.jsx");
  assert.match(adminRoutes, /const AuditLogs = lazy\(\(\) => import\('\.\.\/pages\/Admin\/AuditLogs'\)\)/);
  assert.match(adminRoutes, /<Route element={<RequireAdmin><AdminLayout \/><\/RequireAdmin>}>[\s\S]*<Route path="audit-logs" element={<AuditLogs \/>} \/>/);
  assert.match(sidebar, /label: 'Audit Logs', path: '\/admin\/audit-logs'/);
  assert.match(auditPage, /\/api\/admin\/audit-logs/);
  assert.match(auditPage, /credentials: 'include'/);
  assert.match(auditPage, /cache: 'no-store'/);
  assert.doesNotMatch(auditPage, /localStorage|sessionStorage|Export CSV|Live Tail|initialLogs|dangerouslySetInnerHTML/);
});

test("supported admin management routes remain mounted", () => {
  for (const route of [
    "agency-verification",
    "agencies",
    "enquiries",
    "users",
    "scam-reports",
    "countries",
    "country-comparison",
    "visas",
    "courses",
    "universities",
    "scholarships",
    "stories",
  ]) {
    assert.match(adminRoutes, new RegExp(`path="${route}"`));
  }

  assert.match(adminRoutes, /<Route index element={<Dashboard \/>} \/>/);
  assert.match(adminRoutes, /<RequireAdmin><AdminLayout \/><\/RequireAdmin>/);
  assert.match(appRoutes, /<Route path="\/admin\/login" element={<AdminLogin \/>} \/>/);
});

test("student and agency account architecture remains public-site based", () => {
  assert.match(appRoutes, /<Route path="\/student\/dashboard" element={<Navigate to="\/" replace \/>} \/>/);
  assert.match(appRoutes, /<Route path="\/agency\/dashboard" element={<Navigate to="\/" replace \/>} \/>/);
  assert.match(appRoutes, /<RequireStudent><AccountPage><StudentProfile \/><\/AccountPage><\/RequireStudent>/);
  assert.match(appRoutes, /<RequireAgency><AccountPage><AgencyProfileSettings \/><\/AccountPage><\/RequireAgency>/);
});

test("AdminRoutes page imports match the case-sensitive source directory and files", () => {
  const pagesDirectory = path.join(repositoryRoot, "src/pages");
  const directoryEntries = readdirSync(pagesDirectory);
  const adminDirectory = directoryEntries.find((entry) => entry.toLowerCase() === "admin");
  assert.ok(adminDirectory, "admin page directory exists");

  const importPaths = [...adminRoutes.matchAll(/import\(['"](\.\.\/pages\/Admin\/[^'"]+)['"]\)/g)]
    .map((match) => match[1]);
  assert.ok(importPaths.length > 0, "AdminRoutes imports admin page components");

  for (const importPath of importPaths) {
    const [, importedDirectory, importedFile] = importPath.match(/^\.\.\/pages\/([^/]+)\/([^/]+)$/) ?? [];
    assert.equal(importedDirectory, adminDirectory, `directory casing matches for ${importPath}`);

    const actualFile = readdirSync(path.join(pagesDirectory, adminDirectory))
      .find((entry) => entry.toLowerCase() === `${importedFile}.jsx`.toLowerCase());
    assert.equal(actualFile, `${importedFile}.jsx`, `file casing matches for ${importPath}`);
  }
});

test("admin topbar no longer exposes demo notification or nonfunctional search controls", () => {
  assert.doesNotMatch(topbar, /NotificationBell/);
  assert.doesNotMatch(topbar, /Search anything/);
  assert.match(topbar, /AdminProfileMenu/);
});

test("backend package test command uses the built-in Node test runner", () => {
  const backendPackage = JSON.parse(readSource("backend/package.json"));
  assert.equal(backendPackage.scripts.test, "node --test");
});
