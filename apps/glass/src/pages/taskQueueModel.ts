import { taskStatusLabel, type CcTask, type CcApproval } from "../services/command.js";

export type QueueFilter = "all" | "attention" | "running" | "history";
export type QueueItem =
  | { key: string; kind: "approval" | "needs"; approval: CcApproval; task: null; filter: "attention"; label: string }
  | { key: string; kind: "needs" | "task"; approval: null; task: CcTask; filter: Exclude<QueueFilter, "all">; label: string };

export const approvalOpen = (a: CcApproval, now: number): boolean =>
  a.state === "open" && (a.expiresAt === null || a.expiresAt > now);

export const taskDevice = (t: CcTask): string | null => t.run?.deviceId ?? t.deviceId;
export const taskIsOpen = (t: CcTask): boolean => !["succeeded", "failed", "cancelled"].includes(t.status);

export function taskQueue(approvals: CcApproval[], tasks: CcTask[], now: number): QueueItem[] {
  const available = approvals.filter((a) => approvalOpen(a, now));
  const requests: QueueItem[] = available.map((approval) => {
    const permission = approval.kind === "approval" || approval.kind === "spend";
    const label = permission ? "Approval" : {
      question: "Needs you · Question",
      values: "Needs you · Details",
      secret: "Needs you · Secure input",
      handover: "Needs you · Your turn",
      login: "Needs you · Unlock vault",
      approval: "Approval",
      spend: "Approval",
    }[approval.kind];
    return { key: "approval:" + approval.id + ":" + approval.deviceId, kind: permission ? "approval" : "needs", approval, task: null, filter: "attention", label };
  });
  const work: QueueItem[] = tasks.flatMap((task): QueueItem[] => {
    if (task.status === "needs_you" && available.some((a) => a.taskId === task.id && a.deviceId && a.deviceId === taskDevice(task))) return [];
    const filter = task.status === "needs_you" || task.status === "waiting_device" ? "attention"
      : taskIsOpen(task) ? "running" : "history";
    return [{ key: "task:" + task.id, kind: task.status === "needs_you" ? "needs" : "task", approval: null, task, filter, label: taskStatusLabel(task.status) }];
  });
  const priority = { attention: 0, running: 1, history: 2 };
  return [...requests, ...work].sort((a, b) => priority[a.filter] - priority[b.filter] ||
    (b.approval?.createdAt ?? b.task?.createdAt ?? 0) - (a.approval?.createdAt ?? a.task?.createdAt ?? 0));
}
