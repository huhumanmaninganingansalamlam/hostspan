import { sep } from "node:path";
import type { HostSpanDatabase } from "./database.js";
import type { ProcessRecord, ProcessesStore, ProcessState } from "../processes/store.js";
import type { ProcessListToolInput } from "../tools/schemas.js";

type ProcessSummary = Pick<ProcessRecord, "process_id" | "target_id" | "backend" | "backend_ref" | "state" | "started_at" | "ended_at" | "reason">;
const PROCESS_SUMMARY_COLUMNS = "process_id,target_id,backend,backend_ref,state,started_at,ended_at,reason";

export class ProcessesRepo implements ProcessesStore {
  constructor(private readonly db: HostSpanDatabase) {}

  create(
    record: Pick<ProcessRecord, "process_id" | "idempotency_key" | "target_id" | "argv_digest" | "cwd_relative"> &
      Partial<Pick<ProcessRecord, "backend" | "backend_ref" | "deadline_at" | "max_output_bytes">>,
  ): void {
    this.db
      .prepare(
        "INSERT INTO processes(process_id,idempotency_key,target_id,argv_digest,cwd_relative,backend,backend_ref,deadline_at,max_output_bytes,state) VALUES(?,?,?,?,?,?,?,?,?,?)",
      )
      .run(
        record.process_id,
        record.idempotency_key,
        record.target_id,
        record.argv_digest,
        record.cwd_relative,
        record.backend ?? "native",
        record.backend_ref ?? null,
        record.deadline_at ?? null,
        record.max_output_bytes ?? null,
        "launching",
      );
  }

  markRunning(processId: string, pid: number | null, pgid: number | null): boolean {
    const result = this.db
      .prepare("UPDATE processes SET state='running', pid=?, pgid=?, started_at=?, exit_code=NULL, term_signal=NULL, reason=NULL, ended_at=NULL, output_expires_at=NULL WHERE process_id=? AND state='launching'")
      .run(pid, pgid, new Date().toISOString(), processId);
    return result.changes === 1;
  }

  markTerminal(processId: string, state: ProcessState, exitCode: number | null, signal: string | null, reason: string | null, expiresAt?: string, endedAt?: string): void {
    this.db
      .prepare("UPDATE processes SET state=?,exit_code=?,term_signal=?,reason=?,ended_at=?,output_expires_at=? WHERE process_id=?")
      .run(state, exitCode, signal, reason, endedAt ?? new Date().toISOString(), expiresAt ?? null, processId);
  }

  setState(processId: string, state: ProcessState, reason?: string): void {
    this.db.prepare("UPDATE processes SET state=?, reason=? WHERE process_id=?").run(state, reason ?? null, processId);
  }

  addBytes(processId: string, stream: "stdout" | "stderr", bytes: number): void {
    const column = stream === "stdout" ? "stdout_bytes" : "stderr_bytes";
    this.db.prepare(`UPDATE processes SET ${column}=${column}+? WHERE process_id=?`).run(bytes, processId);
  }

  setBytes(processId: string, stream: "stdout" | "stderr", bytes: number): void {
    const column = stream === "stdout" ? "stdout_bytes" : "stderr_bytes";
    this.db.prepare(`UPDATE processes SET ${column}=? WHERE process_id=?`).run(bytes, processId);
  }

  get(processId: string): ProcessRecord | undefined {
    return this.db.prepare("SELECT * FROM processes WHERE process_id=?").get(processId) as ProcessRecord | undefined;
  }

  getByKey(key: string): ProcessRecord | undefined {
    return this.db.prepare("SELECT * FROM processes WHERE idempotency_key=?").get(key) as ProcessRecord | undefined;
  }

  active(): ProcessRecord[] {
    return this.db.prepare("SELECT * FROM processes WHERE state IN ('accepted','launching','running')").all() as ProcessRecord[];
  }

  activeInteractive(targetId?: string): ProcessRecord[] {
    const base = "SELECT * FROM processes WHERE state IN ('accepted','launching','running') AND backend='pty'";
    if (targetId === undefined) return this.db.prepare(base).all() as ProcessRecord[];
    return this.db.prepare(`${base} AND target_id=?`).all(targetId) as ProcessRecord[];
  }

  activeCount(): number {
    return (this.db.prepare("SELECT count(*) AS count FROM processes WHERE state IN ('accepted','launching','running')").get() as { count: number }).count;
  }

  activeCountForTarget(targetId: string): number {
    return (
      this.db
        .prepare("SELECT count(*) AS count FROM processes WHERE target_id=? AND state IN ('accepted','launching','running')")
        .get(targetId) as { count: number }
    ).count;
  }

  terminalSession(processId: string): Pick<ProcessRecord, "backend_ref" | "target_id" | "state"> | undefined {
    return this.db
      .prepare("SELECT backend_ref,target_id,state FROM processes WHERE process_id=? AND backend='pty'")
      .get(processId) as Pick<ProcessRecord, "backend_ref" | "target_id" | "state"> | undefined;
  }

  expiredOutput(nowIso = new Date().toISOString()): ProcessRecord[] {
    return this.db
      .prepare("SELECT * FROM processes WHERE output_expires_at IS NOT NULL AND output_expires_at <= ?")
      .all(nowIso) as ProcessRecord[];
  }

  outputRetentionCandidates(): ProcessRecord[] {
    return this.db
      .prepare(
        `SELECT * FROM processes
         WHERE state NOT IN ('accepted','launching','running')
           AND output_expires_at IS NOT NULL
         ORDER BY COALESCE(ended_at,started_at) ASC, process_id ASC`,
      )
      .all() as ProcessRecord[];
  }

  expireOutput(processId: string, nowIso = new Date().toISOString()): void {
    this.db.prepare("UPDATE processes SET output_expires_at=? WHERE process_id=?").run(nowIso, processId);
  }

  pruneTerminalMetadataOlderThan(days: number, nowMs = Date.now()): number {
    const nowIso = new Date(nowMs).toISOString();
    const cutoff = new Date(nowMs - days * 86_400_000).toISOString();
    return this.db
      .prepare(
        `DELETE FROM processes
         WHERE state IN ('succeeded','failed','timed_out','cancelled')
           AND ended_at IS NOT NULL
           AND ended_at < ?
           AND output_expires_at IS NOT NULL
           AND output_expires_at <= ?
           AND EXISTS (
             SELECT 1 FROM operations o
             WHERE o.idempotency_key=processes.idempotency_key
               AND o.result_json IS NULL
               AND o.error_json IS NULL
           )`,
      )
      .run(cutoff, nowIso).changes;
  }

  recent(limit = 200): ProcessRecord[] {
    return this.db.prepare("SELECT * FROM processes ORDER BY COALESCE(started_at, ended_at) DESC LIMIT ?").all(limit) as ProcessRecord[];
  }

  activeSummary(): ProcessSummary[] {
    return this.db
      .prepare(
        `SELECT ${PROCESS_SUMMARY_COLUMNS}
         FROM processes
         WHERE state IN ('accepted','launching','running')
         ORDER BY started_at DESC`,
      )
      .all() as ProcessSummary[];
  }

  recentSummary(limit = 200): ProcessSummary[] {
    return this.db
      .prepare(
        `SELECT ${PROCESS_SUMMARY_COLUMNS}
         FROM processes
         ORDER BY COALESCE(started_at,ended_at) DESC
         LIMIT ?`,
      )
      .all(limit) as ProcessSummary[];
  }

  list(input: ProcessListToolInput) {
    const rows = this.db.prepare(`
      SELECT process_id,target_id,cwd_relative AS cwd,backend,state,started_at,ended_at,
             exit_code,reason,output_expires_at
      FROM processes
      WHERE target_id=?
        AND (?='.' OR cwd_relative=? OR substr(cwd_relative,1,length(?))=?)
        AND (?=0 OR state IN ('accepted','launching','running'))
        AND (? IS NULL OR process_id < ?)
      ORDER BY process_id DESC LIMIT ?
    `).all(input.target_id, input.cwd, input.cwd, input.cwd + sep, input.cwd + sep, Number(input.active_only),
      input.cursor ?? null, input.cursor ?? null, input.limit + 1) as Array<Record<string, unknown> & { process_id: string }>;
    const processes = rows.slice(0, input.limit);
    return { processes, truncated: rows.length > input.limit,
      ...(rows.length > input.limit ? { cursor: processes.at(-1)?.process_id } : {}) };
  }
}
