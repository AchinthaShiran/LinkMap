package com.example.shop.data

import retrofit2.http.Body
import retrofit2.http.DELETE
import retrofit2.http.GET
import retrofit2.http.HTTP
import retrofit2.http.POST
import retrofit2.http.Path
import retrofit2.http.Url

const val ORDERS = "api/orders"

interface ShopApi {
    @GET(ORDERS)
    suspend fun listOrders(): List<Order>

    @GET("$ORDERS/{id}")
    suspend fun getOrder(@Path("id") id: String): Order

    @POST(ORDERS)
    suspend fun createOrder(@Body order: NewOrder): Order

    @DELETE("api/orders/{orderId}")
    suspend fun cancelOrder(@Path("orderId") orderId: String)

    @GET("/api/products/{id}")
    suspend fun getProduct(@Path("id") id: String): Product

    @HTTP(method = "POST", path = "api/payments/intent", hasBody = true)
    suspend fun createPaymentIntent(@Body body: PaymentRequest): PaymentIntent

    @POST("https://analytics.example.com/v1/events")
    suspend fun track(@Body event: Event)

    @GET
    suspend fun download(@Url url: String): Receipt
}
