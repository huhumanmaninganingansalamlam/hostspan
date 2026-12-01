import type { FilePatchToolInput } from "../tools/schemas.js";

export function withSubmittedDiffs(receipt: Record<string, unknown>, submitted: FilePatchToolInput["files"]): Record<string, unknown> {
  const files = receipt.files;
  // Only normal apply/dry-run responses echo diffs. Journal recovery has its own response shape.
  if (typeof receipt.dry_run !== "boolean" || !Array.isArray(files) || files.length !== submitted.length) return receipt;
  // prepareFiles preserves request order, which is covered by the idempotency argument hash.
  return {
    ...receipt,
    files: submitted.map(({ unified_diff }, index) => {
      const file = files[index];
      return Object.hasOwn(file, "unified_diff") ? file : { ...file, unified_diff };
    }),
  };
}

export interface PatchTransactionRecord {
  transaction_id: string;
  idempotency_key: string;
  target_id: string;
  journal_path: string;
  state: string;
  created_at: string;
  updated_at: string;
}

export interface PatchTransactionStore {
  create(transactionId: string, key: string, targetId: string, journalPath: string): void;
  setOutcome(
    transactionId: string,
    transactionState: string,
    idempotencyKey: string,
    operationState: string,
    result?: unknown,
    error?: unknown,
  ): void;
  active(): PatchTransactionRecord[];
  terminalJournals(): Array<{ transaction_id: string; journal_path: string }>;
  clearJournalPath(transactionId: string): void;
}
