import('file:///C:/Users/manul/AppData/Roaming/GhostMetal/harness/plugins/turn-notify/index.mjs').then((mod) => {
  let handler = null;
  const ctx = {
    on(name, fn) { console.log('registered event:', name); if (name === 'session/event') handler = fn; return () => {}; },
    effect(fn) { fn(); }
  };
  mod.apply(ctx);
  const session = { header: {} };
  handler(session, { type: 'turn/start', data: { turn: 1 } });
  handler(session, { type: 'user/message', data: { source: { kind: 'user' }, role: 'user', content: [{ type: 'text', text: 'привет' }] } });
  handler(session, { type: 'assistant/message', data: { turn: 1, message: { role: 'assistant', content: [{ type: 'text', text: 'Тестовый ответ агента — уведомление должно прийти.' }] } } });
  handler(session, { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } });
  console.log('events fed');
});
