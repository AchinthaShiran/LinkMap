# Android fixture

A small Android app (Kotlin and Java; Retrofit, HttpURLConnection, OkHttp and Ktor) that talks to the Express API in `fixtures/shop/api`.
`expected-links.json` lists every HTTP link LinkMap must find, and nothing else.
The analytics call goes to an outside service and the refund call has no endpoint; both must stay unresolved. The test file must be ignored.
