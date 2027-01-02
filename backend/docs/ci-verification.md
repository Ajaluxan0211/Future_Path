# Continuous integration

The GitHub Actions workflow runs on pull requests targeting `main`, pushes to
`feature/codex-development` and `main`, and manual dispatch. It uses the
GitHub-hosted `ubuntu-24.04` runner and Node.js 24. The action references in the
workflow are pinned to full commit SHAs.

The selected action releases, resolved commits and official sources were
verified on 2026-12-25:

| Action | Release | Pinned commit | Official sources |
| --- | --- | --- | --- |
| `actions/checkout` | `v7.0.1` | `3d3c42e5aac5ba805825da76410c181273ba90b1` | [release](https://github.com/actions/checkout/releases/tag/v7.0.1), [commit](https://github.com/actions/checkout/commit/3d3c42e5aac5ba805825da76410c181273ba90b1) |
| `actions/setup-node` | `v7.2.0` | `8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce` | [release](https://github.com/actions/setup-node/releases/tag/v7.2.0), [commit](https://github.com/actions/setup-node/commit/8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce) |

Both release pages resolve to signed commits in the corresponding official
repositories. Their tag references are direct commit references, so no
annotated-tag peel was required. The action manifests use the Node 24 action
runtime. Node.js 24 was listed as LTS on the verification date; the committed
Vite/plugin engine floor and Prisma engine floor are compatible with Node 24.
The runtime used internally by an action is distinct from the Node version
installed for FuturePath commands, even though both are Node 24 here.
`ubuntu-24.04` is a supported GitHub-hosted runner label.

## Required checks

The existing stable job and branch-protection check names are:

- `backend-ci`
- `frontend-ci`

Require both existing checks before merging. Once `history-secret-scan` has
been reviewed on `main`, add that exact check name to the required-check set
before relying on it as a release control. Configure branch protection
separately in GitHub; this workflow does not change repository settings and no
claim is made that branch protection currently requires this job.

## Backend

The backend job installs from `backend/package-lock.json` with `npm ci`,
validates the Prisma schema, generates Prisma Client, and runs `npm test`.
Prisma receives a synthetic PostgreSQL URL on loopback port 1. SMTP settings
also point to loopback port 1, so CI has no production database or mail
credentials. The job does not run migrations or seed data.

Linux CI separately runs the private-document symlink rejection test and
requires a non-skipped passing TAP result. This covers the file-system behavior
that cannot be exercised on every Windows development environment.

## Frontend

The frontend job installs from the root lockfile with `npm ci`, runs lint, and
builds with the reserved synthetic API origin
`https://api.futurepath-ci.invalid`. It does not publish or deploy the build.
The previously accepted Vite chunk-size warning remains a performance item;
this workflow does not change bundling.

## Git history secret scan

The `history-secret-scan` job runs on the GitHub-hosted `ubuntu-24.04` runner
with a 20-minute limit and `contents: read`. It does not check out the working
tree, invoke a repository helper, use `pull_request_target`, request a
production environment, or use production secrets. It fetches only the public
`refs/heads/main` and `refs/heads/feature/codex-development` references into a
new runner-temporary Git repository. No persisted checkout credential is
created. The job's GitHub token is not used by the scanner.

The job downloads the versioned official Gitleaks Linux x64 archive during the
job, checks its SHA-256 before extraction, then verifies the executable reports
version `8.30.1`. The archive is
[`gitleaks_8.30.1_linux_x64.tar.gz`](https://github.com/gitleaks/gitleaks/releases/download/v8.30.1/gitleaks_8.30.1_linux_x64.tar.gz);
the pinned digest is
`551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb`. The
official release lists this archive and digest, and identified v8.30.1 as the
latest release when checked on 2026-12-26
([release](https://github.com/gitleaks/gitleaks/releases/tag/v8.30.1),
[release assets and checksums](https://github.com/gitleaks/gitleaks/releases/expanded_assets/v8.30.1)).
The reviewed release metadata did not expose a separate upstream signature or
provenance attestation for this archive. Verification therefore anchors
distribution integrity to the official GitHub release metadata and the
reviewed, committed digest; it does not claim independent publisher
attestation. As of 2026-12-26, an open upstream issue also reports that the
`v8.30.1` tag is not reachable from the default branch, and a Gitleaks
collaborator described the release as a mistake
([upstream issue](https://github.com/gitleaks/gitleaks/issues/2086)). The
digest still pins the exact official release bytes, but does not prove how
those bytes were built. Stage 11.2C must explicitly review this provenance
limitation before publication. If policy requires independently verified
build provenance, select a release with verifiable provenance instead of
weakening or bypassing the checksum check.

Gitleaks runs its `git` patch-history mode over both exact branch references
with explicit `--root`, `--full-history` and separate merge-parent diffs. The
revision arguments include `--text`, which makes Git emit patch content for
text files even when a repository-controlled `.gitattributes` marks them
`-diff`. External diff drivers and text conversion remain disabled. This
prevents a commit from hiding ordinary text additions by changing Git diff
attributes. For binary-heavy histories, forcing text patches can increase
runtime and memory use; the job retains its 20-minute workflow and 600-second
scanner limits and fails closed on timeout or resource failure. It does not
exclude large paths to reduce runtime. The job checks both refs before and
after scanning and, for pull requests, checks
that the PR head repository, branch and SHA match the scanned feature ref. A
push event is likewise checked against the corresponding current remote SHA.
An event whose expected head differs, a fetch that does not match the initial
refs, or refs that change before the final check cannot produce a clean
result.

This coverage means the commits reachable from the two named public branch
refs at the recorded SHAs, scanned as Git patches. It does not cover deleted
branches, unreachable objects, hidden refs, GitHub-side caches, external forks,
local-only files, or every historical tree snapshot as a separate full-tree
scan. Gitleaks' `git` mode reads `git log -p`; its patch behavior is not a
claim that every historical tree was independently checked out and scanned
([Gitleaks v8.30.1 README](https://github.com/gitleaks/gitleaks/blob/v8.30.1/README.md)).

The fingerprint is SHA-256 over a canonical UTF-8 byte stream restricted to
ASCII fields, with LF line endings and no timestamp. The current format is
`FuturePath-history-scan-v4`, followed in order by repository identity, the
`main` ref and SHA, the feature ref and SHA, the exact revision-argument
string, scanner version and archive SHA-256, the immutable official
configuration source commit and source digest, the effective corrected
configuration digest, the correction identity, configuration identity, the
synthetic runtime-control identity, and the finding-identity policy.
Configuration identity includes the full official rule set, empty ignore
directory, inline-allow handling, absence of a baseline, full redaction, JSON
report mode, finding exit code and scanner timeout. It then contains one
`reachable-commit=<full lowercase SHA>` line for every unique
commit reachable from either ref, sorted bytewise in the C locale. The job
summary records scan start and completion timestamps separately from this
fingerprint.

The job retrieves the complete Gitleaks v8.30.1 default configuration from
the immutable official source commit
[`83d9cd684c87d95d656c1458ef04895a7f1cbd8e`](https://github.com/gitleaks/gitleaks/blob/83d9cd684c87d95d656c1458ef04895a7f1cbd8e/config/gitleaks.toml).
It verifies the source bytes against SHA-256
`e163e53b9e7e8a8511e77271e2b323ed057759542a6d988258afe3a1fa329caf` before
processing. The source has 222 detection rule blocks and one affected global
allowlist expression. The workflow requires that exact expression to occur
once inside `[allowlist]`, replaces only that expression, and verifies the
result against effective SHA-256
`9ad910b401b67eba450292914a458152b1d75b26d85e59964ef6992fe7dc9db5`. Any
source digest mismatch, missing or duplicate expression, unexpected section
placement, or effective digest mismatch fails the job before scanning. No
additional configuration file or third-party rule set is used.

The original global regex `(?i)^true|false|null$` is affected by alternation
precedence: it matches strings beginning with `true`, containing `false`, or
ending with `null`, in addition to the intended whole-value literals. The
global `[allowlist]` expression is evaluated against each finding's extracted
secret by the detector, so it can suppress a candidate from any inherited
default rule. The effective configuration changes it to
`(?i)^(?:true|false|null)$`, which preserves case-insensitive filtering of
exact boolean and null literals while anchoring every alternative to the full
value. Paths, stopwords, unrelated allowlists and all 222 rule blocks remain
unchanged. Gitleaks configuration extension appends allowlist arrays, so a
small config extending `useDefault = true` cannot remove the defective
inherited expression; the job instead passes the verified full configuration
directly with `--config` and does not use `useDefault`.

Gitleaks configuration environment variables are cleared; the repository is
not checked out, so repository `.gitleaks.toml` files cannot select rules. An
empty temporary ignore directory is explicitly selected, no baseline is
supplied, and `--ignore-gitleaks-allow` makes inline `gitleaks:allow` comments
ineffective. Full redaction is required with `--redact=100`; the private JSON
report must be a valid array and each finding must have the expected
identifying fields and a redacted `Secret`. Scanner stdout, stderr and the raw
report stay in the private temporary workspace, which is removed before the
result is summarized. The shell sets `umask 077`, creates the workspace with
mode `0700`, and changes any regular report file to mode `0600` before reading
it; a symlink, non-regular report or permission failure is an error. No report
artifact, SARIF, match, source excerpt or finding detail is published.

GitHub's advisory database lists unreviewed moderate advisory
[GHSA-w4h6-9gpx-7gm5 / CVE-2026-124039](https://github.com/advisories/GHSA-w4h6-9gpx-7gm5)
for Gitleaks through v8.30.1. It describes scan reports created with default
file permissions when redaction is not enabled; the advisory lists no patched
version. This job uses full redaction and private file permissions on an
ephemeral GitHub-hosted runner, which mitigates that local report-read risk for
this workflow but does not fix the upstream implementation. The owner accepted
this advisory and the configuration-provenance residual risk for isolated
GitHub-hosted CI only. Reassess before moving this job to a shared or self-hosted
runner, and review the advisory status before broadening the workflow's use.

The allowlist defect was reported in [upstream issue
#2293](https://github.com/gitleaks/gitleaks/issues/2293); the proposed
correction is in [upstream PR
#2294](https://github.com/gitleaks/gitleaks/pull/2294), which was still open
when this workflow was prepared. The CI correction is a one-expression change
to an exact, pinned official configuration snapshot, not a Gitleaks rule
change. A separate v8.30.1 report that claimed default rules detected nothing
was closed after a follow-up showed the sample matched a built-in placeholder
stopword; it does not establish a general scanner failure.

The first hosted execution completed on the published CI commit, but CI did not
pass. The backend regression suite failed in the clean-checkout inventory test:
the test supplied a newline to `git check-ignore --stdin` when its intended
path list was empty. The corrected test returns without invoking Git for an
empty inventory and uses NUL-delimited paths with strict status validation for
nonempty inventories. The dedicated Linux document-symlink test remains
mandatory and runs after the backend suite.

The first history job reported a valid finding result with Gitleaks exit code
`3`, reference stability `PASS`, and cleanup `PASS`. The finding identity was
not available in the aggregate result, so no finding was assumed to be the
previously reviewed negative-login test fixture. At that revision no finding
was acknowledged; unknown, additional, malformed, ambiguous, or withheld
findings remained unresolved and blocking. The current exact policy below was
added only after Stage 11.2D.14 reconciled two complete finding identities.

The later hosted runs `51935329774` and `51935335573` reported
`SCANNER_ERROR`, exit `1`, `references=NOT_TESTED`, and `cleanup=PASS`. Those
aggregate fields do not identify which pre-scan or scan phase failed; in
particular, `references=NOT_TESTED` is not evidence that a synthetic probe
failed. The runtime cause remains unresolved, and no new Gitleaks execution or
local scan is claimed here. The workflow now emits fixed phase checkpoints,
sanitized failure categories, numeric exit status and script line where
available. Each synthetic probe reports only its fixed label, expected and
actual exit status, report existence and validity, finding count, and an
allowlisted rule identifier. Raw scanner output, report data, matches and
secrets remain private. Summary and cleanup errors are reported separately
without replacing an earlier primary failure classification.

Checkpoints cover environment preflight, remote references and event checks,
private workspace creation, repository initialization/fetch/completeness,
archive download/integrity/extraction, scanner version, configuration
directory/download/source/transformation/effective integrity, synthetic
fixture and repository creation, each of the eleven named probes, fingerprint
generation, the history scan, report validation, finding identity projection,
reference stability, cleanup, and summary writing. Identity parser and validator
failures use fixed categories and numeric exit statuses. They do not emit parser
exceptions, jq diagnostics, report fields, matches, or secret values.

The diagnostic change does not alter the eleven synthetic probes, their
expected outcomes, the scanner arguments, the built-in rule set, the history
revision arguments, report redaction, reference checks, or finding policy.
Synthetic repository creation now explicitly stops when its private
directory-creation command fails; this avoids relying on `errexit` inside a
function invoked from a conditional. The existing Gitleaks advisory and
provenance residual risks remain accepted for isolated GitHub-hosted CI only.

Run `51945510652` identified the remaining scanner-exit handling defect. Its
generated Bash line `704` maps to workflow source line `828`, the main Gitleaks
invocation.
The command intentionally returns `3` when it finds one or more findings. Under
the workflow's active `ERR` trap, `set +e` did not prevent that expected
nonzero status from invoking the trap before `SCANNER_EXIT` was recorded. The
diagnostic consequently classified the expected findings status as an
unexpected command failure and retained the last synthetic probe label.

The scanner invocation now captures its status in an explicit `if`/`else`
conditional: `0` and `3` both continue to mandatory report validation and
finding reconciliation. The existing result classifier accepts only a valid
empty report with exit `0` as clean, or a valid positive report with exit `3`
as findings; every other status/count combination fails closed. Report
validation and remote-reference stability checks remain required, and the
`ERR` trap remains active for failures outside this conditional. After all
synthetic controls pass, their active diagnostic label is cleared so a later
failure cannot be attributed to the last completed probe. This correction does
not change scanner arguments, synthetic fixtures, scanning scope, scanner
configuration, checksums, or finding identity semantics. Hosted run `52079316022`
reached history scanning with all eleven scanner probes passing and reported the
expected scanner finding status before failing later during identity projection.
The pinned Gitleaks executable was not run locally.

The history report parser publishes only a validated identity projection:
rule identifier, normalized repository-relative path, full source commit SHA,
line range, optional validated column range, verified Git blob object ID, and a
SHA-256 identity digest over those non-secret fields. It checks that the commit
is in the scanned reachable inventory and resolves the path to a blob in that
commit. If the path was
deleted at that commit, it accepts a parent blob only when all parents resolve
to the same blob; ambiguous merge-parent or deleted-content cases are withheld.
Line bounds are checked against the source blob without publishing its content.
Untrusted Gitleaks fingerprints and all match, secret, description, author, and
message fields are excluded from the summary. Unsafe or oversized paths,
unresolved source objects, duplicate identities, and findings beyond the
reporting limit increase the withheld count and remain blocking. The summary
is bounded to 20 identities and reports the total and withheld counts. To cap
source-object work, reports above 1,000 findings are wholly withheld; in that
case the reviewed-candidate count is reported as unavailable rather than
misstated as zero.

Identity projection validation is separate from scanner report validation. The
scanner report must first satisfy its redaction and schema checks. A private
Python parser then validates report and inventory inputs and emits only the
bounded identity projection. A shared jq validator checks both the empty and
positive hosted identity controls and the actual projection, including
`identified + withheld = total`. Parser argument, input, internal, execution,
JSON validation, jq execution/compilation, and output permission failures are
classified separately using fixed labels and numeric statuses. The parser uses
exit `2` for invalid arguments, `3` for report or inventory validation failure,
and `4` for an unexpected internal exception.

The reviewed-candidate marker is a diagnostic label, not an acknowledgment
decision. Acknowledgment is separately decided by exact canonical identity,
including rule, path, commit, line and column ranges, source tree, source blob,
and a recomputed identity digest. No rule-wide, path-wide, commit-wide,
blob-only, regex, baseline, or Gitleaks-layer suppression is used.

Before the actual history scan, the job now runs mandatory controls in a
separate private synthetic Git workspace using the verified binary and full
configuration. Runtime-created nonfunctional fixtures compare the original
configuration only against synthetic commits and require the corrected
configuration to detect nonliteral values beginning with the boolean-like
prefix, containing the false-like substring, or ending with the null-like
suffix. An ordinary synthetic positive and a negative control are also
required. The exact-literal regex semantics are checked separately; the job
does not claim that a built-in detector can meaningfully produce a finding for
short literal values. All probe reports and scanner output remain private and
redacted. A probe failure stops the history scan. The eleven scanner probes
passed in hosted runs `52079316022` and `52079312954`; the new identity
projection controls remain pending hosted verification.

The summary reports scanner version, archive digest, source and effective
configuration digests, synthetic-control identity and status, separate scanner
report and identity-projection validation states, scanned refs and SHAs,
reachable-commit count, the actual fingerprint, scan result and exit code,
total/identified/withheld/acknowledged/unresolved findings, dispositions,
reference stability, and cleanup. Format v4 binds the acknowledgment policy
version, deterministic policy digest, and acknowledgment-control identifier in
addition to the earlier inputs. A changed input requires a new format version.
`CLEAN` is reserved for a valid empty report and scanner exit `0`. A valid
positive report can produce `REVIEWED_FALSE_POSITIVES` only when every finding
is identified and exactly acknowledged, the scanner exit is `3`, counts
reconcile, references are stable, all controls pass, and cleanup and summary
writing succeed. That result is not relabeled as `CLEAN`. Any unresolved or
withheld finding remains `FINDINGS`; scanner, report, identity, policy,
stability, summary, or cleanup failures remain blocking.

The release metadata and Gitleaks CLI behavior were checked against the
[official v8.30.1 release](https://github.com/gitleaks/gitleaks/releases/tag/v8.30.1),
[official release asset list](https://github.com/gitleaks/gitleaks/releases/expanded_assets/v8.30.1),
and [versioned CLI documentation](https://github.com/gitleaks/gitleaks/blob/v8.30.1/README.md).
The CLI documents patch-based Git scanning, explicit log options, configuration
precedence, full redaction, inline-allow handling, JSON reports and finding
exit codes. The standalone binary is used directly; the Gitleaks GitHub Action
and its organization license requirement are not used.

## Security and limits

Jobs request only `contents: read`, do not use `pull_request_target`, and receive
no production secrets. Checkout does not persist its token in the local Git
configuration. The jobs validate code only; deployment and database migration
automation are intentionally separate.

Before projecting actual findings, the job runs the same parser and jq validator
against an empty synthetic report and a positive report backed by a temporary
synthetic Git commit and blob. It also runs the parser's exact reviewed-candidate
matcher self-test. The positive control must resolve one identity with no
withheld finding, while the empty control must reconcile to zero. The synthetic
control identity is fingerprinted separately from the unchanged finding
identity policy, and the control runs before actual finding projection.

The history job is itself introduced from the feature branch being checked.
A successful run from that branch is therefore not independently tamper-proof:
the branch can change the workflow definition it runs. Review this job's
workflow code and its evidence before treating the result as a required check.
This workflow does not establish or change branch protection. The history job
must be reviewed on `main` and configured as a required check separately before
it can act as a release control. GitHub recommends least-privilege token
permissions and passing untrusted event data through environment variables
rather than interpolating it into shell source
([GitHub Actions secure-use guidance](https://docs.github.com/en/actions/reference/security/secure-use)).

The workflow is not a required check until it is reviewed on `main` and
configured as required. The supplied hosted evidence for runs `52079316022` and
`52079312954` shows backend and frontend CI, the mandatory Linux symlink check,
the eleven Gitleaks controls, reference fingerprinting, and history scanner
execution passed before identity projection failed. In the affected revision,
the parser used `if ! python3`, while its `then` branch handled success and its
`else` branch failed. Generated Bash line `1027` maps to workflow source line
`1151`, that `else` failure. A successful Python exit `0` therefore entered the
failure branch; a harmless Bash reproduction confirmed this negation behavior.
The current implementation captures the parser status without negation. The
new identity projection controls and granular diagnostics require hosted
verification after publication. No clean history scan is claimed here.

## Exact historical acknowledgment policy

Stage 11.2D.14 reconciled two historical findings as confirmed false positives.
Both source occurrences are fixed components of a deliberately invalid
password used by a loopback negative-login check; the request expects HTTP 401
and verifies that authentication did not succeed. This source review does not
authorize treating other findings as harmless.

The policy version is
`FuturePath-exact-finding-acknowledgments-v1`, with canonical digest
`ef9d93b160d5898cf55d630b3256bdb8fdbbcd6bd912b85a04e38447435d0b26` and
control identifier `exact-finding-acknowledgments-v3`. Its only entries are:

| Identity | Rule | Repository path | Commit | Lines | Columns | Source blob |
| --- | --- | --- | --- | --- | --- | --- |
| `4072e03f8dd29fda7565726ac072ab01080715f671313296be9dfacedb5ff286` | `generic-api-key` | `backend/scripts/stage9-agency-verification.mjs` | `3106a86e71b9fc9456067f82bed1b1d7bd838841` | 758-758 | 12-46 | `e63c4d26bf029bca063210c6e9561ae9dd013c24` |
| `88526a43711de3cab5cc44ec90f30db797823c75bd698a072cfdccb29ea3a7bc` | `generic-api-key` | `backend/scripts/stage9-agency-verification.mjs` | `ce297768f4ec97b2daf2ca40ff9ddc14e709536e` | 758-758 | 12-46 | `e63c4d26bf029bca063210c6e9561ae9dd013c24` |

Both entries bind source tree `commit`, identity policy
`FuturePath-finding-identity-v1`, and the Stage 11.2D.14 review reference. The
parser validates the exact field set, supported identity-policy version,
field types and bounds, unique canonical identities, both expected identity
digests, and the digest of the canonical acknowledgment policy before using
the entries. It recomputes each finding identity and requires equality of all
canonical fields as well as the digest. Multiple matching entries are an
error. The reviewed-candidate marker alone never acknowledges a finding.
The policy digest is SHA-256 over the ASCII policy version, a NUL separator,
and compact, sorted-key JSON containing that version and the entries sorted by
identity. The entry identities themselves continue to use the unchanged
`FuturePath-finding-identity-v1` canonicalization.

The projection must reconcile `identified + withheld = total` and
`acknowledged + unresolved = total`. Acknowledged findings cannot exceed
identified findings, and withheld findings count as unresolved. Duplicate
report identities are withheld instead of increasing acknowledgment counts.
The hosted controls exercise the exact pair, a mixed known/unknown pair, a
withheld identity, duplicate identities, malformed policy variants, and final
classification failures. The policy version, digest, and control identifier
are included in the v4 reference fingerprint, which contains no finding
secret values or execution timestamps.

The Bash policy version, digest, control identifier, justification, and Stage
11.2D.14 review reference are initialized as required read-only values. Before
any jq projection call, Bash validates that all five values are declared and
nonempty, and the Python policy self-test checks that the Bash values exactly
match the parser's canonical policy. A shared Bash argument builder supplies
the acknowledgment policy, justification, and review reference to the jq
validator. Both synthetic controls and actual finding projection use that
same validator and builder. Missing required policy values fail with a
sanitized acknowledgment-policy error before jq runs.

The final policy result distinguishes `CLEAN` from
`REVIEWED_FALSE_POSITIVES`. Only a valid empty scanner report with scanner exit
`0` and all mandatory checks passing can be `CLEAN`. A valid positive report
with scanner exit `3` can be `REVIEWED_FALSE_POSITIVES` only when every finding
is exactly acknowledged and all report, identity, reference, control,
summary, and cleanup checks pass. That result may return workflow exit `0`,
but it remains visibly distinct from a clean scan. Any additional or changed
finding, invalid count, withheld identity, unstable reference, or failed
mandatory check remains blocking.

This policy is narrowly scoped to the two identities above. Renew review if
source provenance, identity rules, policy entries, or rationale changes; any
new finding requires separate source review and explicit policy authorization.
The policy and synthetic controls have been added to the workflow and offline
regression coverage, but hosted verification of this revision is pending. No
hosted acknowledgment result or cleared historical security gate is claimed
here.

The Stage 11.2D.16 hosted backend assertion used a full local Git clone in its
synthetic acknowledgment test, while `actions/checkout` in `backend-ci` uses
its default shallow checkout. The parser therefore could not resolve the two
historical commit objects in that backend test and correctly reported two
withheld, unresolved identities. The regression now uses a history-independent
policy self-test for exact matching and a separate isolated shallow-repository
case to verify that unavailable source objects remain withheld. The history
job fetches its required references separately and retains source-object
validation.

The Stage 11.2D.16 history job referenced acknowledgment policy data from jq
without initializing every value in Bash. Stage 11.2D.17 initialized the
justification, but Stage 11.2D.18 still failed at
`FINDING_IDENTITY_PROJECTION` because the review reference existed only in the
embedded Python parser. The earlier policy self-test did not invoke jq and
therefore did not expose that scope mismatch. Stage 11.2D.19 initializes and
validates the review reference with the other required Bash values, checks it
against Python's policy constant, and routes both synthetic and actual jq
projection through the shared argument builder. The cross-language control
identifier is `exact-finding-acknowledgments-v3` and remains bound into
fingerprint v4. Hosted verification of Stage 11.2D.19 remains pending.
