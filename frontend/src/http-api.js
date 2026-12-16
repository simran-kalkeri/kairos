export const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:5000').replace(/\/$/, '');

export class ApiError extends Error {}

async function request(path, { method = 'GET', body } = {}) {
  let res;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(`Can't reach the Kairos API at ${API_URL}. Is the backend running?`);
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(data?.error || `Request failed (${res.status})`);
  return data;
}

export const api = {
  listTasks: () => request('/tasks'),
  createTask: (fields) => request('/tasks', { method: 'POST', body: fields }),
  updateTask: (id, fields) => request(`/tasks/${id}`, { method: 'PUT', body: fields }),
  deleteTask: (id) => request(`/tasks/${id}`, { method: 'DELETE' }),
  logTime: (id, minutes) => request(`/tasks/${id}/sessions`, { method: 'POST', body: { minutes } }),
  timer: () => request('/timer'),
  startTimer: (taskId) => request('/timer/start', { method: 'POST', body: { taskId } }),
  stopTimer: () => request('/timer/stop', { method: 'POST' }),
  plan: () => request('/plan'),
  commitPlan: () => request('/plan/commit', { method: 'POST' }),
  insights: () => request('/insights'),
  settings: () => request('/settings'),
  saveSettings: (settings) => request('/settings', { method: 'PUT', body: settings }),
};
