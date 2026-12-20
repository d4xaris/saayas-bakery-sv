const BESTDORI = "https://bestdori.com";
const STORAGE = "https://storage.bdon.moe";
const ASSETS = "https://assets.bdon.moe";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    let origin;
    let path;
    if (url.pathname.startsWith("/bestdori/")) {
      origin = BESTDORI;
      path = url.pathname.slice("/bestdori".length);
      if (!path.startsWith("/api/") && !path.startsWith("/assets/")) {
        return new Response("Not found", { status: 404 });
      }
    } else if (url.pathname.startsWith("/proxy/storage/moenotes/")) {
      origin = STORAGE;
      path = url.pathname.slice("/proxy/storage".length);
    } else if (url.pathname.startsWith("/proxy/assets/")) {
      origin = ASSETS;
      path = url.pathname.slice("/proxy/assets".length);
    } else {
      return env.ASSETS.fetch(request);
    }

    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response("Method not allowed", {
        status: 405,
        headers: { Allow: "GET, HEAD" },
      });
    }

    // Never forward browser cookies or credentials to the upstream site.
    const headers = new Headers();
    for (const name of ["accept", "range", "if-none-match", "if-modified-since"]) {
      const value = request.headers.get(name);
      if (value) headers.set(name, value);
    }

    const target = new URL(path + url.search, origin);
    return fetch(target, { method: request.method, headers });
  },
};
