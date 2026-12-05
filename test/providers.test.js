import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { OpenAICompatibleProvider, AnthropicProvider } from '../src/providers/adapters.js';
import { ProviderError } from '../src/providers/base.js';
import { criarProvider } from '../src/providers/registry.js';

function servidor(manipulador) {
  return new Promise((resolve) => {
    const s = http.createServer((req, res) => {
      let corpo = '';
      req.on('data', (d) => { corpo += d; });
      req.on('end', () => manipulador(req, JSON.parse(corpo || '{}'), res, s));
    });
    s.listen(0, '127.0.0.1', () => resolve(s));
  });
}

function url(s) {
  return `http://127.0.0.1:${s.address().port}`;
}

function enviarJson(res, status, obj) {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(obj));
}

test('OpenAI-compatível envia o contrato e lê o texto e o uso', async () => {
  let recebido;
  const s = await servidor((req, corpo, res) => {
    recebido = { auth: req.headers.authorization, corpo };
    enviarJson(res, 200, {
      choices: [{ message: { content: '{"ok":true}' } }],
      usage: { prompt_tokens: 12, completion_tokens: 3 },
    });
  });
  const p = new OpenAICompatibleProvider({ modelo: 'm1', baseUrl: url(s), apiKey: 'chave-teste' });
  const r = await p.completar({ sistema: 'sistema', usuario: 'oi' });
  s.close();
  assert.equal(r.texto, '{"ok":true}');
  assert.equal(r.uso.prompt_tokens, 12);
  assert.equal(recebido.auth, 'Bearer chave-teste');
  assert.equal(recebido.corpo.model, 'm1');
  assert.equal(recebido.corpo.messages[0].role, 'system');
});

test('erro 401 não é repetido', async () => {
  let chamadas = 0;
  const s = await servidor((req, corpo, res) => {
    chamadas += 1;
    enviarJson(res, 401, { error: { message: 'chave inválida' } });
  });
  const p = new OpenAICompatibleProvider({ modelo: 'm', baseUrl: url(s), apiKey: 'x', esperaBaseMs: 1 });
  await assert.rejects(p.completar({ sistema: 's', usuario: 'u' }), (e) => e instanceof ProviderError && e.status === 401 && !e.retryable);
  s.close();
  assert.equal(chamadas, 1);
});

test('erro 503 é repetido e termina com sucesso', async () => {
  let chamadas = 0;
  const s = await servidor((req, corpo, res) => {
    chamadas += 1;
    if (chamadas < 3) return enviarJson(res, 503, { error: 'indisponível' });
    return enviarJson(res, 200, { choices: [{ message: { content: 'pronto' } }] });
  });
  const p = new OpenAICompatibleProvider({ modelo: 'm', baseUrl: url(s), esperaBaseMs: 1 });
  const r = await p.completar({ sistema: 's', usuario: 'u' });
  s.close();
  assert.equal(r.texto, 'pronto');
  assert.equal(chamadas, 3);
});

test('Anthropic usa x-api-key e junta os blocos de texto', async () => {
  let cabecalhos;
  const s = await servidor((req, corpo, res) => {
    cabecalhos = req.headers;
    enviarJson(res, 200, { content: [{ type: 'text', text: 'parte1 ' }, { type: 'text', text: 'parte2' }], usage: { input_tokens: 5, output_tokens: 2 } });
  });
  const p = new AnthropicProvider({ modelo: 'claude-x', apiKey: 'k', baseUrl: url(s) });
  const r = await p.completar({ sistema: 's', usuario: 'u' });
  s.close();
  assert.equal(r.texto, 'parte1 parte2');
  assert.equal(cabecalhos['x-api-key'], 'k');
  assert.equal(cabecalhos['anthropic-version'], '2023-06-01');
});

test('registro exige PROMETHEUS_MODEL e rejeita provider desconhecido', () => {
  assert.throws(() => criarProvider({}), /PROMETHEUS_MODEL/);
  assert.throws(() => criarProvider({ PROMETHEUS_MODEL: 'x', PROMETHEUS_PROVIDER: 'nada' }), /desconhecido/);
});
