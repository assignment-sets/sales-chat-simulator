/**
 * Shared simulation lifecycle helpers distinguishing UI-only archiving from
 * permanent Jev conclusion states (`WON` / `LOST` / `deal_won` / `deal_lost`).
 */

export type SimulationLifecycleFields = {
  status?: string | null;
  evaluation_outcome?: string | null;
};

/**
 * Returns true if a simulation has already reached a terminal Jev conclusion
 * (`WON` or `LOST`, regardless of whether it was later archived).
 */
export function isSimulationConcluded(
  chat: SimulationLifecycleFields | null | undefined
): boolean {
  if (!chat) return false;
  return (
    chat.status === "WON" ||
    chat.status === "LOST" ||
    chat.evaluation_outcome === "deal_won" ||
    chat.evaluation_outcome === "deal_lost"
  );
}

/**
 * Computes the restored status when unarchiving a simulation:
 * concluded chats restore to their terminal state (`WON` / `LOST`), while
 * unfinished chats restore to `ACTIVE`.
 */
export function resolveRestoredChatStatus(
  chat: SimulationLifecycleFields | null | undefined
): "WON" | "LOST" | "ACTIVE" {
  if (chat?.evaluation_outcome === "deal_won" || chat?.status === "WON") {
    return "WON";
  }
  if (chat?.evaluation_outcome === "deal_lost" || chat?.status === "LOST") {
    return "LOST";
  }
  return "ACTIVE";
}
