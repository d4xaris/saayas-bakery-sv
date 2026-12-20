const BESTDORI = "https://bestdori.com";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/bestdori/")) return env.ASSETS.fetch(request);

    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response("Method not allowed", {
        status: 405,
        headers: { Allow: "GET, HEAD" },
      });
    }

    const path = url.pathname.slice("/bestdori".length);
    if (!path.startsWith("/api/") && !path.startsWith("/assets/")) {
      return new Response("Not found", { status: 404 });
    }

    // Never forward browser cookies or credentials to the upstream site.
    const headers = new Headers();
    for (const name of ["accept", "range", "if-none-match", "if-modified-since"]) {
      const value = request.headers.get(name);
      if (value) headers.set(name, value);
    }

    const target = new URL(path + url.search, BESTDORI);
    return fetch(target, { method: request.method, headers });
  },
};
