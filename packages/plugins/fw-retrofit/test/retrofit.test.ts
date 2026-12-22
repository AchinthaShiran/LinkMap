import { javaPlugin } from '@linkmap/plugin-lang-java';
import { kotlinPlugin } from '@linkmap/plugin-lang-kotlin';
import { extractSource } from '@linkmap/plugin-sdk';
import { describe, expect, it } from 'vitest';
import { retrofitPlugin } from '../src/index.js';

const run = (source: string, path = 'app/src/main/java/data/Api.kt') =>
  extractSource({
    source,
    path,
    types: ['retrofit-client'],
    plugins: [kotlinPlugin, retrofitPlugin],
  });

const API = `
const val BASE = "api/v2"
interface Api {
  @GET("$BASE/orders/{id}") suspend fun getOrder(@Path("id") id: String): Order
  @POST("/api/orders") fun create(@Body o: Order): Call<Order>
  @HTTP(method = "DELETE", path = "api/orders/{id}", hasBody = true) fun remove(@Path("id") id: String)
  @GET("https://stats.example.com/ping") fun ping()
  @GET fun download(@Url url: String): Body
  @Headers("Accept: json") fun notHttp()
}`;

describe('fw-retrofit', () => {
  it('turns annotated interface methods into HTTP calls from that method', async () => {
    const facts = await run(API);
    const byId = new Map(facts.nodes.map((n) => [n.id, n.qualifiedName]));
    const calls = facts.references.flatMap((r) =>
      r.type === 'http' ? [`${byId.get(r.fromNodeId)?.split('#')[1]}: ${r.method} ${r.url}`] : [],
    );
    expect(calls).toEqual([
      'Api.getOrder: GET /api/v2/orders/{id}',
      'Api.create: POST /api/orders',
      'Api.remove: DELETE /api/orders/{id}',
      'Api.ping: GET https://stats.example.com/ping',
    ]);
  });

  it('ignores interfaces in test folders', async () => {
    const facts = await run(API, 'app/src/test/java/data/Api.kt');
    expect(facts.references.filter((r) => r.type === 'http')).toEqual([]);
  });

  it('reads Java interfaces and records the base URL path', async () => {
    const facts = await extractSource({
      source: `
public interface Api {
  String BASE = "orders";
  @GET(BASE + "/{id}") Call<Order> get(@Path("id") String id);
  @HTTP(method = "DELETE", path = "/api/orders/{id}", hasBody = true) Call<Void> remove(@Path("id") String id);
  @GET Call<Body> download(@Url String url);
}
class Net {
  Retrofit r = new Retrofit.Builder().baseUrl("https://shop.example.com/api/v1/").build();
}`,
      path: 'app/src/main/java/data/Api.java',
      types: ['retrofit-client'],
      plugins: [javaPlugin, retrofitPlugin],
    });
    const calls = facts.references.flatMap((r) =>
      r.type === 'http' ? [`${r.method} ${r.url} ${r.baseHint ?? ''}`.trim()] : [],
    );
    expect(calls).toEqual(['GET /orders/{id} Retrofit baseUrl', 'DELETE /api/orders/{id}']);
    const file = facts.nodes.find((n) => n.kind === 'file');
    expect(file?.props.retrofitBasePaths).toEqual(['/api/v1/']);
  });
});
