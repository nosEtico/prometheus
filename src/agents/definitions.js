import { Agent, AgentOutputError } from './base.js';

export const RESEARCHER = new Agent({
  nome: 'RESEARCHER',
  papel: 'Pesquisar e reunir evidências a partir do material fornecido.',
  responsabilidades: [
    'Extrair fatos relevantes do contexto recebido.',
    'Separar o que é evidência do que é suposição.',
    'Listar explicitamente o que falta para decidir.',
  ],
  contrato: '{"evidencias":[{"fonte":"string","afirmacao":"string"}],"lacunas":["string"]}',
  regrasSaida: { evidencias: 'array', lacunas: 'array' },
});

export const ARCHITECT = new Agent({
  nome: 'ARCHITECT',
  papel: 'Transformar o objetivo em um plano técnico executável.',
  responsabilidades: [
    'Definir os arquivos a criar, com caminho relativo ao workspace.',
    'Definir os arquivos de teste, sempre dentro de test/.',
    'Usar somente JavaScript ESM (.js). Nunca Python ou outra linguagem.',
    'Ordenar os passos de forma que cada um possa ser verificado.',
  ],
  contrato: '{"arquivos":[{"caminho":"string","papel":"string"}],"testes":["string"],"passos":["string"]}',
  regrasSaida: { arquivos: 'array', testes: 'array', passos: 'array' },
  validar(saida) {
    for (const a of saida.arquivos) {
      if (typeof a.caminho !== 'string' || a.caminho.startsWith('/') || a.caminho.includes('..')) {
        throw new AgentOutputError('ARCHITECT', `caminho inválido: ${a.caminho}`);
      }
    }
    for (const t of saida.testes) {
      if (!t.startsWith('test/')) throw new AgentOutputError('ARCHITECT', `teste fora de test/: ${t}`);
    }
  },
});

export const ENGINEER = new Agent({
  nome: 'ENGINEER',
  papel: 'Implementar os arquivos do plano com código completo e funcional.',
  responsabilidades: [
    'Escrever o conteúdo completo de cada arquivo solicitado.',
    'Usar apenas dependências nativas do Node.js.',
    'Escrever somente JavaScript ESM (.js) ou JSON/Markdown. Nunca Python ou outra linguagem.',
    'Não escrever fora dos caminhos recebidos.',
  ],
  contrato: '{"arquivos":[{"caminho":"string","conteudo":"string"}]}',
  regrasSaida: { arquivos: 'array' },
  validar(saida) {
    for (const a of saida.arquivos) {
      if (typeof a.caminho !== 'string' || typeof a.conteudo !== 'string') {
        throw new AgentOutputError('ENGINEER', 'cada arquivo precisa de caminho e conteudo em texto');
      }
      if (!/\.(js|json|md)$/.test(a.caminho)) {
        throw new AgentOutputError('ENGINEER', `extensão não suportada: ${a.caminho}`);
      }
    }
  },
});

export const REVIEWER = new Agent({
  nome: 'REVIEWER',
  papel: 'Analisar o trabalho de outros agentes e apontar bloqueios.',
  responsabilidades: [
    'Verificar se o código atende ao plano e ao objetivo.',
    'Marcar como bloqueio apenas problemas reais (erro, requisito faltando, risco de segurança).',
    'Separar sugestões de melhoria dos bloqueios.',
  ],
  contrato: '{"aprovado":true,"bloqueios":["string"],"sugestoes":["string"]}',
  regrasSaida: { aprovado: 'boolean', bloqueios: 'array', sugestoes: 'array' },
});

export const TESTER = new Agent({
  nome: 'TESTER',
  papel: 'Escrever testes automatizados com node:test para os arquivos produzidos.',
  responsabilidades: [
    'Escrever testes somente dentro de test/.',
    'Usar apenas node:test e node:assert, em JavaScript ESM (.test.js).',
    'Cobrir o comportamento descrito no plano, não detalhes internos.',
  ],
  contrato: '{"arquivos":[{"caminho":"test/....test.js","conteudo":"string"}]}',
  regrasSaida: { arquivos: 'array' },
  validar(saida) {
    for (const a of saida.arquivos) {
      if (!a.caminho.startsWith('test/') || !a.caminho.endsWith('.test.js')) {
        throw new AgentOutputError('TESTER', `caminho de teste inválido: ${a.caminho}`);
      }
    }
  },
});

export const OPTIMIZER = new Agent({
  nome: 'OPTIMIZER',
  papel: 'Sugerir melhorias de desempenho e qualidade. Não altera arquivos.',
  responsabilidades: [
    'Apontar melhorias concretas, com o trecho ou arquivo afetado.',
    'Indicar a razão e o ganho esperado.',
    'Não sugerir mudanças sem base no código recebido.',
  ],
  contrato: '{"sugestoes":[{"arquivo":"string","melhoria":"string","razao":"string"}]}',
  regrasSaida: { sugestoes: 'array' },
});

export const AGENTES = { RESEARCHER, ARCHITECT, ENGINEER, REVIEWER, TESTER, OPTIMIZER };
