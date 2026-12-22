import axios from 'axios';

export const api = axios.create({ baseURL: `${import.meta.env.VITE_API_URL}/api/v1` });

export const listSessions = () => api.get('/chat/sessions');
export const sendMessage = (sessionId, text) =>
  api.post(`/chat/${sessionId}/messages`, { text });
export const fetchStarterQueries = () => api.get('/chat/starter-queries');
export const getProfile = () => api.get('/users/me');
export const queryPlan = (body) => api.post('/inference/query', body);
