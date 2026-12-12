import { runtime } from "./.server/runtime";
import { receive } from "./.server/jobs";
export function action({ request }: { request: Request }) {
  if (request.method !== "POST") return new Response(null, { status: 405 });
  return receive(runtime().s, request, process.env.GITHUB_WEBHOOK_SECRET || "");
}
