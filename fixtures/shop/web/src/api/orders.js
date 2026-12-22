import axios from 'axios';

const api = axios.create({ baseURL: `${import.meta.env.VITE_API_URL}/api` });

export const listOrders = () => api.get('/orders');
export const getOrder = (id) => api.get(`/orders/${id}`);
export const createOrder = (body) => api.post('/orders', body);
export const cancelOrder = (id) => api.delete('/orders/' + id);
