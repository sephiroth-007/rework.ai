// The user's own Gemini key lives in this browser only. Never commit or store it server-side.
const K = 'gemini_api_key'
export const getKey = () => { try { return localStorage.getItem(K) || '' } catch { return '' } }
export const saveKey = (v) => { try { localStorage.setItem(K, v.trim()) } catch {} }
export const clearKey = () => { try { localStorage.removeItem(K) } catch {} }
