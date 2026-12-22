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
});
