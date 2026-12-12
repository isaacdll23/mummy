import { useEffect } from "react";
import {
  redirect,
  useLoaderData,
  useActionData,
  useRevalidator,
} from "react-router";
import Dashboard from "./Dashboard";
import { SetupError } from "./.server/provider";
import { view, edit } from "./.server/admin";
export function headers() {
  return {
    "Cache-Control": "private, no-store",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "same-origin",
  };
}
export function loader({ request }: { request: Request }) {
  return view(request);
}
export async function action({ request }: { request: Request }) {
  try {
    return redirect(await edit(request), 303);
  } catch (e) {
    if (e instanceof SetupError) return { error: e.message };
    if (e instanceof Response) {
      if (e.status >= 300 && e.status < 400) throw e;
      return { error: await e.text() };
    }
    return {
      error:
        "Could not complete this action. Check the form, integration credentials and service availability.",
    };
  }
}
export default function Page() {
  const data = useLoaderData<typeof loader>(),
    revalidator = useRevalidator();
  useEffect(() => {
    if (
      !(data.path === "/" || data.path.startsWith("/reviews")) ||
      !data.reviews.some((r) =>
        ["running", "queued", "waiting"].includes(r.state),
      )
    )
      return;
    const timer = setInterval(() => {
      if (!document.hidden && revalidator.state === "idle")
        void revalidator.revalidate();
    }, 5000);
    return () => clearInterval(timer);
  }, [data, revalidator]);
  return <Dashboard data={{ ...data, ...useActionData<typeof action>() }} />;
}
