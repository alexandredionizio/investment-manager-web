import { invalidateDashboard } from './dashboardCache'

// The sending channel does not receive its own message. Invalidate locally once, too.
const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('investment-manager:active-cotahist')
const subscribers = new Set<() => void>()

function changed() {
  invalidateDashboard()
  subscribers.forEach(refresh => refresh())
}

if (channel) channel.onmessage = event => { if (event.data === 'changed') changed() }

export function notifyArchiveChange() {
  changed()
  channel?.postMessage('changed')
}

export function onArchiveChange(refresh: () => void) {
  subscribers.add(refresh)
  return () => { subscribers.delete(refresh) }
}
