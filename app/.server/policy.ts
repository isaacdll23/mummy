import { z } from "zod";
import { minimatch } from "minimatch";
export const levels = ["low", "medium", "high", "critical"] as const;
const text = z.string().trim().min(1).max(1500);
export const result = z.strictObject({
  summary: text,
  requirementsMet: z.boolean(),
  complete: z.boolean(),
  reviewedPaths: z.array(text).max(100),
  findings: z
    .array(
      z.strictObject({
        path: text,
        side: z.enum(["LEFT", "RIGHT"]),
        line: z.number().int().positive(),
        severity: z.enum(levels),
        title: text,
        evidence: text,
        suggestion: text,
      }),
    )
    .max(200),
});
export type Result = z.infer<typeof result>;
export interface FileDiff {
  filename: string;
  previous_filename?: string;
  patch?: string;
  additions: number;
  deletions: number;
}
export function anchors(file: FileDiff) {
  if (!file.patch) throw Error("Missing patch");
  const valid = new Set<string>();
  let left = 0,
    right = 0,
    old = 0,
    next = 0,
    added = 0,
    removed = 0;
  for (const line of file.patch.split("\n")) {
    const h = line.match(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/);
    if (h) {
      if (old || next) throw Error("Truncated hunk");
      left = +h[1];
      old = Number(h[2] ?? 1);
      right = +h[3];
      next = Number(h[4] ?? 1);
    } else if (line.startsWith("+")) {
      valid.add("RIGHT:" + right++);
      next--;
      added++;
    } else if (line.startsWith("-")) {
      valid.add("LEFT:" + left++);
      old--;
      removed++;
    } else if (line.startsWith(" ")) {
      old--;
      next--;
      left++;
      right++;
    } else if (line !== "\\ No newline at end of file")
      throw Error("Invalid hunk");
    if (old < 0 || next < 0) throw Error("Invalid hunk length");
  }
  if (
    old ||
    next ||
    !valid.size ||
    added !== file.additions ||
    removed !== file.deletions
  )
    throw Error("Incomplete patch");
  return valid;
}
export function assess(
  files: FileDiff[],
  output: unknown,
  threshold: string,
  paths: string,
) {
  const r = result.parse(output),
    manifest = new Map(files.map((f) => [f.filename, anchors(f)]));
  const reviewed = new Set(r.reviewedPaths);
  if (
    !files.length ||
    manifest.size !== files.length ||
    manifest.size !== reviewed.size ||
    r.reviewedPaths.some((p) => !manifest.has(p)) ||
    !r.complete
  )
    throw Error("Incomplete review");
  for (const f of r.findings)
    if (!manifest.get(f.path)?.has(f.side + ":" + f.line))
      throw Error("Invalid finding location");
  const rank = (v: string) => levels.indexOf(z.enum(levels).parse(v));
  r.findings.sort(
    (a, b) =>
      rank(b.severity) - rank(a.severity) ||
      a.path.localeCompare(b.path) ||
      a.line - b.line,
  );
  const blocked =
    !r.requirementsMet ||
    r.findings.some((f) => rank(f.severity) >= rank(threshold));
  const patterns = [
    ".github/**",
    "**/CODEOWNERS",
    "**/.env",
    "**/.env.*",
    ...paths.split(/\r?\n/).filter(Boolean),
  ];
  const sensitive = files.some((f) =>
    [f.filename, f.previous_filename].some(
      (p) =>
        p &&
        patterns.some((g) =>
          minimatch(p, g, {
            dot: true,
            nonegate: true,
            nocomment: true,
            nobrace: true,
          }),
        ),
    ),
  );
  return { r, blocked, sensitive };
}
export function decision(
  mode: string,
  blocked: boolean,
  sensitive: boolean,
  pr: any,
  branch: string,
) {
  if (blocked) return "Requirements or severity threshold blocked approval";
  if (mode === "comment") return "Comment mode";
  if (
    !["approve", "merge"].includes(mode) ||
    sensitive ||
    !pr.head.repo ||
    pr.head.repo.id !== pr.base.repo.id ||
    pr.base.ref !== branch ||
    pr.base.repo.default_branch !== branch
  )
    return "Repository or path restricted to comments";
  return "";
}
