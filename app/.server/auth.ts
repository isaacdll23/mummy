import { argon2, randomBytes, timingSafeEqual, createHmac } from "node:crypto";
import { redirect } from "react-router";
import { digest, type Store } from "./store";
export const equal = (a: string, b: string) =>
  timingSafeEqual(Buffer.from(digest(a)), Buffer.from(digest(b)));
const random = () => randomBytes(32).toString("hex");
function passwordHash(password: string, salt: string) {
  return new Promise<string>((resolve, reject) =>
    argon2(
      "argon2id",
      {
        message: password,
        nonce: salt,
        parallelism: 1,
        memory: 65536,
        passes: 3,
        tagLength: 32,
      },
      (err, b) => (err ? reject(err) : resolve(salt + "." + b.toString("hex"))),
    ),
  );
}
export function auth(s: Store, url: string, secret: string) {
  const origin = new URL(url).origin;
  if (
    !origin.startsWith("https:") &&
    !["localhost", "127.0.0.1"].includes(new URL(url).hostname)
  )
    throw Error("HTTPS required");
  const cookie = (token: string) =>
    "mummy=" +
    token +
    "; Path=/; HttpOnly; SameSite=Lax; Max-Age=" +
    (token ? 86400 : 0) +
    (origin.startsWith("https:") ? "; Secure" : "");
  const csrf = (token: string) =>
    createHmac("sha256", secret)
      .update("csrf:" + token)
      .digest("hex");
  let attempts: number[] = [];
  function session(req: Request) {
    const token =
      req.headers
        .get("cookie")
        ?.match(/(?:^|; )mummy=([a-f0-9]{64})(?:;|$)/)?.[1] || "";
    const logged = !!s.one(
      "SELECT 1 FROM sessions WHERE hash=? AND expires>?",
      digest(token),
      Date.now(),
    );
    const page = s.one("SELECT password FROM settings").password
      ? "/login"
      : "/setup";
    return { token, logged, page, csrf: csrf(token) };
  }
  async function mutate(req: Request) {
    if (req.method !== "POST" || req.headers.get("origin") !== origin)
      throw new Response("Invalid origin", { status: 403 });
    const f = Object.fromEntries(new URLSearchParams(await req.text()));
    const a = session(req);
    if (!equal(f.csrf || "", a.csrf))
      throw new Response("Invalid form", { status: 403 });
    if (a.logged) {
      if (f.intent === "logout") {
        s.run("DELETE FROM sessions WHERE hash=?", digest(a.token));
        throw redirect("/login", { headers: { "Set-Cookie": cookie("") } });
      }
      return f;
    }
    const deny = () => {
      throw new Response(
        "Authentication failed. Check your credentials and password length.",
        { status: 401 },
      );
    };
    attempts = attempts.filter((t) => t > Date.now() - 60000);
    if (attempts.length >= 8)
      throw new Response("Try again in one minute", { status: 429 });
    attempts.push(Date.now());
    if (
      !f.password ||
      f.password.length < 12 ||
      f.password.length > 256 ||
      "/" + f.intent !== a.page
    )
      deny();
    if (a.page === "/setup") {
      const token = process.env.MUMMY_BOOTSTRAP_TOKEN || "";
      if (token.length < 24 || !equal(token, f.token || "")) deny();
      const hash = await passwordHash(f.password, random());
      if (
        !s.run("UPDATE settings SET password=? WHERE password IS NULL", hash)
          .changes
      )
        deny();
    } else {
      const hash = s.one("SELECT password FROM settings").password;
      if (!equal(hash, await passwordHash(f.password, hash.split(".")[0])))
        deny();
    }
    const token = random();
    s.run(
      "INSERT INTO sessions VALUES(?,?)",
      digest(token),
      Date.now() + 86400000,
    );
    throw redirect("/", { headers: { "Set-Cookie": cookie(token) } });
  }
  return { session, mutate };
}
