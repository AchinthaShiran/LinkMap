package com.example.shop.data

class OrderRepository(private val api: ShopApi) {
    suspend fun loadOrders(): List<Order> = api.listOrders()

    suspend fun loadOrder(id: String): Order = api.getOrder(id)

    suspend fun placeOrder(order: NewOrder): Order {
        val created = api.createOrder(order)
        api.createPaymentIntent(PaymentRequest(created.id))
        api.track(Event("order_placed"))
        return created
    }

    suspend fun cancel(id: String) = api.cancelOrder(id)
}
