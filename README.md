# PROMETHEUS

Plataforma multiagente que recebe um objetivo de software e executa um ciclo de pesquisa, arquitetura, implementação, revisão, testes, verificação e otimização, com memória persistente em SQLite.

## Estado atual

Implementado e testado (26 testes com `node:test`):

- Memória persistente (`node:sqlite`): tarefas, eventos, decisões, erros, documentos, relações e chave-valor.
- Providers: OpenAI-compatível e Anthropic, com retry e backoff para 408, 429 e 5xx; 4xx não é repetido.
- Workspace com sandbox: caminhos confinados, bloqueio de links simbólicos externos, limite de tamanho e allowlist de comandos sem shell.
- Verification Engine: sintaxe (`node --check` em modo ESM) e testes (`node --test`).
- Orquestrador: agentes RESEARCHER, ARCHITECT, ENGINEER, TESTER, REVIEWER e OPTIMIZER com contrato JSON validado, tentativas limitadas e limite total de chamadas.
- CLI: `run`, `history`, `events`.

Ainda não implementado: API HTTP, frontend React, benchmark com execuções reais.

## Instalação

Requer Node.js 22.5 ou superior (para `node:sqlite`). Não há dependências externas.

```bash
cp .env.example .env
# preencha PROMETHEUS_MODEL e a chave do provider
npm test
```

## Uso

```bash
node bin/prometheus.js run "criar uma função que calcula juros compostos, com testes"
node bin/prometheus.js history
node bin/prometheus.js events <taskId>
```

Códigos de saída: `0` aprovado, `1` reprovado ou falhou, `2` erro de uso.

## Variáveis de ambiente

Veja `.env.example`. Chaves de API são lidas somente do ambiente e nunca são gravadas em disco pelo projeto.

## Limitações

- Os agentes dependem de um modelo real. Sem chave configurada, a CLI não executa objetivos.
- A verificação cobre sintaxe e testes gerados. Não substitui revisão humana.
- Custo só é estimado quando os preços são informados no ambiente.

## Estrutura

```
src/core         orquestrador e configuração
src/agents       definições e base dos agentes
src/memory       SQLite e memória de curto prazo
src/providers    adaptadores de modelo
src/tools        workspace com sandbox
src/verification motor de verificação
bin              CLI
test             testes automatizados
docs             arquitetura
```
