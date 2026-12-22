package com.example.shop.data

import java.net.HttpURLConnection
import java.net.URL

/** Plain HttpURLConnection, with the base URL injected at runtime. */
class HealthClient(baseUrl: String) {
    private val endpoint = baseUrl.trimEnd('/') + PATH

    fun isUp(): Boolean {
        val connection = (URL(endpoint).openConnection() as HttpURLConnection).apply {
            requestMethod = "GET"
            connectTimeout = 5_000
        }
        return try {
            connection.responseCode == 200
        } finally {
            connection.disconnect()
        }
    }

    private companion object {
        const val PATH = "/health"
    }
}
