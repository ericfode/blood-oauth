import assert from "node:assert/strict"
import { setTimeout as sleep } from "node:timers/promises"
import * as oauth from "oauth4webapi"

const base = process.argv[2]
const resource = new URL(`${base}/mcp`)
const redirect = "http://127.0.0.1:9/callback"
const open = { [oauth.allowInsecureRequests]: true }
const auths = { none: () => oauth.None(), client_secret_basic: oauth.ClientSecretBasic, client_secret_post: oauth.ClientSecretPost }
const refusedAs = (code) => (error) => error instanceof oauth.ResponseBodyError && error.error === code
const call = async (token) => (await fetch(resource, { headers: { authorization: `Bearer ${token}` } })).status

const described = await oauth.processResourceDiscoveryResponse(resource, await oauth.resourceDiscoveryRequest(resource, open))
const issuer = new URL(described.authorization_servers[0])
const as = await oauth.processDiscoveryResponse(issuer, await oauth.discoveryRequest(issuer, { algorithm: "oauth2", ...open }))

for (const method of Object.keys(auths)) {
  const metadata = { client_name: `oauth4webapi ${method}`, redirect_uris: [redirect], token_endpoint_auth_method: method }
  const client = await oauth.processDynamicClientRegistrationResponse(await oauth.dynamicClientRegistrationRequest(as, metadata, open))
  const proof = auths[method](client.client_secret)
  const redeem = async (grant, verifier = grant.verifier) =>
    oauth.processAuthorizationCodeResponse(as, client,
      await oauth.authorizationCodeGrantRequest(as, client, proof, grant.answer, redirect, verifier, { additionalParameters: { resource: resource.href }, ...open }))
  const refresh = async (token) =>
    oauth.processRefreshTokenResponse(as, client, await oauth.refreshTokenGrantRequest(as, client, proof, token, open))

  const replayed = await signIn(client)
  const tokens = await redeem(replayed)
  assert.equal(await call(tokens.access_token), 200)
  await assert.rejects(redeem(replayed), refusedAs("invalid_grant"))
  assert.equal(await call(tokens.access_token), 401)

  await assert.rejects(redeem(await signIn(client), oauth.generateRandomCodeVerifier()), refusedAs("invalid_grant"))

  const old = await redeem(await signIn(client))
  const next = await refresh(old.refresh_token)
  assert.equal(await call(old.access_token), 401)
  assert.equal(await call(next.access_token), 200)
  await sleep(1_100)
  await assert.rejects(refresh(old.refresh_token), refusedAs("invalid_grant"))
  assert.equal(await call(next.access_token), 401)
  await assert.rejects(refresh(next.refresh_token), refusedAs("invalid_grant"))

  const ended = await redeem(await signIn(client))
  await oauth.processRevocationResponse(await oauth.revocationRequest(as, client, proof, ended.refresh_token, open))
  assert.equal(await call(ended.access_token), 401)

  const raced = await signIn(client)
  const results = await Promise.allSettled(Array.from({ length: 8 }, () => redeem(raced)))
  assert.ok(results.filter((result) => result.status === "fulfilled").length <= 1)
}
console.log("ok: oauth4webapi, three client kinds: replays, wrong verifier, rotation, revocation and races")

async function signIn(client) {
  const verifier = oauth.generateRandomCodeVerifier()
  const url = new URL(as.authorization_endpoint)
  const state = oauth.generateRandomState()
  url.search = new URLSearchParams({
    client_id: client.client_id,
    redirect_uri: redirect,
    response_type: "code",
    scope: "read",
    state,
    resource: resource.href,
    code_challenge: await oauth.calculatePKCECodeChallenge(verifier),
    code_challenge_method: "S256"
  })
  const back = await fetch(url, { redirect: "manual" })
  assert.equal(back.status, 303)
  return { verifier, answer: oauth.validateAuthResponse(as, client, new URL(back.headers.get("location")), state) }
}
