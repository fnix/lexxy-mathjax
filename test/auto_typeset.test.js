import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { startMathjaxAutoTypeset } from "../src/auto_typeset.js"
import { installFakeMathJax } from "./support/fake_mathjax.js"

function el(tag, latex) {
  const element = document.createElement(tag)
  element.setAttribute("data-latex", latex)
  return element
}

function stubReadyState(value) {
  vi.spyOn(document, "readyState", "get").mockReturnValue(value)
}

describe("startMathjaxAutoTypeset", () => {
  let teardown

  beforeEach(() => {
    document.body.innerHTML = ""
    document.body.append(el("span", "a"))
  })

  afterEach(() => {
    teardown?.()
    teardown = undefined
    vi.restoreAllMocks()
  })

  it("runs exactly one pass on an already-parsed document, not two", async () => {
    stubReadyState("complete")
    const handle = installFakeMathJax()

    teardown = startMathjaxAutoTypeset()
    await Promise.resolve() // let the immediate handler's typesetMath settle
    await new Promise((resolve) => setTimeout(resolve, 0))

    document.dispatchEvent(new window.Event("DOMContentLoaded"))
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(handle.calls).toHaveLength(1)
  })

  it("waits for DOMContentLoaded when the document is still parsing", async () => {
    stubReadyState("loading")
    const handle = installFakeMathJax()

    teardown = startMathjaxAutoTypeset()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(handle.calls).toHaveLength(0)

    document.dispatchEvent(new window.Event("DOMContentLoaded"))
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(handle.calls).toHaveLength(1)
  })

  it("scopes turbo:frame-load to the frame instead of the whole document", async () => {
    stubReadyState("complete")
    const handle = installFakeMathJax()

    const frame = document.createElement("turbo-frame")
    document.body.append(frame)

    teardown = startMathjaxAutoTypeset()
    await new Promise((resolve) => setTimeout(resolve, 0))
    handle.calls.length = 0 // discard the initial full-document pass

    // Content that arrives after the initial pass, as if Turbo had just
    // swapped it in: one equation inside the frame, one outside it.
    const inFrame = el("span", "b")
    frame.append(inFrame)
    document.body.append(el("span", "c"))

    const event = new window.Event("turbo:frame-load", { bubbles: true })
    Object.defineProperty(event, "target", { value: frame })
    document.dispatchEvent(event)
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(handle.calls).toHaveLength(1)
    expect(handle.calls[0].latex).toBe("b")
    expect(inFrame.getAttribute("data-lexxy-math-output")).toBe("chtml")
  })

  it("removes exactly the listeners it registered", async () => {
    stubReadyState("complete")
    const handle = installFakeMathJax()

    teardown = startMathjaxAutoTypeset()
    await new Promise((resolve) => setTimeout(resolve, 0))
    handle.calls.length = 0

    teardown()
    teardown = undefined

    document.dispatchEvent(new window.Event("turbo:load"))
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(handle.calls).toHaveLength(0)
  })
})

describe("startMathjaxAutoTypeset near the screen", () => {
  let teardown, observers

  class FakeIntersectionObserver {
    constructor(callback, options) {
      this.callback = callback
      this.options = options
      this.watched = new Set()
      observers.push(this)
    }

    observe(element) { this.watched.add(element) }
    unobserve(element) { this.watched.delete(element) }
    disconnect() { this.watched.clear() }

    report(elements, isIntersecting) {
      this.callback(elements.map((target) => ({ target, isIntersecting })))
      return new Promise((resolve) => setTimeout(resolve, 0))
    }
  }

  beforeEach(() => {
    observers = []
    document.body.innerHTML = ""
    document.body.append(el("span", "near"), el("div", "far"))
    stubReadyState("complete")
    vi.stubGlobal("IntersectionObserver", FakeIntersectionObserver)
  })

  afterEach(() => {
    teardown?.()
    teardown = undefined
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it("typesets nothing until an equation comes near", async () => {
    const handle = installFakeMathJax()

    teardown = startMathjaxAutoTypeset()
    await observers[0].report([ ...document.body.children ], false)

    expect(observers[0].watched.size).toBe(2)
    expect(handle.calls).toHaveLength(0)
  })

  it("typesets only the equations that came near, and stops watching them", async () => {
    const handle = installFakeMathJax()
    const [ near, far ] = document.body.children

    teardown = startMathjaxAutoTypeset()
    await observers[0].report([ near ], true)

    expect(handle.calls.map((call) => call.latex)).toEqual([ "near" ])
    expect([ ...observers[0].watched ]).toEqual([ far ])
  })

  it("passes the other options on", async () => {
    installFakeMathJax()
    const [ near ] = document.body.children

    teardown = startMathjaxAutoTypeset({ accessible: false })
    await observers[0].report([ near ], true)

    expect(near.hasAttribute("role")).toBe(false)
  })

  it("watches the equations that Turbo adds", () => {
    installFakeMathJax()
    const added = el("span", "added")

    teardown = startMathjaxAutoTypeset()
    document.body.append(added)
    document.dispatchEvent(new window.Event("turbo:render"))

    expect(observers[0].watched.has(added)).toBe(true)
  })

  it("stops watching on teardown", () => {
    installFakeMathJax()

    startMathjaxAutoTypeset()()

    expect(observers[0].watched.size).toBe(0)
  })

  it("typesets everything at once with lazy: false", async () => {
    const handle = installFakeMathJax()

    teardown = startMathjaxAutoTypeset({ lazy: false })
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(observers).toHaveLength(0)
    expect(handle.calls).toHaveLength(2)
  })

  it("typesets everything at once in a browser without IntersectionObserver", async () => {
    vi.unstubAllGlobals()
    const handle = installFakeMathJax()

    teardown = startMathjaxAutoTypeset()
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(handle.calls).toHaveLength(2)
  })
})
