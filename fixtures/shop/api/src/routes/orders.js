import { Router } from 'express';
import { cancelOrder, createOrder, getOrder, listOrders } from '../controllers/orders.js';

const router = Router();
router.get('/', listOrders);
router.get('/:id', getOrder);
router.post('/', createOrder);
router.delete('/:orderId', cancelOrder);

export default router;
