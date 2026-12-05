import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Workspace } from '../src/tools/workspace.js';
import { VerificationEngine } from '../src/verification/engine.js';
import { SqliteStore } from '../src/memory/store.js';
import { MemoryService } from '../src/memory/index.js';

async function ambiente() {
  const dir = mkdtempSync(path.join(tmpdir(), 'prometheus-ver-'));
  const ws = await new Workspace(path.join(dir, 'ws')).iniciar();
  const memory = new MemoryService(new SqliteStore(':memory:'));
  const motor = new VerificationEngine({ workspace: ws, memory });
  return { ws, memory, motor };
}

test('aprova arquivos existentes com sintaxe válida e registra evidências', async () => {
  const { ws, motor, memory } = await ambiente();
  await ws.escrever('a.js', 'export const x = 1;\n');
  const taskId = memory.criarTarefa('teste');
  const v = await motor.verificar({ taskId, arquivos: ['a.js'] });
  assert.equal(v.aprovado, true);
  assert.ok(v.evidencias.some((e) => e.tipo === 'sintaxe' && e.ok));
  assert.ok(memory.eventos(taskId).some((e) => e.message === 'verificação aprovada'));
});

test('reprova arquivo ausente', async () => {
  const { motor } = await ambiente();
  const v = await motor.verificar({ arquivos: ['nao-existe.js'] });
  assert.equal(v.aprovado, false);
  assert.match(v.problemas[0], /ausente/);
});

test('reprova erro de sintaxe e guarda o erro na memória', async () => {
  const { ws, motor, memory } = await ambiente();
  await ws.escrever('ruim.js', 'const = ;\n');
  const taskId = memory.criarTarefa('teste');
  const v = await motor.verificar({ taskId, arquivos: ['ruim.js'] });
  assert.equal(v.aprovado, false);
  assert.ok(v.evidencias.find((e) => e.tipo === 'sintaxe').saida.length > 0);
  const erros = memory.store.all('SELECT message FROM errors WHERE task_id = ?', [taskId]);
  assert.equal(erros.length, 1);
});

test('executa testes com node --test e reprova quando falham', async () => {
  const { ws, motor } = await ambiente();
  await ws.escrever('a.js', 'export const soma = (a, b) => a + b;\n');
  await ws.escrever('test/a.test.js', "import { test } from 'node:test';\nimport assert from 'node:assert/strict';\nimport { soma } from '../a.js';\ntest('soma', () => assert.equal(soma(1, 1), 3));\n");
  const v = await motor.verificar({ arquivos: ['a.js'], testes: true });
  assert.equal(v.aprovado, false);
  assert.ok(v.evidencias.some((e) => e.tipo === 'testes' && e.ok === false));
});
