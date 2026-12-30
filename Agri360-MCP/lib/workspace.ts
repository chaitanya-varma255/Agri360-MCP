import {
  audit,
  digest,
  edit,
  Edit,
  PrivateState,
  Store,
  json,
  update,
  view,
  secret,
  readBody,
  validOrigin,
} from './contracts'
import { errorFor, seed } from './geo'
export async function apply(s: PrivateState, op: Edit) {
  let token: string | undefined, selected: string | undefined
  switch (op.action) {
    case 'save': {
      const fail = errorFor(op.points)
      if (fail) return json({ message: fail }, 400)
      const old = s.parcels.find((p) => p.id === op.id)
      if ((op.id && !old) || op.revision !== (old?.revision ?? 0))
        return json({ message: 'This boundary changed. Reopen the editor.' }, 409)
      selected = old?.id ?? 'plot-' + crypto.randomUUID().slice(0, 8)
      const value = {
        id: selected,
        points: op.points,
        name: op.name,
        crop: op.crop,
        revision: op.revision + 1,
      }
      if (old) Object.assign(old, value)
      else s.parcels.push(value)
      break
    }
    case 'tour': {
      const demo = seed()[0],
        existing = s.parcels.find((x) => x.id === 'lam-east')
      if (existing?.revision === 1) selected = existing.id
      else {
        let copy = s.parcels.find((x) => x.id.startsWith('demo-') && x.revision === 1)
        if (!copy) {
          copy = { ...demo, id: 'demo-' + crypto.randomUUID().slice(0, 8), name: 'Lam East · demo' }
          s.parcels.push(copy)
        }
        selected = copy.id
      }
      break
    }
    case 'decision': {
      const plan = s.plans.find((p) => p.id === op.draft)
      if (!plan || plan.status !== 'pending_approval')
        return json({ message: 'Already reviewed or unavailable.' }, 409)
      if (op.approve && plan.revision !== s.parcels.find((p) => p.id === plan.parcel_id)?.revision)
        return json({ message: 'Boundary changed. Reject this plan and request a new one.' }, 409)
      plan.status = op.approve ? 'approved' : 'rejected'
      plan.decided = new Date().toISOString()
      break
    }
    case 'scope':
      s.scopes[op.tool] = op.on
      break
    case 'token':
      token = op.command === 'issue' ? secret() : undefined
      s.tokenHash = token ? await digest(token) : ''
      s.fingerprint = token ? token.slice(-6) : ''
      s.until = token ? Date.now() + 86400000 : 0
  }
  audit(s, op.action, op, 'owner', 'recorded', 'Dashboard')
  return json({ state: view(s), token, selected })
}
export async function workspace(r: Request, store: Store, hosted = false, configuredKey = '') {
  if (!validOrigin(r) || r.headers.get('x-agri-ui') !== '1' || r.headers.has('authorization'))
    return json({ message: 'Dashboard access required.' }, 403)
  const cookie = r.headers.get('cookie')?.match(/(?:^|;\s*)agri_operator=([a-zA-Z0-9_-]+)/)?.[1]
  const owner = hosted ? Boolean(r.headers.get('oai-authenticated-user-id')) : false
  if (hosted && !owner) return json({ message: 'Sign in to the private site.' }, 403)
  if (!hosted && configuredKey && configuredKey.length < 24)
    return json({ message: 'Set AGRI_OWNER_KEY to at least 24 characters.' }, 503)
  const provided = r.headers.get('x-agri-key') || ''
  const cookieHash = cookie ? await digest(cookie) : ''
  const desired = configuredKey ? await digest(configuredKey) : ''
  const loggedIn = (state: PrivateState) =>
    owner || Boolean(cookieHash && cookieHash === (desired || state.ownerHash))
  const { state } = await store.read()
  if (r.method === 'GET') {
    if (loggedIn(state)) return json({ state: view(state) })
    return json({ message: 'Pair this browser to manage the dashboard.' }, 401)
  }
  if (r.method !== 'POST') return json({}, 405)
  let body: unknown
  try {
    body = await readBody(r)
  } catch {
    return json({ message: 'Expected a small JSON request.' }, 400)
  }
  if (!hosted && body && typeof body === 'object' && 'action' in body && body.action === 'pair') {
    const u = new URL(r.url)
    const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname)
    const initial = !configuredKey && !state.ownerHash && loopback
    const key = initial ? secret() : provided
    if (!key || !/^[a-zA-Z0-9_-]{24,180}$/.test(key))
      return json({ message: 'Enter the operator key from the local server.' }, 401)
    const hash = await digest(key)
    return update(store, (s) => {
      if (initial && !s.ownerHash) s.ownerHash = hash
      if (hash !== (desired || s.ownerHash)) return json({ message: 'Invalid operator key.' }, 401)
      const secure = u.protocol === 'https:' ? '; Secure' : ''
      return json({ state: view(s) }, 200, {
        'Set-Cookie':
          'agri_operator=' +
          key +
          '; Path=/api/workspace; HttpOnly; SameSite=Strict; Max-Age=2592000' +
          secure,
      })
    })
  }
  if (!loggedIn(state)) return json({ message: 'Dashboard sign-in required.' }, 401)
  const res = edit.safeParse(body)
  if (!res.success) return json({ message: 'Check the parcel, name and required fields.' }, 400)
  return update(store, (s) => (loggedIn(s) ? apply(s, res.data) : json({}, 403)))
}
