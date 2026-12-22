# Draft: "plugin wanted" issues

Drafts for review before posting. Each `##` section is one GitHub issue: the heading is the title, the **Labels** line lists its labels, and everything below it is the body.

Labels to create first:

- `plugin wanted`: a framework or language LinkMap doesn't read yet
- `good first issue`: a contained task that follows an existing plugin closely
- `new language`: needs a grammar and a language plugin first; plan it in the issue before starting

Every issue ends with the same "Done when" checklist, so it isn't repeated in the size estimates.

---

## Plugin wanted: Fastify routes

**Labels:** `plugin wanted`, `good first issue`

LinkMap reads Express routes but not Fastify's, so calls from a frontend to a Fastify API show as "not matched".

**What it should read**

```js
fastify.get('/orders/:id', getOrder);
fastify.post('/orders', async (request) => createOrder(request.body));
fastify.route({ method: 'DELETE', url: '/orders/:id', handler: deleteOrder });
await fastify.register(orderRoutes, { prefix: '/api' });
```

**Where to start:** the [plugin guide](docs/PLUGINS.md) uses Fastify as its worked example, and `packages/plugins/fw-express` is the plugin to copy. Route prefixes from `register` can come in a follow-up.

**Done when**
- [ ] A detector recognises `fastify` in `package.json`.
- [ ] `get`/`post`/…, `route({ method, url })` and named handlers are read; test files are skipped.
- [ ] Snippet tests cover each form above.
- [ ] A fixture and golden test show a React app linking to the Fastify API.
- [ ] The README support table lists Fastify.

---

## Plugin wanted: NestJS controllers

**Labels:** `plugin wanted`

NestJS declares routes with decorators. The path is split between the controller and the method.

**What it should read**

```ts
@Controller('orders')
export class OrdersController {
  @Get(':id')
  findOne(@Param('id') id: string) { … }

  @Post()
  create(@Body() dto: CreateOrderDto) { … }
}
```

`app.setGlobalPrefix('api')` in `main.ts` adds a prefix to every route.

**Where to start:** `packages/plugins/fw-fastapi` reads decorators (in Python); the same approach works on TypeScript decorators. Compose the global prefix in the linker, as `packages/linker/src/fastapi-routes.ts` does for routers.

**Done when**
- [ ] A detector recognises `@nestjs/core`.
- [ ] Endpoints combine the controller path and the method path; the method is the endpoint's handler.
- [ ] `setGlobalPrefix` is applied.
- [ ] Snippet tests, a fixture and a golden test.
- [ ] The README support table lists NestJS.

---

## Plugin wanted: Next.js API routes and route handlers

**Labels:** `plugin wanted`

In Next.js, the file path is the route. Calls from the same app's pages, and from other repositories, should link to them.

**What it should read**

- App Router: `app/api/orders/[id]/route.ts` exporting `GET`, `POST`, … gives `GET /api/orders/[id]`.
- Pages Router: `pages/api/orders/[id].ts` with a default export handles every method on `/api/orders/[id]`.
- Server actions can come later.

**Where to start:** this plugin declares endpoints from file paths, not from calls. `[id]` is already understood as a parameter by the linker. Client calls in Next.js apps are already read by `fw-react`.

**Done when**
- [ ] A detector recognises `next` in `package.json`.
- [ ] Both routers are read, including dynamic and catch-all segments (`[...slug]`).
- [ ] Snippet tests, a fixture and a golden test.
- [ ] The README support table lists Next.js.

---

## Plugin wanted: Vue (calls from single-file components)

**Labels:** `plugin wanted`

Vue apps make calls with `fetch` and axios, as React apps do, but often inside `.vue` files, which LinkMap doesn't parse yet.

**What it should read**

```vue
<script setup lang="ts">
const { data } = await axios.get(`${API}/orders/${id}`);
</script>
```

**Where to start:** `.vue` files need their `<script>` block extracted and parsed as TypeScript or JavaScript, keeping line numbers right. After that, the existing `fw-react` HTTP extraction may work as is; check before writing a new one. Calls in plain `.ts` files in Vue projects probably already work.

**Done when**
- [ ] A detector recognises `vue` in `package.json`.
- [ ] Calls in `<script>` and `<script setup>` blocks are read, with correct file and line.
- [ ] Each component is declared as a node, so calls are attributed to it.
- [ ] Snippet tests, a fixture and a golden test.
- [ ] The README support table lists Vue.

---

## Plugin wanted: Angular HttpClient

**Labels:** `plugin wanted`

Angular services make calls through the injected `HttpClient`.

**What it should read**

```ts
@Injectable({ providedIn: 'root' })
export class OrderService {
  private base = `${environment.apiUrl}/orders`;
  constructor(private http: HttpClient) {}
  get(id: string) { return this.http.get<Order>(`${this.base}/${id}`); }
}
```

**Where to start:** copy the call extraction in `packages/plugins/fw-react`. The new parts are calls on an injected `HttpClient` field and URLs built from class fields and `environment` files.

**Done when**
- [ ] A detector recognises `@angular/core`.
- [ ] `get`/`post`/`put`/`patch`/`delete`/`request` on `HttpClient` are read, with URLs from fields and constants.
- [ ] Snippet tests, a fixture and a golden test.
- [ ] The README support table lists Angular.

---

## Plugin wanted: Django and Django REST framework

**Labels:** `plugin wanted`

Django routes live in `urls.py` and point at views elsewhere; `include()` nests them under prefixes.

**What it should read**

```python
urlpatterns = [
    path("api/orders/<int:pk>/", views.order_detail),
    path("api/", include("shop.api.urls")),
]
router = DefaultRouter()
router.register(r"orders", OrderViewSet)
```

**Where to start:** `packages/plugins/fw-fastapi` for Python, and `packages/linker/src/fastapi-routes.ts` for composing prefixes across files. Django's `<int:pk>` parameter syntax needs converting to `{pk}`, or adding to `isParam` in `packages/linker/src/paths.ts`. A DRF `ViewSet` registered on a router expands to several standard routes.

**Done when**
- [ ] A detector recognises Django in `requirements.txt` or `pyproject.toml`.
- [ ] `path()`, `re_path()` (simple patterns) and `include()` are read, and full paths are composed.
- [ ] DRF routers expand to their list and detail routes.
- [ ] Snippet tests, a fixture and a golden test.
- [ ] The README support table lists Django.

---

## Plugin wanted: Flask

**Labels:** `plugin wanted`, `good first issue`

**What it should read**

```python
@app.route("/orders/<int:order_id>", methods=["GET", "DELETE"])
def order(order_id): …

bp = Blueprint("orders", __name__, url_prefix="/api/orders")
@bp.get("/")
def list_orders(): …
app.register_blueprint(bp)
```

**Where to start:** `packages/plugins/fw-fastapi` is very close: decorators on functions, with routers as blueprints. Convert `<int:order_id>` to `{order_id}`.

**Done when**
- [ ] A detector recognises Flask in `requirements.txt` or `pyproject.toml`.
- [ ] `route` with `methods`, the `get`/`post`/… shortcuts and blueprints with `url_prefix` are read.
- [ ] Snippet tests, a fixture and a golden test.
- [ ] The README support table lists Flask.

---

## Plugin wanted: Spring Boot controllers

**Labels:** `plugin wanted`

Many Android and web apps call Spring Boot APIs. LinkMap reads Java and Kotlin, but not Spring's annotations.

**What it should read**

```java
@RestController
@RequestMapping("/api/orders")
public class OrderController {
    @GetMapping("/{id}")
    public Order get(@PathVariable Long id) { … }

    @PostMapping
    public Order create(@RequestBody Order order) { … }
}
```

Kotlin controllers use the same annotations.

**Where to start:** `packages/plugins/lang-java` and `lang-kotlin` already parse both languages, and `jvm-eval` evaluates string constants. The class-level `@RequestMapping` is a prefix for every method.

**Done when**
- [ ] A detector recognises `spring-boot` in `build.gradle`, `build.gradle.kts` or `pom.xml`.
- [ ] `@GetMapping`, `@PostMapping`, …, and `@RequestMapping(method = …)` are read in Java and Kotlin, combined with the class prefix.
- [ ] Paths from constants are evaluated.
- [ ] Snippet tests, a fixture and a golden test.
- [ ] The README support table lists Spring Boot.

---

## Plugin wanted: Ktor server routes

**Labels:** `plugin wanted`

LinkMap reads Ktor as a client but not as a server.

**What it should read**

```kotlin
routing {
    route("/api/orders") {
        get("/{id}") { … }
        post { … }
    }
}
```

**Where to start:** `packages/plugins/lang-kotlin` and `kt-eval`. Nested `route` blocks build the path from the outside in.

**Done when**
- [ ] A detector recognises the Ktor server dependency in Gradle files.
- [ ] `get`/`post`/… inside `routing` and nested `route` blocks are read with their full paths.
- [ ] Snippet tests, a fixture and a golden test.
- [ ] The README support table lists Ktor server.

---

## Language wanted: C# and ASP.NET Core

**Labels:** `plugin wanted`, `new language`

Needs C# support first, then ASP.NET Core routes: attribute routing on controllers and minimal APIs.

```csharp
[ApiController]
[Route("api/[controller]")]
public class OrdersController : ControllerBase {
    [HttpGet("{id}")] public Order Get(int id) { … }
}

app.MapPost("/api/orders", (Order o) => …);
```

**Where to start:** the "Adding a language" section of the plugin guide. Please comment with a plan before starting: the grammar, how `[controller]` tokens are resolved, and what the first version covers.

**Done when**
- [ ] C# files are parsed and a `lang-csharp` plugin declares classes and methods.
- [ ] Controller attribute routes and minimal API `Map*` calls are declared as endpoints.
- [ ] The grammar ships with the CLI build.
- [ ] Snippet tests, a fixture and a golden test.
- [ ] The README support table lists C# and ASP.NET Core.

---

## Language wanted: Go (net/http, Gin, Echo, chi)

**Labels:** `plugin wanted`, `new language`

Needs Go support first, then the common routers.

```go
http.HandleFunc("/api/orders", ordersHandler)          // net/http
r.GET("/api/orders/:id", getOrder)                       // Gin, Echo
r.Route("/api/orders", func(r chi.Router) { r.Get("/{id}", getOrder) }) // chi
mux.HandleFunc("GET /api/orders/{id}", getOrder)         // Go 1.22 patterns
```

**Where to start:** the "Adding a language" section of the plugin guide. A first version could cover `net/http` and Gin, with the others in follow-ups. Please comment with a plan before starting.

**Done when**
- [ ] Go files are parsed and a `lang-go` plugin declares functions and methods.
- [ ] Routes in the chosen routers are declared as endpoints, with handler links.
- [ ] A detector reads `go.mod`.
- [ ] Snippet tests, a fixture and a golden test.
- [ ] The README support table lists Go and the routers covered.

---

## Language wanted: Swift (URLSession, Alamofire)

**Labels:** `plugin wanted`, `new language`

iOS apps are the missing half of most mobile systems LinkMap maps today.

```swift
let url = URL(string: "\(baseURL)/orders/\(id)")!
let (data, _) = try await URLSession.shared.data(from: url)

AF.request("\(baseURL)/orders", method: .post, parameters: order)
```

**Where to start:** the "Adding a language" section of the plugin guide; `fw-retrofit` and `fw-jvm-http` show how mobile calls are recorded. Detect projects from `Package.swift` or `*.xcodeproj`. Please comment with a plan before starting.

**Done when**
- [ ] Swift files are parsed and a `lang-swift` plugin declares types and functions.
- [ ] `URLSession` and Alamofire calls are recorded with their method and URL, including string interpolation.
- [ ] Snippet tests, a fixture and a golden test.
- [ ] The README support table lists Swift.

---

## Language wanted: Dart and Flutter (http, dio)

**Labels:** `plugin wanted`, `new language`

```dart
final res = await http.get(Uri.parse('$baseUrl/orders/$id'));
final res = await dio.post('/orders', data: order);
```

**Where to start:** the "Adding a language" section of the plugin guide. Detect projects from `pubspec.yaml`. dio's `BaseOptions(baseUrl: …)` should become the call's base. Please comment with a plan before starting.

**Done when**
- [ ] Dart files are parsed and a `lang-dart` plugin declares classes and functions.
- [ ] `http` and dio calls are recorded with their method and URL.
- [ ] Snippet tests, a fixture and a golden test.
- [ ] The README support table lists Dart and Flutter.

---

## Plugin wanted: GraphQL operations to resolvers

**Labels:** `plugin wanted`

Many frontends call one `/graphql` endpoint, so today every query links to the same place. Linking each operation to its resolver would make GraphQL APIs as clear as REST ones.

**What it should read**

- Clients: `gql` tagged templates and `.graphql` files (Apollo, urql, Relay), recording each operation's root fields, such as `query { order(id: 1) { … } }` → `Query.order`.
- Servers: resolver maps (`resolvers = { Query: { order: … } }`), schema-first SDL, and code-first schemas such as NestJS `@Query()` and Strawberry or Graphene in Python.

**Where to start:** this needs a small design decision about how operations are represented: perhaps as endpoints with `method: 'QUERY'`/`'MUTATION'` and the field name as the path. Please comment with a proposal before starting; an ADR will follow.

**Done when**
- [ ] The representation is agreed in this issue and written as an ADR.
- [ ] One client (Apollo) and one server style (resolver maps) are read.
- [ ] Operations link to resolvers in a fixture and golden test.
- [ ] The README support table lists GraphQL.

---

## Plugin wanted: gRPC services from .proto files

**Labels:** `plugin wanted`

**What it should read**

- `.proto` files: each `service` and `rpc` becomes an endpoint, such as `OrderService/GetOrder`.
- Clients calling generated stubs (`client.getOrder(…)` in TypeScript, `stub.GetOrder(…)` in Python, Kotlin and Java), linked to that endpoint.
- Server implementations of the service, as the endpoint's handler.

**Where to start:** `.proto` needs a grammar (one exists for tree-sitter) or a small dedicated parser. Like GraphQL, this needs agreement on how gRPC methods are represented, so please comment with a proposal first.

**Done when**
- [ ] The representation is agreed in this issue and written as an ADR.
- [ ] Services and RPCs are read from `.proto` files.
- [ ] Client calls in at least one language link to them.
- [ ] A fixture and golden test.
- [ ] The README support table lists gRPC.

---

## Plugin wanted: message queues (Kafka, RabbitMQ, SQS)

**Labels:** `plugin wanted`

Services that talk through a queue look unconnected on the map today; they appear only as each one using the same outside service. Linking producers to consumers by topic or queue name would show those flows.

**What it should read**

```ts
await producer.send({ topic: 'order-created', messages: [...] });   // kafkajs
await consumer.subscribe({ topic: 'order-created' });
```

```python
channel.basic_publish(exchange="", routing_key="order-created", body=...)  # pika
@app.task  # Celery tasks are a related case
```

**Where to start:** this adds a new kind of link (producer → topic → consumer), so it needs a design first. Please comment with a proposal covering one library per language to start, and how topics are named and matched. An ADR will follow.

**Done when**
- [ ] The design is agreed in this issue and written as an ADR.
- [ ] Producers and consumers for the first libraries are read, with the topic or queue name.
- [ ] Producers link to consumers across repositories in a fixture and golden test.
- [ ] The map shows these links distinctly from HTTP calls.
