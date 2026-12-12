import { route, index } from "@react-router/dev/routes";
export default [
  index("page.tsx", { id: "home" }),
  route("health/:kind", "health.ts"),
  route("webhooks/github", "webhook.ts"),
  route("*", "page.tsx"),
];
