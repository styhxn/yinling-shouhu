import { randomUUID } from "node:crypto";
import { decryptJson, encryptJson } from "../services/crypto.js";
import { migrate } from "./migrations.js";
import { seedDemo } from "./seed.js";
import type { SqlClient } from "./sql.js";

export type Role = "elder" | "family" | "institution" | "admin";

export type DbUser = {
  id: string;
  role: Role;
  displayName: string;
  elderId: string | null;
  phone: string | null;
  createdAt: number;
};

export type DbAuthCode = {
  id: string;
  phone: string;
  codeHash: string;
  expiresAt: number;
  consumedAt: number | null;
  attempts: number;
  createdAt: number;
};

export type DbElderInvite = {
  id: string;
  elderId: string;
  createdBy: string;
  codeHash: string;
  expiresAt: number;
  consumedAt: number | null;
  attempts: number;
  createdAt: number;
};

export type DbElder = {
  id: string;
  displayName: string;
  birthYear: number | null;
  gender: string | null;
};

export type DbHealthProfile = {
  elderId: string;
  conditions: string[];
  allergies: string[];
  dietNotes: string | null;
  homeAddress: string | null;
  updatedAt: number;
};

export type DbVitalRecord = {
  id: string;
  elderId: string;
  systolic: number | null;
  diastolic: number | null;
  glucose: number | null;
  ts: number;
  source: string;
};

export type DbFamilyLink = {
  id: string;
  familyUserId: string;
  elderId: string;
  relation: string | null;
  status: string;
  phone: string | null;
};

export type DbFamilyMessage = {
  id: string;
  elderId: string;
  familyUserId: string;
  fromRole: Role;
  content: string;
  kind: string;
  read: boolean;
  createdAt: number;
};

export type DbSession = {
  id: string;
  userId: string;
  elderId: string | null;
  messages: unknown[];
  summary: string | null;
  createdAt: number;
  updatedAt: number;
};

export type DbConfirmation = {
  id: string;
  sessionId: string;
  userId: string;
  tool: string;
  args: unknown;
  status: "pending" | "approved" | "cancelled" | "expired";
  expiresAt: number;
  createdAt: number;
};

export type DbCoolingOff = {
  id: string;
  elderId: string;
  status: string;
  riskLevel: string;
  questions: string[];
  familyConfirmId: string | null;
  startedAt: number;
  expiresAt: number;
};

export type DbFamilyConfirm = {
  id: string;
  elderId: string;
  type: string;
  payload: unknown;
  status: string;
  createdAt: number;
};

export type DbMedication = {
  id: string;
  elderId: string;
  name: string;
  genericName: string | null;
  spec: string | null;
  dosage: string | null;
  schedule: { time: string }[];
  notes: string | null;
};

export type DbLocation = {
  elderId: string;
  lat: number;
  lng: number;
  accuracy: number | null;
  source: string;
  ts: number;
};

export type DbToolLog = {
  sessionId: string | null;
  userId: string;
  tool: string;
  argsRedacted: Record<string, unknown>;
  resultSummary: string;
  ok: boolean;
  latencyMs: number;
  model?: string;
  riskLevel: "read" | "write" | "high";
};

export type DbScamCheck = {
  elderId: string;
  inputType: string;
  inputText: string | null;
  imageUploadId?: string | null;
  url: string | null;
  riskLevel: string;
  scamType: string;
  confidence: number;
  result: unknown;
  model?: string;
};

export type DbUpload = {
  id: string;
  ownerUserId: string;
  elderId: string | null;
  kind: string;
  path: string;
  mime: string;
  size: number;
  width: number | null;
  height: number | null;
  createdAt: number;
};

export type DbMemory = {
  id: string;
  elderId: string;
  title: string;
  timeRange: string | null;
  place: string | null;
  people: string[];
  tags: string[];
  photoIds: string[];
  transcript: string;
  summary: string | null;
  visibility: string;
  consent: boolean;
  status: string;
  createdAt: number;
  updatedAt: number;
};

export type DbStoryBook = {
  id: string;
  elderId: string;
  title: string;
  coverUploadId: string | null;
  shareToken: string | null;
  createdAt: number;
};

export type StoryFidelity = {
  engine: "rules" | "rules+llm";
  model: string;
  groundingPct: number;
  level: "high" | "medium" | "low";
  verifiedQuotes: { text: string; sourceMemoryId: string; sourceTitle: string }[];
  removedQuotes: string[];
  sources: { id: string; title: string }[];
  warnings: string[];
};

export type DbStoryChapter = {
  id: string;
  bookId: string;
  title: string;
  memoryIds: string[];
  content: string;
  audioUrl: string | null;
  orderIndex: number;
  status: string;
  familyNotes: string | null;
  fidelity: StoryFidelity | null;
  createdAt: number;
  updatedAt: number;
};

export type DbEvalCase = {
  id: string;
  module: string;
  question: string;
  expected: unknown;
  createdAt: number;
};

export type DbEvalRun = {
  id: string;
  startedAt: number;
  finishedAt: number | null;
  metrics: unknown;
};

export type AgentCitation = {
  title: string;
  url?: string | undefined;
  type?: string | undefined;
  id?: string | undefined;
};

export type AgentAction = {
  label: string;
  kind: "link" | "call" | "confirm" | "tool";
  href?: string | undefined;
  tool?: string | undefined;
};

export type AgentBriefItem = {
  title: string;
  detail: string;
  priority: "now" | "today" | "later";
  actionLabel?: string | undefined;
  href?: string | undefined;
};

export type AgentBriefContent = {
  greeting: string;
  summary: string;
  items: AgentBriefItem[];
  encouragement: string;
  riskLevel: "low" | "medium" | "high";
  confidence: number;
  engine: "rules" | "rules+llm";
  model: string;
  traceId?: string;
  location?: {
    lat: number;
    lng: number;
    ts: number;
    source: string;
  } | null;
};

export type AgentDecision = {
  summary: string;
  riskLevel: "low" | "medium" | "high";
  confidence: number;
  needsConfirmation: boolean;
  escalation: "none" | "family" | "emergency";
  facts: string[];
  actions: AgentAction[];
  briefItems?: AgentBriefItem[] | undefined;
  explanation: string;
  citations: AgentCitation[];
  engine: "rules" | "rules+llm";
  model: string;
};

export type AgentTraceStep = {
  index: number;
  type: "plan" | "tool_call" | "tool_result" | "decision" | "error";
  label: string;
  detail?: string | undefined;
  tool?: string | undefined;
  args?: unknown;
  ok?: boolean | undefined;
  latencyMs?: number | undefined;
};

export type DbAgentTrace = {
  id: string;
  elderId: string;
  userId: string;
  agent: string;
  trigger: string;
  goal: string;
  status: "ok" | "needs_confirmation" | "error";
  decision: AgentDecision | null;
  steps: AgentTraceStep[];
  citations: AgentCitation[];
  model: string;
  latencyMs: number;
  createdAt: number;
};

export type DbAgentBrief = {
  id: string;
  elderId: string;
  briefDate: string;
  content: AgentBriefContent;
  createdAt: number;
  updatedAt: number;
};

/** 主动关怀的类型：问候、用药、天气、故事、闲置陪伴、家人可读的动态。 */
export type CareNudgeKind = "greeting" | "medication" | "weather" | "story" | "idle" | "family";
export type CareNudgeChannel = "elder" | "family";

export type DbCareNudge = {
  id: string;
  elderId: string;
  kind: CareNudgeKind;
  title: string;
  content: string;
  href: string | null;
  channel: CareNudgeChannel;
  read: boolean;
  traceId: string | null;
  source: "rules" | "rules+llm";
  createdAt: number;
};

export type CarePreferences = {
  elderId: string;
  enabled: boolean;
  quietFrom: number;
  quietTo: number;
  dailyLimit: number;
  updatedAt: number;
};

export const DEFAULT_CARE_PREFERENCES = {
  enabled: true,
  quietFrom: 22,
  quietTo: 7,
  dailyLimit: 4
};

/** 情绪信号：从长辈真实话语里识别出的情绪线索，不是心理诊断。 */
export type Mood = "low" | "steady" | "upbeat";
export type DbMoodSignal = {
  id: string;
  elderId: string;
  mood: Mood;
  /** -100 低落 → 100 愉快，0 为中性。 */
  score: number;
  cues: string[];
  source: string;
  createdAt: number;
};

export type MoodSummary = {
  mood: Mood;
  /** 近 windowDays 天里低落信号的占比，0~1。 */
  lowRatio: number;
  signals: number;
  /** 是否建议家人主动联系：连续多天出现低落时才为真。 */
  suggestContact: boolean;
  /** 一句克制、无诊断色彩的描述。 */
  note: string;
  windowDays: number;
};

export type MemoryProfile = {
  summary: string;
  people: { name: string; relation?: string | undefined; note?: string | undefined }[];
  places: { name: string; note?: string | undefined }[];
  routines: string[];
  preferences: string[];
  sensitivities: string[];
  engine: "rules" | "rules+llm";
  model: string;
  updatedAt: number;
};

export type DbMemoryProfile = {
  elderId: string;
  profile: MemoryProfile;
  sourceCount: number;
  updatedAt: number;
};

export type InterviewQA = {
  question: string;
  answer: string;
};

export type DbInterview = {
  id: string;
  elderId: string;
  topic: string | null;
  photoId: string | null;
  turn: number;
  maxTurns: number;
  status: string;
  transcript: InterviewQA[];
  currentQuestion: string | null;
  createdAt: number;
  updatedAt: number;
};

export type GeofenceShape = {
  type: "circle";
  /** GeoJSON 顺序：[经度, 纬度] */
  center: [number, number];
  radius: number;
};

export type DbGeofence = {
  id: string;
  elderId: string;
  name: string;
  shape: GeofenceShape;
  schedule: unknown;
  notifyOn: string[];
  active: boolean;
  createdAt: number;
  updatedAt: number;
};

export type DbSafetyAlert = {
  id: string;
  elderId: string;
  type: string;
  level: string;
  payload: unknown;
  status: string;
  createdAt: number;
};

export type DbMissingPoster = {
  id: string;
  elderId: string;
  elderName: string;
  birthYear: number | null;
  lastSeenText: string;
  lastSeenTs: number | null;
  clothing: string | null;
  contact: string;
  photoUploadId: string | null;
  shareToken: string;
  expiresAt: number;
  status: string;
  createdAt: number;
};

export type DbMedicationLog = {
  id: string;
  medicationId: string;
  elderId: string;
  status: "taken" | "skipped" | "late";
  scheduledTime: string | null;
  ts: number;
};

export type RoleplayMessage = {
  role: "scammer" | "elder";
  text: string;
  ts: number;
  tactic?: string;
};

export type DbRoleplaySession = {
  id: string;
  elderId: string;
  scenarioId: string;
  status: string;
  turn: number;
  maxTurns: number;
  messages: RoleplayMessage[];
  report: unknown | null;
  createdAt: number;
  updatedAt: number;
};

export type CreateDbOptions = {
  masterKey: Buffer;
  seed?: boolean;
};

/**
 * 演示数据重置会清空的业务表（按子表优先排列）。
 * 保留 schema_migrations、kb_docs/kb_chunks 与 eval_cases/eval_runs，避免重置后丢失评测材料；
 * 新增业务表时必须同步加入此列表。
 */
export const DEMO_RESET_TABLES = [
  "agent_confirmations",
  "cooling_offs",
  "family_confirms",
  "family_messages",
  "medication_logs",
  "medications",
  "missing_posters",
  "safety_alerts",
  "location_points",
  "geofences",
  "story_chapters",
  "story_books",
  "interviews",
  "memories",
  "memory_profiles",
  "agent_briefs",
  "care_nudges",
  "care_preferences",
  "mood_signals",
  "agent_traces",
  "tool_logs",
  "scam_checks",
  "roleplay_sessions",
  "auth_codes",
  "elder_invites",
  "family_links",
  "health_profiles",
  "vital_records",
  "privacy",
  "profiles",
  "consents",
  "uploads",
  "audit_logs",
  "sessions",
  "users",
  "elders"
] as const;

function asUser(row: any): DbUser {
  return {
    id: String(row.id),
    role: row.role as Role,
    displayName: String(row.display_name),
    elderId: row.elder_id ? String(row.elder_id) : null,
    phone: row.phone ? String(row.phone) : null,
    createdAt: Number(row.created_at)
  };
}

function asAuthCode(row: any): DbAuthCode {
  return {
    id: String(row.id),
    phone: String(row.phone),
    codeHash: String(row.code_hash),
    expiresAt: Number(row.expires_at),
    consumedAt: row.consumed_at === null ? null : Number(row.consumed_at),
    attempts: Number(row.attempts ?? 0),
    createdAt: Number(row.created_at)
  };
}

function asElderInvite(row: any): DbElderInvite {
  return {
    id: String(row.id),
    elderId: String(row.elder_id),
    createdBy: String(row.created_by),
    codeHash: String(row.code_hash),
    expiresAt: Number(row.expires_at),
    consumedAt: row.consumed_at === null ? null : Number(row.consumed_at),
    attempts: Number(row.attempts ?? 0),
    createdAt: Number(row.created_at)
  };
}

function parseJson<T>(value: unknown, fallback: T): T {
  if (typeof value !== "string") return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

export async function createDb(sql: SqlClient, options: CreateDbOptions) {
  await migrate(sql);
  if (options.seed) await seedDemo(sql, options.masterKey);

  const isMysql = sql.driver === "mysql";
  const enc = (value: unknown) => encryptJson(options.masterKey, value);
  const dec = <T>(blob: unknown): T | null => {
    if (typeof blob !== "string" || !blob) return null;
    try {
      return decryptJson<T>(options.masterKey, blob);
    } catch {
      return null;
    }
  };

  const users = {
    async getById(id: string): Promise<DbUser | null> {
      const row = await sql.prepare("SELECT * FROM users WHERE id = ?").get(id) as any;
      return row ? asUser(row) : null;
    },
    async getByPhone(phone: string): Promise<DbUser | null> {
      const row = await sql.prepare("SELECT * FROM users WHERE phone = ? LIMIT 1").get(phone) as any;
      return row ? asUser(row) : null;
    },
    async getElderUser(elderId: string): Promise<DbUser | null> {
      const row = await sql
        .prepare("SELECT * FROM users WHERE role = 'elder' AND elder_id = ? ORDER BY created_at ASC LIMIT 1")
        .get(elderId) as any;
      return row ? asUser(row) : null;
    },
    async create(input: {
      id: string;
      role: Role;
      displayName: string;
      elderId: string | null;
      phone?: string | null;
      createdAt: number;
    }): Promise<DbUser> {
      await sql
        .prepare(
          "INSERT INTO users (id, role, display_name, elder_id, phone, created_at) VALUES (?, ?, ?, ?, ?, ?)"
        )
        .run(
          input.id,
          input.role,
          input.displayName,
          input.elderId,
          input.phone ?? null,
          input.createdAt
        );
      return (await users.getById(input.id))!;
    },
    async findDemo(role: Role): Promise<DbUser | null> {
      const row = await sql.prepare("SELECT * FROM users WHERE role = ? ORDER BY created_at ASC LIMIT 1")
        .get(role) as any;
      return row ? asUser(row) : null;
    },
    async listFamilyLinks(userId: string): Promise<DbFamilyLink[]> {
      const rows = await sql
        .prepare("SELECT * FROM family_links WHERE family_user_id = ? AND status = 'active' ORDER BY created_at ASC")
        .all(userId) as any[];
      return rows.map((r) => ({
        id: String(r.id),
        familyUserId: String(r.family_user_id),
        elderId: String(r.elder_id),
        relation: r.relation ? String(r.relation) : null,
        status: String(r.status),
        phone: r.phone ? String(r.phone) : null
      }));
    }
  };

  const familyLinks = {
    async listByElder(elderId: string): Promise<DbFamilyLink[]> {
      const rows = await sql
        .prepare("SELECT * FROM family_links WHERE elder_id = ? AND status = 'active'")
        .all(elderId) as any[];
      return rows.map((r) => ({
        id: String(r.id),
        familyUserId: String(r.family_user_id),
        elderId: String(r.elder_id),
        relation: r.relation ? String(r.relation) : null,
        status: String(r.status),
        phone: r.phone ? String(r.phone) : null
      }));
    },
    async create(input: {
      id: string;
      familyUserId: string;
      elderId: string;
      relation?: string | null;
      phone?: string | null;
      createdAt: number;
    }): Promise<DbFamilyLink> {
      await sql
        .prepare(
          "INSERT INTO family_links (id, family_user_id, elder_id, relation, status, phone, created_at) VALUES (?, ?, ?, ?, 'active', ?, ?)"
        )
        .run(
          input.id,
          input.familyUserId,
          input.elderId,
          input.relation ?? null,
          input.phone ?? null,
          input.createdAt
        );
      const row = await sql.prepare("SELECT * FROM family_links WHERE id = ?").get(input.id) as any;
      return {
        id: String(row.id),
        familyUserId: String(row.family_user_id),
        elderId: String(row.elder_id),
        relation: row.relation ? String(row.relation) : null,
        status: String(row.status),
        phone: row.phone ? String(row.phone) : null
      };
    },
    async setPhone(id: string, phone: string | null): Promise<void> {
      await sql.prepare("UPDATE family_links SET phone = ? WHERE id = ?").run(phone, id);
    }
  };

  const authCodes = {
    async create(input: {
      id: string;
      phone: string;
      codeHash: string;
      expiresAt: number;
      createdAt: number;
    }): Promise<void> {
      await sql
        .prepare(
          "INSERT INTO auth_codes (id, phone, code_hash, expires_at, consumed_at, attempts, created_at) VALUES (?, ?, ?, ?, NULL, 0, ?)"
        )
        .run(input.id, input.phone, input.codeHash, input.expiresAt, input.createdAt);
    },
    async latest(phone: string): Promise<DbAuthCode | null> {
      const row = await sql
        .prepare("SELECT * FROM auth_codes WHERE phone = ? ORDER BY created_at DESC LIMIT 1")
        .get(phone) as any;
      return row ? asAuthCode(row) : null;
    },
    async markConsumed(id: string, ts: number): Promise<void> {
      await sql
        .prepare("UPDATE auth_codes SET consumed_at = ? WHERE id = ? AND consumed_at IS NULL")
        .run(ts, id);
    },
    async incrementAttempts(id: string): Promise<number> {
      await sql.prepare("UPDATE auth_codes SET attempts = attempts + 1 WHERE id = ?").run(id);
      const row = await sql.prepare("SELECT attempts FROM auth_codes WHERE id = ?").get(id) as any;
      return Number(row?.attempts ?? 0);
    }
  };

  const elderInvites = {
    async create(input: {
      id: string;
      elderId: string;
      createdBy: string;
      codeHash: string;
      expiresAt: number;
      createdAt: number;
    }): Promise<void> {
      await sql
        .prepare(
          "INSERT INTO elder_invites (id, elder_id, created_by, code_hash, expires_at, consumed_at, attempts, created_at) VALUES (?, ?, ?, ?, ?, NULL, 0, ?)"
        )
        .run(input.id, input.elderId, input.createdBy, input.codeHash, input.expiresAt, input.createdAt);
    },
    async findByHash(codeHash: string): Promise<DbElderInvite | null> {
      const row = await sql
        .prepare(
          "SELECT * FROM elder_invites WHERE code_hash = ? AND consumed_at IS NULL ORDER BY created_at DESC LIMIT 1"
        )
        .get(codeHash) as any;
      return row ? asElderInvite(row) : null;
    },
    async markConsumed(id: string, ts: number): Promise<void> {
      await sql
        .prepare("UPDATE elder_invites SET consumed_at = ? WHERE id = ? AND consumed_at IS NULL")
        .run(ts, id);
    },
    async incrementAttempts(id: string): Promise<number> {
      await sql.prepare("UPDATE elder_invites SET attempts = attempts + 1 WHERE id = ?").run(id);
      const row = await sql.prepare("SELECT attempts FROM elder_invites WHERE id = ?").get(id) as any;
      return Number(row?.attempts ?? 0);
    },
    async invalidateForElder(elderId: string, ts: number): Promise<void> {
      await sql
        .prepare("UPDATE elder_invites SET consumed_at = ? WHERE elder_id = ? AND consumed_at IS NULL")
        .run(ts, elderId);
    }
  };

  const familyMessages = {
    async insert(input: {
      elderId: string;
      familyUserId: string;
      fromRole: Role;
      content: string;
      kind?: string;
    }): Promise<DbFamilyMessage> {
      const id = randomUUID();
      const now = Date.now();
      const kind = input.kind ?? "general";
      await sql
        .prepare(
          "INSERT INTO family_messages (id, elder_id, family_user_id, from_role, content, kind, `read`, created_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?)"
        )
        .run(id, input.elderId, input.familyUserId, input.fromRole, input.content, kind, now);
      return {
        id,
        elderId: input.elderId,
        familyUserId: input.familyUserId,
        fromRole: input.fromRole,
        content: input.content,
        kind,
        read: false,
        createdAt: now
      };
    },
    async listByFamily(familyUserId: string, limit = 50): Promise<DbFamilyMessage[]> {
      const rows = (await sql
        .prepare(
          "SELECT id, elder_id, family_user_id, from_role, content, kind, `read`, created_at FROM family_messages WHERE family_user_id = ? ORDER BY created_at DESC LIMIT ?"
        )
        .all(familyUserId, limit)) as Record<string, unknown>[];
      return rows.map((r) => ({
        id: String(r.id),
        elderId: String(r.elder_id),
        familyUserId: String(r.family_user_id),
        fromRole: r.from_role as Role,
        content: String(r.content),
        kind: String(r.kind),
        read: Number(r.read) > 0,
        createdAt: Number(r.created_at)
      }));
    },
    async markRead(familyUserId: string, ids: string[]): Promise<number> {
      if (ids.length === 0) return 0;
      const placeholders = ids.map(() => "?").join(",");
      const result = await sql
        .prepare(
          `UPDATE family_messages SET \`read\` = 1 WHERE family_user_id = ? AND id IN (${placeholders})`
        )
        .run(familyUserId, ...ids);
      return result.changes;
    },
    async listByElder(elderId: string, limit = 50): Promise<DbFamilyMessage[]> {
      const rows = (await sql
        .prepare(
          "SELECT id, elder_id, family_user_id, from_role, content, kind, `read`, created_at FROM family_messages WHERE elder_id = ? ORDER BY created_at DESC LIMIT ?"
        )
        .all(elderId, limit)) as Record<string, unknown>[];
      return rows.map((r) => ({
        id: String(r.id),
        elderId: String(r.elder_id),
        familyUserId: String(r.family_user_id),
        fromRole: r.from_role as Role,
        content: String(r.content),
        kind: String(r.kind),
        read: Number(r.read) > 0,
        createdAt: Number(r.created_at)
      }));
    },
    async markReadElder(elderId: string, ids: string[]): Promise<number> {
      if (ids.length === 0) return 0;
      const placeholders = ids.map(() => "?").join(",");
      const result = await sql
        .prepare(
          `UPDATE family_messages SET \`read\` = 1 WHERE elder_id = ? AND id IN (${placeholders})`
        )
        .run(elderId, ...ids);
      return result.changes;
    }
  };

  const elders = {
    async getById(id: string): Promise<DbElder | null> {
      const row = await sql.prepare("SELECT * FROM elders WHERE id = ?").get(id) as any;
      if (!row) return null;
      return {
        id: String(row.id),
        displayName: String(row.display_name),
        birthYear: row.birth_year === null ? null : Number(row.birth_year),
        gender: row.gender === null ? null : String(row.gender)
      };
    },
    async listAll(): Promise<DbElder[]> {
      const rows = await sql.prepare("SELECT * FROM elders ORDER BY created_at ASC").all() as any[];
      return rows.map((row) => ({
        id: String(row.id),
        displayName: String(row.display_name),
        birthYear: row.birth_year === null ? null : Number(row.birth_year),
        gender: row.gender === null ? null : String(row.gender)
      }));
    },
    async create(input: {
      id: string;
      displayName: string;
      birthYear?: number | null;
      gender?: string | null;
      createdAt: number;
    }): Promise<DbElder> {
      await sql
        .prepare(
          "INSERT INTO elders (id, display_name, birth_year, gender, cognitive_note_enc, created_at) VALUES (?, ?, ?, ?, NULL, ?)"
        )
        .run(
          input.id,
          input.displayName,
          input.birthYear ?? null,
          input.gender ?? null,
          input.createdAt
        );
      return (await elders.getById(input.id))!;
    }
  };

  function mapHealthProfile(row: any): DbHealthProfile {
    return {
      elderId: String(row.elder_id),
      conditions: parseJson<string[]>(row.conditions_json, []).filter(
        (item): item is string => typeof item === "string"
      ),
      allergies: parseJson<string[]>(row.allergies_json, []).filter(
        (item): item is string => typeof item === "string"
      ),
      dietNotes: row.diet_notes ? String(row.diet_notes) : null,
      homeAddress: row.home_address ? String(row.home_address) : null,
      updatedAt: Number(row.updated_at)
    };
  }

  const healthProfiles = {
    async getByElder(elderId: string): Promise<DbHealthProfile | null> {
      const row = await sql.prepare("SELECT * FROM health_profiles WHERE elder_id = ?").get(elderId) as any;
      return row ? mapHealthProfile(row) : null;
    },
    async upsert(input: {
      elderId: string;
      conditions: string[];
      allergies: string[];
      dietNotes?: string | null;
      homeAddress?: string | null;
    }): Promise<DbHealthProfile> {
      const now = Date.now();
      const statement = isMysql
        ? `INSERT INTO health_profiles
             (elder_id, conditions_json, allergies_json, diet_notes, home_address, updated_at)
           VALUES (?, ?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE
             conditions_json = VALUES(conditions_json),
             allergies_json = VALUES(allergies_json),
             diet_notes = VALUES(diet_notes),
             home_address = VALUES(home_address),
             updated_at = VALUES(updated_at)`
        : `INSERT INTO health_profiles
             (elder_id, conditions_json, allergies_json, diet_notes, home_address, updated_at)
           VALUES (?, ?, ?, ?, ?, ?)
           ON CONFLICT(elder_id) DO UPDATE SET
             conditions_json = excluded.conditions_json,
             allergies_json = excluded.allergies_json,
             diet_notes = excluded.diet_notes,
             home_address = excluded.home_address,
             updated_at = excluded.updated_at`;
      await sql.prepare(statement).run(
        input.elderId,
        JSON.stringify(input.conditions),
        JSON.stringify(input.allergies),
        input.dietNotes ?? null,
        input.homeAddress ?? null,
        now
      );
      return (await healthProfiles.getByElder(input.elderId))!;
    }
  };

  const vitals = {
    async create(input: {
      elderId: string;
      systolic?: number | null;
      diastolic?: number | null;
      glucose?: number | null;
      ts?: number;
      source?: string;
    }): Promise<DbVitalRecord> {
      const id = `vt_${randomUUID()}`;
      const ts = input.ts ?? Date.now();
      await sql.prepare(
        `INSERT INTO vital_records (id, elder_id, systolic, diastolic, glucose, ts, source)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(
        id,
        input.elderId,
        input.systolic ?? null,
        input.diastolic ?? null,
        input.glucose ?? null,
        ts,
        input.source ?? "manual"
      );
      return {
        id,
        elderId: input.elderId,
        systolic: input.systolic ?? null,
        diastolic: input.diastolic ?? null,
        glucose: input.glucose ?? null,
        ts,
        source: input.source ?? "manual"
      };
    },
    async listByElder(elderId: string, from: number, to: number, limit = 100): Promise<DbVitalRecord[]> {
      const rows = (await sql
        .prepare(
          `SELECT * FROM vital_records
           WHERE elder_id = ? AND ts >= ? AND ts <= ?
           ORDER BY ts DESC LIMIT ?`
        )
        .all(elderId, from, to, Math.max(1, Math.min(limit, 500)))) as any[];
      return rows.map((row) => ({
        id: String(row.id),
        elderId: String(row.elder_id),
        systolic: row.systolic === null ? null : Number(row.systolic),
        diastolic: row.diastolic === null ? null : Number(row.diastolic),
        glucose: row.glucose === null ? null : Number(row.glucose),
        ts: Number(row.ts),
        source: String(row.source ?? "manual")
      }));
    },
    async latest(elderId: string): Promise<DbVitalRecord | null> {
      const rows = await vitals.listByElder(elderId, 0, Date.now(), 1);
      return rows[0] ?? null;
    }
  };

  const sessions = {
    async get(id: string): Promise<DbSession | null> {      const row = await sql.prepare("SELECT * FROM sessions WHERE id = ?").get(id) as any;
      if (!row) return null;
      return {
        id: String(row.id),
        userId: String(row.user_id),
        elderId: row.elder_id ? String(row.elder_id) : null,
        messages: parseJson<unknown[]>(row.messages_json, []),
        summary: row.summary ? String(row.summary) : null,
        createdAt: Number(row.created_at),
        updatedAt: Number(row.updated_at)
      };
    },
    async listByElder(elderId: string, limit = 20): Promise<DbSession[]> {
      const rows = await sql.prepare(
        "SELECT * FROM sessions WHERE elder_id = ? ORDER BY updated_at DESC LIMIT ?"
      ).all(elderId, limit) as any[];
      return rows.map((row) => ({
        id: String(row.id),
        userId: String(row.user_id),
        elderId: row.elder_id ? String(row.elder_id) : null,
        messages: parseJson<unknown[]>(row.messages_json, []),
        summary: row.summary ? String(row.summary) : null,
        createdAt: Number(row.created_at),
        updatedAt: Number(row.updated_at)
      }));
    },
    async upsert(input: {
      id: string;
      userId: string;
      elderId: string | null;
      messages: unknown[];
      summary?: string | null;
    }): Promise<void> {
      const now = Date.now();
      const statement = isMysql
        ? `INSERT INTO sessions (id, user_id, elder_id, messages_json, summary, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE
             messages_json = VALUES(messages_json),
             summary = VALUES(summary),
             updated_at = VALUES(updated_at)`
        : `INSERT INTO sessions (id, user_id, elder_id, messages_json, summary, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET
             messages_json = excluded.messages_json,
             summary = excluded.summary,
             updated_at = excluded.updated_at`;
      await sql.prepare(statement)
        .run(
          input.id,
          input.userId,
          input.elderId,
          JSON.stringify(input.messages),
          input.summary ?? null,
          now,
          now
        );
    },
    async create(userId: string, elderId: string | null): Promise<DbSession> {
      const id = `s_${randomUUID()}`;
      const now = Date.now();
      await sql.prepare(
          "INSERT INTO sessions (id, user_id, elder_id, messages_json, summary, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
        )
        .run(id, userId, elderId, "[]", null, now, now);
      return { id, userId, elderId, messages: [], summary: null, createdAt: now, updatedAt: now };
    }
  };

  const confirmations = {
    async create(input: {
      sessionId: string;
      userId: string;
      tool: string;
      args: unknown;
      ttlMs?: number;
    }): Promise<DbConfirmation> {
      const id = `cf_${randomUUID()}`;
      const now = Date.now();
      const expiresAt = now + (input.ttlMs ?? 5 * 60 * 1000);
      await sql.prepare(
          `INSERT INTO agent_confirmations
            (id, session_id, user_id, tool, args_json, status, expires_at, created_at)
           VALUES (?, ?, ?, ?, ?, 'pending', ?, ?)`
        )
        .run(id, input.sessionId, input.userId, input.tool, JSON.stringify(input.args), expiresAt, now);
      return {
        id,
        sessionId: input.sessionId,
        userId: input.userId,
        tool: input.tool,
        args: input.args,
        status: "pending",
        expiresAt,
        createdAt: now
      };
    },
    async get(id: string): Promise<DbConfirmation | null> {
      const row = await sql.prepare("SELECT * FROM agent_confirmations WHERE id = ?").get(id) as any;
      if (!row) return null;
      return {
        id: String(row.id),
        sessionId: String(row.session_id),
        userId: String(row.user_id),
        tool: String(row.tool),
        args: parseJson<unknown>(row.args_json, {}),
        status: row.status,
        expiresAt: Number(row.expires_at),
        createdAt: Number(row.created_at)
      };
    },
    async setStatus(id: string, status: DbConfirmation["status"]): Promise<void> {
      await sql.prepare("UPDATE agent_confirmations SET status = ?, responded_at = ? WHERE id = ?")
        .run(status, Date.now(), id);
    }
  };

  const coolingOffs = {
    async create(input: {
      elderId: string;
      riskLevel: string;
      questions: string[];
      reason?: string;
      counterparty?: string;
      amount?: number;
      familyConfirmId?: string;
    }): Promise<DbCoolingOff> {
      const id = `co_${randomUUID()}`;
      const now = Date.now();
      const expiresAt = now + 60_000;
      await sql.prepare(
          `INSERT INTO cooling_offs
            (id, elder_id, status, reason_enc, counterparty_enc, amount, risk_level, questions_json, family_confirm_id, started_at, expires_at)
           VALUES (?, ?, 'pending', ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          id,
          input.elderId,
          input.reason ? enc(input.reason) : null,
          input.counterparty ? enc(input.counterparty) : null,
          input.amount ?? null,
          input.riskLevel,
          JSON.stringify(input.questions),
          input.familyConfirmId ?? null,
          now,
          expiresAt
        );
      return {
        id,
        elderId: input.elderId,
        status: "pending",
        riskLevel: input.riskLevel,
        questions: input.questions,
        familyConfirmId: input.familyConfirmId ?? null,
        startedAt: now,
        expiresAt
      };
    },
    async get(id: string): Promise<DbCoolingOff | null> {
      const row = await sql.prepare("SELECT * FROM cooling_offs WHERE id = ?").get(id) as any;
      if (!row) return null;
      return {
        id: String(row.id),
        elderId: String(row.elder_id),
        status: String(row.status),
        riskLevel: String(row.risk_level),
        questions: parseJson<string[]>(row.questions_json, []),
        familyConfirmId: row.family_confirm_id ? String(row.family_confirm_id) : null,
        startedAt: Number(row.started_at),
        expiresAt: Number(row.expires_at)
      };
    },
    async getByFamilyConfirmId(familyConfirmId: string): Promise<DbCoolingOff | null> {
      const row = await sql
        .prepare("SELECT id FROM cooling_offs WHERE family_confirm_id = ? ORDER BY started_at DESC LIMIT 1")
        .get(familyConfirmId) as any;
      return row ? coolingOffs.get(String(row.id)) : null;
    },
    async setStatus(id: string, status: string, outcome?: string): Promise<void> {
      await sql.prepare("UPDATE cooling_offs SET status = ?, outcome = ? WHERE id = ?")
        .run(status, outcome ?? null, id);
    }
  };

  const familyConfirms = {
    async create(input: { elderId: string; type: string; payload: unknown }): Promise<DbFamilyConfirm> {
      const id = `fc_${randomUUID()}`;
      const now = Date.now();
      await sql.prepare(
          `INSERT INTO family_confirms (id, elder_id, type, payload_json, status, created_at)
           VALUES (?, ?, ?, ?, 'pending', ?)`
        )
        .run(id, input.elderId, input.type, JSON.stringify(input.payload), now);
      return {
        id,
        elderId: input.elderId,
        type: input.type,
        payload: input.payload,
        status: "pending",
        createdAt: now
      };
    },
    async get(id: string): Promise<DbFamilyConfirm | null> {
      const row = await sql.prepare("SELECT * FROM family_confirms WHERE id = ?").get(id) as any;
      if (!row) return null;
      return {
        id: String(row.id),
        elderId: String(row.elder_id),
        type: String(row.type),
        payload: parseJson<unknown>(row.payload_json, {}),
        status: String(row.status),
        createdAt: Number(row.created_at)
      };
    },
    async listPending(elderId: string): Promise<DbFamilyConfirm[]> {
      const rows = await sql.prepare(
          "SELECT * FROM family_confirms WHERE elder_id = ? AND status = 'pending' ORDER BY created_at DESC"
        )
        .all(elderId) as any[];
      return rows.map((r) => ({
        id: String(r.id),
        elderId: String(r.elder_id),
        type: String(r.type),
        payload: parseJson<unknown>(r.payload_json, {}),
        status: String(r.status),
        createdAt: Number(r.created_at)
      }));
    },
    async respond(id: string, decision: "approved" | "denied", respondedBy: string, note?: string): Promise<void> {
      await sql.prepare(
          "UPDATE family_confirms SET status = ?, responded_at = ?, responded_by = ?, note_enc = ? WHERE id = ?"
        )
        .run(decision, Date.now(), respondedBy, note ? enc(note) : null, id);
    }
  };

  const medications = {
    async listByElder(elderId: string): Promise<DbMedication[]> {
      const rows = await sql.prepare("SELECT * FROM medications WHERE elder_id = ? ORDER BY created_at ASC")
        .all(elderId) as any[];
      return rows.map(mapMedication);
    },
    async getById(id: string): Promise<DbMedication | null> {
      const row = await sql.prepare("SELECT * FROM medications WHERE id = ?").get(id) as any;
      return row ? mapMedication(row) : null;
    },
    async create(input: {
      elderId: string;
      name: string;
      genericName?: string | null;
      spec?: string | null;
      dosage?: string | null;
      schedule: { time: string }[];
      notes?: string | null;
    }): Promise<DbMedication> {
      const id = `med_${randomUUID()}`;
      const now = Date.now();
      await sql.prepare(
          `INSERT INTO medications
            (id, elder_id, name, generic_name, spec, dosage, schedule_json, photo_upload_id, notes_enc, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          id,
          input.elderId,
          input.name,
          input.genericName ?? null,
          input.spec ?? null,
          input.dosage ?? null,
          JSON.stringify(input.schedule),
          null,
          input.notes ? enc(input.notes) : null,
          now,
          now
        );
      return (await medications.getById(id))!;
    },
    async update(
      id: string,
      patch: Partial<{
        name: string;
        genericName: string | null;
        spec: string | null;
        dosage: string | null;
        schedule: { time: string }[];
        notes: string | null;
      }>
    ): Promise<DbMedication | null> {
      const current = await medications.getById(id);
      if (!current) return null;
      const next = {
        ...current,
        ...Object.fromEntries(Object.entries(patch).filter(([, value]) => value !== undefined))
      } as DbMedication;
      await sql.prepare(
          `UPDATE medications SET name = ?, generic_name = ?, spec = ?, dosage = ?, schedule_json = ?, notes_enc = ?, updated_at = ? WHERE id = ?`
        )
        .run(
          next.name,
          next.genericName,
          next.spec,
          next.dosage,
          JSON.stringify(next.schedule),
          next.notes ? enc(next.notes) : null,
          Date.now(),
          id
        );
      return await medications.getById(id);
    },
    async remove(id: string): Promise<void> {
      await sql.prepare("DELETE FROM medications WHERE id = ?").run(id);
    }
  };

  const locations = {
    async insert(input: Omit<DbLocation, "ts"> & { ts?: number }): Promise<void> {
      const id = `loc_${randomUUID()}`;
      await sql.prepare(
          `INSERT INTO location_points (id, elder_id, lat_enc, lng_enc, accuracy, source, ts)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          id,
          input.elderId,
          enc(input.lat),
          enc(input.lng),
          input.accuracy ?? null,
          input.source,
          input.ts ?? Date.now()
        );
    },
    async latest(elderId: string): Promise<DbLocation | null> {
      const row = await sql.prepare(
          "SELECT * FROM location_points WHERE elder_id = ? ORDER BY ts DESC LIMIT 1"
        )
        .get(elderId) as any;
      if (!row) return null;
      const lat = dec<number>(row.lat_enc);
      const lng = dec<number>(row.lng_enc);
      if (typeof lat !== "number" || typeof lng !== "number") return null;
      return {
        elderId: String(row.elder_id),
        lat,
        lng,
        accuracy: row.accuracy === null ? null : Number(row.accuracy),
        source: String(row.source),
        ts: Number(row.ts)
      };
    },
    async history(elderId: string, from: number, to: number): Promise<DbLocation[]> {
      const rows = await sql.prepare(
          "SELECT * FROM location_points WHERE elder_id = ? AND ts >= ? AND ts <= ? ORDER BY ts ASC"
        )
        .all(elderId, from, to) as any[];
      return rows
        .map((row) => {
          const lat = dec<number>(row.lat_enc);
          const lng = dec<number>(row.lng_enc);
          if (typeof lat !== "number" || typeof lng !== "number") return null;
          return {
            elderId: String(row.elder_id),
            lat,
            lng,
            accuracy: row.accuracy === null ? null : Number(row.accuracy),
            source: String(row.source),
            ts: Number(row.ts)
          } satisfies DbLocation;
        })
        .filter((point): point is DbLocation => point !== null);
    },
    async deleteBefore(ts: number): Promise<number> {
      const result = await sql.prepare("DELETE FROM location_points WHERE ts < ?").run(ts);
      return Number(result.changes ?? 0);
    }
  };

  const toolLogs = {
    async insert(input: DbToolLog): Promise<void> {
      await sql.prepare(
          `INSERT INTO tool_logs
            (id, session_id, user_id, tool, args_redacted_json, result_summary, ok, latency_ms, model, risk_level, ts)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          `tl_${randomUUID()}`,
          input.sessionId,
          input.userId,
          input.tool,
          JSON.stringify(input.argsRedacted),
          input.resultSummary.slice(0, 500),
          input.ok ? 1 : 0,
          input.latencyMs,
          input.model ?? null,
          input.riskLevel,
          Date.now()
        );
    },
    async deleteBefore(ts: number): Promise<number> {
      const result = await sql.prepare("DELETE FROM tool_logs WHERE ts < ?").run(ts);
      return Number(result.changes ?? 0);
    }
  };

  const auditLogs = {
    async insert(input: {
      userId?: string;
      action: string;
      targetType?: string;
      targetId?: string;
      meta?: unknown;
      ip?: string;
    }): Promise<void> {
      await sql.prepare(
          `INSERT INTO audit_logs (id, user_id, action, target_type, target_id, meta_json, ip, ts)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          `al_${randomUUID()}`,
          input.userId ?? null,
          input.action,
          input.targetType ?? null,
          input.targetId ?? null,
          input.meta ? JSON.stringify(input.meta) : null,
          input.ip ?? null,
          Date.now()
        );
    },
    async deleteBefore(ts: number): Promise<number> {
      const result = await sql.prepare("DELETE FROM audit_logs WHERE ts < ?").run(ts);
      return Number(result.changes ?? 0);
    }
  };

  const scamChecks = {
    async insert(input: DbScamCheck): Promise<void> {
      await sql.prepare(
          `INSERT INTO scam_checks
            (id, elder_id, input_type, input_text_enc, image_upload_id, url, risk_level, scam_type, confidence, result_json, model, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          `sc_${randomUUID()}`,
          input.elderId,
          input.inputType,
          input.inputText ? enc(input.inputText) : null,
          input.imageUploadId ?? null,
          input.url ?? null,
          input.riskLevel,
          input.scamType,
          input.confidence,
          JSON.stringify(input.result),
          input.model ?? "rules",
          Date.now()
        );
    }
  };

  function mapUpload(row: any): DbUpload {
    return {
      id: String(row.id),
      ownerUserId: String(row.owner_user_id),
      elderId: row.elder_id ? String(row.elder_id) : null,
      kind: String(row.kind),
      path: String(row.path),
      mime: String(row.mime),
      size: Number(row.size),
      width: row.width === null ? null : Number(row.width),
      height: row.height === null ? null : Number(row.height),
      createdAt: Number(row.created_at)
    };
  }

  function mapMemory(row: any): DbMemory {
    return {
      id: String(row.id),
      elderId: String(row.elder_id),
      title: String(row.title),
      timeRange: row.time_range ? String(row.time_range) : null,
      place: row.place ? String(row.place) : null,
      people: parseJson<string[]>(row.people_json, []),
      tags: parseJson<string[]>(row.tags_json, []),
      photoIds: parseJson<string[]>(row.photo_ids_json, []),
      transcript: dec<string>(row.transcript_enc) ?? "",
      summary: row.summary ? String(row.summary) : null,
      visibility: String(row.visibility),
      consent: Boolean(row.consent),
      status: String(row.status),
      createdAt: Number(row.created_at),
      updatedAt: Number(row.updated_at)
    };
  }

  function mapStoryBook(row: any): DbStoryBook {
    return {
      id: String(row.id),
      elderId: String(row.elder_id),
      title: String(row.title),
      coverUploadId: row.cover_upload_id ? String(row.cover_upload_id) : null,
      shareToken: row.share_token ? String(row.share_token) : null,
      createdAt: Number(row.created_at)
    };
  }

  function mapStoryChapter(row: any): DbStoryChapter {
    return {
      id: String(row.id),
      bookId: String(row.book_id),
      title: String(row.title),
      memoryIds: parseJson<string[]>(row.memory_ids_json, []),
      content: String(row.content),
      audioUrl: row.audio_url ? String(row.audio_url) : null,
      orderIndex: Number(row.order_index),
      status: String(row.status),
      familyNotes: dec<string>(row.family_notes_enc),
      fidelity: parseJson<StoryFidelity | null>(row.fidelity_json, null),
      createdAt: Number(row.created_at),
      updatedAt: Number(row.updated_at)
    };
  }

  function mapInterview(row: any): DbInterview {
    return {
      id: String(row.id),
      elderId: String(row.elder_id),
      topic: row.topic ? String(row.topic) : null,
      photoId: row.photo_id ? String(row.photo_id) : null,
      turn: Number(row.turn),
      maxTurns: Number(row.max_turns),
      status: String(row.status),
      transcript: parseJson<InterviewQA[]>(row.transcript_json, []),
      currentQuestion: row.current_question ? String(row.current_question) : null,
      createdAt: Number(row.created_at),
      updatedAt: Number(row.updated_at)
    };
  }

  function mapMedication(row: any): DbMedication {
    return {
      id: String(row.id),
      elderId: String(row.elder_id),
      name: String(row.name),
      genericName: row.generic_name ? String(row.generic_name) : null,
      spec: row.spec ? String(row.spec) : null,
      dosage: row.dosage ? String(row.dosage) : null,
      schedule: parseJson<{ time: string }[]>(row.schedule_json, []),
      notes: dec<string>(row.notes_enc)
    };
  }

  function mapGeofence(row: any): DbGeofence {
    return {
      id: String(row.id),
      elderId: String(row.elder_id),
      name: String(row.name),
      shape: parseJson<GeofenceShape>(row.shape_json, {
        type: "circle",
        center: [0, 0],
        radius: 0
      }),
      schedule: parseJson<unknown>(row.schedule_json, null),
      notifyOn: parseJson<string[]>(row.notify_on_json, ["exit"]),
      active: Boolean(row.active),
      createdAt: Number(row.created_at),
      updatedAt: Number(row.updated_at)
    };
  }

  function mapAlert(row: any): DbSafetyAlert {
    return {
      id: String(row.id),
      elderId: String(row.elder_id),
      type: String(row.type),
      level: String(row.level),
      payload: parseJson<unknown>(row.payload_json, {}),
      status: String(row.status),
      createdAt: Number(row.created_at)
    };
  }

  function mapPoster(row: any): DbMissingPoster {
    return {
      id: String(row.id),
      elderId: String(row.elder_id),
      elderName: String(row.elder_name ?? "长辈"),
      birthYear: row.birth_year === null || typeof row.birth_year === "undefined" ? null : Number(row.birth_year),
      lastSeenText: dec<string>(row.last_seen_text_enc) ?? "",
      lastSeenTs: row.last_seen_ts === null ? null : Number(row.last_seen_ts),
      clothing: dec<string>(row.clothing_enc),
      contact: dec<string>(row.contact_enc) ?? "",
      photoUploadId: row.photo_upload_id ? String(row.photo_upload_id) : null,
      shareToken: String(row.share_token),
      expiresAt: Number(row.expires_at),
      status: String(row.status),
      createdAt: Number(row.created_at)
    };
  }

  const uploads = {
    async create(input: {
      id?: string;
      ownerUserId: string;
      elderId: string | null;
      kind: string;
      path: string;
      mime: string;
      size: number;
      width: number | null;
      height: number | null;
      sha256?: string;
    }): Promise<DbUpload> {
      const id = input.id ?? `up_${randomUUID()}`;
      const now = Date.now();
      await sql.prepare(
          `INSERT INTO uploads
            (id, owner_user_id, elder_id, kind, path, mime, size, width, height, sha256, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          id,
          input.ownerUserId,
          input.elderId,
          input.kind,
          input.path,
          input.mime,
          input.size,
          input.width,
          input.height,
          input.sha256 ?? null,
          now
        );
      return {
        id,
        ownerUserId: input.ownerUserId,
        elderId: input.elderId,
        kind: input.kind,
        path: input.path,
        mime: input.mime,
        size: input.size,
        width: input.width,
        height: input.height,
        createdAt: now
      };
    },
    async getById(id: string): Promise<DbUpload | null> {
      const row = await sql.prepare("SELECT * FROM uploads WHERE id = ?").get(id) as any;
      return row ? mapUpload(row) : null;
    },
    async listOlderThan(ts: number): Promise<DbUpload[]> {
      const rows = (await sql
        .prepare("SELECT * FROM uploads WHERE created_at < ? ORDER BY created_at ASC")
        .all(ts)) as any[];
      return rows.map(mapUpload);
    },
    async remove(id: string): Promise<void> {
      await sql.prepare("DELETE FROM uploads WHERE id = ?").run(id);
    },
    /** 被业务数据引用到的上传 id（含记忆相册里的 JSON 数组），用于保留期清理时避免删掉在用文件 */
    async referencedIds(): Promise<string[]> {
      const ids = new Set<string>();
      const memoryRows = (await sql
        .prepare("SELECT photo_ids_json FROM memories WHERE photo_ids_json IS NOT NULL")
        .all()) as any[];
      for (const row of memoryRows) {
        for (const id of parseJson<string[]>(row.photo_ids_json, [])) {
          if (typeof id === "string" && id) ids.add(id);
        }
      }
      const references: Array<[string, string]> = [
        ["story_books", "cover_upload_id"],
        ["medications", "photo_upload_id"],
        ["scam_checks", "image_upload_id"],
        ["missing_posters", "photo_upload_id"]
      ];
      for (const [table, column] of references) {
        const rows = (await sql
          .prepare(`SELECT ${column} AS ref_id FROM ${table} WHERE ${column} IS NOT NULL`)
          .all()) as any[];
        for (const row of rows) {
          if (typeof row.ref_id === "string" && row.ref_id) ids.add(row.ref_id);
        }
      }
      return [...ids];
    }
  };

  const memories = {
    async create(input: {
      elderId: string;
      title: string;
      timeRange?: string | null;
      place?: string | null;
      people?: string[];
      tags?: string[];
      photoIds?: string[];
      transcript: string;
      summary?: string | null;
      visibility?: string;
      consent?: boolean;
    }): Promise<DbMemory> {
      const id = `m_${randomUUID()}`;
      const now = Date.now();
      await sql.prepare(
          `INSERT INTO memories
            (id, elder_id, title, time_range, place, people_json, tags_json, photo_ids_json,
             transcript_enc, summary, visibility, consent, status, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)`
        )
        .run(
          id,
          input.elderId,
          input.title,
          input.timeRange ?? null,
          input.place ?? null,
          JSON.stringify(input.people ?? []),
          JSON.stringify(input.tags ?? []),
          JSON.stringify(input.photoIds ?? []),
          enc(input.transcript),
          input.summary ?? null,
          input.visibility ?? "family",
          input.consent ? 1 : 0,
          now,
          now
        );
      return (await memories.getById(id))!;
    },
    async listByElder(
      elderId: string,
      options: { familyVisibleOnly?: boolean } = {}
    ): Promise<DbMemory[]> {
      const filter = options.familyVisibleOnly
        ? " AND visibility <> 'private' AND consent = 1"
        : "";
      const rows = await sql.prepare(
          `SELECT * FROM memories WHERE elder_id = ? AND status = 'active'${filter} ORDER BY created_at DESC`
        )
        .all(elderId) as any[];
      return rows.map(mapMemory);
    },
    async countByElder(elderId: string): Promise<number> {
      const row = await sql.prepare("SELECT COUNT(*) AS n FROM memories WHERE elder_id = ? AND status = 'active'")
        .get(elderId) as any;
      return Number(row?.n ?? 0);
    },
    async countByElderSince(elderId: string, sinceTs: number): Promise<number> {
      const row = await sql.prepare(
          "SELECT COUNT(*) AS n FROM memories WHERE elder_id = ? AND status = 'active' AND created_at >= ?"
        )
        .get(elderId, sinceTs) as any;
      return Number(row?.n ?? 0);
    },
    async getById(id: string): Promise<DbMemory | null> {
      const row = await sql.prepare("SELECT * FROM memories WHERE id = ?").get(id) as any;
      return row ? mapMemory(row) : null;
    },
    async update(
      id: string,
      patch: Partial<
        Pick<
          DbMemory,
          | "title"
          | "timeRange"
          | "place"
          | "people"
          | "tags"
          | "photoIds"
          | "transcript"
          | "summary"
          | "visibility"
          | "consent"
        >
      >
    ): Promise<DbMemory | null> {
      const current = await memories.getById(id);
      if (!current) return null;
      const next = {
        ...current,
        ...Object.fromEntries(Object.entries(patch).filter(([, value]) => value !== undefined)),
        updatedAt: Date.now()
      } as DbMemory;
      await sql.prepare(
          `UPDATE memories SET title = ?, time_range = ?, place = ?, people_json = ?, tags_json = ?,
             photo_ids_json = ?, transcript_enc = ?, summary = ?, visibility = ?, consent = ?, updated_at = ?
           WHERE id = ?`
        )
        .run(
          next.title,
          next.timeRange,
          next.place,
          JSON.stringify(next.people),
          JSON.stringify(next.tags),
          JSON.stringify(next.photoIds),
          enc(next.transcript),
          next.summary,
          next.visibility,
          next.consent ? 1 : 0,
          next.updatedAt,
          id
        );
      return await memories.getById(id);
    },
    async softDelete(id: string): Promise<void> {
      await sql.prepare("UPDATE memories SET status = 'deleted', deleted_at = ?, updated_at = ? WHERE id = ?")
        .run(Date.now(), Date.now(), id);
    }
  };

  const storyBooks = {
    async ensureForElder(elderId: string, title = "我的人生故事"): Promise<DbStoryBook> {
      const existing = await sql.prepare("SELECT * FROM story_books WHERE elder_id = ? ORDER BY created_at ASC LIMIT 1")
        .get(elderId) as any;
      if (existing) return mapStoryBook(existing);

      const id = `sb_${randomUUID()}`;
      const now = Date.now();
      await sql.prepare(
          "INSERT INTO story_books (id, elder_id, title, cover_upload_id, share_token, created_at) VALUES (?, ?, ?, ?, ?, ?)"
        )
        .run(id, elderId, title, null, null, now);
      return { id, elderId, title, coverUploadId: null, shareToken: null, createdAt: now };
    },
    async getById(id: string): Promise<DbStoryBook | null> {
      const row = await sql.prepare("SELECT * FROM story_books WHERE id = ?").get(id) as any;
      return row ? mapStoryBook(row) : null;
    },
    async getByElder(elderId: string): Promise<DbStoryBook | null> {
      const row = await sql.prepare("SELECT * FROM story_books WHERE elder_id = ? ORDER BY created_at ASC LIMIT 1")
        .get(elderId) as any;
      return row ? mapStoryBook(row) : null;
    }
  };

  const storyChapters = {
    async create(input: {
      bookId: string;
      title: string;
      memoryIds: string[];
      content: string;
      orderIndex: number;
      status?: string;
      fidelity?: StoryFidelity | null;
    }): Promise<DbStoryChapter> {
      const id = `ch_${randomUUID()}`;
      const now = Date.now();
      await sql.prepare(
          `INSERT INTO story_chapters
            (id, book_id, title, memory_ids_json, content, audio_url, order_index, status, family_notes_enc, fidelity_json, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          id,
          input.bookId,
          input.title,
          JSON.stringify(input.memoryIds),
          input.content,
          null,
          input.orderIndex,
          input.status ?? "draft",
          null,
          input.fidelity ? JSON.stringify(input.fidelity) : null,
          now,
          now
        );
      return (await storyChapters.getById(id))!;
    },
    async getById(id: string): Promise<DbStoryChapter | null> {
      const row = await sql.prepare("SELECT * FROM story_chapters WHERE id = ?").get(id) as any;
      return row ? mapStoryChapter(row) : null;
    },
    async listByBook(bookId: string): Promise<DbStoryChapter[]> {
      const rows = await sql.prepare("SELECT * FROM story_chapters WHERE book_id = ? ORDER BY order_index ASC")
        .all(bookId) as any[];
      return rows.map(mapStoryChapter);
    }
  };

  const interviews = {
    async create(input: {
      elderId: string;
      topic: string | null;
      photoId: string | null;
      maxTurns: number;
      questions: string[];
    }): Promise<DbInterview> {
      const id = `iv_${randomUUID()}`;
      const now = Date.now();
      await sql.prepare(
          `INSERT INTO interviews
            (id, elder_id, topic, photo_id, turn, max_turns, status, transcript_json, current_question, created_at, updated_at)
           VALUES (?, ?, ?, ?, 1, ?, 'asking', '[]', ?, ?, ?)`
        )
        .run(
          id,
          input.elderId,
          input.topic,
          input.photoId,
          input.maxTurns,
          input.questions[0] ?? null,
          now,
          now
        );
      return (await interviews.get(id))!;
    },
    async get(id: string): Promise<DbInterview | null> {
      const row = await sql.prepare("SELECT * FROM interviews WHERE id = ?").get(id) as any;
      return row ? mapInterview(row) : null;
    },
    async update(
      id: string,
      patch: { turn?: number; transcript?: InterviewQA[]; currentQuestion?: string | null; status?: string }
    ): Promise<DbInterview | null> {
      const current = await interviews.get(id);
      if (!current) return null;
      const next = {
        ...current,
        ...Object.fromEntries(Object.entries(patch).filter(([, value]) => value !== undefined)),
        updatedAt: Date.now()
      } as DbInterview;
      await sql.prepare(
          "UPDATE interviews SET turn = ?, transcript_json = ?, current_question = ?, status = ?, updated_at = ? WHERE id = ?"
        )
        .run(
          next.turn,
          JSON.stringify(next.transcript),
          next.currentQuestion,
          next.status,
          next.updatedAt,
          id
        );
      return await interviews.get(id);
    }
  };

  const geofences = {
    async listByElder(elderId: string): Promise<DbGeofence[]> {
      const rows = await sql.prepare("SELECT * FROM geofences WHERE elder_id = ? AND active = 1 ORDER BY created_at ASC")
        .all(elderId) as any[];
      return rows.map(mapGeofence);
    },
    /** 含已暂停的区域，供照护设置页管理使用 */
    async listAllByElder(elderId: string): Promise<DbGeofence[]> {
      const rows = await sql.prepare("SELECT * FROM geofences WHERE elder_id = ? ORDER BY created_at ASC")
        .all(elderId) as any[];
      return rows.map(mapGeofence);
    },
    async getById(id: string): Promise<DbGeofence | null> {
      const row = await sql.prepare("SELECT * FROM geofences WHERE id = ?").get(id) as any;
      return row ? mapGeofence(row) : null;
    },
    async create(input: {
      elderId: string;
      name: string;
      shape: GeofenceShape;
      notifyOn?: string[];
      schedule?: unknown;
    }): Promise<DbGeofence> {
      const id = `gf_${randomUUID()}`;
      const now = Date.now();
      await sql.prepare(
          `INSERT INTO geofences
            (id, elder_id, name, shape_json, schedule_json, notify_on_json, active, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)`
        )
        .run(
          id,
          input.elderId,
          input.name,
          JSON.stringify(input.shape),
          input.schedule ? JSON.stringify(input.schedule) : null,
          JSON.stringify(input.notifyOn ?? ["exit"]),
          now,
          now
        );
      return (await geofences.getById(id))!;
    },
    async update(
      id: string,
      patch: Partial<{
        name: string;
        shape: GeofenceShape;
        notifyOn: string[];
        schedule: unknown;
        active: boolean;
      }>
    ): Promise<DbGeofence | null> {
      const current = await geofences.getById(id);
      if (!current) return null;
      const next = {
        ...current,
        ...Object.fromEntries(Object.entries(patch).filter(([, value]) => value !== undefined))
      } as DbGeofence;
      await sql.prepare(
          `UPDATE geofences SET name = ?, shape_json = ?, schedule_json = ?, notify_on_json = ?, active = ?, updated_at = ? WHERE id = ?`
        )
        .run(
          next.name,
          JSON.stringify(next.shape),
          next.schedule ? JSON.stringify(next.schedule) : null,
          JSON.stringify(next.notifyOn),
          next.active ? 1 : 0,
          Date.now(),
          id
        );
      return await geofences.getById(id);
    },
    async remove(id: string): Promise<void> {
      await sql.prepare("DELETE FROM geofences WHERE id = ?").run(id);
    }
  };

  const safetyAlerts = {
    async create(input: {
      elderId: string;
      type: string;
      level: string;
      payload: unknown;
    }): Promise<DbSafetyAlert> {
      const id = `al_${randomUUID()}`;
      const now = Date.now();
      await sql.prepare(
          `INSERT INTO safety_alerts (id, elder_id, type, level, payload_json, status, created_at)
           VALUES (?, ?, ?, ?, ?, 'open', ?)`
        )
        .run(id, input.elderId, input.type, input.level, JSON.stringify(input.payload), now);
      return {
        id,
        elderId: input.elderId,
        type: input.type,
        level: input.level,
        payload: input.payload,
        status: "open",
        createdAt: now
      };
    },
    async getById(id: string): Promise<DbSafetyAlert | null> {
      const row = await sql.prepare("SELECT * FROM safety_alerts WHERE id = ?").get(id) as any;
      return row ? mapAlert(row) : null;
    },
    async updatePayload(id: string, payload: unknown): Promise<DbSafetyAlert | null> {
      await sql.prepare("UPDATE safety_alerts SET payload_json = ? WHERE id = ?")
        .run(JSON.stringify(payload), id);
      return await safetyAlerts.getById(id);
    },
    async listByElder(elderId: string, status?: string): Promise<DbSafetyAlert[]> {
      const rows = status
        ? (await sql.prepare(
              "SELECT * FROM safety_alerts WHERE elder_id = ? AND status = ? ORDER BY created_at DESC LIMIT 50"
            )
            .all(elderId, status) as any[])
        : (await sql.prepare(
              "SELECT * FROM safety_alerts WHERE elder_id = ? ORDER BY created_at DESC LIMIT 50"
            )
            .all(elderId) as any[]);
      return rows.map(mapAlert);
    },
    async listOpen(limit = 10): Promise<DbSafetyAlert[]> {
      const rows = await sql.prepare(
          "SELECT * FROM safety_alerts WHERE status = 'open' ORDER BY created_at DESC LIMIT ?"
        )
        .all(Math.max(1, Math.min(limit, 50))) as any[];
      return rows.map(mapAlert);
    },
    async ack(id: string, status: string): Promise<void> {
      await sql.prepare("UPDATE safety_alerts SET status = ?, handled_at = ? WHERE id = ?")
        .run(status, Date.now(), id);
    },
    async hasRecent(elderId: string, type: string, sinceTs: number): Promise<boolean> {
      const row = await sql.prepare(
          "SELECT COUNT(*) AS n FROM safety_alerts WHERE elder_id = ? AND type = ? AND created_at >= ?"
        )
        .get(elderId, type, sinceTs) as any;
      return Number(row?.n ?? 0) > 0;
    },
    async deleteHandledBefore(ts: number): Promise<number> {
      const result = await sql.prepare(
          "DELETE FROM safety_alerts WHERE created_at < ? AND status IN ('ack', 'resolved')"
        )
        .run(ts);
      return Number(result.changes ?? 0);
    }
  };

  const missingPosters = {
    async create(input: {
      elderId: string;
      lastSeenText: string;
      lastSeenTs: number | null;
      clothing?: string | null;
      contact: string;
      shareToken: string;
      expiresAt: number;
      photoUploadId?: string | null;
    }): Promise<DbMissingPoster> {
      const id = `mp_${randomUUID()}`;
      const now = Date.now();
      await sql.prepare(
          `INSERT INTO missing_posters
            (id, elder_id, last_seen_text_enc, last_seen_ts, clothing_enc, photo_upload_id, contact_enc, image_url, share_token, expires_at, status, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)`
        )
        .run(
          id,
          input.elderId,
          enc(input.lastSeenText),
          input.lastSeenTs,
          input.clothing ? enc(input.clothing) : null,
          input.photoUploadId ?? null,
          enc(input.contact),
          null,
          input.shareToken,
          input.expiresAt,
          now
        );
      return (await missingPosters.getByToken(input.shareToken))!;
    },
    async getByToken(token: string): Promise<DbMissingPoster | null> {
      const row = await sql.prepare(
          `SELECT p.*, e.display_name AS elder_name, e.birth_year
           FROM missing_posters p
           JOIN elders e ON e.id = p.elder_id
           WHERE p.share_token = ?`
        )
        .get(token) as any;
      return row ? mapPoster(row) : null;
    },
    async deleteExpiredBefore(ts: number): Promise<number> {
      const result = await sql.prepare("DELETE FROM missing_posters WHERE expires_at < ?").run(ts);
      return Number(result.changes ?? 0);
    }
  };

  const medicationLogs = {
    async create(input: {
      medicationId: string;
      elderId: string;
      status: "taken" | "skipped" | "late";
      scheduledTime?: string | null;
      ts?: number;
    }): Promise<DbMedicationLog> {
      const id = `ml_${randomUUID()}`;
      const ts = input.ts ?? Date.now();
      await sql.prepare(
          `INSERT INTO medication_logs (id, medication_id, elder_id, status, scheduled_time, ts)
           VALUES (?, ?, ?, ?, ?, ?)`
        )
        .run(
          id,
          input.medicationId,
          input.elderId,
          input.status,
          input.scheduledTime ?? null,
          ts
        );
      return {
        id,
        medicationId: input.medicationId,
        elderId: input.elderId,
        status: input.status,
        scheduledTime: input.scheduledTime ?? null,
        ts
      };
    },
    async upsert(input: {
      medicationId: string;
      elderId: string;
      status: "taken" | "skipped" | "late";
      scheduledTime?: string | null;
      ts?: number;
    }): Promise<DbMedicationLog> {
      const ts = input.ts ?? Date.now();
      const dayStart = new Date(ts);
      dayStart.setHours(0, 0, 0, 0);
      const existing = (await sql
        .prepare(
          `SELECT * FROM medication_logs
           WHERE elder_id = ? AND medication_id = ? AND COALESCE(scheduled_time, '') = ? AND ts >= ?
           ORDER BY ts DESC LIMIT 1`
        )
        .get(input.elderId, input.medicationId, input.scheduledTime ?? "", dayStart.getTime())) as any;
      if (existing) {
        await sql
          .prepare("UPDATE medication_logs SET status = ?, ts = ? WHERE id = ?")
          .run(input.status, ts, String(existing.id));
        return {
          id: String(existing.id),
          medicationId: input.medicationId,
          elderId: input.elderId,
          status: input.status,
          scheduledTime: input.scheduledTime ?? null,
          ts
        };
      }
      return medicationLogs.create(input);
    },
    async listByElder(elderId: string, from: number, to: number): Promise<DbMedicationLog[]> {
      const rows = await sql.prepare(
          "SELECT * FROM medication_logs WHERE elder_id = ? AND ts >= ? AND ts <= ? ORDER BY ts DESC"
        )
        .all(elderId, from, to) as any[];
      return rows.map((row) => ({
        id: String(row.id),
        medicationId: String(row.medication_id),
        elderId: String(row.elder_id),
        status: row.status as DbMedicationLog["status"],
        scheduledTime: row.scheduled_time ? String(row.scheduled_time) : null,
        ts: Number(row.ts)
      }));
    }
  };

  function mapRoleplay(row: any): DbRoleplaySession {
    return {
      id: String(row.id),
      elderId: String(row.elder_id),
      scenarioId: String(row.scenario_id),
      status: String(row.status),
      turn: Number(row.turn),
      maxTurns: Number(row.max_turns),
      messages: parseJson<RoleplayMessage[]>(row.messages_json, []),
      report: parseJson<unknown>(row.report_json, null),
      createdAt: Number(row.created_at),
      updatedAt: Number(row.updated_at)
    };
  }

  const roleplaySessions = {
    /** 读取某长辈的历史演练（按时间倒序），用于能力画像与弱项复训。 */
    async listByElder(elderId: string, limit = 20): Promise<DbRoleplaySession[]> {
      const rows = (await sql
        .prepare(
          "SELECT * FROM roleplay_sessions WHERE elder_id = ? ORDER BY created_at DESC LIMIT ?"
        )
        .all(elderId, Math.max(1, Math.min(limit, 50)))) as any[];
      return rows.map(mapRoleplay);
    },
    async create(input: {
      elderId: string;
      scenarioId: string;
      maxTurns: number;
      opener: string;
    }): Promise<DbRoleplaySession> {
      const id = `rp_${randomUUID()}`;
      const now = Date.now();
      const messages: RoleplayMessage[] = [
        { role: "scammer", text: input.opener, ts: now }
      ];
      await sql.prepare(
          `INSERT INTO roleplay_sessions
            (id, elder_id, scenario_id, status, turn, max_turns, messages_json, report_json, created_at, updated_at)
           VALUES (?, ?, ?, 'active', 1, ?, ?, NULL, ?, ?)`
        )
        .run(id, input.elderId, input.scenarioId, input.maxTurns, JSON.stringify(messages), now, now);
      return (await roleplaySessions.get(id))!;
    },
    async get(id: string): Promise<DbRoleplaySession | null> {
      const row = await sql.prepare("SELECT * FROM roleplay_sessions WHERE id = ?").get(id) as any;
      return row ? mapRoleplay(row) : null;
    },
    async update(
      id: string,
      patch: {
        status?: string;
        turn?: number;
        messages?: RoleplayMessage[];
        report?: unknown;
      }
    ): Promise<DbRoleplaySession | null> {
      const current = await roleplaySessions.get(id);
      if (!current) return null;
      const next = {
        ...current,
        ...Object.fromEntries(Object.entries(patch).filter(([, value]) => value !== undefined)),
        updatedAt: Date.now()
      } as DbRoleplaySession;
      await sql.prepare(
          "UPDATE roleplay_sessions SET status = ?, turn = ?, messages_json = ?, report_json = ?, updated_at = ? WHERE id = ?"
        )
        .run(
          next.status,
          next.turn,
          JSON.stringify(next.messages),
          next.report ? JSON.stringify(next.report) : null,
          next.updatedAt,
          id
        );
      return await roleplaySessions.get(id);
    }
  };

  const evalCases = {
    async upsert(input: { id: string; module: string; question: string; expected: unknown }): Promise<void> {
      const statement = isMysql
        ? `INSERT INTO eval_cases (id, module, question, expected_json, created_at)
           VALUES (?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE
             module = VALUES(module),
             question = VALUES(question),
             expected_json = VALUES(expected_json)`
        : `INSERT INTO eval_cases (id, module, question, expected_json, created_at)
           VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET
             module = excluded.module,
             question = excluded.question,
             expected_json = excluded.expected_json`;
      await sql.prepare(statement)
        .run(
          input.id,
          input.module,
          input.question,
          JSON.stringify(input.expected ?? null),
          Date.now()
        );
    },
    async list(module?: string): Promise<DbEvalCase[]> {
      const rows = module
        ? (await sql.prepare("SELECT * FROM eval_cases WHERE module = ? ORDER BY id ASC")
            .all(module) as any[])
        : (await sql.prepare("SELECT * FROM eval_cases ORDER BY module ASC, id ASC").all() as any[]);
      return rows.map((row) => ({
        id: String(row.id),
        module: String(row.module),
        question: String(row.question),
        expected: parseJson<unknown>(row.expected_json, null),
        createdAt: Number(row.created_at)
      }));
    }
  };

  const evalRuns = {
    async start(): Promise<string> {
      const id = `er_${randomUUID()}`;
      await sql.prepare("INSERT INTO eval_runs (id, started_at, finished_at, metrics_json) VALUES (?, ?, NULL, NULL)")
        .run(id, Date.now());
      return id;
    },
    async finish(id: string, metrics: unknown): Promise<void> {
      await sql.prepare("UPDATE eval_runs SET finished_at = ?, metrics_json = ? WHERE id = ?")
        .run(Date.now(), JSON.stringify(metrics ?? null), id);
    },
    async latest(): Promise<DbEvalRun | null> {
      const row = await sql.prepare("SELECT * FROM eval_runs ORDER BY started_at DESC LIMIT 1")
        .get() as any;
      return row ? mapEvalRun(row) : null;
    },
    async list(limit = 10): Promise<DbEvalRun[]> {
      const rows = await sql.prepare("SELECT * FROM eval_runs ORDER BY started_at DESC LIMIT ?")
        .all(limit) as any[];
      return rows.map(mapEvalRun);
    }
  };

  function mapEvalRun(row: any): DbEvalRun {
    return {
      id: String(row.id),
      startedAt: Number(row.started_at),
      finishedAt: row.finished_at === null ? null : Number(row.finished_at),
      metrics: parseJson<unknown>(row.metrics_json, null)
    };
  }

  function mapAgentTrace(row: any): DbAgentTrace {
    return {
      id: String(row.id),
      elderId: String(row.elder_id),
      userId: String(row.user_id),
      agent: String(row.agent),
      trigger: String(row.trigger_type),
      goal: String(row.goal),
      status: row.status as DbAgentTrace["status"],
      decision: parseJson<AgentDecision | null>(row.decision_json, null),
      steps: parseJson<AgentTraceStep[]>(row.steps_json, []),
      citations: parseJson<AgentCitation[]>(row.citations_json, []),
      model: String(row.model),
      latencyMs: Number(row.latency_ms),
      createdAt: Number(row.created_at)
    };
  }

  const agentTraces = {
    async create(input: {
      elderId: string;
      userId: string;
      agent: string;
      trigger: string;
      goal: string;
      status: DbAgentTrace["status"];
      decision: AgentDecision | null;
      steps: AgentTraceStep[];
      citations: AgentCitation[];
      model: string;
      latencyMs: number;
    }): Promise<DbAgentTrace> {
      const id = `tr_${randomUUID()}`;
      const now = Date.now();
      await sql.prepare(
          `INSERT INTO agent_traces
            (id, elder_id, user_id, agent, trigger_type, goal, status, decision_json, steps_json,
             citations_json, model, latency_ms, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          id,
          input.elderId,
          input.userId,
          input.agent,
          input.trigger,
          input.goal,
          input.status,
          input.decision ? JSON.stringify(input.decision) : null,
          JSON.stringify(input.steps),
          JSON.stringify(input.citations),
          input.model,
          input.latencyMs,
          now
        );
      return (await agentTraces.getById(id))!;
    },
    async getById(id: string): Promise<DbAgentTrace | null> {
      const row = await sql.prepare("SELECT * FROM agent_traces WHERE id = ?").get(id) as any;
      return row ? mapAgentTrace(row) : null;
    },
    async listByElder(elderId: string, limit = 20): Promise<DbAgentTrace[]> {
      const rows = await sql.prepare(
          "SELECT * FROM agent_traces WHERE elder_id = ? ORDER BY created_at DESC LIMIT ?"
        )
        .all(elderId, Math.max(1, Math.min(limit, 50))) as any[];
      return rows.map(mapAgentTrace);
    },
    async deleteBefore(ts: number): Promise<number> {
      const result = await sql.prepare("DELETE FROM agent_traces WHERE created_at < ?").run(ts);
      return Number(result.changes ?? 0);
    }
  };

  function mapAgentBrief(row: any): DbAgentBrief {
    return {
      id: String(row.id),
      elderId: String(row.elder_id),
      briefDate: String(row.brief_date),
      content: parseJson<AgentBriefContent>(row.content_json, {
        greeting: "",
        summary: "",
        items: [],
        encouragement: "",
        riskLevel: "low",
        confidence: 0,
        engine: "rules",
        model: "rules"
      }),
      createdAt: Number(row.created_at),
      updatedAt: Number(row.updated_at)
    };
  }

  const agentBriefs = {
    async upsert(input: {
      elderId: string;
      briefDate: string;
      content: AgentBriefContent;
    }): Promise<DbAgentBrief> {
      const now = Date.now();
      const statement = isMysql
        ? `INSERT INTO agent_briefs (id, elder_id, brief_date, content_json, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE
             content_json = VALUES(content_json),
             updated_at = VALUES(updated_at)`
        : `INSERT INTO agent_briefs (id, elder_id, brief_date, content_json, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?)
           ON CONFLICT(elder_id, brief_date) DO UPDATE SET
             content_json = excluded.content_json,
             updated_at = excluded.updated_at`;
      await sql.prepare(statement)
        .run(
          `br_${randomUUID()}`,
          input.elderId,
          input.briefDate,
          JSON.stringify(input.content),
          now,
          now
        );
      return (await agentBriefs.getByDate(input.elderId, input.briefDate))!;
    },
    async getByDate(elderId: string, briefDate: string): Promise<DbAgentBrief | null> {
      const row = await sql.prepare("SELECT * FROM agent_briefs WHERE elder_id = ? AND brief_date = ?")
        .get(elderId, briefDate) as any;
      return row ? mapAgentBrief(row) : null;
    },
    async deleteByDate(elderId: string, briefDate: string): Promise<void> {
      await sql.prepare("DELETE FROM agent_briefs WHERE elder_id = ? AND brief_date = ?")
        .run(elderId, briefDate);
    },
    async deleteBefore(date: string): Promise<number> {
      const result = await sql.prepare("DELETE FROM agent_briefs WHERE brief_date < ?").run(date);
      return Number(result.changes ?? 0);
    }
  };

  function mapCareNudge(row: any): DbCareNudge {
    return {
      id: String(row.id),
      elderId: String(row.elder_id),
      kind: String(row.kind) as CareNudgeKind,
      title: String(row.title),
      content: String(row.content),
      href: row.href ? String(row.href) : null,
      channel: String(row.channel) as CareNudgeChannel,
      read: Number(row.is_read) === 1,
      traceId: row.trace_id ? String(row.trace_id) : null,
      source: String(row.source) as DbCareNudge["source"],
      createdAt: Number(row.created_at)
    };
  }

  const careNudges = {
    async create(input: Omit<DbCareNudge, "read" | "createdAt"> & { createdAt?: number }): Promise<DbCareNudge> {
      const id = input.id ?? `nudge_${randomUUID()}`;
      const now = input.createdAt ?? Date.now();
      await sql.prepare(
        `INSERT INTO care_nudges
          (id, elder_id, kind, title, content, href, channel, is_read, trace_id, source, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`
      ).run(
        id,
        input.elderId,
        input.kind,
        input.title,
        input.content,
        input.href ?? null,
        input.channel,
        input.traceId ?? null,
        input.source,
        now
      );
      return (await careNudges.getById(id))!;
    },
    async getById(id: string): Promise<DbCareNudge | null> {
      const row = await sql.prepare("SELECT * FROM care_nudges WHERE id = ?").get(id) as any;
      return row ? mapCareNudge(row) : null;
    },
    async listByElder(elderId: string, limit = 30): Promise<DbCareNudge[]> {
      const rows = await sql.prepare(
        "SELECT * FROM care_nudges WHERE elder_id = ? ORDER BY created_at DESC LIMIT ?"
      ).all(elderId, limit) as any[];
      return rows.map(mapCareNudge);
    },
    async countSince(elderId: string, since: number): Promise<number> {
      const row = await sql.prepare(
        "SELECT COUNT(*) AS total FROM care_nudges WHERE elder_id = ? AND created_at >= ?"
      ).get(elderId, since) as any;
      return Number(row?.total ?? 0);
    },
    /** 供调度器按时段去重：某长辈某类型在今天是否已生成过。 */
    async hasKindSince(elderId: string, kind: CareNudgeKind, since: number): Promise<boolean> {
      const row = await sql.prepare(
        "SELECT 1 FROM care_nudges WHERE elder_id = ? AND kind = ? AND created_at >= ? LIMIT 1"
      ).get(elderId, kind, since) as any;
      return Boolean(row);
    },
    async markRead(id: string, elderId: string): Promise<boolean> {
      const result = await sql.prepare(
        "UPDATE care_nudges SET is_read = 1 WHERE id = ? AND elder_id = ?"
      ).run(id, elderId);
      return Number(result.changes ?? 0) > 0;
    },
    async markAllRead(elderId: string): Promise<number> {
      const result = await sql.prepare(
        "UPDATE care_nudges SET is_read = 1 WHERE elder_id = ? AND is_read = 0"
      ).run(elderId);
      return Number(result.changes ?? 0);
    },
    async unreadCount(elderId: string): Promise<number> {
      const row = await sql.prepare(
        "SELECT COUNT(*) AS total FROM care_nudges WHERE elder_id = ? AND is_read = 0"
      ).get(elderId) as any;
      return Number(row?.total ?? 0);
    },
    async deleteBefore(ts: number): Promise<number> {
      const result = await sql.prepare("DELETE FROM care_nudges WHERE created_at < ?").run(ts);
      return Number(result.changes ?? 0);
    }
  };

  function mapCarePreferences(row: any): CarePreferences {
    return {
      elderId: String(row.elder_id),
      enabled: Number(row.enabled) === 1,
      quietFrom: Number(row.quiet_from),
      quietTo: Number(row.quiet_to),
      dailyLimit: Number(row.daily_limit),
      updatedAt: Number(row.updated_at)
    };
  }

  const carePreferences = {
    async get(elderId: string): Promise<CarePreferences> {
      const row = await sql.prepare("SELECT * FROM care_preferences WHERE elder_id = ?").get(elderId) as any;
      return row
        ? mapCarePreferences(row)
        : { elderId, ...DEFAULT_CARE_PREFERENCES, updatedAt: 0 };
    },
    async upsert(input: {
      elderId: string;
      enabled: boolean;
      quietFrom: number;
      quietTo: number;
      dailyLimit: number;
    }): Promise<CarePreferences> {
      const now = Date.now();
      const statement = isMysql
        ? `INSERT INTO care_preferences (elder_id, enabled, quiet_from, quiet_to, daily_limit, updated_at)
           VALUES (?, ?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE
             enabled = VALUES(enabled), quiet_from = VALUES(quiet_from),
             quiet_to = VALUES(quiet_to), daily_limit = VALUES(daily_limit),
             updated_at = VALUES(updated_at)`
        : `INSERT INTO care_preferences (elder_id, enabled, quiet_from, quiet_to, daily_limit, updated_at)
           VALUES (?, ?, ?, ?, ?, ?)
           ON CONFLICT(elder_id) DO UPDATE SET
             enabled = excluded.enabled, quiet_from = excluded.quiet_from,
             quiet_to = excluded.quiet_to, daily_limit = excluded.daily_limit,
             updated_at = excluded.updated_at`;
      await sql.prepare(statement).run(
        input.elderId,
        input.enabled ? 1 : 0,
        input.quietFrom,
        input.quietTo,
        input.dailyLimit,
        now
      );
      return (await carePreferences.get(input.elderId));
    }
  };

  function mapMoodSignal(row: any): DbMoodSignal {
    return {
      id: String(row.id),
      elderId: String(row.elder_id),
      mood: String(row.mood) as Mood,
      score: Number(row.score),
      cues: parseJson<string[]>(row.cues, []).filter((item) => typeof item === "string"),
      source: String(row.source),
      createdAt: Number(row.created_at)
    };
  }

  const moodSignals = {
    async create(input: Omit<DbMoodSignal, "id" | "createdAt"> & { createdAt?: number }): Promise<DbMoodSignal> {
      const id = `mood_${randomUUID()}`;
      const now = input.createdAt ?? Date.now();
      await sql.prepare(
        `INSERT INTO mood_signals (id, elder_id, mood, score, cues, source, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(id, input.elderId, input.mood, input.score, JSON.stringify(input.cues), input.source, now);
      return (await moodSignals.getById(id))!;
    },
    async getById(id: string): Promise<DbMoodSignal | null> {
      const row = await sql.prepare("SELECT * FROM mood_signals WHERE id = ?").get(id) as any;
      return row ? mapMoodSignal(row) : null;
    },
    async listSince(elderId: string, since: number, limit = 500): Promise<DbMoodSignal[]> {
      const rows = await sql.prepare(
        "SELECT * FROM mood_signals WHERE elder_id = ? AND created_at >= ? ORDER BY created_at ASC LIMIT ?"
      ).all(elderId, since, limit) as any[];
      return rows.map(mapMoodSignal);
    },
    async countSince(elderId: string, since: number): Promise<number> {
      const row = await sql.prepare(
        "SELECT COUNT(*) AS total FROM mood_signals WHERE elder_id = ? AND created_at >= ?"
      ).get(elderId, since) as any;
      return Number(row?.total ?? 0);
    },
    async deleteBefore(ts: number): Promise<number> {
      const result = await sql.prepare("DELETE FROM mood_signals WHERE created_at < ?").run(ts);
      return Number(result.changes ?? 0);
    }
  };

  function mapMemoryProfile(row: any): DbMemoryProfile {
    return {
      elderId: String(row.elder_id),
      profile: parseJson<MemoryProfile>(row.profile_json, {
        summary: "",
        people: [],
        places: [],
        routines: [],
        preferences: [],
        sensitivities: [],
        engine: "rules",
        model: "rules",
        updatedAt: Number(row.updated_at)
      }),
      sourceCount: Number(row.source_count),
      updatedAt: Number(row.updated_at)
    };
  }

  const memoryProfiles = {
    async upsert(input: {
      elderId: string;
      profile: MemoryProfile;
      sourceCount: number;
    }): Promise<DbMemoryProfile> {
      const statement = isMysql
        ? `INSERT INTO memory_profiles (elder_id, profile_json, source_count, updated_at)
           VALUES (?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE
             profile_json = VALUES(profile_json),
             source_count = VALUES(source_count),
             updated_at = VALUES(updated_at)`
        : `INSERT INTO memory_profiles (elder_id, profile_json, source_count, updated_at)
           VALUES (?, ?, ?, ?)
           ON CONFLICT(elder_id) DO UPDATE SET
             profile_json = excluded.profile_json,
             source_count = excluded.source_count,
             updated_at = excluded.updated_at`;
      await sql.prepare(statement)
        .run(input.elderId, JSON.stringify(input.profile), input.sourceCount, Date.now());
      return (await memoryProfiles.getByElder(input.elderId))!;
    },
    async getByElder(elderId: string): Promise<DbMemoryProfile | null> {
      const row = await sql.prepare("SELECT * FROM memory_profiles WHERE elder_id = ?").get(elderId) as any;
      return row ? mapMemoryProfile(row) : null;
    }
  };

  return {
    sql,
    /** 清空演示业务数据并重新种子化；用于演示前一键恢复初始状态。 */
    async resetDemoData() {
      await sql.transaction(async (tx) => {
        for (const table of DEMO_RESET_TABLES) {
          await tx.exec(`DELETE FROM ${table}`);
        }
        await seedDemo(tx, options.masterKey);
      });
      return { tables: DEMO_RESET_TABLES.length };
    },
    users,
    elders,
    healthProfiles,
    vitals,
    sessions,
    confirmations,
    coolingOffs,
    familyConfirms,
    familyLinks,
    familyMessages,
    authCodes,
    elderInvites,
    medications,
    locations,
    toolLogs,
    auditLogs,
    scamChecks,
    uploads,
    memories,
    storyBooks,
    storyChapters,
    interviews,
    geofences,
    safetyAlerts,
    missingPosters,
    medicationLogs,
    roleplaySessions,
    evalCases,
    evalRuns,
    agentTraces,
    agentBriefs,
    careNudges,
    carePreferences,
    moodSignals,
    memoryProfiles,
    close: () => sql.close()
  };
}

export type AppDb = Awaited<ReturnType<typeof createDb>>;
