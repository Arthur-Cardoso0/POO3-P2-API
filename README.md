# API do Catálogo — Projeto de Extensão (POO III)

API REST em **NestJS + TypeScript (strict) + Prisma + PostgreSQL** para catálogo e pedidos de uma organização parceira.
O front-end (Next.js/React) fica em outro repositório e consome esta API.

## Rodando

```bash
npm install
cp .env.example .env        # ajuste DATABASE_URL e JWT_SECRET
npx prisma migrate dev      # aplica as migrations
npm run db:seed             # dados fictícios p/ DESENVOLVIMENTO (exige SEED_PASSWORD no .env)
npm run start:dev           # http://localhost:3333
npm test                    # testes (Vitest)
npm run lint                # ESLint
npm run format:check        # Prettier
```

## Arquitetura (camadas)

`controller` (rotas + validação Zod) → `service` (regras de negócio) → `repository` (abstração) → `PrismaXRepository` (acesso a dados).
Os serviços dependem de **classes abstratas** de repositório (injeção por construtor), por isso os testes usam repositórios *fake*.

- **Genéricos:** `IRepository<T, TCriar>`, `IListavel<T, TFiltro>`, `PaginatedResponse<T>`
- **Classe abstrata + polimorfismo:** `RepositorioBase<T, TCriar>` (`obter()` comum) e `DomainError` (cada erro define status/código)
- **Erros de domínio:** `NotFoundError`, `ConflictError`, `BusinessRuleError`, `EstoqueInsuficienteError`, `UnauthorizedError`, `ForbiddenError`
- **Transação:** criar pedido (baixa estoque + grava itens) e cancelar pedido (devolve estoque)
- **Agregação:** `groupBy` com `sum`/`count` em `/relatorios/*`
- **Segurança:** senha com scrypt + salt, JWT, perfis `ADMIN` e `OPERADOR`, rotas públicas com `@Public()`
- **LGPD:** pedido e mensagem públicos exigem `consentimento: true` e coletam só o necessário

## Rotas

| Rota | Acesso |
|---|---|
| `GET /saude` | público |
| `POST /auth/login`, `GET /auth/me` | público / logado |
| `GET /produtos?pagina&limite&busca&categoriaId`, `GET /produtos/:id`, `GET /categorias` | público |
| `POST /pedidos`, `POST /mensagens` | público (com consentimento) |
| `GET /admin/produtos`, `POST/PATCH /produtos`, `POST /categorias` | logado |
| `GET /pedidos?status&retirada`, `GET /pedidos/:id`, `PATCH /pedidos/:id/status`, `GET /mensagens`, `PATCH /mensagens/:id/lida` | logado |
| `DELETE /produtos/:id` (desativa), `/usuarios` (listar, criar, editar, redefinir senha, remover), `GET /relatorios/*` (inclui `separacao?dia=QUARTA|SABADO`) | só ADMIN |

Fluxo de status do pedido: `PENDENTE → CONFIRMADO → ENTREGUE`; cancelar é possível a partir de `PENDENTE` ou `CONFIRMADO`.

## Produção: primeiro administrador

O seed de demonstração é bloqueado em produção. Crie o administrador real (ou redefina a senha dele) com:

```bash
ADMIN_NOME="Nome" ADMIN_EMAIL="admin@dominio.com" ADMIN_SENHA="senha-forte-10+" npm run admin:criar
```

No PowerShell: `$env:ADMIN_NOME="Nome"; $env:ADMIN_EMAIL="..."; $env:ADMIN_SENHA="..."; npm run admin:criar`.

## Raízes do Cerrado — retirada na feira

O parceiro vende produtos naturais de fazenda na feira, às **quartas e sábados**. Todo pedido tem o campo `retirada`
(`QUARTA` ou `SABADO`) e o relatório `GET /relatorios/separacao?dia=...` soma, por produto, o que precisa ser levado
à feira naquele dia (pedidos pendentes e confirmados).

## Senhas e usuários

- Quem é cadastrado (ou tem a senha redefinida) por um administrador recebe uma **senha provisória**: no primeiro acesso a API só libera
  `GET /auth/me` e `PATCH /auth/senha` (erro `403 TROCA_DE_SENHA_OBRIGATORIA` nas demais rotas) até a senha ser trocada.
- `PATCH /auth/senha` `{ senhaAtual, novaSenha }` troca a própria senha e devolve um novo token.
- `/usuarios` (só ADMIN): `POST` cria, `PATCH /:id` altera nome e perfil, `POST /:id/redefinir-senha` gera nova senha provisória, `DELETE /:id` remove.
- Regras: ninguém remove ou altera o próprio perfil, e o sistema sempre mantém ao menos um administrador.
- O comando `npm run admin:criar` também cria a senha como provisória.

## Importar produtos da planilha

O feirante preenche a planilha `produtos_raizes_do_cerrado.xlsx` (preço, estoque e "Vende?"). Depois:

1. Na aba **Produtos**: Arquivo → Salvar como → **CSV UTF-8** (ou "CSV separado por vírgulas").
2. Confira antes, sem gravar nada: `npm run produtos:importar -- produtos.csv --simular --pular-incompletos`
3. Importe: `npm run produtos:importar -- produtos.csv --pular-incompletos`

Regras:
- O produto é identificado pelo **nome** (sem diferenciar maiúsculas): se existe, atualiza preço, estoque e categoria; se não, cria.
- `Vende? = Não` **desativa** o produto (some da vitrine; pedidos antigos continuam).
- Categorias novas são criadas automaticamente.
- Tudo ou nada: se houver qualquer erro (preço ou estoque inválido, etc.), nada é gravado e o comando lista as linhas com problema (o nº é o mesmo da linha na planilha).
- `--pular-incompletos` ignora as linhas sem preço **e** sem estoque (produtos que o feirante ainda não preencheu). Sem essa opção, elas viram erro.
- Funciona em produção: use o `DATABASE_URL` do banco publicado. Pode ser repetido a cada semana para atualizar preços e estoque.

## Backup do banco

Rotina de backup com `pg_dump`, pronta para o plano de manutenção do parceiro:

```bash
npm run backup
```

- Gera `backups/raizes-AAAA-MM-DD_HH-mm.dump` (formato custom, compactado) e confere o arquivo com `pg_restore --list`.
- Mantém os últimos 14 backups (`BACKUP_MANTER`); os mais antigos são apagados.
- Usa a `DATABASE_URL` do `.env` (no Neon, troca automaticamente o host `-pooler` pelo host direto, que o `pg_dump` exige).
- Precisa das ferramentas de cliente do PostgreSQL (`pg_dump`/`pg_restore`). No Windows, instale pelo instalador oficial marcando "Command Line Tools".
- A pasta `backups/` fica fora do Git: os arquivos têm dados pessoais (LGPD). Guarde-os em local seguro.

**Periodicidade sugerida:** semanal e sempre antes de importar planilhas ou atualizar o sistema. Além disso, o Neon permite restaurar o banco a um ponto anterior pelo painel (a janela de histórico depende do plano).

**Restaurar** (em um banco vazio ou de teste):

```bash
pg_restore --no-owner --clean --if-exists -d "<URL do banco>" backups/raizes-AAAA-MM-DD_HH-mm.dump
```

## Diagramas

Gerados a partir do código (fontes Mermaid `.mmd` na mesma pasta, editáveis).

### Modelo de domínio
![Modelo de domínio](docs/diagrama-dominio.png)

### Repositórios (abstração e herança)
![Repositórios](docs/diagrama-repositorios.png)

### Camadas (controller → service → repositório)
![Camadas](docs/diagrama-camadas.png)

### Hierarquia de erros de domínio
![Erros](docs/diagrama-erros.png)
