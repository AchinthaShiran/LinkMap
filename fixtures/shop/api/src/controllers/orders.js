import { orderService } from '../services/orders.js';

export async function listOrders(_req, res) {
  res.json(await orderService.list());
}
export async function getOrder(req, res) {
  res.json(await orderService.get(req.params.id));
}
export async function createOrder(req, res) {
  res.status(201).json(await orderService.create(req.body));
}
export async function cancelOrder(req, res) {
  await orderService.cancel(req.params.orderId);
  res.status(204).end();
}
