// No portfolio data travels between tabs. Each page re-queries its own authorized scope.
const channel = 'investment-manager:active-cotahist'

export function notifyArchiveChange() {
  if (typeof BroadcastChannel === 'undefined') return
  const sender = new BroadcastChannel(channel)
  sender.postMessage('changed')
  sender.close()
}

export function onArchiveChange(refresh: () => void) {
  if (typeof BroadcastChannel === 'undefined') return () => {}
  const listener = new BroadcastChannel(channel)
  listener.onmessage = event => { if (event.data === 'changed') refresh() }
  return () => listener.close()
}
