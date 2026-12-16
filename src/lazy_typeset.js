import { collectElements, typesetElements } from "./typeset_math.js"

// rootMargin reaches past the window, and scrollMargin past a container that
// scrolls inside the page. A browser without scrollMargin ignores it, and
// typesets an equation of such a container when it becomes visible.
const MARGIN = "1000px 0px"

// Typesets an equation when it comes near the screen. A page with thousands
// of equations is then ready at once, and stays small until it is read.
export function lazyTypesetter({ selector, ...options } = {}) {
  const observer = new IntersectionObserver((entries) => {
    const near = entries.filter((entry) => entry.isIntersecting).map((entry) => entry.target)
    if (near.length === 0) return

    near.forEach((element) => observer.unobserve(element))
    typesetElements(near, options)
  }, { rootMargin: MARGIN, scrollMargin: MARGIN })

  return {
    // Safe to repeat for the same root: observing an element twice does
    // nothing, and a typeset one is skipped when its turn comes.
    watch: (root) => collectElements(root, selector).forEach((element) => observer.observe(element)),
    disconnect: () => observer.disconnect()
  }
}
