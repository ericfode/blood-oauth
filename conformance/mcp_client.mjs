import assert from "node:assert/strict"
import { auth, extractWWWAuthenticateParams } from "@modelcontextprotocol/client"

const base = process.argv[2]
const resource = `${base}/mcp`
const redirectUrl = "http://127.0.0.1:9/callback"
const kept = {}
const provider = {
  redirectUrl,
  clientMetadata: {
    client_name: "MCP TypeScript SDK",
    redirect_uris: [redirectUrl],
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
    token_endpoint_auth_method: "none"
  },
  state: () => "a state",
  clientInformation: () => kept.client,
  saveClientInformation: (client) => { kept.client = client },
  tokens: () => kept.tokens,
  saveTokens: (tokens) => { kept.tokens = tokens },
  redirectToAuthorization: (url) => { kept.url = url },
  saveCodeVerifier: (verifier) => { kept.verifier = verifier },
  codeVerifier: () => kept.verifier,
  discoveryState: () => kept.discovery,
  saveDiscoveryState: (state) => { kept.discovery = state }
}
const call = (token) => fetch(resource, token ? { headers: { authorization: `Bearer ${token}` } } : {})

const challenge = await call()
assert.equal(challenge.status, 401)
const { resourceMetadataUrl, scope } = extractWWWAuthenticateParams(challenge)
assert.equal(resourceMetadataUrl.href, `${base}/.well-known/oauth-protected-resource/mcp`)

assert.equal(await auth(provider, { serverUrl: resource, resourceMetadataUrl, scope }), "REDIRECT")
assert.equal(kept.url.searchParams.get("resource"), resource)
const back = await fetch(kept.url, { redirect: "manual" })
assert.equal(back.status, 303)
const answer = new URL(back.headers.get("location")).searchParams
assert.equal(answer.get("state"), "a state")
const finish = { serverUrl: resource, resourceMetadataUrl, authorizationCode: answer.get("code"), iss: answer.get("iss") }
assert.equal(await auth(provider, finish), "AUTHORIZED")

const first = kept.tokens
assert.equal((await call(first.access_token)).status, 200)
assert.equal(await auth(provider, { serverUrl: resource, resourceMetadataUrl }), "AUTHORIZED")
const second = kept.tokens
assert.notEqual(second.access_token, first.access_token)
assert.notEqual(second.refresh_token, first.refresh_token)
assert.equal((await call(first.access_token)).status, 401)
assert.equal((await call(second.access_token)).status, 200)
console.log("ok: MCP TypeScript SDK signs in, calls and refreshes")
