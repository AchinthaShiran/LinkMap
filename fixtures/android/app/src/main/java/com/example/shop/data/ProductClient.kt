package com.example.shop.data

import io.ktor.client.HttpClient
import io.ktor.client.request.get
import io.ktor.client.request.request
import io.ktor.http.HttpMethod

/** Ktor client. */
class ProductClient(private val client: HttpClient, private val baseUrl: String) {
    suspend fun product(id: String) = client.get("$baseUrl/api/products/$id")

    suspend fun removeOrder(orderId: String) =
        client.request("$baseUrl/api/orders/$orderId") { method = HttpMethod.Delete }

    fun cacheKey(map: Map<String, String>) = map.get("/not/a/request")
}
