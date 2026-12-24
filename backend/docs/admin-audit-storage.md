# Administrative audit records

## Purpose and storage

Administrative audit events provide a durable record of privileged changes and
validated access to private agency verification documents. Each record stores
an event identifier, administrator actor identifier, action, resource type,
optional resource identifier, outcome, allowlisted JSON metadata, request
correlation identifier, and creation timestamp.

The Prisma `AuditEvent` model stores metadata as PostgreSQL `JSONB` and uses an
outcome enum (`SUCCEEDED`, `FAILED`, or `DENIED`). Its indexes support descending
chronological pagination and filtering by actor, resource, action, or
correlation identifier. The actor identifier is stored as a scalar value; the
read API does not join user records or expose administrator contact details.

The application service registry currently accepts 25 actions across 10
resource types:

| Resource type | Action | Route | Metadata recorded |
| --- | --- | --- | --- |
| `AGENCY` | `agency.verification.approve` | `PATCH /api/agency/admin/:id/decision` | Previous and new status |
| `AGENCY` | `agency.verification.reject` | `PATCH /api/agency/admin/:id/decision` | Previous and new status |
| `AGENCY_DOCUMENT` | `agency.document.read` | `GET` or `HEAD /api/agency/admin/:id/documents/:type` | Validated document type only |
| `AGENCY_ENQUIRY` | `enquiry.status.change` | `PATCH /api/admin/enquiries/:id/status` | Previous and new status |
| `SCAM_REPORT` | `scam_report.status.change` | `PATCH /api/scam-reports/:id/status` | Previous and new status |
| `SCAM_REPORT` | `scam_report.priority.change` | `PATCH /api/scam-reports/:id/priority` | Previous and new priority |
| `SCAM_REPORT` | `scam_report.note.change` | `PATCH /api/scam-reports/:id/note` | `noteChanged` boolean |
| `COUNTRY` | `country.create` | `POST /api/countries` | Persisted initial status |
| `COUNTRY` | `country.update` | `PATCH /api/countries/:id` | Allowlisted changed field names; status pair when status changes |
| `COUNTRY` | `country.status.change` | `PATCH /api/countries/:id/status` | Previous and new status |
| `COUNTRY` | `country.deactivate` | `DELETE /api/countries/:id` | Previous and new status |
| `UNIVERSITY` | `university.create` | `POST /api/admin/universities` | Persisted initial status |
| `UNIVERSITY` | `university.update` | `PATCH /api/admin/universities/:id` | Allowlisted changed field names; status pair when status changes |
| `UNIVERSITY` | `university.archive` | `DELETE /api/admin/universities/:id` | Previous and new status |
| `COURSE` | `course.create` | `POST /api/admin/courses` | Persisted initial status |
| `COURSE` | `course.update` | `PATCH /api/admin/courses/:id` | Allowlisted changed field names; status pair when status changes |
| `COURSE` | `course.archive` | `DELETE /api/admin/courses/:id` | Previous and new status |
| `VISA` | `visa.create` | `POST /api/admin/visas` | Persisted initial status |
| `VISA` | `visa.update` | `PATCH /api/admin/visas/:id` | Allowlisted changed field names; status pair when status changes |
| `VISA` | `visa.archive` | `DELETE /api/admin/visas/:id` | Previous and new status |
| `SCHOLARSHIP` | `scholarship.create` | `POST /api/admin/scholarships` | Persisted initial status |
| `SCHOLARSHIP` | `scholarship.update` | `PATCH /api/admin/scholarships/:id` | Allowlisted changed field names; status pair when status changes |
| `SCHOLARSHIP` | `scholarship.archive` | `DELETE /api/admin/scholarships/:id` | Previous and new status |
| `STORY` | `story.update` | `PATCH /api/stories/admin/:id` | Changed field names; status/featured transitions when changed; `adminNoteChanged` boolean |
| `STORY` | `story.delete` | `DELETE /api/stories/admin/:id` | Empty object; event resource identifier identifies the deleted story |

## Transaction and event behavior

Administrative mutation routes use the shared audit service. It verifies the
authenticated administrator and server-generated request correlation
identifier, then runs the resource mutation and successful audit insert in the
same Prisma `Serializable` transaction. The callback must create at least one
audit event before the transaction can commit. If validation, resource access,
mutation, or audit insertion fails, the transaction does not commit a success
event or the related database change.

The service retries serialization conflicts (`P2034`) up to two times after
the initial attempt. Code inside a retried callback should not perform
non-transactional external effects. Current route integrations record
successful actions; they do not emit separate failed or denied attempt events.

Audit metadata is validated against an action-specific allowlist and bounded
before insertion. It contains state labels, allowlisted field names, booleans,
or document types as listed above. It must not contain passwords or hashes,
reset tokens, JWTs, cookies, credentials, API keys, private document paths,
references or contents, enquiry messages, scam-report narratives, rejection
reasons, unrestricted resource snapshots, or values copied from descriptive
catalog content. Notes and narratives are represented only by change
indicators where supported.

A server-generated UUID correlation identifier is attached to each request and
returned in the `X-Correlation-ID` response header. Audit writes use that
server-side identifier rather than trusting a client-supplied value.

## Private document access

The administrator document route requires authentication and the `ADMIN` role.
It validates the agency identifier and document type, resolves candidates only
within the configured private document directories, and validates the file
before returning it. The implementation rejects symbolic links and path
escapes, checks file identity and version around the read, applies a 10 MB size
limit and validates content type/signature using the opened file handle.

After validation, the route commits an `agency.document.read` event before
setting document response headers or sending the validated buffer. If audit
persistence fails, the route returns a generic retrieval error and sends no
document bytes. The event records authorized access initiation; it does not
prove a complete download, administrator viewing, retention, or successful
network delivery. An unsatisfiable byte range returns no content and does not
create a successful access event. Authorized `GET` and implicit `HEAD`
requests that proceed to a representation are audited.

Document responses use private no-store headers and
`X-Content-Type-Options: nosniff`. Database and HTTP delivery cannot share an
atomic transaction, so an
event can remain committed if network delivery later fails. The application
checks files at read time, but production filesystem permissions and monitoring
must protect the configured storage. Durable private storage, malware scanning
and quarantine, retention, and backup arrangements remain deployment
requirements.

## Administrator audit API

`GET /api/admin/audit-logs` requires an authenticated administrator and is
covered by the private-response cache policy (`Cache-Control: no-store`). It
selects audit columns only and does not join users or resource tables. It is
read-only and does not audit its own list requests.

Supported scalar filters are `action`, `actorUserId`, `resourceType`,
`resourceId`, `outcome`, `from`, and `to`. Pagination accepts `pageSize` and
`cursor`. Duplicate, unsupported, array-shaped, or object-shaped query
parameters are rejected. Action/resource combinations and identifiers are
validated against the service registry and audit identifier rules. The API
supports outcomes `SUCCEEDED`, `FAILED`, and `DENIED`.

Results use keyset ordering by `createdAt DESC, id DESC`. The default page size
is 25, the API accepts sizes from 1 through 100, and it reads at most one
additional row to determine whether another page exists. It does not calculate
a full-table count. Date bounds are ISO 8601 timestamps with an explicit time
zone; `from` is inclusive and `to` is exclusive. The default window is the
latest 30 days. Future, reversed, empty, or longer-than-366-day ranges are
rejected.

A next-page cursor is a bounded versioned base64url payload authenticated with
HMAC-SHA256. It carries the keyset position and canonical filters/date bounds;
it is signed, not encrypted. The signature uses the existing JWT signing key
with a separate domain prefix. The cursor is bound to its filters and date
range, and clients may change page size between requests. Rotating the JWT
signing key invalidates outstanding audit cursors. Keyset pagination is not a
cross-request database snapshot; backdated inserts or concurrent deletions can
affect later pages.

Returned metadata is projected through the same action-specific allowlist used
for writes. If stored metadata is malformed or inconsistent with its action,
resource type, or outcome, the API withholds it (`metadata: null` and
`metadataWithheld: true`) while preserving safe event identity and chronology.
The API provides no create, update, delete, clear-history, bulk-export, or
retention endpoint. There is no dedicated audit-list rate limiter in the
application. Authentication, validated filters, bounded date ranges, and a
100-row maximum constrain each query; deployment should assess request-rate
controls for its traffic and topology.

## Production operations and limitations

The application service provides no audit update or delete operation, but this
is not database-level immutability. Production should use a runtime database
role separate from the migration role. The runtime role should not own the
audit table and should receive `SELECT` and `INSERT` on it, but not `UPDATE`,
`DELETE`, or `TRUNCATE`. Database owners and superusers can still change
records or privileges. Verify these grants against the deployed roles before
release.

Include audit records in encrypted, access-restricted database backups and
perform restore drills. Choose and document an audit retention policy with
owner and legal review before production. An initial period of at least 24
months is a proposal, not an approved policy; automatic deletion and backfill
are not implemented. A separately controlled append-only or WORM destination
may be evaluated if stronger protection from database administrators is
required.

The implementation and its automated tests do not establish production
PostgreSQL permissions, performance, backup isolation, filesystem durability,
malware scanning, retention compliance, or deployment monitoring. Those
controls require environment-specific verification before launch.
