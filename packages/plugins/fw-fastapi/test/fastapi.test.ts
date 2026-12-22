import { pythonPlugin } from '@linkmap/plugin-lang-python';
import { extractSource } from '@linkmap/plugin-sdk';
import { describe, expect, it } from 'vitest';
import { type FastapiFileInfo, fastapiPlugin } from '../src/index.js';

const run = (source: string) =>
  extractSource({
    source,
    path: 'app/routes/chat.py',
    types: ['fastapi-service'],
    plugins: [pythonPlugin, fastapiPlugin],
  });

describe('fw-fastapi', () => {
  it('declares endpoints with their handlers and router prefixes', async () => {
    const facts = await run(`
from fastapi import APIRouter
from .service import reply
BASE = "/api/v1"
router = APIRouter(prefix=BASE + "/chat", tags=["chat"])

@router.post("/{session_id}/messages", response_model=Out)
async def send_message(session_id: str, body: In):
    return reply(session_id, body)

@router.api_route("/ping", methods=["GET", "HEAD"])
def ping():
    return format_pong()

def format_pong():
    return "pong"
`);
    const endpoints = facts.nodes.filter((n) => n.kind === 'endpoint');
    expect(endpoints.map((n) => n.name)).toEqual(['POST /{session_id}/messages', 'GET /ping']);
    expect(endpoints[0]?.props).toMatchObject({ router: 'router', framework: 'fastapi' });

    const send = facts.nodes.find((n) => n.name === 'send_message')!;
    expect(facts.localEdges).toContainEqual({ src: endpoints[0]!.id, dst: send.id, kind: 'calls' });

    const file = facts.nodes.find((n) => n.kind === 'file')!;
    const info = file.props.fastapi as FastapiFileInfo;
    expect(info.routers).toEqual({ router: '/api/v1/chat' });
    expect(info.imports.reply).toEqual({ module: 'service', level: 1, name: 'reply' });

    // Same-file calls are kept; imported ones are left alone.
    const calls = facts.references.filter((r) => r.type === 'symbol').map((r) => r.name);
    expect(calls).toContain('format_pong');
    expect(calls).not.toContain('reply');
  });

  it('records include_router mounts', async () => {
    const facts = await run(`
from fastapi import FastAPI
from app.routes import chat
from app.routes.users import router as users_router
app = FastAPI()
app.include_router(chat.router)
app.include_router(users_router, prefix="/api/users")
`);
    const info = facts.nodes.find((n) => n.kind === 'file')!.props.fastapi as FastapiFileInfo;
    expect(info.routers).toEqual({ app: '' });
    expect(info.mounts).toEqual([
      { target: 'chat.router', prefix: '', mountedOn: 'app' },
      { target: 'users_router', prefix: '/api/users', mountedOn: 'app' },
    ]);
  });

  it('ignores decorators that are not routes', async () => {
    const facts = await run(`
@app.middleware("http")
async def mw(request, call_next): ...
@lru_cache
def settings(): ...
`);
    expect(facts.nodes.filter((n) => n.kind === 'endpoint')).toEqual([]);
  });

  it('skips routes declared in test files', async () => {
    for (const path of ['app/tests/test_api.py', 'tests/conftest.py', 'app/x_test.py']) {
      const facts = await extractSource({
        source: '@app.get("/boom")\ndef boom(): ...\n',
        path,
        types: ['fastapi-service'],
        plugins: [pythonPlugin, fastapiPlugin],
      });
      expect(facts.nodes.filter((n) => n.kind === 'endpoint')).toEqual([]);
    }
  });
});
