# blood-oauth

[![BloodPkg](https://bloodpkg.org/badge/ericfode/blood-oauth.svg)](https://bloodpkg.org/pkg/ericfode/blood-oauth/)

An OAuth 2.1 authorization server for [Blood](https://github.com/anomalyco/blood), with the sign-in rules of the Model Context Protocol (2026-07-28). Written for Blood 0.0.19.

```sh
blood pkg add github:ericfode/blood-oauth@v0.1.0 --path pkg/oauth
```

`oauth` has `caps: []`. It decides and replies. The caller supplies storage (`oauth.Store`), the time and 32 random bytes for each request.

```blood
let server = oauth.Server {
    issuer: "https://auth.example.test"
    resource: "https://auth.example.test/mcp"
    name: "Example"
    scopes: ["read", "write"]
    default_scopes: ["read"]
}
let fresh = oauth.Fresh.new(now_s, seed)
let reply = server.handle(oauth.Request { method, path, query, authorization, body }, fresh)?
```

| Call | Does |
| --- | --- |
| `server.handle(request, fresh)` | metadata, `/register`, `/token` and `/revoke`; `.None` for any other path |
| `server.authorize(query, now_s)` | checks `/authorize`: `.Consent(ask)`, `.Fetch(document)`, `.Show(problem)` or `.Return(reply)` |
| `server.learn(document, body, max_age_s, now_s)` | keeps a client metadata document that the caller fetched after `.Fetch`; then call `authorize` again |
| `server.approve(ask, subject, scopes, fresh)`, `server.deny(ask)` | the person's answer, as a redirect |
| `server.admit(authorization, needed_scopes, now_s)` | checks an access token: `.Admitted(access)` or `.Refused(reply)` |
| `oauth.store_faults(mark)` | checks a `Store` implementation; an empty list means it keeps the contract |

`oauth_http` joins it to Blood's `http` package and holds the capabilities.

| Call | Does |
| --- | --- |
| `oauth_http.request_of(request)`, `oauth_http.response_of(reply)` | convert between `http` and `oauth` |
| `oauth_http.fresh()` | the clock and 32 random bytes |
| `oauth_http.authorize(server, query)` | `server.authorize`, and it fetches the client's metadata document when one is needed |

Provide `http.ClientFetch(http.ClientFetchConfig.default())` for the fetch. It follows no redirects and refuses plain HTTP and private addresses. `oauth_http` needs these lines in the package that uses it, because `http` reaches the network:

```blood
deps: [
    Dep { name: "oauth_http", caps: [.Clock, .Fs, .Net, .Process, .Random, .Scheduler], source: .Git { url: "https://github.com/ericfode/blood-oauth.git", tag: "v0.1.0", path: "pkg/oauth_http" } }
]
grants: [
    Grant { via: ["oauth_http", "http"], caps: [.Clock, .Fs, .Net, .Process, .Random, .Scheduler] }
    Grant { via: ["oauth_http", "http", "schedule"], caps: [.Clock] }
    Grant { via: ["oauth_http", "http", "tls"], caps: [.Fs] }
    Grant { via: ["oauth_http", "http", "tls.io"], caps: [.Fs, .Net] }
]
```

`oauth_example` is a complete server that approves everybody, for tests only.

## What the caller does

- **Storage.** Implement the seven operations of `oauth.Store`. `replace_grant` must compare the version and write in one step. Several workers may call the store at once. `Client` and `Grant` encode to JSON, and secrets are stored only as SHA-256 hashes. `oauth.Store.Memory` is for tests. Call `forget` now and then.
- **Consent page.** Sign the person in, protect the form against forged requests, and show `client_name` and `redirect_host`. Warn when `only_this_computer` is true. Put `ask.fields` in the form and call `authorize` on them again before `approve`.
- **Failures.** On `StoreError`, log it and send `oauth.unavailable()`.
- **HTTPS** in front of every address.

## Grants

One sign-in is one grant. A code, its access token and its refresh token carry the grant's id. Each refresh replaces both tokens. A used code, or an old refresh token after `life.retry_s`, removes the grant. `protocol_tests.blood` proves this over the real decisions for two competing requests, and shows that seven unsafe variants fail.

`./gate.sh` runs the tests. `./conformance.sh` starts the example server and drives it with the MCP TypeScript SDK and `oauth4webapi` over HTTP. It needs Node.

Not supported: `private_key_jwt`, redirect addresses with an app's own scheme, and more than one resource for each server.

Blood's cryptography has not been audited.

## Status

Early, like Blood itself. It is tested with Blood 0.0.19 and may need changes for later versions. The interface can change between tags, so pin one. No outside party has audited this code or the cryptography under it.

Bug reports are welcome as issues. Include the Blood version and a small example. For a security problem, use "Report a vulnerability" on the Security tab instead.

MIT license, see [LICENSE](LICENSE).

Other libraries in this set:

- [blood-mcp](https://github.com/ericfode/blood-mcp): Model Context Protocol servers and clients
- [blood-passkey](https://github.com/ericfode/blood-passkey): passkey sign-in (WebAuthn)
- [blood-pgkit](https://github.com/ericfode/blood-pgkit): PostgreSQL sessions, transactions with a known outcome, and typed rows
- [blood-workers](https://github.com/ericfode/blood-workers): work in separate processes
- [blood-views](https://github.com/ericfode/blood-views): derived views that update only what changed
- [blood-spacemolt](https://github.com/ericfode/blood-spacemolt): typed client and fake server for the game SpaceMolt
