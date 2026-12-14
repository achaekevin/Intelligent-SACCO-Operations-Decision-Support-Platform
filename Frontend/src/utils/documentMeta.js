import { useEffect } from 'react'

const DEFAULT_TITLE = 'Imara SACCO | Management System'
const DEFAULT_DESCRIPTION =
  'Imara SACCO Management System for member savings, cooperative loan workflows, branch ledgers, and institutional financial reporting.'

function upsertMeta(attrName, attrValue, content) {
  if (typeof document === 'undefined' || !content) return
  let el = document.head.querySelector(`meta[${attrName}="${attrValue}"]`)
  if (!el) {
    el = document.createElement('meta')
    el.setAttribute(attrName, attrValue)
    document.head.appendChild(el)
  }
  el.setAttribute('content', content)
}

export function usePublicPageMetadata({ title, description }) {
  useEffect(() => {
    const resolvedTitle = title ? `${title} | Imara SACCO` : DEFAULT_TITLE
    const resolvedDesc = description || DEFAULT_DESCRIPTION
    document.title = resolvedTitle
    upsertMeta('name', 'description', resolvedDesc)
    upsertMeta('property', 'og:title', resolvedTitle)
    upsertMeta('property', 'og:description', resolvedDesc)
    upsertMeta('name', 'twitter:title', resolvedTitle)
    upsertMeta('name', 'twitter:description', resolvedDesc)

    return () => {
      document.title = DEFAULT_TITLE
      upsertMeta('name', 'description', DEFAULT_DESCRIPTION)
      upsertMeta('property', 'og:title', DEFAULT_TITLE)
      upsertMeta('property', 'og:description', DEFAULT_DESCRIPTION)
      upsertMeta('name', 'twitter:title', DEFAULT_TITLE)
      upsertMeta('name', 'twitter:description', DEFAULT_DESCRIPTION)
    }
  }, [title, description])
}
