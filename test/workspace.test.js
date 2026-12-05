import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Workspace, WorkspaceError } from '../src/tools/workspace.js';

async function novoWorkspace() {
  const dir = mkdtempSync(path.join(tmpdir(), 'prometheus-ws-'));
  const ws = new Workspace(path.join(dir, 'ws'));
  await ws.iniciar();
  return { ws, dir };
}

test('escreve e lê dentro do workspace', async () => {
  const { ws } = await novoWorkspace();
  await ws.escrever('src/ola.js', 'console.log("oi");\n');
  assert.equal(await ws.ler('src/ola.js'), 'console.log("oi");\n');
});

test('recusa caminho com travessia e caminho absoluto', async () => {
  const { ws } = await novoWorkspace();
  await assert.rejects(ws.escrever('../fora.js', 'x'), WorkspaceError);
  await assert.rejects(ws.escrever('src/../../fora.js', 'x'), WorkspaceError);
  await assert.rejects(ws.escrever('/etc/passwd', 'x'), WorkspaceError);
});

test('recusa link simbólico que aponta para fora do workspace', async () => {
  const { ws, dir } = await novoWorkspace();
  const alvo = path.join(dir, 'externo');
  writeFileSync(alvo, 'segredo');
  symlinkSync(alvo, path.join(ws.raiz, 'vazamento.txt'));
  await assert.rejects(ws.escrever('vazamento.txt', 'x'), /link simbólico/);
  await assert.rejects(ws.ler('vazamento.txt'), /link simbólico/);
});

test('recusa conteúdo acima do limite', async () => {
  const { ws } = await novoWorkspace();
  ws.limiteBytes = 10;
  await assert.rejects(ws.escrever('grande.txt', 'x'.repeat(50)), /limite/);
});

test('executa apenas comandos da allowlist', async () => {
  const { ws } = await novoWorkspace();
  await assert.rejects(ws.executar('rm', ['-rf', '.']), /não permitido/);
  await assert.rejects(ws.executar('node-check', ['../../etc/hosts']), WorkspaceError);
});

test('node-check aprova sintaxe válida e reprova inválida', async () => {
  const { ws } = await novoWorkspace();
  await ws.escrever('ok.js', 'export const n = 1;\n');
  await ws.escrever('quebrado.js', 'export const n = ;\n');
  const ok = await ws.executar('node-check', ['ok.js']);
  const ruim = await ws.executar('node-check', ['quebrado.js']);
  assert.equal(ok.codigoSaida, 0);
  assert.notEqual(ruim.codigoSaida, 0);
  assert.ok(ruim.saida.length > 0);
});
