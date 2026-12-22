
# SEP outbound egress policy

SEP-1, SEP-10, and SEP-38 use the shared transport in
`lib/stellar/outboundEgress.ts` for production requests. Public API reads use
persisted data and do not invoke this policy.

## Address policy

The resolver requests both A and AAAA records. Every answer must be a parsed,
globally routable unicast address.

The request is denied when resolution fails, times out, returns no addresses,
returns malformed data, or mixes allowed and disallowed answers.

| Address class | Decision |
| --- | --- |
| Globally routable IPv4 or IPv6 unicast | Allow |
| Unspecified, loopback, link-local, private/unique-local | Deny |
| Carrier-grade NAT and benchmarking | Deny |
| Multicast, documentation, reserved and future-use ranges | Deny |
| IPv4-mapped IPv6 | Classify the embedded IPv4 address |
| NAT64 local-use/well-known, discard-only, Teredo and 6to4 | Deny |
| Any mixed allowed/disallowed DNS answer set | Deny the whole set |

DNS work is limited to one A and one AAAA query and a two-second default DNS
deadline.

A successful decision logs only a bounded hostname, decision, reason, and
answer count. Paths, query strings, headers, credentials, response bodies,
and resolved addresses are not logged.

## Connection fallback

After validating the complete DNS answer set, the transport retains the
approved addresses and pins each connection attempt to one of those addresses.

The transport permits a maximum of three connection attempts.

A subsequent approved address is attempted only when TCP connection
establishment fails before a connection is established.

Fallback is restricted to GET and HEAD requests without a request body.

The transport does not retry:

- HTTP error responses, including 4xx and 5xx responses.
- Errors occurring after TCP connection establishment.
- TLS certificate verification failures after TCP connection establishment.
- POST, PUT, PATCH, DELETE, or other requests containing data.
- Requests whose shared abort signal has already expired.

If all eligible connection attempts fail, the final connection error is
propagated to the caller.

The approved addresses are reused directly. The transport does not perform
another DNS lookup during fallback.

## Timeouts

All connection attempts share the original request's abort signal.

SEP clients provide the overall request deadline. Connection fallback does
not create a new timeout for each address.

Consequently, fallback cannot extend the request beyond the original
deadline.

### Effect on anchor status

Anchor sync separates the two kinds of denial. No request is sent in either.

| Reason | SEP-1 failure code | Anchor status |
| --- | --- | --- |
| `DNS_FAILURE`, `DNS_TIMEOUT`, `NO_ADDRESSES` | `DOMAIN_LOOKUP_FAILURE` | Updated like any other failed sync |
| `DISALLOWED_ADDRESS`, `MIXED_ADDRESSES`, `UNSUPPORTED_RUNTIME` | `EGRESS_POLICY` | Left as it was |

## Request identification

Every outbound request sent through the shared egress transport (SEP-1
`stellar.toml` discovery, SEP-10 authentication, and SEP-38 indicative prices)
includes a fixed `User-Agent` header so anchor operators can identify the
caller:

```text
User-Agent: StellarCore (+https://github.com/Aboyeji-Isaac/StellarCore)
```

The value contains only the project name and its public repository URL. It
includes no version, server, deployment, or personal information, and does not
imitate a browser. Existing request headers (such as `Accept` or
`Authorization`) are preserved alongside it.

## Rebinding and TLS

After validating the complete DNS answer set, the transport supplies each
selected address directly through the HTTPS socket `lookup` callback.

There is no second DNS lookup, so a later DNS change cannot redirect an
individual connection attempt.

The URL hostname remains unchanged and is explicitly used as TLS SNI.
Node's normal CA and hostname verification remain enabled.

Redirects are still disabled by each SEP client.

## Runtime assumptions and residual limits

The production implementation requires the Node.js runtime and its
`https` socket controls.

It deliberately fails closed rather than falling back to the platform
`fetch` implementation when address pinning cannot be guaranteed.

Edge runtimes without equivalent DNS and connection pinning are unsupported.

This application-layer boundary does not replace a deployment egress
firewall.

Operators of self-hosted deployments should also deny private, metadata,
and control-plane destinations at the network layer.

DNS answers can change between separate requests; every request is therefore
resolved, checked, and pinned independently.

Tests use injected synthetic resolvers and transports. They are policy and
transport evidence only and must not be presented as live-anchor
availability evidence.
