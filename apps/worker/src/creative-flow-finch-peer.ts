/** Bind a supervisor-owned peer to one bridge generation, in both directions. */
export function createFinchPeerBindings() {
  const bridges = new Map<string, object>()
  const peers = new WeakMap<object, string>()
  const canBind = (peer: object, bridge: string) =>
    (bridges.get(bridge) ?? peer) === peer && (peers.get(peer) ?? bridge) === bridge
  const bind = (peer: object, bridge: string): boolean => {
    if (!canBind(peer, bridge)) return false
    bridges.set(bridge, peer)
    peers.set(peer, bridge)
    return true
  }
  return Object.assign(bind, { canBind })
}
