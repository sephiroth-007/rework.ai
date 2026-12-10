// The user's own Gemini key and model live in this browser only.
const K = 'gemini_api_key', M = 'gemini_model'
export const DEFAULT_MODEL = 'gemini-3.7-flash'
const g = (k) => { try { return localStorage.getItem(k) || '' } catch { return '' } }
const s = (k, v) => { try { localStorage.setItem(k, v.trim()) } catch {} }
export const getKey = () => g(K)
export const saveKey = (v) => s(K, v)
export const clearKey = () => { try { localStorage.removeItem(K) } catch {} }
export const getModel = () => g(M) || DEFAULT_MODEL
export const saveModel = (v) => s(M, v || DEFAULT_MODEL)
