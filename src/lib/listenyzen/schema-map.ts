// Listenyzen's MongoDB data model as study data: every Mongoose model, its fields, references and
// indexes. Transcribed from the Listenyzen `server/src/**/schema.ts` files (revision in SNAPSHOT);
// `scripts/sync-listenyzen-schemas.mjs --check` verifies every field name still exists there.

export const SNAPSHOT = { revision: '6635ac6', date: '26 November 2026' } as const;

export const DOMAINS = {
  tenancy: { label: 'Tenancy & people', color: '#4f6bed', page: 'tenancy' },
  roles: { label: 'Roles & permissions', color: '#0e8fb3', page: 'roles' },
  brand: { label: 'Brand & vocabulary', color: '#d9772b', page: 'brand' },
  settings: { label: 'Settings', color: '#8a5cd6', page: 'settings' },
  messaging: { label: 'Messaging (DMs)', color: '#1f9d8a', page: 'messaging' },
  comments: { label: 'Public comments', color: '#c2417a', page: 'comments' },
  handling: { label: 'Handler performance', color: '#6d8f1f', page: 'handling' },
  rollups: { label: 'Overview rollups', color: '#5b7c99', page: 'rollups' },
  alerts: { label: 'Alerts & notifications', color: '#c4972b', page: 'alerts' },
} as const;
export type Domain = keyof typeof DOMAINS;

export interface Field {
  /** Path; `a.b` is inside an embedded object, `a[].b` inside an embedded array. */
  n: string;
  /** Declared type, TypeScript-style. */
  t: string;
  req?: boolean;
  def?: string;
  /** `ref:` target model. */
  ref?: string;
  /** Polymorphic id: which models it can point at (no Mongoose `ref`). */
  poly?: string[];
  /** Copied from another record for scoping or display, not the source of truth. */
  denorm?: boolean;
  /** `select: false`: left out of reads unless asked for. */
  hidden?: boolean;
  immutable?: boolean;
  unique?: boolean;
  note?: string;
}

export interface Model {
  name: string;
  collection: string;
  domain: Domain;
  file: string;
  /** How createdAt / updatedAt are kept. */
  time: 'baseSchema' | 'timestamps' | 'createdAt' | 'none';
  summary: string;
  fields: Field[];
  /** Indexes in declaration order; `!` = unique, `partial`/`sparse`/`TTL` noted. */
  indexes: string[];
  /** Discriminator models stored in the same collection. */
  variants?: { name: string; key: string; value: string }[];
}

const S = 'server/src/modules';
const objectId = 'ObjectId';

export const MODELS: Model[] = [
  // ── Tenancy ────────────────────────────────────────────────────────────
  {
    name: 'Company',
    collection: 'companies',
    domain: 'tenancy',
    file: `${S}/company/schema.ts`,
    time: 'baseSchema',
    summary: 'The tenant. Everything else belongs to exactly one company.',
    fields: [
      { n: 'name', t: 'string', req: true, unique: true, note: 'trimmed, unique across all companies' },
      { n: 'status', t: "'active' | 'inactive'", def: "'active'" },
      { n: 'logo', t: 'string', note: 'storage key under uploads/; virtual logoUrl' },
      { n: 'ownerId', t: objectId, ref: 'User', note: 'the company_owner who created it' },
    ],
    indexes: [
      'name !',
    ],
  },
  {
    name: 'User',
    collection: 'users',
    domain: 'tenancy',
    file: `${S}/user/schema.ts`,
    time: 'baseSchema',
    summary: 'A person who signs in: super admin, company owner/admin, or query manager (agent).',
    fields: [
      { n: 'name', t: 'string', req: true },
      { n: 'email', t: 'string', req: true, unique: true },
      { n: 'role', t: "'super_admin' | 'company_owner' | 'company_admin' | 'query_manager'", req: true },
      { n: 'status', t: "'active' | 'inactive'", def: "'active'", note: 'inactive: cannot sign in, history kept' },
      { n: 'deactivatedAt', t: 'Date' },
      { n: 'password', t: 'string', req: true, hidden: true, note: 'bcrypt hash; stripped by toJSON too' },
      { n: 'companyId', t: objectId, ref: 'Company', note: 'absent for super_admin' },
      { n: 'teamId', t: objectId, ref: 'Team', note: 'query managers: required by the service; indexed for team member lists' },
      { n: 'departmentId', t: objectId, ref: 'Department', denorm: true, note: "always the team's department" },
      { n: 'roleId', t: objectId, ref: 'Role', note: "query managers: the role whose permissions apply; absent = the company's seeded Query manager role" },
      { n: 'avatar', t: 'string', note: 'storage key; virtual avatarUrl' },
    ],
    indexes: [
      'email !',
      'companyId',
      'teamId',
    ],
  },
  {
    name: 'Department',
    collection: 'departments',
    domain: 'tenancy',
    file: `${S}/department/schema.ts`,
    time: 'baseSchema',
    summary: 'A unit inside a company. Holds teams; can be granted brands and receive pooled work.',
    fields: [
      { n: 'name', t: 'string', req: true },
      { n: 'status', t: "'active' | 'inactive'", def: "'active'" },
      { n: 'companyId', t: objectId, req: true, ref: 'Company' },
    ],
    indexes: [
      '{companyId, name} !',
    ],
  },
  {
    name: 'Team',
    collection: 'teams',
    domain: 'tenancy',
    file: `${S}/team/schema.ts`,
    time: 'baseSchema',
    summary: 'A working group inside one department. Query managers belong to exactly one team.',
    fields: [
      { n: 'name', t: 'string', req: true },
      { n: 'status', t: "'active' | 'inactive'", def: "'active'", note: 'no delete: deactivate' },
      { n: 'departmentId', t: objectId, req: true, ref: 'Department', immutable: true, note: 'never moves' },
      { n: 'companyId', t: objectId, req: true, ref: 'Company', denorm: true },
    ],
    indexes: [
      'companyId',
      '{departmentId, name} ! (case-insensitive collation)',
    ],
  },

  // ── Roles ──────────────────────────────────────────────────────────────
  {
    name: 'Role',
    collection: 'roles',
    domain: 'roles',
    file: `${S}/role/schema.ts`,
    time: 'baseSchema',
    summary: "A company's operational role: a named set of permission keys that query managers hold.",
    fields: [
      { n: 'companyId', t: objectId, req: true, ref: 'Company' },
      { n: 'name', t: 'string', req: true, note: 'unique per company, any case' },
      { n: 'description', t: 'string', def: "''" },
      { n: 'permissions', t: 'PermissionKey[]', def: '[]', note: "keys from auth/permissions.ts, e.g. 'conversation.reply'" },
      { n: 'origin', t: "'seeded' | 'company'", req: true, note: 'seeded: shipped, editable, never deleted' },
      { n: 'seedKey', t: "'query_manager'", note: 'seeded roles only; makes seeding idempotent' },
      { n: 'isDefault', t: 'boolean', def: 'false', note: 'exactly one per company: given to new query managers' },
      { n: 'revision', t: 'number', def: '1', note: 'optimistic concurrency (409 when stale)' },
    ],
    indexes: [
      '{companyId, name} ! (case-insensitive collation)',
      '{companyId, isDefault} ! partial: isDefault true',
      '{companyId, seedKey} ! partial: seedKey exists',
    ],
  },
  {
    name: 'RoleChange',
    collection: 'rolechanges',
    domain: 'roles',
    file: `${S}/role/schema.ts`,
    time: 'baseSchema',
    summary: 'One change to a role (created, updated, deleted, made default), with before / after snapshots.',
    fields: [
      { n: 'companyId', t: objectId, req: true, ref: 'Company' },
      { n: 'roleId', t: objectId, req: true, ref: 'Role', note: 'kept after the role is deleted' },
      { n: 'roleName', t: 'string', req: true, denorm: true, note: 'snapshot: survives rename and delete' },
      { n: 'action', t: "'created' | 'updated' | 'deleted' | 'made-default'", req: true },
      { n: 'before', t: '{ name, description, permissions } | null', def: 'null' },
      { n: 'after', t: '{ name, description, permissions } | null', def: 'null' },
      { n: 'changedBy.id', t: objectId, req: true, ref: 'User' },
      { n: 'changedBy.name', t: 'string', req: true, denorm: true },
    ],
    indexes: [
      '{companyId, _id: -1}',
      '{roleId, _id: -1}',
    ],
  },

  // ── Brand ──────────────────────────────────────────────────────────────
  {
    name: 'Brand',
    collection: 'brands',
    domain: 'brand',
    file: `${S}/brand/schema.ts`,
    time: 'baseSchema',
    summary: 'A business identity a company supports, with its connected Facebook, Instagram and WhatsApp channels and who may see it.',
    fields: [
      { n: 'name', t: 'string', req: true },
      { n: 'email', t: 'string', req: true, note: 'lowercased' },
      { n: 'logo', t: 'string', req: true, note: 'storage key; virtual logoUrl' },
      { n: 'status', t: "'active' | 'inactive'", def: "'active'" },
      { n: 'companyId', t: objectId, req: true, ref: 'Company' },
      { n: 'departmentIds', t: 'ObjectId[]', ref: 'Department', note: 'grant: every member sees the brand (not indexed)' },
      { n: 'teamIds', t: 'ObjectId[]', ref: 'Team', note: 'grant: every team member' },
      { n: 'queryManagerIds', t: 'ObjectId[]', ref: 'User', note: 'grant: individual agents' },
      { n: 'facebook', t: '{ pageId, pageName, accessToken, userAccessToken, connected, webhook… }', note: 'embedded; tokens stripped from JSON' },
      { n: 'instagram', t: '{ accountId, username, accessToken, connected, loginType, tokenExpiresAt, webhook… }', note: 'embedded' },
      { n: 'whatsapp', t: '{ wabaId, phoneNumberId, displayPhoneNumber, verifiedName, accessToken, registered, registrationPin, connected }', note: 'embedded; token and PIN stripped' },
    ],
    indexes: [
      'facebook.pageId ! sparse',
      'whatsapp.phoneNumberId ! sparse',
      'instagram.accountId ! sparse',
      '{companyId, name} !',
    ],
  },
  {
    name: 'BrandTag',
    collection: 'brandtags',
    domain: 'brand',
    file: `${S}/brand/tags/schema.ts`,
    time: 'baseSchema',
    summary: "One tag in a brand's vocabulary. Sessions, comments and conversations store tag ids, never names.",
    fields: [
      { n: 'brandId', t: objectId, req: true, ref: 'Brand' },
      { n: 'companyId', t: objectId, req: true, ref: 'Company', denorm: true },
      { n: 'name', t: 'string', req: true, note: "'/'-joined path, e.g. Complaint/Billing" },
      { n: 'nameLower', t: 'string', req: true, note: 'for case-insensitive uniqueness' },
      { n: 'archived', t: 'boolean', def: 'false', note: 'the delete: hidden from the picker, still renders' },
    ],
    indexes: [
      '{brandId, nameLower} !',
    ],
  },
  {
    name: 'FixedReply',
    collection: 'fixedreplies',
    domain: 'brand',
    file: `${S}/fixed-reply/schema.ts`,
    time: 'baseSchema',
    summary: 'A canned reply shared by everyone working a brand; may contain {user_name}.',
    fields: [
      { n: 'title', t: 'string', req: true },
      { n: 'body', t: 'string', req: true },
      { n: 'brandId', t: objectId, req: true, ref: 'Brand' },
      { n: 'companyId', t: objectId, req: true, ref: 'Company', denorm: true },
    ],
    indexes: [
      'brandId',
    ],
  },

  // ── Settings ───────────────────────────────────────────────────────────
  {
    name: 'Setting',
    collection: 'settings',
    domain: 'settings',
    file: `${S}/settings/schema.ts`,
    time: 'baseSchema',
    summary: 'Append-only versions of one setting type for one brand or company. Each save inserts version + 1.',
    fields: [
      { n: 'scope', t: "'brand' | 'company'", req: true },
      { n: 'scopeId', t: objectId, req: true, poly: ['Brand', 'Company'], note: 'brand or company id, per scope' },
      { n: 'companyId', t: objectId, req: true, ref: 'Company' },
      { n: 'type', t: "'sla' | 'business-hours' | 'sla-tiers'", req: true, note: 'discriminator key' },
      { n: 'version', t: 'number', req: true, note: 'min 1' },
      { n: 'value', t: 'per type (see variants)', req: true },
      { n: 'changedBy.id', t: objectId, req: true, ref: 'User' },
      { n: 'changedBy.name', t: 'string', req: true, denorm: true, note: 'snapshot: survives rename' },
    ],
    indexes: [
      '{scope, scopeId, type, version: -1} !',
    ],
    variants: [
      { name: 'SlaSetting', key: 'type', value: 'sla' },
      { name: 'BusinessHoursSetting', key: 'type', value: 'business-hours' },
      { name: 'SlaTiersSetting', key: 'type', value: 'sla-tiers' },
    ],
  },

  // ── Messaging ──────────────────────────────────────────────────────────
  {
    name: 'Customer',
    collection: 'customers',
    domain: 'messaging',
    file: `${S}/customer/schema.ts`,
    time: 'baseSchema',
    summary: 'The CRM record of one person on one page of one brand. Keyed by (companyId, brandId, platform, pageId, externalId).',
    fields: [
      { n: 'companyId', t: objectId, req: true, ref: 'Company', denorm: true },
      { n: 'brandId', t: objectId, req: true, ref: 'Brand', note: 'one record per brand, page and person' },
      { n: 'platform', t: "'facebook' | 'instagram' | 'whatsapp'", req: true },
      { n: 'pageId', t: 'string', req: true, note: 'our page / IG account id' },
      { n: 'externalId', t: 'string', req: true, note: "the person's PSID / IGSID = Conversation.participantId" },
      { n: 'name', t: 'string', def: "''" },
      { n: 'avatarUrl', t: 'string' },
      { n: 'mobile', t: 'string' },
      { n: 'email', t: 'string' },
      { n: 'address', t: 'string' },
      { n: 'gender', t: "'male' | 'female' | 'other'" },
    ],
    indexes: [
      '{companyId, brandId, platform, pageId, externalId} !',
    ],
  },
  {
    name: 'Conversation',
    collection: 'conversations',
    domain: 'messaging',
    file: `${S}/conversation/schema.ts`,
    time: 'baseSchema',
    summary: "One DM thread between a brand's channel and one customer. Mirrors its latest session for the inbox list.",
    fields: [
      { n: 'brandId', t: objectId, req: true, ref: 'Brand' },
      { n: 'companyId', t: objectId, req: true, ref: 'Company', denorm: true },
      { n: 'platform', t: "'facebook' | 'instagram' | 'whatsapp'", req: true },
      { n: 'pageId', t: 'string', req: true, note: 'page id / IG account id / WhatsApp phone number id' },
      { n: 'participantId', t: 'string', req: true, note: 'PSID / IGSID / wa_id' },
      { n: 'participantName', t: 'string', def: "''" },
      { n: 'participantAvatarUrl', t: 'string' },
      { n: 'participantAvatarKey', t: 'string', note: 'our object-storage copy of the profile picture' },
      { n: 'customerId', t: objectId, ref: 'Customer', note: 'linked lazily on first CRM save' },
      { n: 'lastMessageText', t: 'string', def: "''", denorm: true },
      { n: 'lastMessageAt', t: 'Date', def: 'now', denorm: true },
      { n: 'lastMessageDirection', t: "'incoming' | 'outgoing'", def: "'incoming'", denorm: true },
      { n: 'unreadCount', t: 'number', def: '0' },
      { n: 'status', t: "'pending' | 'unresolved' | 'resolved' | 'hold'", def: "'pending'", denorm: true, note: 'latest session' },
      { n: 'sentiment', t: "'POSITIVE' | 'NEUTRAL' | 'NEGATIVE' | 'MIXED'", def: "'NEUTRAL'", denorm: true, note: 'latest session' },
      { n: 'assignee', t: '{ kind, id, name }', denorm: true, note: 'latest session; absent = unassigned' },
      { n: 'assignee.id', t: objectId, poly: ['User', 'Department', 'Team'], denorm: true },
      { n: 'mirrorVersion', t: 'number', note: 'compare-and-swap guard for the mirror' },
      { n: 'tags', t: 'ObjectId[]', def: '[]', ref: 'BrandTag', denorm: true, note: 'latest session' },
      { n: 'firstSeenAt', t: 'Date', denorm: true, note: "earliest session clock start ($min); new vs returning customers" },
    ],
    indexes: [
      '{brandId, pageId, participantId} !',
      '{brandId, lastMessageAt: -1, _id: -1}',
      '{brandId, assignee.id, lastMessageAt: -1, _id: -1} partial: assigned',
      '{brandId, platform, lastMessageAt: -1, _id: -1}',
      '{brandId, status, lastMessageAt: -1, _id: -1}',
      '{brandId, sentiment, lastMessageAt: -1, _id: -1}',
      '{brandId, tags, lastMessageAt: -1, _id: -1}',
      '{brandId, platform, firstSeenAt} partial: firstSeenAt exists',
    ],
  },
  {
    name: 'Message',
    collection: 'messages',
    domain: 'messaging',
    file: `${S}/conversation/schema.ts`,
    time: 'baseSchema',
    summary: 'One DM message in a conversation, inbound or outbound, filed under one session.',
    fields: [
      { n: 'conversationId', t: objectId, req: true, ref: 'Conversation' },
      { n: 'sessionId', t: objectId, ref: 'Session', note: 'the episode it belongs to' },
      { n: 'brandId', t: objectId, req: true, ref: 'Brand', denorm: true },
      { n: 'platform', t: "'facebook' | 'instagram' | 'whatsapp'", req: true },
      { n: 'direction', t: "'incoming' | 'outgoing'", req: true },
      { n: 'mid', t: 'string', unique: true, note: 'platform message id; unique sparse (idempotency)' },
      { n: 'clientKey', t: 'string', note: "sender's idempotency key, unique per conversation" },
      { n: 'senderId', t: 'string', req: true, note: 'PSID for incoming, pageId for outgoing' },
      { n: 'senderUserId', t: objectId, ref: 'User', note: 'agent who sent it from our app' },
      { n: 'senderName', t: 'string' },
      { n: 'text', t: 'string', def: "''" },
      { n: 'system', t: 'boolean', note: 'platform notice, drawn centred; absent = ordinary' },
      { n: 'isAutomatic', t: 'boolean', note: 'system-sent reply; not a first response' },
      { n: 'attachments', t: '{ type, url, storageKey, name, mediaId, mimeType, status }[]', def: '[]' },
      { n: 'reactions', t: '{ emoji, reaction, source, reactorId, at }[]', def: '[]' },
      { n: 'template', t: '{ name, language, category }', note: 'WhatsApp template sends only' },
      { n: 'deliveryStatus', t: "'sending' | 'sent' | 'delivered' | 'read' | 'failed'", note: "outbound only; 'sending' is written before the platform call" },
      { n: 'failure', t: '{ code, title, details, message, owner, at }', note: "with deliveryStatus 'failed'" },
      { n: 'sentAt', t: 'Date', def: 'now' },
    ],
    indexes: [
      '{sessionId, sentAt}',
      '{brandId, sentAt} partial: incoming',
      '{brandId, sentAt, platform, isAutomatic, deliveryStatus, senderUserId} partial: outgoing',
      'mid ! sparse',
      '{conversationId, clientKey} ! partial: clientKey exists',
      '{sentAt} partial: sending',
    ],
  },
  {
    name: 'Session',
    collection: 'sessions',
    domain: 'messaging',
    file: `${S}/session/schema.ts`,
    time: 'baseSchema',
    summary: 'One support episode (query) inside a conversation: status, owner, wrap-up, history and SLA clocks.',
    fields: [
      { n: 'conversationId', t: objectId, req: true, ref: 'Conversation' },
      { n: 'brandId', t: objectId, req: true, ref: 'Brand', denorm: true },
      { n: 'companyId', t: objectId, req: true, ref: 'Company', denorm: true },
      { n: 'platform', t: "'facebook' | 'instagram' | 'whatsapp'", req: true },
      { n: 'status', t: "'pending' | 'unresolved' | 'resolved' | 'hold'", def: "'pending'" },
      { n: 'sentiment', t: "'POSITIVE' | 'NEUTRAL' | 'NEGATIVE' | 'MIXED'", def: "'NEUTRAL'" },
      { n: 'startedAt', t: 'Date', def: 'now' },
      { n: 'lastActivityAt', t: 'Date', def: 'now', note: 'bumped by every message' },
      { n: 'sequence', t: 'number', req: true, note: '1-based episode number; unique per conversation' },
      { n: 'resolvedAt', t: 'Date' },
      { n: 'statusChangedBy', t: objectId, ref: 'User' },
      { n: 'statusChangedAt', t: 'Date' },
      { n: 'statusLog', t: '{ status, at, cause, by, reason }[]', def: '[]', hidden: true },
      { n: 'statusLog[].by', t: objectId, ref: 'User' },
      { n: 'assignmentLog', t: '{ assignee, at, cause, by, note }[]', def: '[]', hidden: true },
      { n: 'assignmentLog[].by', t: objectId, ref: 'User' },
      { n: 'assignmentLog[].assignee.teamId', t: objectId, ref: 'Team', note: 'membership stamped then' },
      { n: 'assignmentLog[].assignee.departmentId', t: objectId, ref: 'Department' },
      { n: 'wrapUpLog', t: '{ at, by, changes[{ field, from, to }] }[]', def: '[]', hidden: true },
      { n: 'wrapUpLog[].by', t: objectId, ref: 'User' },
      { n: 'statusRevision', t: 'number', note: 'status-write guard' },
      { n: 'handlingRevision', t: 'number', note: 'handling-sync guard' },
      { n: 'assignee', t: '{ kind, id, name }', note: 'absent = unassigned' },
      { n: 'assignee.id', t: objectId, poly: ['User', 'Department', 'Team'] },
      { n: 'tags', t: 'ObjectId[]', def: '[]', ref: 'BrandTag' },
      { n: 'messageCount', t: 'number', def: '0', denorm: true },
      { n: 'noteCount', t: 'number', def: '0', denorm: true },
      { n: 'sessionType', t: "'complain' | 'inquiry' | 'compliment' | 'support' | 'sales' | 'other'", note: 'set at wrap-up' },
      { n: 'resolutionSummary', t: 'string' },
      { n: 'firstCustomerMessageAt', t: 'Date', note: 'SLA clock start' },
      { n: 'firstResponseAt', t: 'Date' },
      { n: 'sla', t: '{ slaVersion, hoursVersion, tierVersion, firstResponse, resolution, firstResponseMs, resolutionMs, messagesSeen, … }' },
    ],
    indexes: [
      '{conversationId, sequence} !',
      '{conversationId, startedAt, _id}',
      '{conversationId, lastActivityAt: -1, _id: -1}',
      '{brandId, status, resolvedAt, platform}',
      '{brandId, statusLog.at, platform} partial: ever held',
      '{brandId, statusChangedAt, platform} partial: unresolved',
      '{brandId, firstCustomerMessageAt}',
      '{brandId, firstResponseAt} partial: has sla',
      '{brandId, resolvedAt} partial: has sla',
      '{brandId, sla.firstResponse.dueAt} partial: has sla',
      '{brandId, sla.resolution.dueAt} partial: has sla',
      '{assignee.id} partial: assigned',
    ],
  },
  {
    name: 'SessionNote',
    collection: 'sessionnotes',
    domain: 'messaging',
    file: `${S}/session/schema.ts`,
    time: 'baseSchema',
    summary: 'An internal, agent-only note on a session. Separate collection so it can never be sent to a customer.',
    fields: [
      { n: 'sessionId', t: objectId, req: true, ref: 'Session' },
      { n: 'conversationId', t: objectId, req: true, ref: 'Conversation', denorm: true },
      { n: 'companyId', t: objectId, req: true, ref: 'Company', denorm: true },
      { n: 'authorId', t: objectId, req: true, ref: 'User' },
      { n: 'authorName', t: 'string', def: "''", denorm: true },
      { n: 'text', t: 'string', req: true },
    ],
    indexes: [
      '{sessionId, createdAt}',
    ],
  },

  // ── Comments ───────────────────────────────────────────────────────────
  {
    name: 'Comment',
    collection: 'comments',
    domain: 'comments',
    file: `${S}/comment/schema.ts`,
    time: 'baseSchema',
    summary: 'One public comment on a post. A customer root comment is the query (like a session); replies hang under it.',
    fields: [
      { n: 'pageId', t: 'string', req: true },
      { n: 'platformPostId', t: 'string', req: true, note: 'groups a thread; no Post collection' },
      { n: 'permalinkUrl', t: 'string' },
      { n: 'brandId', t: objectId, req: true, ref: 'Brand' },
      { n: 'companyId', t: objectId, req: true, ref: 'Company', denorm: true },
      { n: 'platform', t: "'facebook' | 'instagram'", req: true },
      { n: 'direction', t: "'incoming' | 'outgoing'", req: true },
      { n: 'commentId', t: 'string', unique: true, note: 'platform id; unique sparse' },
      { n: 'parentCommentId', t: 'string', note: "parent's platform commentId; absent on a root (never an explicit null)" },
      { n: 'authorId', t: 'string', req: true, note: 'platform author id = Customer.externalId (IG)' },
      { n: 'authorName', t: 'string', def: "''" },
      { n: 'authorAvatarUrl', t: 'string' },
      { n: 'senderUserId', t: objectId, ref: 'User' },
      { n: 'text', t: 'string', def: "''" },
      { n: 'attachmentUrl', t: 'string' },
      { n: 'attachmentStorageKey', t: 'string', note: "our copy of the customer's photo / video" },
      { n: 'attachmentType', t: "'image' | 'video'" },
      { n: 'status', t: "'pending' | 'unresolved' | 'resolved' | 'hold'", def: "'pending'" },
      { n: 'sentiment', t: "'POSITIVE' | 'NEUTRAL' | 'NEGATIVE' | 'MIXED'", note: "no default; the session's set" },
      { n: 'resolutionSummary', t: 'string' },
      { n: 'sessionType', t: "'complain' | 'inquiry' | … (as Session)" },
      { n: 'topicTags', t: 'string[]', def: '[]', note: 'ML labels, free strings' },
      { n: 'tags', t: 'ObjectId[]', def: '[]', ref: 'BrandTag' },
      { n: 'assignee', t: '{ kind, id, name }' },
      { n: 'assignee.id', t: objectId, poly: ['User', 'Department', 'Team'] },
      { n: 'reactions', t: 'number', def: '0' },
      { n: 'isHidden', t: 'boolean', def: 'false' },
      { n: 'likedByPage', t: 'boolean', def: 'false' },
      { n: 'commentedAt', t: 'Date', def: 'now' },
      { n: 'lastActivityAt', t: 'Date', def: 'now', note: 'root: newest activity in the thread' },
      { n: 'slaStartAt', t: 'Date' },
      { n: 'firstResponseAt', t: 'Date' },
      { n: 'resolvedAt', t: 'Date' },
      { n: 'statusChangedBy', t: objectId, ref: 'User' },
      { n: 'statusChangedAt', t: 'Date' },
      { n: 'statusLog', t: 'as Session', def: '[]', hidden: true },
      { n: 'assignmentLog', t: 'as Session', def: '[]', hidden: true },
      { n: 'wrapUpLog', t: 'as Session', def: '[]', hidden: true },
      { n: 'statusRevision', t: 'number' },
      { n: 'handlingRevision', t: 'number' },
      { n: 'sla', t: 'ISlaState (as Session, without the seen counters)' },
      { n: 'slaRevision', t: 'number', note: 'thread SLA write guard' },
    ],
    indexes: [
      'commentId ! sparse',
      '{brandId, platformPostId, parentCommentId, commentedAt, _id}',
      '{brandId, platform, commentedAt}',
      '{brandId, status, resolvedAt}',
      '{brandId, statusLog.at, platform} partial: ever held',
      '{brandId, statusChangedAt, platform} partial: unresolved',
      '{brandId, firstResponseAt} partial: has sla',
      '{brandId, resolvedAt} partial: has sla',
      '{brandId, sla.firstResponse.dueAt} partial: has sla',
      '{brandId, sla.resolution.dueAt} partial: has sla',
      '{assignee.id} partial: assigned',
      '{brandId, lastActivityAt: -1, _id: -1} partial: roots',
      '{brandId, assignee.id, lastActivityAt: -1, _id: -1} partial: assigned roots',
      '{brandId, tags, lastActivityAt: -1, _id: -1} partial: roots',
      '{brandId, platformPostId, lastActivityAt: -1, _id: -1} partial: roots',
      '{brandId, platform, lastActivityAt: -1, _id: -1} partial: roots',
      '{brandId, status, lastActivityAt: -1, _id: -1} partial: roots',
      '{brandId, sentiment, lastActivityAt: -1, _id: -1} partial: roots',
    ],
  },

  // ── Handling ───────────────────────────────────────────────────────────
  {
    name: 'CommentReplyAttempt',
    collection: 'commentreplyattempts',
    domain: 'comments',
    file: `${S}/comment/reply-attempt.ts`,
    time: 'createdAt',
    summary: 'The idempotency claim of one comment reply posted from our platform, so a retry never posts it twice. Expires after 7 days.',
    fields: [
      { n: 'brandId', t: objectId, req: true, ref: 'Brand' },
      { n: 'repliedToId', t: objectId, req: true, ref: 'Comment', note: 'our id of the comment replied to' },
      { n: 'clientKey', t: 'string', req: true, note: "the sender's idempotency key, unique under the comment" },
      { n: 'platformCommentId', t: 'string', note: "the posted reply's platform id; absent until the post is accepted" },
      { n: 'createdAt', t: 'Date', def: 'now', note: 'TTL: 7 days' },
    ],
    indexes: ['{repliedToId, clientKey} !', 'createdAt TTL 7 days'],
  },
  {
    name: 'QueryHandling',
    collection: 'queryhandlings',
    domain: 'handling',
    file: `${S}/handling/schema.ts`,
    time: 'timestamps',
    summary: "One query manager's handling of one query (session or comment root). Derived; rewritten on every change.",
    fields: [
      { n: 'brandId', t: objectId, req: true, ref: 'Brand', denorm: true },
      { n: 'companyId', t: objectId, req: true, ref: 'Company', denorm: true },
      { n: 'source', t: "'session' | 'comment'", req: true },
      { n: 'queryId', t: objectId, req: true, poly: ['Session', 'Comment'], note: 'session id or root comment id' },
      { n: 'platform', t: "'facebook' | 'instagram' | 'whatsapp'", req: true },
      { n: 'queryManagerId', t: objectId, req: true, ref: 'User' },
      { n: 'teamId', t: objectId, ref: 'Team', note: 'membership at the final stint (H14)' },
      { n: 'departmentId', t: objectId, ref: 'Department' },
      { n: 'handledAt', t: 'Date', req: true, note: 'H2' },
      { n: 'firstReplyAt', t: 'Date' },
      { n: 'stintStartedAt', t: 'Date', req: true },
      { n: 'stintEndedAt', t: 'Date' },
      { n: 'stintEndCause', t: "'routed' | 'claimed' | 'forwarded'" },
      { n: 'firstResponseAt', t: 'Date' },
      { n: 'firstResponseMs', t: 'number' },
      { n: 'firstResponseWallMs', t: 'number' },
      { n: 'outcome', t: "'undecided' | 'resolved' | 'unresolved' | 'excluded'", req: true },
      { n: 'decidedAt', t: 'Date', note: 'only resolved / unresolved' },
      { n: 'sourceRevision', t: 'number', req: true, note: "query's handlingRevision it was derived from" },
    ],
    indexes: [
      '{source, queryId, queryManagerId} !',
      '{brandId, handledAt, queryManagerId, teamId, source, platform}',
      '{brandId, decidedAt, queryManagerId, teamId, outcome, source, platform} partial: decided',
      '{brandId, firstResponseAt, queryManagerId, teamId, firstResponseMs, source, platform} partial: has sample',
    ],
  },
  {
    name: 'QueryTurn',
    collection: 'queryturns',
    domain: 'handling',
    file: `${S}/handling/schema.ts`,
    time: 'timestamps',
    summary: 'One turn of a query: a run of customer messages and the reply that ended it (or still unanswered).',
    fields: [
      { n: 'brandId', t: objectId, req: true, ref: 'Brand', denorm: true },
      { n: 'companyId', t: objectId, req: true, ref: 'Company', denorm: true },
      { n: 'source', t: "'session' | 'comment'", req: true },
      { n: 'queryId', t: objectId, req: true, poly: ['Session', 'Comment'] },
      { n: 'platform', t: "'facebook' | 'instagram' | 'whatsapp'", req: true },
      { n: 'startedAt', t: 'Date', req: true },
      { n: 'answeredAt', t: 'Date', note: 'absent while unanswered (T7)' },
      { n: 'answeredBy', t: objectId, ref: 'User' },
      { n: 'responseMs', t: 'number' },
      { n: 'responseWallMs', t: 'number' },
      { n: 'handlerResponseMs', t: 'number' },
      { n: 'handlerResponseWallMs', t: 'number' },
      { n: 'teamId', t: objectId, ref: 'Team' },
      { n: 'departmentId', t: objectId, ref: 'Department' },
      { n: 'sourceRevision', t: 'number', req: true },
    ],
    indexes: [
      '{source, queryId, startedAt} !',
      '{brandId, startedAt, platform, answeredAt}',
      '{brandId, answeredAt, source, platform, responseMs, responseWallMs} partial: answered',
      '{brandId, answeredAt, answeredBy, teamId, source, platform, handlerResponseWallMs} partial: handler answered',
    ],
  },

  // ── Rollups ────────────────────────────────────────────────────────────
  {
    name: 'OverviewDay',
    collection: 'overviewdays',
    domain: 'rollups',
    file: `${S}/overview/rollup/schema.ts`,
    time: 'none',
    summary: 'Precalculated Overview figures for one brand × Asia/Dhaka day × platform × source.',
    fields: [
      { n: 'brandId', t: objectId, req: true, ref: 'Brand' },
      { n: 'day', t: 'string', req: true, note: 'YYYY-MM-DD, Asia/Dhaka' },
      { n: 'platform', t: "'facebook' | 'instagram' | 'whatsapp'", req: true },
      { n: 'source', t: "'session' | 'comment'", req: true },
      { n: 'inbound', t: 'number', def: '0' },
      { n: 'responded', t: 'number', def: '0' },
      { n: 'firstResponse', t: 'StoredDurations', note: 'business / wall buckets + relative bins' },
      { n: 'closed', t: 'number', def: '0' },
      { n: 'unresolved', t: 'number', def: '0' },
      { n: 'sessionTypes', t: '{ value, count }[]', def: '[]' },
      { n: 'resolution', t: 'StoredDurations' },
      { n: 'turnResponse', t: 'StoredDurations' },
      { n: 'messagesSent', t: 'number', def: '0' },
      { n: 'slaResolved', t: '{ frResolved, frBreachedResolved, resResolved, resBreachedResolved }' },
      { n: 'slaCompliance', t: '{ firstResponseMet, firstResponseBreached, resolutionMet, resolutionBreached }' },
      { n: 'peakHours', t: 'number[24]' },
      { n: 'tags', t: '{ tagId, count }[]', def: '[]' },
      { n: 'tags[].tagId', t: objectId, poly: ['BrandTag'], note: 'no ref declared' },
      { n: 'sentiment', t: '{ value, count }[]', def: '[]' },
    ],
    indexes: ['{brandId, day, platform, source} !'],
  },
  {
    name: 'CustomerWeek',
    collection: 'customerweeks',
    domain: 'rollups',
    file: `${S}/overview/rollup/schema.ts`,
    time: 'none',
    summary: "One brand's customer counts for one finished Saturday-to-Friday week, per platform.",
    fields: [
      { n: 'brandId', t: objectId, req: true, ref: 'Brand' },
      { n: 'week', t: 'string', req: true, note: 'the Saturday it starts, YYYY-MM-DD' },
      { n: 'platforms', t: '{ platform, customers, repeat, returning }[]', def: '[]' },
      { n: 'computedAt', t: 'Date', req: true },
      { n: 'runId', t: objectId, poly: ['RollupRun'], note: 'no ref declared' },
    ],
    indexes: ['{brandId, week} !'],
  },
  {
    name: 'RollupDay',
    collection: 'rollupdays',
    domain: 'rollups',
    file: `${S}/overview/rollup/schema.ts`,
    time: 'none',
    summary: 'Marker: this brand-day has been computed. A day without one is computed live on read.',
    fields: [
      { n: 'brandId', t: objectId, req: true, ref: 'Brand' },
      { n: 'day', t: 'string', req: true },
      { n: 'computedAt', t: 'Date', req: true },
      { n: 'runId', t: objectId, poly: ['RollupRun'], note: 'no ref declared' },
    ],
    indexes: ['{brandId, day} !'],
  },
  {
    name: 'RollupRun',
    collection: 'rollupruns',
    domain: 'rollups',
    file: `${S}/overview/rollup/schema.ts`,
    time: 'none',
    summary: 'One nightly or manual rollup run and its progress.',
    fields: [
      { n: 'source', t: "'nightly' | 'manual'", req: true },
      { n: 'triggeredBy', t: objectId, ref: 'User' },
      { n: 'brandId', t: objectId, ref: 'Brand', note: 'absent: every brand' },
      { n: 'from', t: 'string', req: true },
      { n: 'to', t: 'string', req: true },
      { n: 'total', t: 'number', def: '0' },
      { n: 'completed', t: 'number', def: '0' },
      { n: 'failed', t: 'number', def: '0' },
      { n: 'failedDays', t: '{ brandId, day, error }[]', def: '[]' },
      { n: 'status', t: "'running' | 'done' | 'partial' | 'failed'", def: "'running'" },
      { n: 'error', t: 'string' },
      { n: 'startedAt', t: 'Date', req: true },
      { n: 'finishedAt', t: 'Date' },
    ],
    indexes: ['{startedAt: -1}', '{source, startedAt: -1}', '{brandId} ! partial: manual & running (one_running_manual_run_per_scope)'],
  },
  {
    name: 'RollupRunDay',
    collection: 'rolluprundays',
    domain: 'rollups',
    file: `${S}/overview/rollup/schema.ts`,
    time: 'none',
    summary: 'Ledger: how one brand-day of a run ended, so a retried job counts once.',
    fields: [
      { n: 'runId', t: objectId, req: true, ref: 'RollupRun' },
      { n: 'brandId', t: objectId, req: true, ref: 'Brand' },
      { n: 'day', t: 'string', req: true },
      { n: 'outcome', t: "'completed' | 'failed'", req: true },
    ],
    indexes: ['{runId, brandId, day} !'],
  },
  {
    name: 'RollupDirtyDay',
    collection: 'rollupdirtydays',
    domain: 'rollups',
    file: `${S}/overview/rollup/schema.ts`,
    time: 'none',
    summary: 'An older day whose stored figures went stale; the next nightly run recomputes it.',
    fields: [
      { n: 'brandId', t: objectId, req: true, ref: 'Brand' },
      { n: 'day', t: 'string', req: true },
      { n: 'markedAt', t: 'Date', req: true },
    ],
    indexes: ['{brandId, day} !', '{day}'],
  },

  // ── Alerts ─────────────────────────────────────────────────────────────
  {
    name: 'AlertRule',
    collection: 'alertrules',
    domain: 'alerts',
    file: `${S}/alert/schema.ts`,
    time: 'baseSchema',
    summary: "A company's rule for one event: who it reaches and on which channels.",
    fields: [
      { n: 'companyId', t: objectId, req: true, ref: 'Company', immutable: true },
      { n: 'eventKey', t: "'queryAssigned' | 'queryUnassigned' | 'noteAdded' | 'queryWrappedUp' | 'customerWrote' | 'slaSettingsChanged' | 'channelConnected'", req: true, immutable: true },
      { n: 'name', t: 'string', note: 'max 80' },
      { n: 'audience', t: "('assignee' | 'previousAssignee' | 'companyAdmins' | 'companyOwner')[]", note: 'non-empty' },
      { n: 'channels', t: "('inApp' | 'email')[]", note: 'non-empty; only inApp delivered' },
      { n: 'enabled', t: 'boolean', def: 'true' },
      { n: 'revision', t: 'number', def: '1', note: 'optimistic concurrency (409 when stale)' },
      { n: 'createdBy.id', t: objectId, req: true, ref: 'User', immutable: true },
      { n: 'updatedBy.id', t: objectId, req: true, ref: 'User' },
    ],
    indexes: [
      '{companyId, eventKey, enabled}',
    ],
  },
  {
    name: 'NotificationMute',
    collection: 'notificationmutes',
    domain: 'alerts',
    file: `${S}/alert/schema.ts`,
    time: 'createdAt',
    summary: 'A person turned one rule off for themselves. Turning it back on deletes the document.',
    fields: [
      { n: 'companyId', t: objectId, req: true, ref: 'Company' },
      { n: 'userId', t: objectId, req: true, ref: 'User' },
      { n: 'ruleId', t: objectId, req: true, ref: 'AlertRule' },
      { n: 'createdAt', t: 'Date', def: 'now' },
    ],
    indexes: ['{ruleId, userId} !', '{userId}'],
  },
  {
    name: 'Notification',
    collection: 'notifications',
    domain: 'alerts',
    file: `${S}/alert/schema.ts`,
    time: 'createdAt',
    summary: 'One in-app notification for one person. Written once; only readAt changes. Expires after 180 days.',
    fields: [
      { n: 'companyId', t: objectId, req: true, ref: 'Company' },
      { n: 'userId', t: objectId, req: true, ref: 'User' },
      { n: 'eventId', t: 'string', req: true, note: 'one occurrence; dedupe key with userId' },
      { n: 'eventKey', t: 'AlertEventKey', req: true },
      { n: 'family', t: "'work' | 'governance' | 'systemHealth'", req: true },
      { n: 'ruleIds', t: 'ObjectId[]', ref: 'AlertRule', note: 'non-empty' },
      { n: 'brandId', t: 'ObjectId | null', def: 'null', ref: 'Brand', note: 'null = company-wide' },
      { n: 'text', t: 'string', req: true },
      { n: 'target', t: "{ kind: 'conversation' | 'comment' | 'slaSettings' | 'channels', id? }", req: true },
      { n: 'target.id', t: objectId, poly: ['Conversation', 'Comment'] },
      { n: 'actor.id', t: objectId, ref: 'User', note: 'who raised it' },
      { n: 'readAt', t: 'Date | null', def: 'null' },
      { n: 'createdAt', t: 'Date', def: 'now', note: 'TTL: 180 days' },
    ],
    indexes: ['{userId, createdAt: -1, _id: -1}', '{userId, readAt}', '{eventId, userId} !', 'createdAt TTL 180 days'],
  },

];

export interface Relation {
  from: string;
  to: string;
  field: string;
  /** `ref`: single id; `many`: id array; `poly`: id whose target depends on another field. */
  kind: 'ref' | 'many' | 'poly';
  /** Tenant / brand scoping copy (companyId, or a denormalized brandId). */
  scope: boolean;
}

const isScope = (model: Model, field: Field): boolean =>
  field.n === 'companyId' || (field.n === 'brandId' && Boolean(field.denorm)) || (field.n === 'brandId' && model.domain === 'rollups');

export const RELATIONS: Relation[] = MODELS.flatMap(model =>
  model.fields.flatMap((field): Relation[] => {
    if (field.ref) {
      return [{ from: model.name, to: field.ref, field: field.n, kind: field.t.endsWith('[]') ? 'many' : 'ref', scope: isScope(model, field) }];
    }
    return (field.poly ?? []).map(to => ({ from: model.name, to, field: field.n, kind: 'poly' as const, scope: false }));
  })
);

export const modelByName = (name: string): Model | undefined => MODELS.find(m => m.name === name);
