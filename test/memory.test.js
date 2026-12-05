import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SqliteStore } from '../src/memory/store.js';
import { MemoryService } from '../src/memory/index.js';

function criar() {
  return new MemoryService(new SqliteStore(':memory:'));
}

test('registra tarefa, eventos e finaliza com status', () => {
  const m = criar();
  const id = m.criarTarefa('gerar uma calculadora de juros');
  m.registrarEvento(id, { agent: 'ARCHITECT', message: 'plano definido', data: { arquivos: 2 } });
  m.finalizarTarefa(id, 'approved');
  const eventos = m.eventos(id);
  assert.equal(eventos.length, 1);
  assert.deepEqual(eventos[0].data, { arquivos: 2 });
  assert.equal(m.historico(1)[0].status, 'approved');
});

test('recupera documentos relevantes por termos, sem acentos', () => {
  const m = criar();
  m.salvarDocumento('src/juros.js', 'calcula juros compostos e taxa mensal', 'calculadora financeira');
  m.salvarDocumento('src/cores.js', 'paleta de cores do tema escuro', 'interface');
  const achados = m.recuperar('Cálculo de juros mensais');
  assert.equal(achados[0].path, 'src/juros.js');
  assert.ok(!achados.some((a) => a.path === 'src/cores.js'));
});

test('guarda erros e devolve soluções conhecidas pela assinatura', () => {
  const m = criar();
  const id = m.criarTarefa('x');
  m.registrarErro(id, 'erro de sintaxe em #', 'erro de sintaxe em a.js', 'fechar chave');
  m.registrarErro(id, 'erro de sintaxe em #', 'erro de sintaxe em b.js', null);
  const solucoes = m.solucoesConhecidas('erro de sintaxe em #');
  assert.equal(solucoes.length, 1);
  assert.equal(solucoes[0].solution, 'fechar chave');
  assert.equal(solucoes[0].message, 'erro de sintaxe em a.js');
});

test('relações são bidirecionais na consulta de vizinhos', () => {
  const m = criar();
  m.relacionar('src/a.js', 'src/b.js', 'importa');
  assert.deepEqual(m.vizinhos('src/b.js'), [{ nome: 'src/a.js', kind: 'importa' }]);
  assert.deepEqual(m.vizinhos('src/a.js'), [{ nome: 'src/b.js', kind: 'importa' }]);
});

test('chave-valor persiste JSON e sobrescreve', () => {
  const m = criar();
  m.definir('config', { versao: 1 });
  m.definir('config', { versao: 2 });
  assert.deepEqual(m.obter('config'), { versao: 2 });
  assert.equal(m.obter('ausente'), null);
});

test('memória de curto prazo respeita o limite', () => {
  const m = criar();
  m.curto.limit = 3;
  for (let i = 0; i < 5; i += 1) m.curto.push({ n: i });
  assert.deepEqual(m.curto.recent().map((x) => x.n), [2, 3, 4]);
});
