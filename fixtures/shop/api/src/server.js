const express = require('express');
const payments = require('./routes/payments');
import orders from './routes/orders.js';
import { getProduct } from './controllers/products.js';

const app = express();
app.use(express.json());
app.use('/api/orders', orders);
app.use('/api/payments', payments);
app.get('/api/products/:id', getProduct);
app.get('/health', (_req, res) => res.send('ok'));

app.listen(process.env.PORT ?? 3000);
