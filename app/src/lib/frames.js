import { supabase } from './supabase'

// Grabs a real frame from the uploaded video at the start of each scene, in the browser (no image model needed).
export async function extractFrames(file, jobId, scenes) {
  const url = URL.createObjectURL(file)
  const v = document.createElement('video')
  v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = url
  try {
    await new Promise((res, rej) => { v.onloadeddata = res; v.onerror = () => rej(new Error('Could not read the video for frames')) })
    const w = Math.min(960, v.videoWidth || 960)
    const h = Math.round((w * (v.videoHeight || 540)) / (v.videoWidth || 960))
    const c = document.createElement('canvas'); c.width = w; c.height = h
    const ctx = c.getContext('2d')
    for (const s of scenes) {
      const last = Math.max(v.duration - 0.05, 0)
      const t = Math.min(Math.max((s.start_s || 0) + 0.25, 0), Math.max((s.end_s || last) - 0.05, 0), last)
      await new Promise((r) => { v.onseeked = r; v.currentTime = t; setTimeout(r, 2500) })
      ctx.drawImage(v, 0, 0, w, h)
      const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.82))
      if (!blob) continue
      const path = `${jobId}/${s.id}.jpg`
      const up = await supabase.storage.from('keyframes').upload(path, blob, { contentType: 'image/jpeg', upsert: true })
      if (!up.error) await supabase.from('scenes').update({ keyframe_path: path }).eq('id', s.id)
    }
  } finally { URL.revokeObjectURL(url) }
}
