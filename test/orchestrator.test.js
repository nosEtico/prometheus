import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { SqliteStore } from '../src/memory/store.js';
import { MemoryService } from '../src/memory/index.js';
import { Workspace } from '../src/tools/workspace.js';
import { VerificationEngine } from '../src/verification/engine.js';
import { Orchestrator, validarObjetivo } from '../src/core/orchestrator.js';

const CODIGO_CORRETO = 'export function soma(a, b) {\n  return a + b;\n}\n';
const CODIGO_QUEBRADO = 'export function soma(a, b) {\n  return a + ;\n}\n';
const TESTE = "import { test } from 'node:test';\nimport assert from 'node:assert/strict';\nimport { soma } from '../src/soma.js';\ntest('soma', () => assert.equal(soma(2, 3), 5));\n";

function provedorRoteirizado({ primeiroCodigoQuebrado = false } = {}) {
  let engenheiro = 0;
  return {
    nome: 'roteiro-de-teste',
    modelo: 'roteiro',
    chamadas: [],
    async completar({ sistema, usuario }) {
      const agente = /agente (\w+)/.exec(sistema)[1];
      const entrada = JSON.parse(usuario);
      this.chamadas.push(agente);
      const resposta = (obj) => ({ texto: JSON.stringify(obj), uso: { input_tokens: 100, output_tokens: 40 }, modelo: 'roteiro' });
      if (agente === 'RESEARCHER') return resposta({ evidencias: [{ fonte: 'objetivo', afirmacao: 'somar dois números' }], lacunas: [] });
      if (agente === 'ARCHITECT') return resposta({
        arquivos: [{ caminho: 'src/soma.js', papel: 'função soma' }],
        testes: ['test/soma.test.js'],
        passos: ['implementar soma', 'testar soma'],
      });
      if (agente === 'ENGINEER') {
        engenheiro += 1;
        const quebrar = primeiroCodigoQuebrado && engenheiro === 1;
        return resposta({ arquivos: [{ caminho: 'src/soma.js', conteudo: quebrar ? CODIGO_QUEBRADO : CODIGO_CORRETO }] });
      }
      if (agente === 'TESTER') return resposta({ arquivos: [{ caminho: 'test/soma.test.js', conteudo: TESTE }] });
      if (agente === 'REVIEWER') return resposta({ aprovado: true, bloqueios: [], sugestoes: [] });
      if (agente === 'OPTIMIZER') return resposta({ sugestoes: [{ arquivo: 'src/soma.js', melhoria: 'nenhuma necessária', razao: 'código simples' }] });
      throw new Error(`agente inesperado: ${agente} ${JSON.stringify(entrada).slice(0, 40)}`);
    },
  };
}

function montar(provider, { maxChamadas = 40, maxTentativas = 3 } = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), 'prometheus-orq-'));
  const workspace = new Workspace(path.join(dir, 'ws'));
  const memory = new MemoryService(new SqliteStore(':memory:'));
  const verifier = new VerificationEngine({ workspace, memory });
  const orquestrador = new Orchestrator({ provider, memory, verifier, workspace, maxChamadas, maxTentativas, precos: { entradaPorMilhao: 1, saidaPorMilhao: 2 } });
  return { orquestrador, workspace, memory, dir };
}

test('valida o objetivo antes de qualquer chamada', () => {
  assert.throws(() => validarObjetivo('curto'), RangeError);
  assert.throws(() => validarObjetivo(42), TypeError);
  assert.throws(() => validarObjetivo('x'.repeat(2001)), RangeError);
  assert.equal(validarObjetivo('  criar uma função de soma  '), 'criar uma função de soma');
});

test('executa o fluxo completo e aprova com evidências', async () => {
  const provider = provedorRoteirizado();
  const { orquestrador, workspace, memory } = montar(provider);
  await workspace.iniciar();
  const r = await orquestrador.executar('criar uma função de soma com teste');
  assert.equal(r.status, 'approved');
  assert.equal(r.aprovado, true);
  assert.equal(r.tentativas, 1);
  assert.ok(r.evidencias.some((e) => e.tipo === 'testes' && e.ok === true));
  assert.ok(existsSync(path.join(workspace.raiz, 'src/soma.js')));
  assert.equal(memory.historico(1)[0].status, 'approved');
  assert.deepEqual(provider.chamadas.slice(0, 4), ['RESEARCHER', 'ARCHITECT', 'ENGINEER', 'TESTER']);
  assert.equal(r.custoEstimado.moeda, 'USD');
});

test('reprova código com erro de sintaxe e tenta corrigir na tentativa seguinte', async () => {
  const provider = provedorRoteirizado({ primeiroCodigoQuebrado: true });
  const { orquestrador, workspace } = montar(provider);
  await workspace.iniciar();
  const r = await orquestrador.executar('criar uma função de soma com teste');
  assert.equal(r.status, 'approved');
  assert.equal(r.tentativas, 2);
  assert.equal(readFileSync(path.join(workspace.raiz, 'src/soma.js'), 'utf8'), CODIGO_CORRETO);
});

test('encerra com falha quando o limite de chamadas é atingido', async () => {
  const provider = provedorRoteirizado();
  const { orquestrador, workspace } = montar(provider, { maxChamadas: 2 });
  await workspace.iniciar();
  const r = await orquestrador.executar('criar uma função de soma com teste');
  assert.equal(r.status, 'failed');
  assert.match(r.erro, /limite de 2 chamadas/);
  assert.equal(r.aprovado, false);
});

test('registra todos os eventos da execução na memória persistente', async () => {
  const provider = provedorRoteirizado();
  const { orquestrador, workspace, memory } = montar(provider);
  await workspace.iniciar();
  const r = await orquestrador.executar('criar uma função de soma com teste');
  const eventos = memory.eventos(r.taskId);
  assert.ok(eventos.some((e) => e.message === 'plano definido'));
  assert.ok(eventos.some((e) => e.message === 'verificação aprovada'));
  assert.ok(eventos.some((e) => e.message === 'tarefa finalizada: approved'));
});
