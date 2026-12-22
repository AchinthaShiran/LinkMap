package com.example.shop

import retrofit2.http.GET

interface FakeApi {
    @GET("api/only-in-tests")
    suspend fun ping(): String
}
