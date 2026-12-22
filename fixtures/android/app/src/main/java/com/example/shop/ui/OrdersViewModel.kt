package com.example.shop.ui

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.example.shop.data.OrderRepository
import kotlinx.coroutines.launch

class OrdersViewModel(private val repository: OrderRepository) : ViewModel() {
    fun refresh() {
        viewModelScope.launch { repository.loadOrders() }
    }

    fun cancelOrder(id: String) {
        viewModelScope.launch { repository.cancel(id) }
    }
}
