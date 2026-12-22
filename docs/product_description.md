# LinkMap

## See how your software connects, across files, services and repositories.

**LinkMap is a local-first software intelligence platform that helps developers understand how their entire software ecosystem works together.**

It automatically maps relationships between frontend applications, backend services, APIs, databases, shared libraries, external integrations and other software components — even when they are spread across multiple repositories.

Instead of manually navigating codebases, searching for API references or maintaining architecture diagrams, developers can explore their software through one connected, continuously updated view.

LinkMap helps teams understand their architecture, trace how features work, identify dependencies and determine what could be affected before making changes.

---

# 1. The Problem

Modern software systems are rarely contained within a single repository.

A seemingly simple feature may involve multiple frontend applications, backend services, databases, message brokers, shared libraries and external integrations.

Understanding how these components interact often requires developers to manually investigate different repositories and piece together the relationships.

This creates several challenges.

### 1.1 Fragmented architectural knowledge

Developers often understand only the repository or service they currently work on. Understanding the complete application requires navigating multiple projects and finding how they connect.

### 1.2 Unclear change impact

Changing an API, database field or shared component can affect applications and services maintained by other teams. These dependencies are not always immediately visible.

### 1.3 Outdated architecture documentation

Architecture diagrams and technical documentation are frequently maintained manually. As applications evolve, documentation gradually becomes outdated.

### 1.4 Difficult onboarding

New developers need time to understand where features live, how services communicate and how different parts of the application work together.

### 1.5 Hidden dependencies

Connections through configuration, shared databases, event queues and external services are often difficult to discover through traditional code navigation.

### 1.6 Limited visibility across repositories

Existing development tools often provide visibility into individual repositories or specific types of dependencies without presenting the complete software ecosystem as one connected system.

---

# 2. Product Vision

Make every software system understandable through a single, connected and continuously updated map.

LinkMap aims to become a central place where developers can explore, understand and investigate the relationships within their software.

It should help answer questions such as:

- How does this feature work from beginning to end?
- Which frontend screens depend on this API?
- Which services use this database table?
- What happens after a particular event is published?
- What could be affected if I change this component?
- Where is this functionality implemented?
- Which tests should I run after making a change?
- How are our different repositories connected?

LinkMap is not simply a code visualization tool. It is a platform for understanding software relationships and their impact.

---

# 3. Target Users

| User | Primary needs |
|---|---|
| Software Developers | Understand dependencies, trace functionality and navigate unfamiliar codebases. |
| Full-stack Developers | Follow features across frontend and backend applications. |
| Technical Leads | Understand system-wide dependencies and evaluate architectural changes. |
| Software Architects | Explore application structure, service relationships and architectural boundaries. |
| QA Engineers | Identify affected features, components and tests when changes are introduced. |
| New Team Members | Understand how the software works and become productive faster. |
| Platform Engineers | Understand service dependencies and relationships across the engineering ecosystem. |
| Engineering Managers | Gain visibility into application complexity, dependencies and ownership. |

---

# 4. Core Product Features

## 4.1 Unified Workspace

A workspace represents an entire software ecosystem, regardless of how many repositories or applications it contains.

Developers can bring multiple projects together and explore them as one connected system.

### Features

- Create multiple workspaces for different products or applications.
- Add projects from local folders or Git repositories.
- Group repositories by application, team or business domain.
- Automatically identify project types and their relationships.
- Add descriptions and ownership information to projects.
- Import external architecture definitions and API contracts.
- Connect projects maintained by different teams.
- Share workspace architecture information without sharing source code.

### User benefit

Developers no longer need to treat every repository as an isolated project. They can understand how their entire software ecosystem fits together.

## 4.2 Architecture Explorer

The Architecture Explorer is the central visual experience of LinkMap.

It provides an interactive map of the software system, allowing developers to explore relationships from a high-level application view down to individual files and functions.

### What developers can explore

- Applications and repositories.
- Services and modules.
- Files, classes and functions.
- API endpoints.
- Database instances and tables.
- Events, topics and queues.
- Shared libraries.
- External integrations.
- Tests and other supporting components.

### Features

**Progressive exploration**

Developers can start with a high-level system overview and progressively expand applications, services, modules and individual code components.

**Interactive navigation**

Users can zoom, pan, expand, collapse and select components to explore their relationships.

**Relationship visualization**

Different relationship types are clearly represented, including:

- Function calls.
- Imports and dependencies.
- Frontend-to-backend API calls.
- Service-to-service communication.
- Database reads and writes.
- Event publishing and consumption.
- Shared package usage.
- Test coverage relationships.

**Custom views**

Users can filter the architecture by repository, application, programming language, relationship type or confidence level.

**Component details**

Selecting a component opens a contextual view containing its description, source location, dependencies, related components and available evidence.

### User benefit

Developers can visually understand how their software is organized without manually creating or maintaining architecture diagrams.

## 4.3 Cross-Repository Relationship Discovery

One of LinkMap's most important capabilities is discovering connections between independently maintained projects.

It should understand how different applications and services communicate, even when they are written in different languages or maintained in separate repositories.

### Supported relationship categories

**Frontend and backend connections**

Identify which frontend components communicate with which backend endpoints.

**API relationships**

Connect API consumers to their corresponding implementations using endpoint definitions and available contracts.

**GraphQL relationships**

Connect frontend queries and mutations to schemas, resolvers and backend functionality.

**gRPC relationships**

Identify service definitions, clients and corresponding server implementations.

**Event-driven relationships**

Connect event publishers, message topics, queues and consumers.

**Database relationships**

Identify which applications and services access shared databases, tables and collections.

**Shared libraries**

Discover common packages and libraries used by multiple applications.

**Configuration-based relationships**

Identify service connections defined through application configuration and environment variable references.

**External integrations**

Identify connections to third-party services such as payment providers, authentication platforms, email services and external APIs.

### Automatic relationship matching

LinkMap should suggest connections based on available evidence.

When a relationship cannot be confidently identified, users can review possible matches, confirm the correct connection or create a manual relationship.

### User benefit

Developers can understand the complete system rather than only the individual applications they have access to or regularly work on.

## 4.4 Relationship Evidence and Confidence

Trust is essential when exploring automatically discovered dependencies.

Every relationship should explain why LinkMap believes the connection exists.

### Relationship classifications

| Classification | Description |
|---|---|
| Confirmed | Explicitly declared through a contract, workspace configuration or developer confirmation. |
| Detected | Identified directly from source code or project definitions. |
| Observed | Verified through actual runtime activity. |
| Inferred | Suggested based on indirect evidence or matching patterns. |
| Unresolved | A potential connection exists, but its destination cannot be reliably established. |

### Features

- View the source of every relationship.
- Navigate directly to the relevant file and location.
- Understand how a connection was discovered.
- Review alternative relationship matches.
- Confirm or reject suggested relationships.
- Create and maintain manual connections.
- Identify outdated or potentially invalid relationships.
- Track when a relationship was last verified.

### User benefit

Developers can distinguish actual dependencies from assumptions instead of blindly trusting an automatically generated architecture graph.

## 4.5 Universal Search

LinkMap should allow developers to search their entire software ecosystem using technical names or descriptions of functionality.

Search should work across repositories, files, functions, APIs, databases and other connected entities.

### Example searches

- Find the checkout implementation.
- Where is customer authentication handled?
- Which services update inventory?
- Find all consumers of the order creation API.
- Which components use the customer table?
- Where is the payment status calculated?
- Find all applications connected to the notification service.
- Show me the complete order creation flow.

### Features

- Search across all connected repositories.
- Search by component, API, function or database name.
- Search using descriptions of functionality.
- Discover related components.
- Display matching results with their architectural context.
- Navigate directly from results to the architecture graph and source code.

### User benefit

Developers can find functionality without knowing its exact filename, class name or repository.

## 4.6 Feature Journey Mapping

Developers think about software in terms of features and user journeys rather than individual files and functions.

Feature Journey Mapping allows users to understand how a particular product feature works across the entire software ecosystem.

### Example: Customer checkout

A checkout journey could include:

1. Customer opens the checkout screen.
2. Frontend validates the shopping cart.
3. Frontend requests order creation.
4. Backend validates the request.
5. Order service processes the order.
6. Database stores the order.
7. Order service publishes an event.
8. Notification service sends confirmation.
9. Invoice worker generates the invoice.

### Features

- Discover potential end-to-end feature journeys.
- Group related components into named journeys.
- Explore each journey visually.
- Follow the execution path across repositories.
- Identify the services and data involved.
- Add descriptions and notes.
- Save frequently used journeys.
- Identify which journeys could be affected by a change.

### User benefit

Developers can understand how a business feature works from the user's perspective, rather than investigating individual technical components.

## 4.7 Change Impact Analysis

Change Impact Analysis helps developers understand the potential consequences of modifying a component.

When a developer selects a function, API, database table or service, LinkMap identifies the other components that depend on it.

### Upstream impact

Shows everything that depends on the selected component.

Examples:

- Frontend components using an API.
- Services calling another service.
- Workers consuming published events.
- Applications depending on a shared library.
- Tests covering the selected functionality.

### Downstream dependencies

Shows everything the selected component depends on.

Examples:

- Other services.
- Database tables.
- External APIs.
- Shared libraries.
- Configuration values.
- Internal functions.

### End-to-end tracing

Allows users to discover how two components are connected, including all intermediate dependencies.

### Change impact reports

When a component changes, LinkMap generates a report containing:

- Potentially affected applications.
- Related repositories.
- Affected services.
- Dependent API consumers.
- Related database entities.
- Potentially affected features.
- Related tests.
- Unresolved dependencies requiring investigation.

### Impact classification

Results should distinguish between confirmed dependencies, likely impacts and indirect possibilities.

### User benefit

Developers can make more informed decisions before modifying shared functionality and reduce unexpected consequences.

## 4.8 Pull Request and Code Review Intelligence

LinkMap should integrate architectural context into the existing development and review process.

When a pull request is created, LinkMap analyzes the changes and identifies potential effects across the connected software ecosystem.

### Features

- Automatically analyze modified components.
- Identify affected repositories and services.
- Detect API contract changes.
- Identify potentially affected frontend applications.
- Highlight database schema changes.
- Identify related tests.
- Suggest areas requiring additional validation.
- Generate an architectural impact summary.
- Comment on pull requests.
- Compare architectural changes between branches.

### Example review information

A pull request modifying an order API might reveal:

- Two frontend applications consume the modified endpoint.
- One mobile application uses the affected response field.
- One background worker depends on the same order data.
- Three related test suites should be reviewed.

### Architecture rules

Teams can define rules that LinkMap evaluates during code reviews.

Examples:

- Frontend applications must not access databases directly.
- Only approved services can access sensitive data.
- Shared libraries must not depend on application-specific functionality.
- Critical APIs must maintain backward compatibility.
- Circular dependencies should be reviewed.

Teams can configure which findings generate warnings and which should block a merge.

### User benefit

Architecture awareness becomes part of everyday development instead of something developers only investigate when a problem occurs.

## 4.9 Database and Data Relationship Explorer

LinkMap should provide visibility into how applications interact with databases and how information moves through the system.

### Features

- Discover database connections.
- Identify services accessing each database.
- Display tables and collections.
- Identify database readers and writers.
- Connect database entities to application models.
- Explore relationships between database fields and API responses.
- Identify shared database dependencies.
- Highlight potentially affected components when a schema changes.
- Track database migrations and their related dependencies.

### Data lineage

Developers should be able to follow information from its origin to its destination.

For example:

Customer input → Frontend component → API request → Backend service → Database field → Background worker.

### User benefit

Developers can understand where data originates, how it is processed and which components depend on it.

## 4.10 Architecture Health and Quality Insights

LinkMap should help teams identify architectural complexity and potential maintenance problems.

### Features

**Circular dependency detection**

Identify dependency loops between modules, services and applications.

**Unused component discovery**

Highlight potential unused functions, API endpoints, libraries, events and other components.

**Highly connected components**

Identify components with unusually high numbers of dependencies that may require additional architectural attention.

**Architecture boundary monitoring**

Identify dependencies that cross defined application or service boundaries.

**Unresolved relationships**

Highlight potential connections that require investigation.

**Dependency complexity**

Show incoming and outgoing dependencies, cross-service relationships and other indicators of architectural complexity.

**Architecture health overview**

Provide a workspace-level view of architectural warnings and areas requiring attention.

### User benefit

Teams can identify architectural problems earlier and maintain a better understanding of their software as it grows.

## 4.11 Runtime Intelligence

LinkMap should eventually combine its understanding of source code with information from actual application execution.

This allows developers to understand not only what the software appears capable of doing, but also how it behaves during real execution.

### Features

- Display runtime-observed service relationships.
- Follow requests across multiple services.
- Visualize actual execution paths.
- Identify relationships not discovered through source analysis.
- Display execution frequency where available.
- Show observed service interactions.
- Connect execution traces to relevant code components.
- Compare expected architecture with observed behavior.

### User benefit

Developers can compare their intended architecture with actual application behavior and investigate discrepancies.

## 4.12 AI Architecture Assistant

LinkMap should provide an optional AI assistant that uses the discovered architecture and relationships to answer questions about the software system.

The assistant should understand the workspace context and provide answers supported by available evidence.

### Example questions

- Explain how the checkout feature works.
- What happens when an order is created?
- Why does this service depend on the inventory service?
- Which applications are affected by this API change?
- Explain the authentication flow.
- Find the source of this database field.
- Which tests should I run after modifying this service?
- Summarize the architecture of this application.

### Capabilities

**Architecture explanations**

Generate understandable explanations of applications, services and their responsibilities.

**Feature discovery**

Help developers locate where specific functionality is implemented.

**Change assistance**

Explain the potential consequences of proposed changes.

**Documentation generation**

Create architecture documentation based on the current workspace.

**Developer onboarding**

Help new team members understand unfamiliar applications.

**AI coding assistant integration**

Expose LinkMap's architectural knowledge through MCP so compatible coding assistants can query dependencies and system relationships.

### User benefit

Developers can interact with their software architecture conversationally instead of manually navigating the entire graph.

## 4.13 Automatic Documentation

LinkMap should reduce the need to manually maintain architectural documentation.

### Generated documentation

- System architecture overviews.
- Repository descriptions.
- Service dependency maps.
- API relationship documentation.
- Database dependency diagrams.
- Event-driven architecture diagrams.
- Feature execution journeys.
- Application dependency reports.
- Architecture change summaries.

### Features

- Generate documentation from the current architecture.
- Export diagrams as images.
- Export architecture as Mermaid.
- Export graph information as JSON.
- Generate Markdown documentation.
- Compare documentation across architecture snapshots.
- Allow developers to add and maintain manual descriptions.

### User benefit

Architecture documentation stays connected to the actual software rather than becoming a separate maintenance responsibility.

## 4.14 Architecture Snapshots and Branch Comparison

LinkMap should maintain historical representations of the software architecture.

### Features

- Save architecture snapshots.
- Compare different Git branches.
- Compare releases.
- Identify newly introduced dependencies.
- Identify removed relationships.
- Detect newly introduced circular dependencies.
- Compare service boundaries.
- Review historical architecture changes.

### User benefit

Developers and architects can understand how the software architecture evolves over time.

## 4.15 Collaboration and Knowledge Sharing

Although LinkMap is local-first, it should support sharing useful architectural knowledge.

### Features

- Export and import architecture graphs.
- Share selected architecture views.
- Add comments to components and relationships.
- Add architectural explanations and notes.
- Assign repository and service ownership.
- Share feature journeys.
- Record architectural decisions.
- Publish architecture reports.
- Maintain team-approved relationships.

### Architecture decisions

Users should be able to attach explanations to architectural relationships.

For example:

"All payment requests must pass through the payment gateway to ensure centralized authentication, validation and transaction monitoring."

This helps preserve important architectural knowledge beyond what can be inferred from code.

---

# 5. Developer Experience and Usability

LinkMap should be approachable for developers regardless of their familiarity with architecture tools.

## 5.1 Simple onboarding

The initial experience should guide users through a few straightforward steps:

1. Create a workspace.
2. Add one or more repositories.
3. Allow LinkMap to discover project structures and relationships.
4. Review suggested cross-repository connections.
5. Open the architecture explorer.

Users should be able to see their first architecture graph without manually configuring every relationship.

## 5.2 Multiple exploration levels

Users should be able to switch between different levels of architectural detail.

| Level | Information displayed |
|---|---|
| System | Applications, repositories and external services |
| Application | Modules, services and major dependencies |
| Module | Files, components and internal dependencies |
| Code | Classes, functions and individual relationships |
| Execution | Detailed paths through the application |

## 5.3 Contextual component information

Selecting a component should provide relevant information without interrupting the exploration experience.

For example, selecting an API endpoint should show:

- Endpoint name and description.
- Owning application.
- Backend implementation.
- Frontend consumers.
- Related request and response structures.
- Related tests.
- Dependencies.
- Source references.
- Potential change impact.

## 5.4 Quick actions

Developers should have convenient actions depending on the selected component.

Examples:

- Find all callers.
- Find all consumers.
- Find related tests.
- Show upstream dependencies.
- Show downstream dependencies.
- Trace execution.
- Analyze change impact.
- Open source code.
- Add an architectural note.
- Export the selected graph.

## 5.5 Different user experiences

**Simple experience**

For developers who primarily want to navigate and understand their software.

**Advanced experience**

For developers who need detailed dependency analysis, relationship configuration and change-impact investigation.

**Architecture experience**

For technical leads and architects who need system-wide views, architectural rules, service ownership and historical comparisons.

---

# 6. Interfaces and Integrations

LinkMap should support multiple ways of accessing architectural information.

| Interface | Purpose |
|---|---|
| Local web application | Main visual experience for exploring and understanding software. |
| Desktop application | Convenient standalone application for local development workflows. |
| Command-line interface | Quick architecture scans, dependency queries and impact reports. |
| HTTP API | Allow other development tools to access LinkMap. |
| MCP server | Make architectural knowledge available to AI coding assistants. |
| GitHub integration | Provide pull request impact analysis and code review insights. |
| GitLab integration | Support repository and merge request workflows. |
| Editor extensions | Allow developers to explore dependencies from their coding environment. |

---

# 7. Privacy and Security

LinkMap is designed around local-first operation.

Developers should be able to understand their software architecture without uploading their source code to an external platform.

### Product principles

- Source code is processed locally by default.
- No mandatory cloud account.
- No telemetry unless explicitly enabled.
- Sensitive configuration values are not stored.
- Developers control which repositories are included.
- Graph exports can hide internal paths and identifiers.
- AI integrations are optional and explicitly configured.
- Runtime data imports are controlled by the user.
- Workspace access is restricted to configured project locations.

Privacy should remain a fundamental part of the product rather than becoming a premium feature.

---

# 8. Product Roadmap

## Phase 1 — Connected Architecture Explorer

**Goal:** Prove that LinkMap can connect separate repositories and provide a useful architectural view.

Features:

- Workspace management.
- Multiple local repositories.
- Automatic project discovery.
- React and Node.js or Spring Boot support.
- Frontend-to-backend REST relationships.
- API endpoint discovery.
- Architecture explorer.
- Universal search.
- Relationship evidence.
- Manual relationship correction.
- Basic dependency tracing.
- CLI and local web interface.

**Success criteria:**

A developer can connect a realistic frontend and backend project and explore the complete path from a frontend component to its backend implementation.

## Phase 2 — Change Impact Intelligence

**Goal:** Help developers understand the consequences of code changes.

Features:

- Upstream and downstream impact analysis.
- Git branch comparison.
- Architecture snapshots.
- API contract comparison.
- Affected component identification.
- Related test discovery.
- Pull request analysis.
- Architecture warnings.
- Cross-repository impact reports.

**Success criteria:**

A developer can modify a backend API and identify potentially affected frontend applications and other consumers.

## Phase 3 — Expanded Ecosystem Support

**Goal:** Understand more complex software ecosystems.

Features:

- Python and FastAPI.
- Django.
- GraphQL.
- gRPC.
- Database relationship discovery.
- ORM and SQL analysis.
- Kafka.
- RabbitMQ.
- Shared library relationships.
- Configuration-based service discovery.
- Feature journey mapping.

**Success criteria:**

LinkMap can represent a multi-language, multi-service application with database and event-driven relationships.

## Phase 4 — AI and Runtime Intelligence

**Goal:** Make software architecture conversational and connect static architecture with actual application behavior.

Features:

- AI architecture assistant.
- MCP integration.
- Architecture documentation generation.
- OpenTelemetry integration.
- Runtime execution paths.
- Observed relationship discovery.
- AI-assisted relationship suggestions.
- Natural-language architecture search.

**Success criteria:**

Developers and AI coding assistants can query LinkMap to understand an unfamiliar software system using evidence-backed architectural information.

## Phase 5 — Developer Ecosystem

**Goal:** Establish LinkMap as an extensible open-source software intelligence platform.

Features:

- VS Code extension.
- JetBrains integration.
- Extended plugin ecosystem.
- Advanced architecture policies.
- Deployment topology.
- Team collaboration.
- Advanced architecture reporting.
- Multi-workspace management.
- Additional runtime integrations.

**Success criteria:**

Developers can integrate LinkMap into different development environments and use it across independently maintained software projects.

## Phase 6 — Hosted and Team Deployments

**Goal:** Let a team run one shared LinkMap instead of each developer running their own copy.

Features:

- Hosted web app, served from a server rather than each developer's computer.
- Multi-tenant workspaces: organisations, members and roles, with each tenant's maps, memory and secrets kept apart.
- Sign-in through an identity provider (OIDC or SAML) alongside local accounts.
- Pluggable storage. SQLite stays the default for local use; PostgreSQL first for hosted use, then other databases through the same `GraphRepository` and `NoteStore` interfaces.
- Scanning repositories from Git hosts (GitHub, GitLab, Bitbucket) instead of local folders, with scheduled or webhook-triggered rescans.
- Remote MCP access, so agents connect to the shared instance with a per-user key.
- Secrets in a managed store (cloud KMS or Vault) instead of a local file.

**Success criteria:**

A team deploys one LinkMap instance, connects its repositories from a Git host, and every member and their agents use the same map and memory without any of their data being visible to another tenant.

---

# 9. Success Metrics

LinkMap should measure its success through practical developer outcomes.

| Metric | What it measures |
|---|---|
| Time to first graph | How quickly users understand their first workspace. |
| Relationship accuracy | How reliably LinkMap identifies actual dependencies. |
| Relationship coverage | How much of the known architecture is represented. |
| Unresolved relationship rate | How many potential connections require investigation. |
| Impact accuracy | How reliably affected components are identified. |
| Incremental update time | How quickly the architecture reflects source changes. |
| Onboarding effectiveness | Whether new developers understand unfamiliar applications faster. |
| Feature discovery time | How quickly developers locate functionality across repositories. |
| Continued usage | Whether developers regularly use LinkMap in their workflow. |
| Pull request adoption | Whether teams continue using architecture impact reports. |

The most important measures are accuracy, coverage and usefulness. A large graph is not valuable if developers cannot trust it.

---

# 10. Open-Source Strategy

LinkMap will be developed as an open-source project.

### Licensing

Apache License 2.0 or MIT.

### Community contributions

The project should encourage contributions in:

- Programming language support.
- Framework relationship discovery.
- API and contract integrations.
- Database relationship discovery.
- Messaging integrations.
- Graph exploration and visualization.
- Developer tool integrations.
- Documentation and sample projects.

### Community resources

- Public source repository.
- Getting-started documentation.
- Contribution guidelines.
- Plugin development guide.
- Sample multi-repository applications.
- Public accuracy benchmarks.
- Feature requests and roadmap.
- Community discussions.

---

# 11. Product Differentiation

LinkMap is designed to bring several areas of software intelligence into one connected experience.

| Traditional developer tools | LinkMap |
|---|---|
| Navigate individual repositories | Explore entire software ecosystems |
| Search for individual code references | Discover relationships across applications |
| Maintain architecture diagrams manually | Keep architecture maps synchronized with code |
| Investigate change impact manually | Generate cross-repository impact reports |
| Understand APIs independently | Connect API consumers to implementations |
| Investigate services individually | Follow end-to-end feature journeys |
| Review code changes in isolation | Understand architectural consequences |
| Read documentation to understand a system | Explore relationships and evidence directly |
| Use AI without complete architectural context | Give AI assistants access to a structured software map |

LinkMap is not intended to replace IDEs, code search platforms, observability tools or API documentation tools.

It brings their architectural context together into a connected experience.

---

# 12. Product Principles

The following principles should guide product decisions and feature development.

### 1. Understandability over complexity

Developers should be able to understand their software without needing to become experts in architecture analysis.

### 2. Trust over assumptions

Every automatically discovered relationship should have supporting evidence and a clear confidence classification.

### 3. Cross-repository by design

LinkMap should treat multiple repositories as parts of one software ecosystem, not as unrelated projects.

### 4. Local-first privacy

Developers should remain in control of their source code and architectural information.

### 5. Continuously updated knowledge

The architecture should evolve alongside the software rather than becoming another manually maintained document.

### 6. Useful for humans and AI

The same architectural knowledge should support visual exploration, automated analysis and AI-assisted development.

### 7. Progressive complexity

Simple tasks should remain simple, while advanced architectural capabilities should be available when needed.

---

# 13. Final Product Description

**LinkMap is a local-first software intelligence platform that maps how your entire software ecosystem connects.**

From frontend components and backend APIs to databases, message queues and external services, LinkMap brings distributed software relationships into one continuously updated architecture map.

Developers can explore how features work, trace dependencies across repositories, understand data relationships and identify what could be affected by a change.

With architecture exploration, change-impact analysis, automated documentation, runtime intelligence and AI integrations, LinkMap helps engineering teams spend less time investigating how their software works and more time building and improving it.

**See the connections. Understand the impact. Build with confidence.**