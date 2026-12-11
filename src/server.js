import 'dotenv/config';
import crypto from 'node:crypto';
import express from 'express';
import helmet from 'helmet';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { z } from 'zod';
import { authorizationUrl, exchangeCode, apiGet, publishImage } from './instagram.js';
import { saveState, consumeState, saveAccount, getAccount, disconnect } from './store.js';

for (const k of ['PUBLIC_BASE_URL','META_APP_ID','META_APP_SECRET','META_REDIRECT_URI','SESSION_SECRET','TOKEN_ENCRYPTION_KEY','MCP_BEARER_TOKEN']) {
  if (!process.env[k]) console.warn(`Configuration missing: ${k}`);
}
const app = express();
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: '1mb' }));
app.get('/health', (_req,res)=>res.json({ok:true, service:'instagram-automation-mcp'}));
app.get('/auth/instagram', (_req,res)=>{
  const state = crypto.randomBytes(32).toString('hex');
  saveState(state);
  res.redirect(authorizationUrl(state));
});
app.get('/auth/instagram/callback', async (req,res)=>{
  try {
    const {code,state,error,error_description} = req.query;
    if (error) return res.status(400).send(`Instagram authorization failed: ${String(error_description || error)}`);
    if (!code || !state || !consumeState(String(state))) return res.status(400).send('Invalid or expired OAuth state. Please reconnect.');
    const account = await exchangeCode(String(code));
    const kind = String(account.account_type || '').toUpperCase();
    if (!['BUSINESS','CREATOR'].includes(kind)) return res.status(403).send('This Instagram account is not a supported Professional account. Convert it to Business or Creator and reconnect.');
    saveAccount(account);
    res.send(`<!doctype html><html><body><h2>Instagram connected</h2><p>@${String(account.username || '')} (${kind}) is connected. You can close this tab and return to ChatGPT.</p></body></html>`);
  } catch(e) { console.error('OAuth callback error:', e.message); res.status(500).send('Could not complete Instagram connection. Check server logs and Meta app configuration.'); }
});
function requireMcpAuth(req,res,next) {
  const expected = process.env.MCP_BEARER_TOKEN || '';
  const supplied = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!expected || supplied.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(supplied), Buffer.from(expected))) {
    return res.status(401).json({error:'Unauthorized'});
  }
  next();
}
app.post('/disconnect', requireMcpAuth, (_req,res)=>{ disconnect(); res.json({ok:true}); });

function createMcp() {
  const server = new McpServer({ name:'instagram-automation', version:'0.1.0' });
  server.tool('instagram_status', 'Check whether an Instagram Professional account is connected and detect its account type.', {}, async()=>{
    const a=getAccount();
    return {content:[{type:'text',text:JSON.stringify(a ? {connected:true,username:a.username,account_type:a.account_type,ig_user_id:a.ig_user_id} : {connected:false})}]};
  });
  server.tool('instagram_profile', 'Read the connected Instagram professional profile.', {}, async()=>{
    const a=getAccount(); if(!a) throw new Error('Connect Instagram first using the Connect Instagram link.');
    const p=await apiGet('me?fields=user_id,username,account_type,media_count',a.access_token);
    return {content:[{type:'text',text:JSON.stringify(p)}]};
  });
  server.tool('instagram_recent_media', 'Fetch recent media from the connected Instagram account.', {limit:z.number().int().min(1).max(50).default(12)}, async({limit})=>{
    const a=getAccount(); if(!a) throw new Error('Connect Instagram first.');
    const p=await apiGet(`me/media?fields=id,caption,media_type,media_url,permalink,timestamp&limit=${limit}`,a.access_token);
    return {content:[{type:'text',text:JSON.stringify(p)}]};
  });
  server.tool('instagram_publish_image', 'Publish an image post after the user has approved its caption and public image URL.', {image_url:z.string().url(),caption:z.string().max(2200)}, async({image_url,caption})=>{
    const a=getAccount(); if(!a) throw new Error('Connect Instagram first.');
    const result=await publishImage(a.ig_user_id,a.access_token,image_url,caption);
    return {content:[{type:'text',text:JSON.stringify({published:true,...result})}]};
  });
  server.tool('instagram_account_insights', 'Retrieve supported account insights for the connected professional account. Metric availability depends on Meta API eligibility and account data.', {metric:z.string().default('reach'),period:z.enum(['day','week','days_28','lifetime']).default('day')}, async({metric,period})=>{
    const a=getAccount(); if(!a) throw new Error('Connect Instagram first.');
    const p=await apiGet(`${a.ig_user_id}/insights?metric=${encodeURIComponent(metric)}&period=${period}`,a.access_token);
    return {content:[{type:'text',text:JSON.stringify(p)}]};
  });
  return server;
}
app.post('/mcp', requireMcpAuth, async(req,res)=>{
  const server=createMcp();
  const transport=new StreamableHTTPServerTransport({sessionIdGenerator:undefined});
  res.on('close',()=>{transport.close();server.close();});
  try { await server.connect(transport); await transport.handleRequest(req,res,req.body); }
  catch(e) { console.error('MCP request error:',e.message); if(!res.headersSent) res.status(500).json({error:'MCP request failed'}); }
});
const port=Number(process.env.PORT||8080);
app.listen(port,()=>console.log(`Instagram Automation backend listening on ${port}`));
