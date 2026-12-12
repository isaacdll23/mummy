import { runtime } from "./.server/runtime";
import { credentials, models, SetupError } from "./.server/provider";
export async function action({ request }: { request: Request }) {
  const { s, keys, access } = runtime();
  if (!access.session(request).logged)
    return new Response(null, { status: 401 });
  const f = await access.mutate(request);
  if (f.kind !== "opencode" || f.intent !== "models")
    return new Response(null, { status: 400 });
  try {
    const { key } = credentials(f, Number(f.id || 0), s, keys);
    return Response.json(
      { models: await models(key) },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    return Response.json(
      {
        error:
          e instanceof SetupError
            ? e.message
            : "Could not load models. Enter a model ID manually.",
      },
      { status: 422 },
    );
  }
}
