# PROMETHEUS — Arquitetura e plano técnico

## Inspeção do ambiente (Etapa 0)

- Node.js 22.23.5 com `node:sqlite` disponível (experimental, sem dependências externas).
- Git 2.43.0.
- Registro npm inacessível a partir do sandbox de execução. Por isso não há Vitest, Vite, React nem better-sqlite3 instalados nesta etapa. Os testes usam `node:test` e a memória usa `node:sqlite`.
- Nenhum projeto existente foi tocado. Este repositório foi criado do zero.

## Escopo por etapa

| Etapa | Conteúdo | Estado |
|---|---|---|
| 1 | Núcleo, memória SQLite, camada de providers, ferramentas com sandbox, verificação, agentes e CLI | Esta entrega |
| 2 | API HTTP (node:http) expondo tarefas, eventos e memória | Planejada |
| 3 | Frontend React + Vite (painel, fluxo, terminal, memória, Three.js na rede de agentes) | Planejada, depende de instalar dependências |
| 4 | Benchmark reproduzível com execuções reais e relatório | Planejada |

## Componentes

```
bin/prometheus.js          CLI de entrada
src/core/                  orquestrador, planejamento, eventos, limites de tentativas
src/agents/                RESEARCHER, ARCHITECT, ENGINEER, REVIEWER, TESTER, OPTIMIZER
src/memory/                memória de curto prazo, SQLite persistente, relações entre documentos
src/providers/             contrato de provider e adaptadores (OpenAI-compatível, Anthropic)
src/tools/                 acesso ao workspace com sandbox e execução de comandos allowlisted
src/verification/          Verification Engine: evidências, testes, validação de saída
test/                      testes automatizados (node:test)
docs/                      documentação
```

## Fluxo de execução

1. O usuário envia um objetivo. A entrada é validada (tamanho, tipo, caracteres).
2. O orquestrador cria uma tarefa na memória e pede ao ARCHITECT um plano em JSON: lista de subtarefas, cada uma com agente responsável, entradas e critério de aceite.
3. Cada subtarefa roda em ordem. A saída de um agente é validada por schema antes de ser repassada ao próximo.
4. ENGINEER grava arquivos somente dentro do workspace autorizado.
5. REVIEWER analisa o resultado. TESTER executa os comandos de teste permitidos.
6. O Verification Engine confere os arquivos, roda os testes e produz um veredito com evidências. Uma tarefa só é aprovada com evidência.
7. Se a verificação reprovar, o orquestrador tenta corrigir até `PROMETHEUS_MAX_ATTEMPTS`. Cada tentativa é registrada.
8. Ao final, é gerado um relatório com aprovação ou reprovação, evidências e custo estimado.

## Regras de segurança

- Ferramentas de arquivo só operam dentro de `PROMETHEUS_WORKSPACE`. Caminhos são normalizados e links simbólicos que saem do diretório são recusados.
- Comandos são executados sem shell, a partir de uma allowlist (`node --test`, `node --check`). Qualquer outro comando é recusado.
- Chaves de API vêm só de variáveis de ambiente, nunca do frontend.
- Limites: número máximo de tentativas por subtarefa e de chamadas ao modelo por execução.
- Erros de API (timeout, 429, 5xx) geram nova tentativa com espera; erros 4xx não são repetidos.

## Memória

- Curto prazo: buffer em memória com o contexto da execução atual.
- Persistente: SQLite (`node:sqlite`), tabelas `tasks`, `events`, `decisions`, `errors`, `documents`, `relations`, `kv`.
- Recuperação: busca por termos com ranking simples. A interface `MemoryStore` isola o armazenamento para permitir um banco vetorial depois.

## Verificação

Uma tarefa só entra como aprovada quando:

- todos os arquivos esperados existem e são legíveis;
- `node --check` passa em cada arquivo JavaScript produzido;
- os testes indicados na subtarefa passam, com saída capturada como evidência;
- o REVIEWER não aponta bloqueio.

Cada verificação grava um registro com comando, código de saída, trecho da saída e data.

## Pendências conhecidas

- Não há chave de API configurada neste ambiente. Os adaptadores de provider estão testados contra um servidor HTTP local, mas não contra o serviço real.
- O benchmark ainda não foi executado. Nenhum número de desempenho foi publicado.
- O frontend e a API ficam para as etapas 2 e 3.
