# API Documentation - VTP v2

> Documentação gerada a partir do arquivo `backend/index.js` (19.315 linhas).
> Última atualização: 2026-03-24

---

## 1. Visão Geral

**Nome do sistema:** VaiTerPlay (VTP v2)
**Framework:** Express.js v5
**Banco de dados:** Supabase (PostgreSQL via REST/PostgREST)
**Pagamentos:** Mercado Pago (PIX)
**WhatsApp:** Meta Flows (webhook + criptografia híbrida RSA-OAEP + AES-GCM)
**Email:** Resend API

### Base URL

| Ambiente | URL |
|----------|-----|
| Produção | `https://api.vaiterplay.com.br` (ou domínio configurado) |
| Local | `http://localhost:<PORT>` |

> A variável de ambiente `PORT` define a porta local. O valor padrão do Express é `3000`.

### Formato padrão

- Todas as requisições e respostas usam **JSON** (`Content-Type: application/json`), **exceto** rotas que aceitam `multipart/form-data` (upload de imagens).
- Datas são retornadas em **ISO 8601** (`YYYY-MM-DDTHH:mm:ss.sssZ`).
- Valores monetários são números com 2 casas decimais (ex.: `150.00`).
- Status de reserva: `pending` | `paid` | `canceled` (padrão EN; o sistema também aceita `pendente`/`pago`/`cancelado` como legados e normaliza internamente).

### CORS permitido

```
http://localhost:5173
https://vaiterplay.netlify.app
https://vaiterplay.com.br
https://www.vaiterplay.com.br
```

---

## 2. Autenticação e Headers

### Tipo de autenticação

O painel (Admin e Gestor) usa **JWT (JSON Web Token)** gerado pelo próprio backend com `jsonwebtoken`.

### Headers obrigatórios em rotas protegidas

| Header | Valor |
|--------|-------|
| `Authorization` | `Bearer <token>` |
| `Content-Type` | `application/json` (ou `multipart/form-data` em uploads) |

### Como obter o token

Faça `POST /auth/login` com email e senha. O token retornado tem validade de **8 horas**.

### Payload do token JWT

```json
{
  "id": "uuid-do-gestor",
  "tipo": "ADMIN",
  "nome": "Nome do Usuário",
  "email": "usuario@email.com",
  "iat": 1700000000,
  "exp": 1700028800
}
```

### Tipos de usuário (`tipo`)

| Tipo | Descrição |
|------|-----------|
| `ADMIN` | Administrador da plataforma; acesso a todas as rotas |
| `GESTOR` | Gestor de complexo esportivo; acesso restrito ao seu próprio complexo |

### Renovar token

`POST /auth/refresh` (requer token válido no header) — retorna novo token com mais 8 horas.

### Invalidar token

Não existe blacklist no servidor. Para invalidar, o cliente deve descartar o token localmente.

### Erros de autenticação

| Status | Mensagem | Causa |
|--------|----------|-------|
| `401` | `"Token não informado."` | Header `Authorization` ausente |
| `401` | `"Token inválido ou expirado."` | Token mal-formado ou expirado |
| `401` | `"Usuário não encontrado."` | ID do token não existe mais no banco |
| `403` | `"Usuário inativo. Fale com o administrador do sistema."` | Conta com `status = INATIVO` |
| `403` | `"Você não tem permissão para acessar este recurso."` | Tipo de usuário sem permissão para a rota |

---

## 3. Rotas e Endpoints

### 3.1 Geral (Sem autenticação)

---

#### `GET /`

Healthcheck básico.

**Response 200:** texto `OK`

---

#### `GET /ping`

Ping de disponibilidade.

**Response 200:**
```json
{ "ok": true }
```

---

### 3.2 Auth — Autenticação

---

#### `POST /auth/login`

Autentica um usuário do painel (Admin ou Gestor).

**Headers:** nenhum obrigatório

**Body:**
```json
{
  "email": "gestor@email.com",
  "senha": "minhasenha123"
}
```

| Campo | Tipo | Obrigatório | Descrição |
|-------|------|-------------|-----------|
| `email` | string | sim | Email do usuário (normalizado para minúsculas) |
| `senha` | string | sim | Senha em texto puro |

**Response 200:**
```json
{
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "usuario": {
    "id": "uuid",
    "nome": "João Silva",
    "email": "joao@email.com",
    "tipo": "gestor",
    "precisa_trocar_senha": false
  }
}
```

> Atenção: o campo `tipo` no response é retornado em **minúsculas** (`gestor`/`admin`), enquanto no token JWT é em **maiúsculas** (`GESTOR`/`ADMIN`).

**Erros:**

| Status | Mensagem |
|--------|----------|
| `400` | `"Email e senha são obrigatórios."` |
| `401` | `"Usuário ou senha inválidos."` |
| `403` | `"Usuário inativo. Fale com o administrador do sistema."` |
| `403` | `"Conta ainda não ativada (sem senha definida). Clique em 'Esqueci minha senha' para criar sua senha e acessar."` |

---

#### `GET /auth/validar-token`

Valida o token atual e retorna dados atualizados do usuário do banco.

**Headers:** `Authorization: Bearer <token>`

**Response 200:**
```json
{
  "ok": true,
  "usuario": {
    "id": "uuid",
    "nome": "João Silva",
    "email": "joao@email.com",
    "tipo": "gestor",
    "precisa_trocar_senha": false
  }
}
```

---

#### `POST /auth/refresh`

Renova o token JWT por mais 8 horas. O token atual deve ser válido.

**Headers:** `Authorization: Bearer <token>`

**Body:** vazio

**Response 200:**
```json
{
  "token": "novo-token-jwt",
  "usuario": { "id": "...", "nome": "...", "email": "...", "tipo": "gestor", "precisa_trocar_senha": false }
}
```

---

#### `POST /auth/esqueci-senha`
**Alias:** `POST /auth/forgot`

Gera um link de redefinição de senha e envia por email.
Por segurança, **sempre retorna `{ "ok": true }`** mesmo que o email não exista.

**Body:**
```json
{
  "email": "usuario@email.com"
}
```

**Response 200:**
```json
{
  "ok": true,
  "link_dev": "https://www.vaiterplay.com.br/resetar-senha?email=...&token=..."
}
```

> `link_dev` só aparece quando `EMAIL_DEV_MODE=1` no `.env` (modo desenvolvimento). Em produção, `link_dev` é omitido.

---

#### `POST /auth/resetar-senha`
**Alias:** `POST /auth/reset`

Redefine a senha usando o token recebido por email. Também usado para ativar contas novas (primeiro acesso).
O link expira em **1 hora**.

**Body:**
```json
{
  "email": "usuario@email.com",
  "token": "token-recebido-no-email",
  "novaSenha": "NovaSenha123",
  "confirmarSenha": "NovaSenha123"
}
```

| Campo | Tipo | Obrigatório | Descrição |
|-------|------|-------------|-----------|
| `email` | string | sim | Email do usuário |
| `token` | string | sim | Token recebido no link de email |
| `novaSenha` | string | sim | Nova senha (mín. 8 chars, letras + números) |
| `confirmarSenha` | string | não | Se enviado, deve ser igual a `novaSenha` |

**Regras de senha:** mínimo 8 caracteres, deve conter pelo menos uma letra e um número.

**Response 200:**
```json
{ "ok": true }
```

**Erros:**

| Status | Mensagem |
|--------|----------|
| `400` | `"Email, token e nova senha são obrigatórios."` |
| `400` | `"As senhas não conferem."` |
| `400` | `"A senha deve ter no mínimo 8 caracteres."` |
| `400` | `"A senha deve conter letras e números."` |
| `400` | `"Link inválido ou expirado."` |
| `400` | `"Link expirado. Solicite novamente."` |

---

#### `POST /auth/change-password`
**Alias:** `PUT /auth/trocar-senha`

Troca a senha do usuário logado (requer a senha atual para confirmação).

**Headers:** `Authorization: Bearer <token>`

**Body (aceita ambos os formatos):**
```json
{
  "senhaAtual": "SenhaAtual123",
  "novaSenha": "NovaSenha456"
}
```
ou
```json
{
  "senha_atual": "SenhaAtual123",
  "nova_senha": "NovaSenha456"
}
```

**Response 200:**
```json
{ "ok": true }
```

**Erros:**

| Status | Mensagem |
|--------|----------|
| `400` | `"Senha atual e nova senha são obrigatórias."` |
| `401` | `"Senha atual incorreta."` |

---

### 3.3 Admin — Usuários e Gestores

> Todas as rotas desta seção exigem `Authorization: Bearer <token-admin>` com `tipo = ADMIN`.

---

#### `GET /admin/usuarios`

Lista todos os usuários cadastrados (admins e gestores), ordenados por data de criação decrescente.

**Response 200:**
```json
{
  "ok": true,
  "usuarios": [
    {
      "id": "uuid",
      "nome": "João Silva",
      "email": "joao@email.com",
      "cpf": "12345678901",
      "telefone": "11999999999",
      "tipo": "GESTOR",
      "status": "ATIVO",
      "taxa_plataforma_global": 10.0,
      "precisa_trocar_senha": false,
      "created_at": "2025-01-01T00:00:00.000Z"
    }
  ]
}
```

---

#### `POST /admin/usuarios`

Cria novo usuário (Admin ou Gestor). Envia email de ativação com link para criação de senha.

**Body:**
```json
{
  "nome": "João Silva",
  "email": "joao@email.com",
  "cpf": "12345678901",
  "tipo": "GESTOR",
  "telefone": "11999999999",
  "taxa_plataforma_global": 10.0
}
```

| Campo | Tipo | Obrigatório | Descrição |
|-------|------|-------------|-----------|
| `nome` | string | sim | Nome completo |
| `email` | string | sim | Email único |
| `cpf` | string | sim | CPF com 11 dígitos (aceita formatado ou somente números) |
| `tipo` | string | não | `"ADMIN"` ou `"GESTOR"` (default: `"GESTOR"`) |
| `telefone` | string | não | Telefone com DDD |
| `taxa_plataforma_global` | number | não | Taxa padrão (%) — só aplicada para `tipo=GESTOR` |

**Response 201:**
```json
{
  "ok": true,
  "usuario": {
    "id": "uuid",
    "nome": "João Silva",
    "email": "joao@email.com",
    "cpf": "12345678901",
    "telefone": "11999999999",
    "status": "ATIVO",
    "tipo": "GESTOR",
    "taxa_plataforma_global": 10.0,
    "precisa_trocar_senha": true,
    "created_at": "..."
  },
  "link_dev": "https://...resetar-senha?email=...&token=..."
}
```

**Erros:**

| Status | Mensagem |
|--------|----------|
| `400` | `"Nome, email e CPF são obrigatórios."` |
| `400` | `"CPF inválido. Envie os 11 números do CPF."` |
| `409` | `"Já existe usuário com este email."` |
| `409` | `"Já existe usuário com este CPF."` |

---

#### `PUT /admin/usuarios/:id/promover`

Promove um Gestor para Admin.

**Path params:** `id` (UUID do usuário)

**Response 200:**
```json
{ "ok": true }
```

**Erros:**

| Status | Mensagem |
|--------|----------|
| `400` | `"Usuário já é ADMIN."` |
| `404` | `"Usuário não encontrado."` |

---

#### `GET /admin/gestores-resumo`

Lista todos os gestores (`tipo=GESTOR`) com as empresas vinculadas a cada um.

**Response 200:**
```json
[
  {
    "id": "uuid",
    "nome": "João Silva",
    "email": "joao@email.com",
    "cpf": "12345678901",
    "status": "ATIVO",
    "tipo": "GESTOR",
    "taxa_plataforma_global": 10.0,
    "empresas": [
      { "id": "uuid-empresa", "nome": "Complexo Esportivo X" }
    ]
  }
]
```

---

#### `POST /admin/gestores`

Cria um novo gestor (tipo sempre `GESTOR`). Envia link de ativação por email.

**Body:**
```json
{
  "nome": "Maria Souza",
  "email": "maria@email.com",
  "cpf": "98765432100",
  "telefone": "11988887777",
  "taxa_plataforma_global": 8.5
}
```

| Campo | Tipo | Obrigatório |
|-------|------|-------------|
| `nome` | string | sim |
| `email` | string | sim |
| `cpf` | string | sim |
| `telefone` | string | não |
| `taxa_plataforma_global` | number | não |

**Response 201:**
```json
{
  "ok": true,
  "gestor": {
    "id": "uuid",
    "nome": "Maria Souza",
    "email": "maria@email.com",
    "cpf": "98765432100",
    "status": "ATIVO",
    "tipo": "GESTOR",
    "taxa_plataforma_global": 8.5,
    "precisa_trocar_senha": true,
    "created_at": "..."
  },
  "link_dev": "https://...resetar-senha?email=...&token=..."
}
```

---

#### `PUT /admin/gestores/:id`

Edita `status` e/ou `taxa_plataforma_global` de um gestor.
Só funciona para usuários do tipo `GESTOR` (não permite editar ADMINs).

**Body:**
```json
{
  "status": "INATIVO",
  "taxa_plataforma_global": 12.0
}
```

| Campo | Tipo | Obrigatório | Descrição |
|-------|------|-------------|-----------|
| `status` | string | não | `"ATIVO"` ou `"INATIVO"` |
| `taxa_plataforma_global` | number\|null | não | Taxa (%). Enviar `null` ou `""` para limpar |

**Response 200:**
```json
{
  "ok": true,
  "gestor": {
    "id": "uuid",
    "nome": "...",
    "email": "...",
    "cpf": "...",
    "status": "INATIVO",
    "tipo": "GESTOR",
    "taxa_plataforma_global": 12.0
  }
}
```

---

#### `GET /admin/gestores/:id/detalhe`

Retorna dados completos do gestor + lista de empresas + lista de quadras.

**Response 200:**
```json
{
  "gestor": {
    "id": "uuid", "nome": "...", "email": "...", "cpf": "...",
    "tipo": "GESTOR", "status": "ATIVO", "created_at": "..."
  },
  "contagens": { "empresas": 1, "quadras": 3 },
  "empresas": [
    { "id": "...", "nome": "...", "slug": "...", "endereco_resumo": "...", "ativo": true, "created_at": "..." }
  ],
  "quadras": [
    { "id": "...", "empresa_id": "...", "informacoes": "...", "tipo": "...", "modalidade": "...", "status": "ativa", "created_at": "..." }
  ]
}
```

---

#### `POST /admin/gestores/:id/reenviar-ativacao`

Gera novo token de ativação (1h de validade) e envia email para o gestor criar/redefinir senha.

**Response 200:**
```json
{
  "ok": true,
  "message": "Ativação reenviada. Se o email estiver configurado, o gestor receberá o link.",
  "link_dev": "https://...resetar-senha?email=...&token=..."
}
```

---

#### `GET /admin/consulta?q=<termo>`
**Alias:** `GET /admin/consultar?q=<termo>`

Busca gestores e empresas por nome, email, CPF ou slug (mínimo 2 caracteres).

**Query params:**

| Param | Tipo | Obrigatório | Descrição |
|-------|------|-------------|-----------|
| `q` | string | sim | Termo de busca (mínimo 2 caracteres) |

**Response 200:**
```json
{
  "q": "joao",
  "gestores": [
    { "id": "...", "nome": "João Silva", "email": "...", "cpf": "...", "tipo": "GESTOR", "status": "ATIVO", "created_at": "..." }
  ],
  "empresas": [
    { "id": "...", "nome": "...", "slug": "...", "endereco_resumo": "...", "gestor_id": "...", "ativo": true, "created_at": "..." }
  ]
}
```

---

#### `GET /admin/consultar/gestor/:id`

Detalhe completo do gestor: dados + empresas + quadras + últimas 20 entradas de auditoria.

**Response 200:**
```json
{
  "gestor": { "id": "...", "nome": "...", "email": "...", "cpf": "...", "status": "...", "created_at": "..." },
  "empresas": [ { "id": "...", "nome": "...", "ativo": true, "desativado_por_tipo": null } ],
  "quadras": [ { "id": "...", "empresa_id": "...", "informacoes": "...", "tipo": "...", "modalidade": "...", "status": "ativa" } ],
  "audit": [
    { "id": "...", "acao": "BLOQUEAR_EMPRESA", "entidade_tipo": "EMPRESA", "entidade_id": "...", "resumo": "...", "payload": {}, "created_at": "..." }
  ]
}
```

---

#### `GET /admin/consultar/empresa/:id`

Detalhe completo da empresa: dados + gestor + quadras + últimas 20 entradas de auditoria.

**Response 200:**
```json
{
  "empresa": { "id": "...", "nome": "...", "gestor_id": "...", "ativo": true, "desativado_por_tipo": null, "motivo_desativacao": null, "created_at": "..." },
  "gestor": { "id": "...", "nome": "...", "email": "...", "cpf": "...", "status": "ATIVO" },
  "quadras": [ ... ],
  "audit": [ ... ]
}
```

---

### 3.4 Admin — Empresas / Complexos

---

#### `GET /admin/empresas`

Lista todos os complexos esportivos da plataforma, ordenados por nome.

**Response 200:**
```json
[
  {
    "id": "uuid",
    "nome": "Complexo Arena X",
    "endereco_resumo": "Rua X, 123 - São Paulo/SP",
    "descricao_complexo": "...",
    "gestor_id": "uuid-gestor",
    "link_google_maps": "https://maps.google.com/...",
    "link_site_ou_rede": "https://instagram.com/...",
    "ativo": true,
    "taxa_plataforma": 10.0,
    "desativado_por_tipo": null,
    "motivo_desativacao": null,
    "created_at": "2025-01-01T00:00:00.000Z",
    "status": "ATIVO"
  }
]
```

> `status` é um campo derivado: `"ATIVO"` se `ativo=true`, `"BLOQUEADO"` se `ativo=false`.

---

#### `POST /admin/empresas`

Cria novo complexo esportivo vinculado a um gestor.

**Body:**
```json
{
  "nome": "Complexo Arena X",
  "endereco_resumo": "Rua X, 123 - SP",
  "descricao_complexo": "Descrição do complexo",
  "link_google_maps": "https://maps.google.com/...",
  "link_site_ou_rede": "https://instagram.com/arenax",
  "gestor_id": "uuid-gestor",
  "taxa_plataforma": 10.0,
  "ativo": true
}
```

| Campo | Tipo | Obrigatório | Descrição |
|-------|------|-------------|-----------|
| `nome` | string | sim | Nome do complexo |
| `endereco_resumo` | string | sim | Endereço resumido |
| `gestor_id` | UUID | sim | ID do gestor responsável |
| `descricao_complexo` | string | não | Descrição |
| `link_google_maps` | string | não | URL do Google Maps |
| `link_site_ou_rede` | string | não | Site ou rede social |
| `taxa_plataforma` | number | não | Taxa (%) — default: `0` |
| `ativo` | boolean | não | Default: `true` |

**Response 201:** objeto completo da empresa criada

---

#### `GET /admin/empresas/:id/detalhe`

Retorna empresa + gestor responsável + quadras vinculadas.

**Response 200:**
```json
{
  "empresa": { "id": "...", "nome": "...", "slug": "...", "endereco_resumo": "...", "gestor_id": "...", "ativo": true, "taxa_plataforma": 10.0, "created_at": "..." },
  "gestor": { "id": "...", "nome": "...", "email": "...", "cpf": "...", "tipo": "GESTOR", "status": "ATIVO" },
  "contagens": { "quadras": 3 },
  "quadras": [ { "id": "...", "informacoes": "...", "tipo": "...", "modalidade": "...", "status": "ativa" } ]
}
```

---

#### `PUT /admin/empresas/:id`

Atualiza dados de um complexo. Todos os campos são opcionais.

**Body:**
```json
{
  "nome": "Novo Nome",
  "endereco_resumo": "Nova Rua, 456 - SP",
  "descricao_complexo": "...",
  "link_google_maps": "https://...",
  "link_site_ou_rede": "https://...",
  "gestor_id": "novo-uuid-gestor",
  "taxa_plataforma": 12.0,
  "ativo": false,
  "motivo_desativacao": "Débito em aberto"
}
```

> Quando `ativo=false`, `desativado_por_tipo` é automaticamente definido como `"ADMIN"`.
> Quando `ativo=true`, `desativado_por_tipo` e `motivo_desativacao` são limpos automaticamente.

**Response 200:** objeto atualizado da empresa

---

#### `PATCH /admin/empresas/:id/bloquear`

Bloqueia um complexo (atalho semântico para desativar).

**Body:**
```json
{ "motivo": "Débito em aberto" }
```

**Response 200:**
```json
{
  "id": "uuid",
  "nome": "Complexo X",
  "ativo": false,
  "desativado_por_tipo": "ADMIN",
  "motivo_desativacao": "Débito em aberto"
}
```

---

#### `PATCH /admin/empresas/:id/reativar`

Reativa um complexo bloqueado.

**Response 200:**
```json
{
  "id": "uuid",
  "nome": "Complexo X",
  "ativo": true,
  "desativado_por_tipo": null,
  "motivo_desativacao": null
}
```

---

#### `PATCH /admin/empresas/:id/arquivar`

Soft-delete: desativa o complexo sem excluí-lo do banco (marca como arquivado).

**Body:**
```json
{ "motivo": "Complexo encerrado" }
```

**Response 200:** objeto atualizado

---

#### `POST /admin/empresas/:id/trocar-gestor`

Transfere o complexo para outro gestor e tenta migrar as quadras.

**Body:**
```json
{
  "novoGestorId": "uuid-novo-gestor",
  "motivo": "Mudança de gestão"
}
```

**Response 200:**
```json
{
  "ok": true,
  "empresaId": "uuid",
  "gestorAnteriorId": "uuid-antigo",
  "novoGestorId": "uuid-novo",
  "migrouQuadras": true
}
```

---

#### `DELETE /admin/empresas/:id/excluir`

Hard-delete de um complexo. **Bloqueado** se houver quadras vinculadas.

**Response 200:**
```json
{ "ok": true }
```

**Erro `400`:** `"Não é permitido EXCLUIR este complexo porque existem quadras vinculadas."`

---

#### `DELETE /admin/empresas/:id?confirm=DELETE`

Hard-delete alternativo com confirmação obrigatória por query param.

**Query params:** `confirm=DELETE` (obrigatório)

**Headers opcionais:** `x-admin-delete-key: <ADMIN_DELETE_KEY>` (se configurado no `.env`)

**Bloqueado se:** existirem reservas com status diferente de `canceled` vinculadas a quadras do complexo.

**Response 200:**
```json
{
  "ok": true,
  "empresaId": "uuid",
  "quadrasApagadas": 3
}
```

---

### 3.5 Admin — Quadras

---

#### `GET /admin/quadras`

Lista global de quadras com filtros opcionais.

**Query params:**

| Param | Tipo | Obrigatório | Descrição |
|-------|------|-------------|-----------|
| `empresaId` | UUID | não | Filtra por empresa |
| `gestorId` | UUID | não | Filtra por gestor |
| `status` | string | não | `ativa` \| `inativa` \| `excluida` |
| `q` | string | não | Busca por tipo/material/modalidade |
| `incluirExcluidas` | qualquer | não | Se presente, inclui `status=excluida` |

**Response 200:**
```json
[
  {
    "id": "uuid",
    "empresa_id": "uuid",
    "gestor_id": "uuid",
    "tipo": "Quadra",
    "material": "Grama Sintética",
    "modalidade": "Futebol Society",
    "informacoes": "Quadra bem iluminada, vestiário incluso",
    "aviso": null,
    "status": "ativa",
    "desativado_por_tipo": null,
    "motivo_desativacao": null,
    "taxa_plataforma_override": null,
    "url_imagem_header": "https://supabase.co/storage/...",
    "url_imagem_2": null,
    "url_imagem_3": null,
    "created_at": "2025-01-01T00:00:00.000Z",
    "empresa": { "id": "...", "nome": "...", "endereco_resumo": "...", "gestor_id": "..." },
    "gestor": { "id": "...", "nome": "..." }
  }
]
```

---

#### `GET /admin/quadras/:id`

Detalhe de uma quadra específica.

**Response 200:** mesmo schema do item da listagem acima

**Erro `404`:** `"Quadra não encontrada."`

---

#### `POST /admin/quadras`

Cria nova quadra com upload de até 3 fotos.

**Content-Type:** `multipart/form-data`

| Campo | Tipo | Obrigatório | Descrição |
|-------|------|-------------|-----------|
| `empresaId` | string | sim | UUID da empresa |
| `tipo` | string | sim | Ex.: `"Quadra"`, `"Arena"` |
| `material` | string | sim | Ex.: `"Grama Sintética"`, `"Piso Emborrachado"` |
| `modalidade` | string | sim | Ex.: `"Futebol Society"`, `"Beach Tennis"` |
| `informacoes` | string | não | Descrição livre |
| `aviso` | string | não | Aviso especial |
| `status` | string | não | Default: `"ativa"` |
| `taxa_plataforma_override` | number | não | Sobrescreve a taxa padrão da empresa |
| `foto1` | file | não | Imagem principal (max 3MB) |
| `foto2` | file | não | Imagem 2 (max 3MB) |
| `foto3` | file | não | Imagem 3 (max 3MB) |

**Response 201:** objeto da quadra criada com URLs das imagens preenchidas

---

#### `PUT /admin/quadras/:id`

Atualiza dados de uma quadra (corpo JSON, sem upload de fotos).

---

#### `DELETE /admin/quadras/:id`

Remove uma quadra (hard delete).
**Bloqueado se:** houver reservas `pending` ou `paid` vinculadas.

---

### 3.6 Admin — Audit Log

---

#### `GET /admin/audit-log`

Histórico de ações administrativas filtrado por entidade.

**Query params:**

| Param | Tipo | Obrigatório | Descrição |
|-------|------|-------------|-----------|
| `entidade_tipo` | string | sim | `EMPRESA` \| `GESTOR` \| `QUADRA` |
| `entidade_id` | UUID | sim | ID da entidade |
| `limit` | number | não | Máx 200, default 50 |

**Response 200:**
```json
{
  "entidade_tipo": "EMPRESA",
  "entidade_id": "uuid",
  "itens": [
    {
      "id": "uuid",
      "created_at": "2025-01-15T14:30:00.000Z",
      "actor_tipo": "ADMIN",
      "actor_id": "uuid-admin",
      "acao": "BLOQUEAR_EMPRESA",
      "entidade_tipo": "EMPRESA",
      "entidade_id": "uuid",
      "resumo": "Empresa bloqueada: Complexo X",
      "payload": { "motivo": "Débito em aberto" },
      "actor_label": "João Admin • joao@admin.com • ATIVO",
      "entidade_label": "Complexo X • Rua X, 123 • INATIVO"
    }
  ]
}
```

> Os campos `actor_label` e `entidade_label` são enriquecidos pelo backend com nomes legíveis.

---

### 3.7 Admin — Financeiro e Repasses

---

#### `GET /admin/financeiro/resumo`

Resumo financeiro global ou filtrado por gestor e período.

**Query params:**

| Param | Tipo | Obrigatório | Descrição |
|-------|------|-------------|-----------|
| `inicio` \| `from` | YYYY-MM-DD | não | Início do período (default: início do mês atual) |
| `fim` \| `to` | YYYY-MM-DD | não | Fim do período (default: hoje) |
| `status` | string | não | Default: `"paid"` |
| `gestorId` | UUID | não | Filtra por gestor específico |

**Response 200:**
```json
{
  "periodo": { "inicio": "2025-01-01", "fim": "2025-01-31" },
  "status": "paid",
  "gestorId": null,
  "pendentesRepasse": { "qtd": 12, "valor": 1500.00 },
  "repassados": { "qtd": 30, "valor": 3800.00 },
  "repassesPendentes": { "qtd": 2, "valor": 900.00 },
  "repassesPagos": { "qtd": 5, "valor": 2500.00 }
}
```

---

#### `GET /admin/financeiro/gestores`

Visão consolidada de pagamentos agrupados por gestor no período.

**Query params:** `inicio`, `fim`, `status` (mesmos de `/admin/financeiro/resumo`)

**Response 200:**
```json
{
  "periodo": { "inicio": "2025-01-01", "fim": "2025-01-31" },
  "status": "paid",
  "itens": [
    {
      "gestor": { "id": "uuid", "nome": "Maria Souza", "email": "maria@email.com" },
      "qtd_pagamentos": 10,
      "total_bruto": 1500.00,
      "total_taxa": 150.00,
      "total_liquido": 1350.00,
      "pendentes_repasse": 4
    }
  ]
}
```

---

#### `GET /admin/repasses/eligiveis`

Lista pagamentos `paid` de um gestor no período que ainda não foram incluídos em nenhum repasse.

**Query params:**

| Param | Tipo | Obrigatório |
|-------|------|-------------|
| `gestorId` | UUID | sim |
| `inicio` | YYYY-MM-DD | não |
| `fim` | YYYY-MM-DD | não |

**Response 200:**
```json
{
  "periodo": { "inicio": "2025-01-01", "fim": "2025-01-31" },
  "gestorId": "uuid",
  "itens": [
    {
      "id": "uuid",
      "reserva_id": "uuid",
      "valor_total": 100.00,
      "taxa_plataforma": 10.00,
      "valor_liquido_gestor": 90.00,
      "status": "paid",
      "created_at": "..."
    }
  ]
}
```

---

#### `POST /admin/repasses`

Cria um repasse financeiro para um gestor, agrupando pagamentos elegíveis.

**Body:**
```json
{
  "gestorId": "uuid",
  "pagamentoIds": ["uuid1", "uuid2", "uuid3"],
  "observacao": "Repasse referente ao mês de janeiro/2025"
}
```

---

#### `POST /admin/repasses/:repasseId/vincular`

Vincula pagamentos adicionais a um repasse já existente.

**Path params:** `repasseId` (UUID do repasse)

---

#### `PUT /admin/repasses/:repasseId/marcar-pago`

Marca um repasse como pago.

**Path params:** `repasseId` (UUID do repasse)

---

### 3.8 Admin — Reservas

---

#### `GET /admin/reservas`

Lista todas as reservas da plataforma com filtros.

---

#### `POST /admin/reservas`

Cria uma reserva manualmente (Admin).

---

#### `PUT /admin/reservas/:id`

Atualiza uma reserva (Admin).

---

#### `DELETE /admin/reservas/:id`

Remove uma reserva (Admin).

---

### 3.9 Gestor — Empresa / Complexo

> Rotas desta seção exigem `Authorization: Bearer <token-gestor>` com `tipo = GESTOR`.
> Cada gestor possui **no máximo 1 complexo**.

---

#### `GET /gestor/empresas`

Retorna o complexo do gestor logado (array com 0 ou 1 item).

**Response 200:**
```json
[
  {
    "id": "uuid",
    "nome": "Complexo Arena X",
    "endereco_resumo": "Rua X, 123 - SP",
    "gestor_id": "uuid",
    "ativo": true,
    "taxa_plataforma": 10.0
  }
]
```

---

#### `POST /gestor/empresas`

Cria o complexo do gestor. Só permitido se o gestor ainda não tiver um complexo.

**Body:**
```json
{
  "nome": "Complexo Arena X",
  "endereco_resumo": "Rua X, 123 - SP",
  "link_google_maps": "https://maps.google.com/...",
  "link_site_ou_rede": "https://instagram.com/arenax",
  "descricao_complexo": "Descrição do complexo"
}
```

| Campo | Tipo | Obrigatório |
|-------|------|-------------|
| `nome` | string | sim |
| `endereco_resumo` | string | sim |
| `link_google_maps` | string | não |
| `link_site_ou_rede` | string | não |
| `descricao_complexo` | string | não |

**Response 201:** objeto completo da empresa criada

**Erro `409`:** `"Este gestor já possui um complexo cadastrado."`

---

#### `GET /gestor/empresas/:id`

Retorna o complexo do gestor. Valida que o `:id` pertence ao gestor logado.

---

#### `PUT /gestor/empresas/:id`

Atualiza o complexo do gestor.

**Body:** mesmos campos de `POST /gestor/empresas`, todos opcionais.

---

### 3.10 Gestor — Configurações do Complexo

---

#### `GET /gestor/configuracoes/complexo`

Retorna as configurações do complexo no formato normalizado do frontend.

---

#### `PUT /gestor/configuracoes/complexo`

Salva dados principais do complexo. Cria automaticamente se não existir; atualiza se já existir.

**Body:**
```json
{
  "nome": "Arena X",
  "cnpj": "12.345.678/0001-99",
  "email": "arena@email.com",
  "telefone": "11999999999",
  "descricao": "Descrição do complexo",
  "link_maps": "https://maps.google.com/...",
  "rede_social": "https://instagram.com/arenax"
}
```

| Campo | Obrigatório |
|-------|-------------|
| `nome` | sim |
| `email` | sim |
| `telefone` | sim |
| `cnpj`, `descricao`, `link_maps`, `rede_social` | não |

---

#### `PUT /gestor/configuracoes/endereco`

Salva o endereço completo do complexo. O `endereco_resumo` é gerado automaticamente.

**Body:**
```json
{
  "cep": "01310-100",
  "endereco": "Avenida Paulista",
  "numero": "1000",
  "complemento": "Sala 5",
  "bairro": "Bela Vista",
  "cidade": "São Paulo",
  "estado": "SP"
}
```

| Campo | Obrigatório |
|-------|-------------|
| `cep`, `endereco`, `numero`, `bairro`, `cidade`, `estado` | sim |
| `complemento` | não |

---

#### `PUT /gestor/configuracoes/financeiro`

Salva chave PIX e nome do titular para recebimento.

**Body:**
```json
{
  "chavePix": "contato@arenax.com.br",
  "nomeTitular": "Arena X LTDA"
}
```

**Campos obrigatórios:** `chavePix` e `nomeTitular`.

---

#### `POST /gestor/configuracoes/logo`

Upload do logo do complexo para o Supabase Storage.

**Content-Type:** `multipart/form-data`

| Campo | Tipo | Obrigatório |
|-------|------|-------------|
| `logo` | file | sim |

> Tamanho máximo: **3MB**. Formatos aceitos: qualquer `image/*`.

---

### 3.11 Gestor — Financeiro

---

#### `GET /gestor/financeiro/resumo`

Resumo financeiro das quadras do gestor no período.

**Query params:**

| Param | Tipo | Descrição |
|-------|------|-----------|
| `inicio` | YYYY-MM-DD | Default: início do mês atual |
| `fim` | YYYY-MM-DD | Default: hoje |
| `status` | string | Default: `"paid"` |

**Response 200:**
```json
{
  "periodo": { "inicio": "2025-01-01", "fim": "2025-01-31" },
  "status": "paid",
  "qtd_pagamentos": 10,
  "total_bruto": 1500.00,
  "total_taxa": 150.00,
  "total_liquido": 1350.00,
  "repassados_count": 6,
  "pendentes_repasse_count": 4
}
```

---

#### `GET /gestor/financeiro/pagamentos`

Lista de pagamentos das quadras do gestor com flag de repasse.

**Query params:** `inicio`, `fim`, `status`, `pagina` (default `1`), `limite` (default `200`, max `2000`)

**Response 200:**
```json
{
  "periodo": { "inicio": "2025-01-01", "fim": "2025-01-31" },
  "status": "paid",
  "pagina": 1,
  "limite": 200,
  "itens": [
    {
      "id": "uuid",
      "reserva_id": "uuid",
      "valor_total": 100.00,
      "taxa_plataforma": 10.00,
      "valor_liquido_gestor": 90.00,
      "status": "paid",
      "created_at": "2025-01-15T10:00:00.000Z",
      "repassado": false
    }
  ]
}
```

---

#### `GET /gestor/financeiro/repasses`

Lista os repasses recebidos pelo gestor.

**Query params:**

| Param | Tipo | Descrição |
|-------|------|-----------|
| `ano` | number | Filtro por competência. Obrigatório junto com `mes` |
| `mes` | number | Filtro por competência. Obrigatório junto com `ano` |
| `status` | string | `"pendente"` ou `"pago"` |

> Se enviar só `ano` sem `mes` (ou vice-versa), retorna `400`.

**Response 200:**
```json
{
  "itens": [
    {
      "id": "uuid",
      "gestor_id": "uuid",
      "competencia": "2025-01-01",
      "valor_total_bruto": 1500.00,
      "valor_total_taxa": 150.00,
      "valor_total_liquido": 1350.00,
      "status": "pendente",
      "data_pagamento": null,
      "observacao": null,
      "created_at": "...",
      "updated_at": null
    }
  ]
}
```

---

### 3.12 Gestor — Dashboard

---

#### `GET /gestor/dashboard-overview`

Visão geral do dashboard do gestor (contagens de reservas, pagamentos, etc.).

**Headers:** `Authorization: Bearer <token-gestor>`

---

### 3.13 Gestor — Reservas

> Rotas do gestor para gerenciar reservas das suas quadras.

---

#### `GET /gestor/reservas`

Lista reservas das quadras do gestor com filtros.

---

#### `GET /gestor/reservas/:id`

Detalhe de uma reserva (valida que pertence ao gestor).

---

#### `GET /gestor/reservas/grade`

Grade de reservas no formato calendário, agrupada por quadra e data.

---

#### `PUT /gestor/reservas/:id`

Atualiza dados de uma reserva.

---

#### `PATCH /gestor/reservas/:id` (múltiplas variações)

Atualizações parciais de status da reserva (cancelar, confirmar, etc.).

---

#### `DELETE /gestor/reservas/:id`

Cancela/remove uma reserva das quadras do gestor.

---

### 3.14 WhatsApp Flow e Webhooks

---

#### `GET /webhook`

Verificação do webhook do WhatsApp (Meta). Responde ao challenge de verificação.

> Não requer autenticação JWT. Usado pela Meta para validar o endpoint.

---

#### `POST /webhook`

Recebe mensagens e eventos do WhatsApp. Valida assinatura HMAC-SHA256 com `APP_SECRET`.

> Não requer autenticação JWT. A autenticidade é verificada pela assinatura da Meta.

---

#### `POST /flow-data`

Endpoint de dados do WhatsApp Flow. Recebe payload criptografado (RSA-OAEP + AES-GCM), descriptografa com `private.pem` e retorna dados de agendamento.

> Não requer autenticação JWT. A chave privada RSA é carregada de `whatsapp_flow_chaves/private.pem`.

---

#### `POST /mp-webhook`

Webhook do Mercado Pago. Recebe notificações de pagamento PIX e atualiza o status da reserva e do pagamento no banco.

> Não requer autenticação JWT.

---

### 3.15 Utilitários

---

#### `GET /qr-temp/:id`

Retorna dados temporários de QR Code para pagamento PIX.

---

#### `GET /img?url=<url>`

Proxy de imagem: busca imagem do Supabase Storage e retorna em Base64.

---

### 3.16 Debug (somente ADMIN)

---

#### `GET /teste-cron`

Simula manualmente a execução dos cron jobs de cancelamento e faturamento.

---

#### `POST /debug/financeiro/simular-pagamento`

Simula um pagamento para fins de teste.

---

## 4. Códigos de Status e Erros

### Status HTTP utilizados

| Código | Significado | Quando ocorre |
|--------|------------|---------------|
| `200` | OK | Requisição bem-sucedida (GET, PUT, PATCH, DELETE) |
| `201` | Created | Recurso criado com sucesso (POST) |
| `400` | Bad Request | Dados inválidos, campos faltando, regra de negócio violada |
| `401` | Unauthorized | Token ausente, inválido ou expirado |
| `403` | Forbidden | Sem permissão para o recurso (tipo de usuário incorreto) |
| `404` | Not Found | Recurso não encontrado |
| `409` | Conflict | Conflito: duplicidade de email/CPF, reserva ativa impedindo exclusão |
| `500` | Internal Server Error | Erro inesperado no servidor |

### Formato do body de erro

Todos os erros seguem o mesmo envelope simples:

```json
{
  "error": "Mensagem descritiva do erro."
}
```

> Não existe campo `code` numérico interno nem `stack` trace exposto em produção.

### Padrão de sucesso

Respostas de sucesso não seguem um envelope obrigatório único. Dependendo da rota:

- Retornam `{ "ok": true }` para ações sem payload relevante
- Retornam diretamente o objeto criado/atualizado (ex.: objeto da empresa, gestor, etc.)
- Retornam arrays diretamente (ex.: listagens)
- Retornam objetos com chaves específicas (ex.: `{ "ok": true, "usuario": {...} }`)

---

## 5. Contratos de Dados

### 5.1 Gestor / Usuário (`gestores`)

| Campo | Tipo | Nulo | Descrição |
|-------|------|------|-----------|
| `id` | UUID | não | Chave primária |
| `nome` | string | não | Nome completo |
| `email` | string | não | Email único (sempre minúsculas) |
| `cpf` | string | não | CPF com 11 dígitos (sem formatação) |
| `telefone` | string | sim | Telefone com DDD |
| `tipo` | string | não | `"ADMIN"` ou `"GESTOR"` |
| `status` | string | não | `"ATIVO"` ou `"INATIVO"` |
| `senha_hash` | string | sim | Hash bcrypt da senha. `null` = conta não ativada ainda |
| `precisa_trocar_senha` | boolean | não | `true` = exige troca de senha no próximo login |
| `taxa_plataforma_global` | number | sim | Taxa padrão (%) para gestores. `null` = sem taxa definida |
| `reset_token_hash` | string | sim | Hash SHA-256 do token de redefinição de senha (expira em 1h) |
| `reset_token_expira_em` | timestamptz | sim | Data/hora de expiração do token de reset |
| `created_at` | timestamptz | não | Data de criação |

---

### 5.2 Empresa / Complexo (`empresas`)

| Campo | Tipo | Nulo | Descrição |
|-------|------|------|-----------|
| `id` | UUID | não | Chave primária |
| `nome` | string | não | Nome do complexo |
| `slug` | string | sim | Slug para URL amigável |
| `endereco_resumo` | string | sim | Endereço resumido (gerado automaticamente) |
| `cep` | string | sim | CEP |
| `endereco` | string | sim | Logradouro |
| `numero` | string | sim | Número |
| `complemento` | string | sim | Complemento |
| `bairro` | string | sim | Bairro |
| `cidade` | string | sim | Cidade |
| `estado` | string | sim | UF (2 letras) |
| `descricao_complexo` | string | sim | Descrição livre |
| `link_google_maps` | string | sim | URL do Google Maps |
| `link_site_ou_rede` | string | sim | Site ou rede social |
| `cnpj` | string | sim | CNPJ |
| `email` | string | sim | Email do complexo |
| `telefone` | string | sim | Telefone |
| `chave_pix` | string | sim | Chave PIX para recebimento |
| `nome_titular` | string | sim | Nome do titular da conta PIX |
| `gestor_id` | UUID | não | FK para `gestores.id` |
| `ativo` | boolean | não | `true` = ativo / `false` = bloqueado |
| `desativado_por_tipo` | string | sim | `"ADMIN"` ou `"GESTOR"` — quem desativou |
| `motivo_desativacao` | string | sim | Motivo do bloqueio |
| `taxa_plataforma` | number | não | Taxa da plataforma (%) — default `0` |
| `created_at` | timestamptz | não | Data de criação |

---

### 5.3 Quadra (`quadras`)

| Campo | Tipo | Nulo | Descrição |
|-------|------|------|-----------|
| `id` | UUID | não | Chave primária |
| `empresa_id` | UUID | não | FK para `empresas.id` |
| `gestor_id` | UUID | não | FK para `gestores.id` |
| `tipo` | string | não | Ex.: `"Quadra"`, `"Arena"`, `"Campo"` |
| `material` | string | não | Ex.: `"Grama Sintética"`, `"Saibro"`, `"Piso Emborrachado"` |
| `modalidade` | string | não | Ex.: `"Futebol Society"`, `"Beach Tennis"`, `"Vôlei"` |
| `informacoes` | string | sim | Descrição livre da quadra |
| `aviso` | string | sim | Aviso especial (ex.: manutenção) |
| `status` | string | não | `"ativa"` \| `"inativa"` \| `"excluida"` |
| `desativado_por_tipo` | string | sim | `"ADMIN"` ou `"GESTOR"` |
| `motivo_desativacao` | string | sim | Motivo da inativação |
| `taxa_plataforma_override` | number | sim | Sobrescreve a taxa padrão da empresa. `null` = usa a taxa da empresa |
| `url_imagem_header` | string | sim | URL da imagem principal (Supabase Storage) |
| `url_imagem_2` | string | sim | URL da imagem 2 |
| `url_imagem_3` | string | sim | URL da imagem 3 |
| `created_at` | timestamptz | não | Data de criação |

---

### 5.4 Reserva (`reservas`)

| Campo | Tipo | Nulo | Descrição |
|-------|------|------|-----------|
| `id` | UUID | não | Chave primária |
| `quadra_id` | UUID | não | FK para `quadras.id` |
| `data` | date | não | Data da reserva (YYYY-MM-DD) |
| `hora` | time | não | Horário da reserva |
| `status` | string | não | `"pending"` \| `"paid"` \| `"canceled"` |
| `pago_via_pix` | boolean | sim | `true` = pago via PIX (Mercado Pago) |

> Observação: a tabela `reservas` pode conter campos adicionais não documentados aqui. Consulte o banco de dados para o schema completo.

**Regras de status:**
- `pending` e `paid` bloqueiam o horário (a quadra fica indisponível)
- `canceled` libera o horário

---

### 5.5 Pagamento (`pagamentos`)

| Campo | Tipo | Nulo | Descrição |
|-------|------|------|-----------|
| `id` | UUID | não | Chave primária |
| `reserva_id` | UUID | não | FK para `reservas.id` |
| `valor_total` | numeric | não | Valor total pago pelo cliente |
| `taxa_plataforma` | numeric | não | Valor retido pela plataforma VaiTerPlay |
| `valor_liquido_gestor` | numeric | não | Valor líquido a ser repassado ao gestor |
| `status` | string | não | `"paid"` \| `"pending"` \| `"canceled"` |
| `created_at` | timestamptz | não | Data do pagamento |

---

### 5.6 Repasse (`repasses`)

| Campo | Tipo | Nulo | Descrição |
|-------|------|------|-----------|
| `id` | UUID | não | Chave primária |
| `gestor_id` | UUID | não | FK para `gestores.id` |
| `competencia` | date | não | Competência do repasse (YYYY-MM-DD, sempre dia 01 do mês) |
| `valor_total_bruto` | numeric | não | Soma dos valores brutos dos pagamentos incluídos |
| `valor_total_taxa` | numeric | não | Soma das taxas retidas |
| `valor_total_liquido` | numeric | não | Valor líquido total a repassar ao gestor |
| `status` | string | não | `"pendente"` \| `"pago"` |
| `data_pagamento` | date | sim | Data efetiva do pagamento ao gestor |
| `observacao` | string | sim | Observação livre |
| `created_at` | timestamptz | não | Data de criação do repasse |
| `updated_at` | timestamptz | sim | Data da última atualização |

---

### 5.7 Repasse-Pagamento (`repasses_pagamentos`)

Tabela de junção que vincula pagamentos a repasses.

| Campo | Tipo | Nulo | Descrição |
|-------|------|------|-----------|
| `repasse_id` | UUID | não | FK para `repasses.id` |
| `pagamento_id` | UUID | não | FK para `pagamentos.id` |

---

### 5.8 Audit Log (`audit_log`)

| Campo | Tipo | Nulo | Descrição |
|-------|------|------|-----------|
| `id` | UUID | não | Chave primária |
| `actor_tipo` | string | sim | `"ADMIN"` \| `"GESTOR"` \| `"DESCONHECIDO"` |
| `actor_id` | UUID | sim | ID do usuário que executou a ação |
| `acao` | string | não | Código da ação (ex.: `"BLOQUEAR_EMPRESA"`, `"CRIAR_USUARIO_PAINEL"`) |
| `entidade_tipo` | string | sim | `"EMPRESA"` \| `"GESTOR"` \| `"QUADRA"` \| `"USUARIO"` etc. |
| `entidade_id` | UUID | sim | ID da entidade afetada |
| `resumo` | string | sim | Descrição legível da ação |
| `payload` | jsonb | sim | Dados adicionais da ação (objeto livre) |
| `created_at` | timestamptz | não | Data/hora da ação |

**Exemplos de valores de `acao`:**
- `BLOQUEAR_EMPRESA`
- `REATIVAR_EMPRESA`
- `ARQUIVAR_EMPRESA`
- `EXCLUIR_EMPRESA`
- `ADMIN_HARD_DELETE_EMPRESA`
- `ADMIN_TROCAR_GESTOR_EMPRESA`
- `CRIAR_USUARIO_PAINEL`
- `ADMIN_GESTOR_DETALHE`
- `ADMIN_EMPRESA_DETALHE`
- `ADMIN_CONSULTA`
- `ADMIN_AUDIT_LOG_LIST`

---

## 6. Variáveis de Ambiente

| Variável | Obrigatório | Descrição |
|----------|-------------|-----------|
| `SUPABASE_URL` | sim | URL do projeto Supabase |
| `SUPABASE_SERVICE_ROLE_KEY` | sim* | Chave de serviço do Supabase (ignora RLS). Alias: `SUPABASE_KEY` |
| `JWT_SECRET` | sim | Chave secreta forte para assinar tokens JWT |
| `MERCADOPAGO_ACCESS_TOKEN` | sim | Token de acesso do Mercado Pago |
| `PORT` | não | Porta do servidor Express (default do Express: `3000`) |
| `FRONTEND_BASE_URL` | não | Base URL do frontend para links de email (default: `https://www.vaiterplay.com.br`) |
| `RESEND_API_KEY` | não** | API key do serviço de email Resend |
| `MAIL_FROM_EMAIL` | não** | Email remetente (ex.: `onboarding@resend.dev`) |
| `MAIL_FROM_NAME` | não | Nome do remetente (default: `VaiTerPlay`) |
| `EMAIL_DEV_MODE` | não | `1` = simula envio de email e retorna `link_dev` no response (default: `1`) |
| `WEBHOOK_VERIFY_TOKEN` | sim | Token de verificação do webhook Meta/WhatsApp |
| `APP_SECRET` | sim | App Secret do Meta para validação de assinatura HMAC-SHA256 |
| `WHATSAPP_PHONE_ID` | sim | Phone Number ID do WhatsApp Business |
| `WHATSAPP_TOKEN` | sim | Token de acesso da API do WhatsApp |
| `FLOW_ID_AGENDAMENTO` | sim | ID do Flow de agendamento no Meta |
| `FLOW_ID_MEUS_AGENDAMENTOS` | sim | ID do Flow de listagem de agendamentos no Meta |
| `ADMIN_DELETE_KEY` | não | Chave mestre extra para autorizar hard-delete de empresas (`x-admin-delete-key` header) |

> *Se `SUPABASE_SERVICE_ROLE_KEY` não estiver definida, o sistema usa `SUPABASE_KEY` como fallback.
> **Obrigatório apenas em produção (`EMAIL_DEV_MODE=0`).

---

## 7. Tarefas Agendadas (Cron Jobs)

O sistema usa `node-cron` para duas tarefas automáticas:

| Frequência | Fuso Horário | Descrição |
|------------|-------------|-----------|
| A cada minuto (`* * * * *`) | UTC (padrão) | Cancela reservas com PIX expirado (`status=pending` sem confirmação de pagamento) |
| Diariamente às 3h (`0 3 * * *`) | `America/Sao_Paulo` | Faturamento mensal: gera cobranças de assinatura dos gestores com trial expirado |

---

## 8. Arquivos de Sistema

| Arquivo | Localização | Descrição |
|---------|-------------|-----------|
| `private.pem` | `backend/whatsapp_flow_chaves/private.pem` | Chave RSA privada para descriptografar dados do WhatsApp Flow. **Obrigatória** — o servidor encerra se não encontrar o arquivo. |
| `.env` | `backend/.env` | Variáveis de ambiente (não versionar) |
