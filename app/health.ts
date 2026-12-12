import { runtime } from "./.server/runtime";
export function loader({
  params,
}: {
  params: Record<string, string | undefined>;
}) {
  if (params.kind === "live") return Response.json({ live: true });
  if (params.kind !== "ready") return new Response(null, { status: 404 });
  try {
    if (runtime().ready()) return Response.json({ ready: true });
  } catch {}
  return Response.json({ ready: false }, { status: 503 });
}
