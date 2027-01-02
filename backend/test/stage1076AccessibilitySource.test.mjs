import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const testDirectory = path.dirname(fileURLToPath(import.meta.url));
const repositoryRoot = path.resolve(testDirectory, "../..");
const source = (relativePath) => readFileSync(path.join(repositoryRoot, relativePath), "utf8");

test("shared dialog focus handling enters, contains, dismisses and restores focus", () => {
  const hook = source("src/hooks/useDialogFocus.js");
  assert.match(hook, /initialTarget\.focus\(\)/);
  assert.match(hook, /event\.key === 'Escape'/);
  assert.match(hook, /event\.shiftKey[\s\S]*last\.focus\(\)/);
  assert.match(hook, /!event\.shiftKey[\s\S]*first\.focus\(\)/);
  assert.match(hook, /previouslyFocused\?\.isConnected[\s\S]*previouslyFocused\.focus\(\)/);
});

test("mounted administrator panels and public story form expose named modal boundaries", () => {
  const dialogSources = [
    "src/pages/Admin/AgencyEnquiries.jsx",
    "src/pages/Admin/Countries.jsx",
    "src/pages/Admin/CountryComparison.jsx",
    "src/pages/Admin/CoursesIntegrated.jsx",
    "src/pages/Admin/ScamReports.jsx",
    "src/pages/Admin/Scholarships.jsx",
    "src/pages/Admin/SuccessStories.jsx",
    "src/pages/Admin/Universities.jsx",
    "src/pages/Admin/Visas.jsx",
    "src/pages/Storie/Storie.jsx",
  ];
  for (const file of dialogSources) {
    const code = source(file);
    assert.match(code, /useDialogFocus/, `${file} uses shared focus management`);
    assert.match(code, /role="dialog"[\s\S]*aria-modal="true"/, `${file} names a modal boundary`);
    assert.match(code, /aria-labelledby=/, `${file} associates a visible heading`);
  }
  assert.equal((source("src/pages/Admin/CountryComparison.jsx").match(/useDialogFocus\(/g) || []).length, 2);
  assert.equal((source("src/pages/Admin/ScamReports.jsx").match(/useDialogFocus\(/g) || []).length, 2);
});

test("public mobile and account disclosures provide state, controls and keyboard dismissal", () => {
  const navbar = source("src/components/Navbar.jsx");
  assert.match(navbar, /aria-controls="mobile-navigation"/);
  assert.match(navbar, /aria-controls="desktop-explore-menu"/);
  assert.match(navbar, /aria-controls="mobile-explore-menu"/);
  assert.match(navbar, /event\.key !== 'Escape'/);
  assert.match(navbar, /accountTriggerRef\.current\?\.focus\(\)/);
  assert.match(navbar, /mobileTriggerRef\.current\?\.focus\(\)/);
  assert.match(navbar, /mobileNavigationRef\.current\.contains\(event\.target\)/);
});

test("student account popover uses ordinary navigation semantics and restores focus on Escape", () => {
  const layout = source("src/layouts/StudentLayout.jsx");
  assert.match(layout, /<nav id="student-account-menu"/);
  assert.doesNotMatch(layout, /role="menu"|role="menuitem"/);
  assert.match(layout, /accountTriggerRef\.current\?\.focus\(\)/);
  assert.match(layout, /aria-controls="student-account-menu"/);
});

test("administrator logout confirmation has initial focus, containment and Escape dismissal", () => {
  const menu = source("src/components/admin/AdminProfileMenu.jsx");
  assert.match(menu, /role="dialog"[\s\S]*aria-modal="true"/);
  assert.match(menu, /cancelLogoutRef\.current\?\.focus\(\)/);
  assert.match(menu, /data-admin-logout-dialog/);
  assert.match(menu, /event\.key === 'Escape'/);
  assert.match(menu, /profileButtonRef\.current\?\.focus\(\)/);
});

test("Explore cards are native links and registration passwords have named visibility controls", () => {
  const explore = source("src/pages/Explore/Explore.jsx");
  assert.match(explore, /<Link[\s\S]*to=\{sec\.to\}/);
  assert.doesNotMatch(explore, /onClick=\{\(\) => navigate\(sec\.to\)\}/);

  const studentRegister = source("src/pages/Auth/StudentRegister.jsx");
  const agencyRegister = source("src/pages/Auth/AgencyRegister.jsx");
  for (const code of [studentRegister, agencyRegister]) {
    assert.match(code, /aria-label=\{showPassword \? ["']Hide/);
    assert.match(code, /aria-pressed=\{showPassword\}/);
    assert.match(code, /autoComplete=["']new-password["']/);
  }
  assert.match(studentRegister, /showConfirmPassword/);
  assert.match(agencyRegister, /AUTOCOMPLETE_BY_FIELD/);
  assert.match(agencyRegister, /ownerName:\s*'name'/);
  assert.match(agencyRegister, /phone:\s*'tel'/);
});

test("keyboard focus and reduced-motion preferences have global source fallbacks", () => {
  const styles = source("src/index.css");
  const footer = source("src/components/Footer.jsx");
  assert.match(styles, /:focus-visible\s*\{[\s\S]*outline:[^;]+currentColor/);
  assert.match(styles, /prefers-reduced-motion:\s*reduce/);
  assert.match(footer, /min-h-11[\s\S]*focus-visible:outline/);
});
