# SDE — jvm-http

Built (branch feat/jvm-http), see ADR-0008:

- plugin-sdk: `java` language, `jvm-eval` (collectUrlValues, evaluateUrl, callName/callReceiver/callArguments for both languages).
- plugin-lang-java; plugin-fw-jvm-http (HttpURLConnection, OkHttp, Ktor); fw-retrofit v2 (Java, relative paths, baseUrl paths); linker applies a single Retrofit base path per project.
- Detector: `jvm` for Gradle/Maven. Web describes Android apps once; a JVM-only repo shows "Kotlin or Java client".
- Fixture android: +HealthClient.kt (HttpURLConnection), PaymentsClient.java (OkHttp), ProductClient.kt (Ktor); 10 HTTP links, 2 unresolved.
- smoke-cli runs with a temporary LINKMAP_HOME (it used to add "smoke" workspaces to the real list; two leftovers were removed).
  Acceptance: SpendWise + skill-up-app-backend (read-only, temp registry): 1 detected link (POST /api/v1/spendwise/parsers/generate), the only API call in SpendWise; the Google Drive call is external.
