import axios from 'axios';
import toast  from 'react-hot-toast';

const api = axios.create({
  baseURL: '/api',
  timeout: 30000
});

api.interceptors.request.use(config => {
  const token = localStorage.getItem('rapidsend_token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  res => res,
  err => {
    if (err.response?.status === 401) {
      localStorage.removeItem('rapidsend_token');
      localStorage.removeItem('rapidsend_user');
      window.location.href = '/login';
      return Promise.reject(err);
    }

    const msg =
      err.response?.data?.error ||
      err.response?.data?.message ||
      'Something went wrong.';

    if      (err.response?.status === 413) toast.error('File too large.');
    else if (err.response?.status === 409) toast.error(msg);
    else if (err.response?.status === 400) toast.error(msg);
    else if (err.response?.status === 429) toast.error('Too many requests.');
    else if (err.response?.status >= 500)  toast.error('Server error.');
    else if (!err.response)                toast.error('Cannot connect to server.');

    return Promise.reject(err);
  }
);

export default api;
