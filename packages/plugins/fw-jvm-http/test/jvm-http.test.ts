import { javaPlugin } from '@linkmap/plugin-lang-java';
import { kotlinPlugin } from '@linkmap/plugin-lang-kotlin';
import { extractSource } from '@linkmap/plugin-sdk';
import { describe, expect, it } from 'vitest';
import { jvmHttpPlugin } from '../src/index.js';

const run = async (source: string, path: string) => {
  const facts = await extractSource({
    source,
    path,
    types: ['jvm'],
    plugins: [kotlinPlugin, javaPlugin, jvmHttpPlugin],
  });
  const byId = new Map(facts.nodes.map((n) => [n.id, n.qualifiedName.split('#')[1]]));
  return facts.references.flatMap((r) =>
    r.type === 'http'
      ? [
          `${byId.get(r.fromNodeId)}: ${r.method} ${r.url}${r.baseHint ? ` (after ${r.baseHint})` : ''}`,
        ]
      : [],
  );
};

describe('fw-jvm-http, Kotlin', () => {
  it('reads HttpURLConnection with an injected base URL and a companion constant', async () => {
    expect(
      await run(
        `
class ParserClient(baseUrl: String) {
  private val endpoint = baseUrl.trimEnd('/') + PATH
  fun call() {
    val c = (URL(endpoint).openConnection() as HttpURLConnection).apply { requestMethod = "POST" }
  }
  private companion object { const val PATH = "/api/v1/parsers/generate" }
}`,
        'app/src/main/java/a/ParserClient.kt',
      ),
    ).toEqual(["ParserClient.call: POST /api/v1/parsers/generate (after baseUrl.trimEnd('/'))"]);
  });

  it('reads OkHttp builders and Ktor clients, and ignores map.get', async () => {
    expect(
      await run(
        `
class Api(private val client: HttpClient, private val base: String) {
  fun a() = Request.Builder().url("$base/api/orders").delete().build()
  fun b() = Request.Builder().url("https://other.example.com/x").build()
  suspend fun c(id: String) = client.post("/api/orders/$id/pay") { setBody(1) }
  suspend fun d() = client.request("$base/api/items") { method = HttpMethod.Put }
  fun e(m: Map<String, String>) = m.get("/not/http")
}`,
        'app/src/main/java/a/Api.kt',
      ),
    ).toEqual([
      'Api.a: DELETE /api/orders (after base)',
      'Api.b: GET https://other.example.com/x',
      'Api.c: POST /api/orders/{}/pay',
      'Api.d: PUT /api/items (after base)',
    ]);
  });
});

describe('fw-jvm-http, Java', () => {
  it('reads new URL(...).openConnection() and OkHttp', async () => {
    expect(
      await run(
        `
class Client {
  private static final String PATH = "/api/v1/sync";
  private final String baseUrl;
  void sync() throws Exception {
    HttpURLConnection c = (HttpURLConnection) new URL(baseUrl + PATH).openConnection();
    c.setRequestMethod("PUT");
  }
  void pay(RequestBody body) {
    Request r = new Request.Builder().url(baseUrl + "/api/pay").post(body).build();
  }
}`,
        'app/src/main/java/a/Client.java',
      ),
    ).toEqual([
      'Client.sync: PUT /api/v1/sync (after baseUrl)',
      'Client.pay: POST /api/pay (after baseUrl)',
    ]);
  });
});

describe('fw-jvm-http, methods passed as arguments', () => {
  it('takes the method and path from each Kotlin call of a helper', async () => {
    expect(
      await run(
        `
class Api(private val baseUrl: String) {
  private fun send(method: String, path: String): Int {
    val c = URL(baseUrl + path).openConnection() as HttpURLConnection
    c.requestMethod = method
    return c.responseCode
  }
  fun create() = send("POST", "/api/orders")
  fun remove(id: String) = send(path = "/api/orders/$id", method = "DELETE")
  fun list() = send(GET, "/api/orders")
  private companion object { const val GET = "GET" }
}`,
        'app/src/main/java/a/Api.kt',
      ),
    ).toEqual([
      'Api.create: POST /api/orders (after baseUrl)',
      'Api.remove: DELETE /api/orders/{} (after baseUrl)',
      'Api.list: GET /api/orders (after baseUrl)',
    ]);
  });

  it('takes the method from Java callers, and leaves it unknown without them', async () => {
    expect(
      await run(
        `
class Client {
  private static final String BASE = "https://api.example.com";
  String call(String verb) throws Exception {
    HttpURLConnection c = (HttpURLConnection) new URL(BASE + "/api/sync").openConnection();
    c.setRequestMethod(verb);
    return "";
  }
  void push() throws Exception { call("PUT"); }
  Request build(String verb, RequestBody body) {
    return new Request.Builder().url(BASE + "/api/upload").method(verb, body).build();
  }
}`,
        'app/src/main/java/a/Client.java',
      ),
    ).toEqual([
      'Client.push: PUT https://api.example.com/api/sync',
      'Client.build: undefined https://api.example.com/api/upload',
    ]);
  });
});
