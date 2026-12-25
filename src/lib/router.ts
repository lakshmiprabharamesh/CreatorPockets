import { useCallback, useEffect, useState } from 'react'

export type Route =
  | { kind: 'home' }
  | { kind: 'utility'; slug: string }

export function parseRoute(pathname: string): Route {
  const normalized = pathname.replace(/\/+$/, '') || '/'
  if (normalized.startsWith('/tools/')) {
    const slug = normalized.slice('/tools/'.length).trim()
    if (slug.length > 0 && !slug.includes('/')) {
      return { kind: 'utility', slug }
    }
  }
  return { kind: 'home' }
}

export function useSpaRoute() {
  const [route, setRoute] = useState<Route>(() =>
    parseRoute(window.location.pathname),
  )

  useEffect(() => {
    const onPopState = () => {
      setRoute(parseRoute(window.location.pathname))
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  const navigate = useCallback((to: string) => {
    const url = new URL(to, window.location.origin)
    if (
      url.pathname === window.location.pathname &&
      url.hash === window.location.hash
    ) {
      if (url.hash) {
        const el = document.getElementById(url.hash.slice(1))
        el?.scrollIntoView({ behavior: 'smooth' })
      }
      return
    }

    window.history.pushState({}, '', `${url.pathname}${url.hash}`)
    setRoute(parseRoute(url.pathname))

    if (url.hash) {
      window.requestAnimationFrame(() => {
        document.getElementById(url.hash.slice(1))?.scrollIntoView({
          behavior: 'smooth',
        })
      })
    } else {
      window.scrollTo({ top: 0, behavior: 'auto' })
    }
  }, [])

  return { route, navigate }
}
