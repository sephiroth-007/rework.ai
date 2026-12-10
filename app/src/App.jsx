import { useEffect, useRef, useState } from 'react'
import { supabase } from './lib/supabase'
import { getKey, saveKey, clearKey } from './lib/key'

function Settings({ onClose }) {
  const [val, setVal] = useState(getKey())
  const [show, setShow] = useState(false)
  return (
    <div className="scrim" onClick={onClose}>
      <div className="glass sheet" onClick={(e) => e.stopPropagation()}>
        <h3>Settings</h3>
        <label>Your Gemini API key</label>
        <div className="row">
          <input type={show ? 'text' : 'password'} value={val} onChange={(e) => setVal(e.target.value)} placeholder="Paste key" />
          <button className="ghost" onClick={() => setShow(!show)}>{show ? 'Hide' : 'Show'}</button>
        </div>
        <p className="muted">Stored only in this browser. Never sent to our database.</p>
        <div className="row">
          <button className="pill" onClick={() => { saveKey(val); onClose() }}>Save</button>
          <button className="ghost" onClick={() => { clearKey(); setVal('') }}>Clear</button>
        </div>
      </div>
    </div>
  )
}

export default function App() {
  const [jobs, setJobs] = useState([])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [settings, setSettings] = useState(false)
  const input = useRef()

  useEffect(() => {
    supabase.from('jobs').select('*').order('created_at', { ascending: false }).limit(10)
      .then(({ data }) => setJobs(data || []))
    const ch = supabase.channel('jobs-live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'jobs' }, (p) => {
        setJobs((prev) => {
          const row = p.new
          if (p.eventType === 'DELETE') return prev.filter((j) => j.id !== p.old.id)
          return [row, ...prev.filter((j) => j.id !== row.id)]
        })
      }).subscribe()
    return () => { supabase.removeChannel(ch) }
  }, [])

  async function upload(file) {
    if (!file) return
    setErr(''); setBusy(true)
    try {
      const path = `${crypto.randomUUID()}/${file.name.replace(/[^\w.\-]/g, '_')}`
      const up = await supabase.storage.from('videos').upload(path, file)
      if (up.error) throw up.error
      const ins = await supabase.from('jobs').insert({ file_path: path, file_name: file.name })
      if (ins.error) throw ins.error
    } catch (e) { setErr(e.message || 'Upload failed') }
    setBusy(false)
  }

  return (
    <>
      <header className="nav glass">
        <b>Blueprint</b>
        <button className="ghost" onClick={() => setSettings(true)}>Settings</button>
      </header>

      <main>
        <section className="hero">
          <p className="tag">See how any AI video was made</p>
          <h1>REVERSE ENGINEER<br />ANY VIDEO</h1>
          <p className="sub">Upload a clip. Get a scene-by-scene blueprint with camera, lighting, style and prompts you can remix.</p>
          <button className="pill" disabled={busy} onClick={() => input.current.click()}>
            <span className="arrow">→</span>{busy ? 'UPLOADING…' : 'UPLOAD VIDEO'}
          </button>
          <input ref={input} type="file" accept="video/*" hidden onChange={(e) => upload(e.target.files[0])} />
          {err && <p className="error">{err}</p>}
        </section>

        <section className="glass list">
          <h3>Recent jobs</h3>
          {jobs.length === 0 && <p className="muted">Nothing yet. Upload a short video to begin.</p>}
          {jobs.map((j) => (
            <div className="job" key={j.id}>
              <span>{j.file_name}</span><em>{j.status}</em>
            </div>
          ))}
        </section>
      </main>
      {settings && <Settings onClose={() => setSettings(false)} />}
    </>
  )
}
