import { useEffect, useRef } from 'react'
import './landing.css'

// Swap these for real keyframes later: { t: '0:00–0:08', l: 'Wide establishing shot', img: '/k1.webp' }
const SCENES = [
  ['0:00–0:08', 'Wide establishing shot'], ['0:08–0:16', 'Slow push-in, warm key'],
  ['0:16–0:24', 'Handheld close-up'], ['0:24–0:32', 'Low-angle tracking'],
  ['0:32–0:40', 'Over-the-shoulder'], ['0:40–0:48', 'Rim-lit profile'],
  ['0:48–0:56', 'Whip pan to reveal'], ['0:56–1:04', 'Overhead locked-off'],
  ['1:04–1:12', 'Dolly out, soft focus'], ['1:12–1:20', 'Final hero frame'],
]
const N = SCENES.length
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
const smooth = (v, a, b) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t) }

function Frame({ i, className = '', style }) {
  const [t, l] = SCENES[i % N]
  return (
    <div className={`kf ${className}`} style={{ '--h': (350 + (i % 4) * 14) % 360, ...style }}>
      <div className="kf-face"><span>{t}</span><b>{l}</b></div>
      <div className="kf-back" />
    </div>
  )
}

export default function Landing() {
  const root = useRef(), stage = useRef(), ring = useRef(), drag = useRef({ on: false, x: 0, v: 0, hover: false })

  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduced) return // CSS shows the static stacked version
    const st = stage.current, el = root.current
    let ang = 0, raf = 0, visible = true, ticking = false, s2 = false

    const onScroll = () => {
      if (ticking) return
      ticking = true
      requestAnimationFrame(() => {
        ticking = false
        const r = el.getBoundingClientRect()
        const p = clamp(-r.top / Math.max(1, r.height - window.innerHeight))
        const t2 = smooth(p, 0.6, 0.95)
        st.style.setProperty('--ringO', 1 - smooth(p, 0.15, 0.6))
        st.style.setProperty('--ringS', 1 + p * 0.45)
        st.style.setProperty('--t1', 1 - smooth(p, 0.08, 0.38))
        st.style.setProperty('--flank', smooth(p, 0.35, 0.85))
        st.style.setProperty('--sil', smooth(p, 0.45, 0.9))
        st.style.setProperty('--t2', t2)
        const on = t2 > 0.5
        if (on !== s2) { s2 = on; st.dataset.s2 = on ? '1' : '0' }
      })
    }
    const loop = () => {
      const d = drag.current
      if (!d.on) {
        d.v *= 0.94
        ang += d.v + (d.hover ? 0 : 0.07)
      }
      ring.current.style.transform = `rotateY(${ang}deg)`
      raf = visible ? requestAnimationFrame(loop) : 0
    }
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting
      if (visible && !raf) raf = requestAnimationFrame(loop)
    })
    io.observe(el)
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll, { passive: true })
    onScroll()
    raf = requestAnimationFrame(loop)
    return () => { cancelAnimationFrame(raf); io.disconnect(); window.removeEventListener('scroll', onScroll); window.removeEventListener('resize', onScroll) }
  }, [])

  const d = drag.current
  const down = (e) => { d.on = true; d.x = e.clientX; d.v = 0; e.currentTarget.setPointerCapture(e.pointerId) }
  const move = (e) => {
    if (!d.on) return
    const dx = e.clientX - d.x; d.x = e.clientX
    d.v = dx * 0.3 // degrees per frame, carried into inertia on release
    const m = ring.current.style.transform.match(/-?[\d.]+/)
    ring.current.style.transform = `rotateY(${(m ? parseFloat(m[0]) : 0) + dx * 0.3}deg)`
  }
  const up = () => { d.on = false }

  return (
    <section className="land" ref={root} aria-label="Introduction">
      <div className="stage" ref={stage} data-s2="0">
        <div className="glow" aria-hidden="true" />

        <div className="s1">
          <div className="meta"><span>Blueprint</span><span>2026</span><span>Scene-by-scene, inferred</span></div>
          <p className="d1">Every shot,<br />decoded.</p>
          <p className="credit">Built live at Supabase Builder Day, Peshawar</p>
          <p className="accent">It infers the technique. It never claims the original prompt.</p>
        </div>

        <div className="ringwrap" aria-hidden="true"
          onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
          onPointerEnter={(e) => { if (e.pointerType === 'mouse') d.hover = true }} onPointerLeave={() => { d.hover = false }}>
          <div className="tilt"><div className="ring" ref={ring}>
            {SCENES.map((_, i) => <Frame key={i} i={i} className="rc" style={{ '--i': i }} />)}
          </div></div>
        </div>

        <div className="flanks" aria-hidden="true">
          {[0, 1, 2].map((k) => <Frame key={'l' + k} i={k + 1} className="fl" style={{ '--k': k, '--s': -1 }} />)}
          {[0, 1, 2].map((k) => <Frame key={'r' + k} i={k + 5} className="fl" style={{ '--k': k, '--s': 1 }} />)}
        </div>

        <div className="s2 s2a">
          <p className="tag2">See how any AI video was made</p>
          <h1 className="d2">Reverse engineer<br />any video</h1>
        </div>
        <img className="sil" src="/silhouette.webp" width="960" height="1280" alt="" decoding="async" />
        <div className="s2 s2b">
          <p className="sub2">Upload a clip. Get a scene-by-scene blueprint with camera, lighting, style and prompts you can remix.</p>
          <a className="pill cta" href="#upload"><span className="arrow">→</span>UPLOAD VIDEO</a>
        </div>
      </div>
    </section>
  )
}
