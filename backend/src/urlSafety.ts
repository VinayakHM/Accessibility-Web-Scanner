import { lookup } from 'node:dns/promises'
import { isIP } from 'node:net'
import ipaddr from 'ipaddr.js'

export class UnsafeUrlError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'UnsafeUrlError'
  }
}

export function normalizeTargetUrl(input: string): URL {
  const trimmed = input.trim()
  if (!trimmed) throw new UnsafeUrlError('Enter a website URL to scan.')

  let url: URL
  try {
    url = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`)
  } catch {
    throw new UnsafeUrlError('Enter a valid website URL, such as https://example.com.')
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new UnsafeUrlError('Only HTTP and HTTPS websites can be scanned.')
  }
  if (url.username || url.password) {
    throw new UnsafeUrlError('URLs containing a username or password cannot be scanned.')
  }
  if (url.port && url.port !== '80' && url.port !== '443') {
    throw new UnsafeUrlError('Only standard HTTP and HTTPS ports can be scanned.')
  }
  if (
    url.hostname === 'localhost'
    || url.hostname.endsWith('.localhost')
    || url.hostname.endsWith('.local')
    || url.hostname.endsWith('.internal')
  ) {
    throw new UnsafeUrlError('Local and internal network addresses cannot be scanned.')
  }

  url.hash = ''
  return url
}

export function isPublicAddress(address: string): boolean {
  try {
    const parsed = ipaddr.process(address)
    return parsed.range() === 'unicast'
  } catch {
    return false
  }
}

export async function assertPublicUrl(input: string | URL): Promise<URL> {
  const url = normalizeTargetUrl(input.toString())
  const addresses = isIP(url.hostname)
    ? [{ address: url.hostname }]
    : await lookup(url.hostname, { all: true, verbatim: true }).catch(() => [])

  if (addresses.length === 0 || addresses.some(({ address }) => !isPublicAddress(address))) {
    throw new UnsafeUrlError('This address does not resolve exclusively to public IP addresses.')
  }

  return url
}
