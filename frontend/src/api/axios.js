import axios from 'axios'

const localApi = 'http://localhost:5000/api'
const envApi = import.meta.env.VITE_API_URL
const API = axios.create({
  baseURL: envApi || (window.location.hostname === 'localhost' ? localApi : 'https://aastu-gate-backend.onrender.com/api'),
  headers: {
    'Content-Type': 'application/json'
  }
});

API.interceptors.request.use((req) => {
  const token = localStorage.getItem('token')
  if (token) {
    req.headers.Authorization = `Bearer ${token}`
  }
  return req
})

export default API