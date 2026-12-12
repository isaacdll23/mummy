export interface View {
  path: string;
  csrf: string;
  error?: string;
  notice?: string;
  paused: boolean;
  url: string;
  github: boolean;
  profiles: {
    id: number;
    name: string;
    instructions: string;
    threshold: string;
    cap: number;
  }[];
  providers: {
    id: number;
    name: string;
    kind: string;
    model: string;
    endpoint: string;
    tested: number;
  }[];
  repositories: {
    id: number;
    name: string;
    branch: string;
    enabled: number;
    profile: number;
    provider: number;
    mode: string;
    paths: string;
  }[];
  reviews: {
    id: number;
    repo: number;
    pr: number;
    sha: string;
    state: string;
    verdict: string;
    action: string;
    reason: string;
    created: number;
    summary: string;
    usage: number | null;
    coverage: number | null;
    snapshot: {
      profile?: string;
      mode?: string;
      model?: string;
      revision?: number;
    };
    findings: {
      path: string;
      line: number;
      severity: string;
      title: string;
      evidence: string;
      suggestion: string;
    }[];
  }[];
}
// times epoch ms. POST current path with hidden csrf and intent:
// setup (token,password), login(password), logout, pause (toggle), sync (github discovery)
// profile(id optional,name,instructions,threshold low/medium/high/critical,cap)
// provider(id optional,name,kind openai/openrouter/opencode/custom,endpoint for custom,model,key) saves AND tests
// repository(id,enabled checkbox,profile id,provider id,mode comment/approve/merge,paths newline globs,confirm typed repo name if mode != comment)
// run(id repository id,pr), deleteProfile(id), deleteProvider(id)
// use /profiles/new /providers/new. no other intents
