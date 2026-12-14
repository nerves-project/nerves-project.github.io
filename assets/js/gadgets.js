// Gadgets (layouts/_shortcodes/gadget.html): each loads its module, and its stylesheet if it
// has one, when it comes near the screen, then mounts into its figure. Until then, and if it
// fails, the figure shows its fallback.
export function initGadgets() {
  const figures = document.querySelectorAll('[data-gadget]')
  if (!figures.length) return
  bleeds()
  if (!('IntersectionObserver' in window)) {
    figures.forEach(start)
    return
  }
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue
      io.unobserve(e.target)
      start(e.target)
    }
  }, { rootMargin: '600px 0px' })
  figures.forEach((f) => io.observe(f))
}

async function start(figure) {
  const { gadget, gadgetSrc, gadgetCss, gadgetFiles, gadgetParams } = figure.dataset
  figure.classList.add('is-loading')
  try {
    if (gadgetCss) await stylesheet(gadgetCss)
    const mod = await import(gadgetSrc)
    const mount = mod.mount || mod.default
    await mount(figure, {
      stage: figure.querySelector('.gadget__stage'),
      files: gadgetFiles ? JSON.parse(gadgetFiles) : {},
      params: gadgetParams ? JSON.parse(gadgetParams) : {},
    })
    figure.classList.add('is-ready')
  } catch (err) {
    figure.classList.add('is-failed')
    console.error(`gadget ${gadget}:`, err)
  } finally {
    figure.classList.remove('is-loading')
  }
}

// One <link> per stylesheet, however many figures use it.
const sheets = new Map()
function stylesheet(href) {
  if (!sheets.has(href)) {
    sheets.set(href, new Promise((resolve, reject) => {
      const link = document.createElement('link')
      link.rel = 'stylesheet'
      link.href = href
      link.onload = resolve
      link.onerror = () => reject(new Error(`stylesheet ${href} did not load`))
      document.head.append(link)
    }))
  }
  return sheets.get(href)
}

// place="bleed": how far each such gadget's stage reaches past its column to the right edge of
// the window (the scrollbar left out), for _gadgets.scss; and to the left edge too, when only
// the page's margin is beside the column (one column, on a phone or tablet).
function bleeds() {
  const figures = document.querySelectorAll('.gadget--bleed')
  if (!figures.length) return
  const measure = () => {
    const edge = document.documentElement.clientWidth
    for (const f of figures) {
      const r = f.getBoundingClientRect()
      f.style.setProperty('--gadget-bleed-right', `${Math.max(0, edge - r.right)}px`)
      f.style.setProperty('--gadget-bleed-left', `${r.left < 120 ? Math.max(0, r.left) : 0}px`)
    }
  }
  measure()
  let queued = false
  addEventListener('resize', () => {
    if (queued) return
    queued = true
    requestAnimationFrame(() => { queued = false; measure() })
  })
}
