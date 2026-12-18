/** Bind a supervisor-owned peer to one bridge generation, in both directions. */
export function createFinchPeerBindings() {
  const bridges = new Map<string, object>()
  const peers = new WeakMap<object, string>()
  return (peer: object, bridge: string): boolean => {
    if ((bridges.get(bridge) ?? peer) !== peer || (peers.get(peer) ?? bridge) !== bridge) return false
    bridges.set(bridge, peer)
    peers.set(peer, bridge)
    return true
  }
}
