package com.example.shop.ui

import androidx.compose.material3.Button
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable

@Composable
fun OrdersScreen(viewModel: OrdersViewModel) {
    Button(onClick = { viewModel.refresh() }) { Text("Refresh") }
    OrderRow(id = "42", onCancel = { viewModel.cancelOrder("42") })
}

@Composable
private fun OrderRow(id: String, onCancel: () -> Unit) {
    Text("Order $id")
}
