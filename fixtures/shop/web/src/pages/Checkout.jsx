import { useState } from 'react';
import { createOrder } from '../api/orders';
import { CartSummary } from '../components/CartSummary';

export function Checkout({ cart }) {
  const [status, setStatus] = useState('idle');

  async function pay() {
    const order = await createOrder({ items: cart.items });
    const res = await fetch('/api/payments/intent', {
      method: 'POST',
      body: JSON.stringify({ orderId: order.id }),
    });
    setStatus(res.ok ? 'paid' : 'failed');
  }

  return (
    <div>
      <CartSummary cart={cart} />
      <button onClick={pay}>Pay ({status})</button>
    </div>
  );
}
