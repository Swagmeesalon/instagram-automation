const graphVersion = process.env.GRAPH_API_VERSION || 'v27.0';
const graph = `https://graph.instagram.com/${graphVersion}`;

async function request(url, options = {}) {
  const res = await fetch(url, options);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error?.message || data?.message || `Meta API error (${res.status})`);
  return data;
}
export function authorizationUrl(state) {
  const u = new URL('https://www.instagram.com/oauth/authorize');
  u.search = new URLSearchParams({
    client_id: process.env.META_APP_ID,
    redirect_uri: process.env.META_REDIRECT_URI,
    response_type: 'code',
    scope: process.env.IG_SCOPES || 'instagram_business_basic,instagram_business_content_publish,instagram_business_manage_insights',
    state
  }).toString();
  return u.toString();
}
export async function exchangeCode(code) {
  const form = new URLSearchParams({
    client_id: process.env.META_APP_ID,
    client_secret: process.env.META_APP_SECRET,
    grant_type: 'authorization_code',
    redirect_uri: process.env.META_REDIRECT_URI,
    code
  });
  const short = await request('https://api.instagram.com/oauth/access_token', { method: 'POST', body: form });
  const longUrl = new URL(`${graph}/access_token`);
  longUrl.search = new URLSearchParams({
    grant_type: 'ig_exchange_token', client_secret: process.env.META_APP_SECRET,
    access_token: short.access_token
  }).toString();
  const long = await request(longUrl);
  const token = long.access_token || short.access_token;
  const profile = await request(`${graph}/me?${new URLSearchParams({ fields: 'user_id,username,account_type', access_token: token })}`);
  return {
    ig_user_id: String(profile.user_id || short.user_id), username: profile.username,
    account_type: profile.account_type, access_token: token,
    token_expires_at: long.expires_in ? Date.now() + long.expires_in * 1000 : null
  };
}
export async function apiGet(path, token) {
  const u = new URL(`${graph}/${path.replace(/^\//, '')}`);
  u.searchParams.set('access_token', token);
  return request(u);
}
export async function publishImage(igUserId, token, imageUrl, caption) {
  const create = await request(`${graph}/${igUserId}/media`, {
    method: 'POST', headers: {'content-type':'application/x-www-form-urlencoded'},
    body: new URLSearchParams({ image_url: imageUrl, caption, access_token: token })
  });
  return request(`${graph}/${igUserId}/media_publish`, {
    method: 'POST', headers: {'content-type':'application/x-www-form-urlencoded'},
    body: new URLSearchParams({ creation_id: create.id, access_token: token })
  });
}
