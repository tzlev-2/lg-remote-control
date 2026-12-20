# wake-on-lan

Wake-on-LAN packet construction and IPv4 neighbor utilities.

## IPv4 neighbors

- `parseMac(text, ip)` extracts the MAC address for the given IP from `arp` or `ip neigh` output. It returns an uppercase, colon-separated address or `undefined`.
- `localNetworks()` lists the host's IPv4 interfaces marked as non-internal, with their addresses and netmasks.
- `networkFor(ip, networks)` returns the first matching interface or `undefined`.
- `broadcastFor(ip, networks)` returns the broadcast address for that interface or `undefined`.
- `await readMac(ip)` looks up an IPv4 neighbor using `arp -a` on Windows or `ip neigh show` on systems with the `ip` utility. It returns `undefined` when no matching MAC is available.

## Waiting for a device

`await waitAwake(ip, timeoutMs, options?)` probes immediately. After a failed probe, it pauses for one second before retrying if time remains. It returns `true` when the device responds and `false` when the timeout expires or cancellation is observed. Pass an `AbortSignal` as `options.signal`. If a probe or delay is already in progress, cancellation takes effect when that operation returns. The optional `options.isAwake` and `options.sleep` callbacks supply the probe and delay in tests or other environments. The defaults use the host's ping utility and a timer.
