import { useEffect, useState } from 'react';
import { cancelOrder, listOrders } from '../api/orders';

export default function OrderHistory() {
  const [orders, setOrders] = useState([]);
  useEffect(() => {
    listOrders().then((r) => setOrders(r.data));
  }, []);
  return (
    <ul>
      {orders.map((o) => (
        <li key={o.id}>
          {o.id} <button onClick={() => cancelOrder(o.id)}>Cancel</button>
        </li>
      ))}
    </ul>
  );
}
