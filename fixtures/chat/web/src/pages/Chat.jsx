import { useEffect, useState } from 'react';
import { fetchStarterQueries, listSessions, sendMessage } from '../api/client';

export function Chat() {
  const [sessions, setSessions] = useState([]);
  useEffect(() => {
    listSessions().then((r) => setSessions(r.data));
    fetchStarterQueries();
  }, []);
  const send = (id, text) => sendMessage(id, text);
  const health = () => fetch('/healthz');
  const track = () => fetch('https://telemetry.example.net/collect', { method: 'POST' });
  return <ul onClick={track}>{sessions.map((s) => <li key={s.id} onClick={() => send(s.id, 'hi')}>{s.title}</li>)}</ul>;
}
