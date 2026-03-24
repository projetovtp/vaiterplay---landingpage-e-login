// ==========================================================
// VaiTerPlay - index.js PREMIUM (Webhook + Flow + Supabase + PIX)
// + Criptografia Híbrida para /flow-data (RSA-OAEP + AES-GCM)
// ==========================================================
console.log("[BOOT] index.js carregado de:", __filename);
console.log("[BOOT] CWD atual:", process.cwd());

require("dotenv").config();
const cors = require("cors");
const express = require("express");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const { createClient } = require("@supabase/supabase-js");
const mercadopago = require("mercadopago");
const cron = require("node-cron");
const multer = require("multer");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");

// ---------------------------------------------
// SUPABASE - INICIALIZAÇÃO + LOG DE DEBUG
// ---------------------------------------------
const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey =
  process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY;

console.log("[SUPABASE] URL:", supabaseUrl);
console.log("[SUPABASE] KEY definida?:", !!supabaseKey);

if (!supabaseUrl || !supabaseKey) {
  console.error("[SUPABASE] Variáveis de ambiente faltando ou inválidas!");
}


// Middleware: verifica o JWT do painel (Admin/Gestor)
function montarUsuarioPainelDoToken(decoded = {}) {
  return {
    id: decoded.id,
    nome: decoded.nome || "",
    email: decoded.email || "",
    tipo: String(decoded.tipo || "GESTOR").toUpperCase(),
  };
}

function authPainel(req, res, next) {
  try {
    const authHeader = req.headers.authorization || req.headers.Authorization;

    if (!authHeader || !String(authHeader).startsWith("Bearer ")) {
      return res.status(401).json({ error: "Token não informado." });
    }

    const token = String(authHeader).split(" ")[1];

    if (!process.env.JWT_SECRET) {
      console.error("[AUTH] JWT_SECRET não definido no .env");
      return res
        .status(500)
        .json({ error: "Falha de configuração de segurança (JWT)." });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const usuarioPainel = montarUsuarioPainelDoToken(decoded);

    // Canoniza em todos os nomes usados no projeto
    req.usuarioPainel = usuarioPainel;
    req.user = usuarioPainel;
    req.auth = usuarioPainel;

    next();
  } catch (err) {
    console.error("[AUTH] Erro ao validar token:", err);
    return res.status(401).json({ error: "Token inválido ou expirado." });
  }
}
function gerarTokenAleatorio(bytes = 32) {
  return crypto.randomBytes(bytes).toString("hex");
}

function sha256Hex(texto) {
  return crypto.createHash("sha256").update(texto).digest("hex");
}

// Regras simples de senha (nível médio)
function validarSenhaMedia(senha) {
  if (!senha || typeof senha !== "string") return "Senha inválida.";
  if (senha.length < 8) return "A senha deve ter no mínimo 8 caracteres.";
  if (!/[A-Za-z]/.test(senha) || !/[0-9]/.test(senha)) {
    return "A senha deve conter letras e números.";
  }
  return null;
}

/**
 * Envio de email: deixe pronto pra plugar provedor.
 * No DEV, a gente só imprime o link no console pra você testar.
 */
// ==================================================
// EMAIL (Resend) — envio real + fallback DEV MODE
// Variáveis .env:
//   RESEND_API_KEY=re_...
//   MAIL_FROM_EMAIL=onboarding@resend.dev (ou o permitido no painel Resend)
//   MAIL_FROM_NAME=VaiTerPlay
//   EMAIL_DEV_MODE=1 (dev) | 0 (prod)
// ==================================================
async function enviarEmail(toEmail, subject, html) {
  const devMode = String(process.env.EMAIL_DEV_MODE || "1") === "1";

  if (devMode) {
    console.log("[EMAIL DEV_MODE=1] Simulando envio de email.");
    console.log("  To:", toEmail);
    console.log("  Subject:", subject);
    return true;
  }

  const apiKey = String(process.env.RESEND_API_KEY || "").trim();
  const fromEmail = String(process.env.MAIL_FROM_EMAIL || "").trim();
  const fromName = String(process.env.MAIL_FROM_NAME || "VaiTerPlay").trim();

  if (!apiKey) {
    console.error("[EMAIL] RESEND_API_KEY ausente no .env");
    return false;
  }

  if (!fromEmail) {
    console.error("[EMAIL] MAIL_FROM_EMAIL ausente no .env");
    return false;
  }

  if (!toEmail) {
    console.error("[EMAIL] Destinatário vazio (toEmail)");
    return false;
  }

  try {
    const payload = {
      from: `${fromName} <${fromEmail}>`,
      to: [toEmail],
      subject,
      html,
    };

    const resp = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });

    const text = await resp.text();

    if (!resp.ok) {
      console.error("[EMAIL] Resend respondeu erro:", resp.status, text);
      return false;
    }

    console.log("[EMAIL] Resend enviado com sucesso:", resp.status, text);
    return true;
  } catch (err) {
    console.error("[EMAIL] Falha ao enviar via Resend (detalhes):", {
      message: err?.message,
      code: err?.code,
      name: err?.name,
      stack: err?.stack,
      status: err?.response?.status,
      data: err?.response?.data,
    });
    return false;
  }
}


function getFrontendBaseUrl() {
  // 1) usa a ENV se existir
  // 2) se não existir, usa o domínio novo (www)
  const raw =
    (process.env.FRONTEND_BASE_URL || "").trim() ||
    "https://www.vaiterplay.com.br";

  // remove barras finais para evitar "https://...//resetar-senha"
  return raw.replace(/\/+$/, "");
}


// Middleware: restringe por tipo de usuário (ADMIN, GESTOR etc.)
function permitirTipos(...tiposPermitidos) {
  return (req, res, next) => {
    if (!req.usuarioPainel || !req.usuarioPainel.tipo) {
      return res.status(401).json({ error: "Usuário não autenticado." });
    }

    // tipo do banco vem "ADMIN"/"GESTOR" → padroniza em maiúsculo
    const tipoUsuario = String(req.usuarioPainel.tipo).toUpperCase();

    if (!tiposPermitidos.includes(tipoUsuario)) {
      return res
        .status(403)
        .json({ error: "Você não tem permissão para acessar este recurso." });
    }

    next();
  };
}




// Vamos guardar os arquivos em memória para depois mandar pro Supabase Storage
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 3 * 1024 * 1024, // ~3MB por arquivo
    files: 3
  }
});
// =====================================================
// 2.1) HELPERS — Normalização de status (1x no topo)
// Padrão oficial do projeto: pending | paid | canceled
// Aceita legados: pendente/pago/cancelado (pt-BR) e variantes
// =====================================================
function normalizeReservaStatus(input) {
  const v = String(input || "").trim().toLowerCase();

  if (!v) return "pending";

  // Legados PT-BR / variações comuns
  if (v === "pendente" || v === "pending") return "pending";
  if (v === "pago" || v === "paid") return "paid";
  if (v === "cancelado" || v === "canceled" || v === "cancelled") return "canceled";

  // Outras variações (se algum dia aparecer algo diferente, cai em pending por segurança)
  if (v.includes("pend")) return "pending";
  if (v.includes("paid") || v.includes("pago")) return "paid";
  if (v.includes("cancel")) return "canceled";

  // fallback seguro
  return "pending";
}

function isReservaBloqueante(status) {
  const st = normalizeReservaStatus(status);
  return st === "pending" || st === "paid";
}

function isReservaCancelada(status) {
  return normalizeReservaStatus(status) === "canceled";
}


// ---------------------------------------------------------
// FUNÇÃO AUXILIAR: baixa imagem (Supabase) e converte em Base64
// ---------------------------------------------------------
async function fetchImageAsBase64(imageUrl) {
  try {
    const response = await fetch(imageUrl);

    if (!response.ok) {
      console.error("[Base64] Erro HTTP ao buscar imagem:", response.status, imageUrl);
      return "";
    }

    const contentType = response.headers.get("content-type") || "";
    if (!contentType.startsWith("image/")) {
      console.error("[Base64] Resposta não é imagem. content-type =", contentType);
      return "";
    }

    const buffer = await response.arrayBuffer();
    const base64String = Buffer.from(buffer).toString("base64");
    return `data:${contentType};base64,${base64String}`;
  } catch (e) {
    console.error("[Base64] Erro ao converter imagem:", e.message);
    return "";
  }
}




// -----------------------------------------
// 0. Carrega chave privada (RSA) da pasta whatsapp_flow_chaves
// -----------------------------------------
let PRIVATE_KEY;
try {
  const privateKeyPath = path.join(__dirname, "whatsapp_flow_chaves", "private.pem");
  PRIVATE_KEY = fs.readFileSync(privateKeyPath, "utf8");
  console.log("[CRYPTO] private.pem carregado com sucesso");
} catch (err) {
  console.error("[CRYPTO] ERRO ao carregar private.pem:", err.message);
  console.error("Certifique-se de que o arquivo whatsapp_flow_chaves/private.pem existe.");
  process.exit(1);
}

// -----------------------------------------
// 1. Variáveis de ambiente
// -----------------------------------------
const {
  SUPABASE_URL,
  SUPABASE_KEY,
  WEBHOOK_VERIFY_TOKEN,
  APP_SECRET,
  WHATSAPP_PHONE_ID,
  WHATSAPP_TOKEN,
  FLOW_ID_AGENDAMENTO,
  FLOW_ID_MEUS_AGENDAMENTOS,
  MERCADOPAGO_ACCESS_TOKEN,
  PORT,
  JWT_SECRET
} = process.env;

if (!JWT_SECRET) {
  console.warn(
    "[AUTH] Atenção: JWT_SECRET não definido no .env. " +
      "Defina uma chave forte para os tokens do painel."
  );
}


console.log("[CONF] FLOW_ID_AGENDAMENTO =", FLOW_ID_AGENDAMENTO);
console.log("[CONF] FLOW_ID_MEUS_AGENDAMENTOS =", FLOW_ID_MEUS_AGENDAMENTOS);

// -----------------------------------------
// 2. Clientes externos (Supabase / Mercado Pago)
// -----------------------------------------
const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);
const supabaseAdmin = supabase; // alias p/ rotas admin (fura RLS quando necessário)

const mpClient = new mercadopago.MercadoPagoConfig({
  accessToken: MERCADOPAGO_ACCESS_TOKEN
});
const mpPayment = new mercadopago.Payment(mpClient);

// -----------------------------------------
// 3. App Express
// -----------------------------------------
const app = express();

app.use(
  cors({
    origin: [
      "http://localhost:5173",          // frontend Vite (local)
      "https://vaiterplay.netlify.app", // frontend Netlify (produção antiga)
      "https://vaiterplay.com.br",      // domínio novo
      "https://www.vaiterplay.com.br",  // domínio novo com www
    ],
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
    credentials: true,
  })
);
app.get("/", (req, res) => res.status(200).send("OK"));
app.get("/ping", (req, res) => res.status(200).json({ ok: true }));

// Vamos parsear JSON normalmente em TODAS as rotas
// e, ao mesmo tempo, guardar o rawBody para validar
// a assinatura do /webhook.
app.use(
  express.json({
    verify: (req, res, buf) => {
      req.rawBody = buf.toString("utf8");
    }
  })
);
// ==========================================================
// BLOCO LOGIN / AUTENTICAÇÃO PAINEL (Admin / Gestor)
// ==========================================================

/**
 * Gera um token JWT para o painel (Admin/Gestor),
 * usando os dados da tabela "gestores".
 */
function gerarTokenPainel(gestor) {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    console.error("[AUTH] JWT_SECRET não definido no .env");
    throw new Error("JWT_SECRET não definido");
  }

  const payload = {
    id: gestor.id,
    tipo: gestor.tipo, // 'ADMIN' ou 'GESTOR'
    nome: gestor.nome,
    email: gestor.email,
  };

  return jwt.sign(payload, secret, { expiresIn: "8h" });
}

/**
 * Middleware genérico para proteger rotas do painel.
 * Lê o cabeçalho Authorization: Bearer <token>.
 */
function autenticarPainel(req, res, next) {
  return authPainel(req, res, next);
}

/**
 * Middleware extra: garante que o usuário logado seja ADMIN.
 * Use nas rotas /admin/*.
 */
function garantirAdmin(req, res, next) {
  const tipo = String(
    req.usuarioPainel?.tipo || req.user?.tipo || ""
  ).toUpperCase();

  if (tipo !== "ADMIN") {
    return res
      .status(403)
      .json({ error: "Acesso permitido apenas para ADMIN." });
  }

  return next();
}

/**
 * Rota de login do painel (Admin / Gestor).
 * Usa a tabela "gestores" (já existente).
 *
 * POST /auth/login
 * Body JSON: { "email": "exemplo@teste.com", "senha": "123456" }
 */
app.post("/auth/login", async (req, res) => {
  try {
    const { email, senha } = req.body || {};

    if (!email || !senha) {
      return res
        .status(400)
        .json({ error: "Email e senha são obrigatórios." });
    }

    const emailNorm = String(email).trim().toLowerCase();

    const { data: gestores, error } = await supabase
      .from("gestores")
      .select("id, nome, email, senha_hash, tipo, status, precisa_trocar_senha")
      .eq("email", emailNorm)
      .limit(1);

    if (error) {
      console.error("[AUTH] Erro ao buscar gestor:", error);
      return res.status(500).json({ error: "Erro ao buscar usuário." });
    }

    const gestor = gestores && gestores[0];

    if (!gestor) {
      return res.status(401).json({ error: "Usuário ou senha inválidos." });
    }

    if (gestor.status && String(gestor.status).toUpperCase() !== "ATIVO") {
      return res.status(403).json({
        error: "Usuário inativo. Fale com o administrador do sistema.",
      });
    }

    // ✅ PONTO CRÍTICO DO MODELO A:
    // Se ainda não tem senha definida, não tenta bcrypt.compare.
    if (!gestor.senha_hash) {
      return res.status(403).json({
        error:
          "Conta ainda não ativada (sem senha definida). Clique em 'Esqueci minha senha' para criar sua senha e acessar.",
      });
    }

    const senhaOk = await bcrypt.compare(String(senha), String(gestor.senha_hash));

    if (!senhaOk) {
      return res.status(401).json({ error: "Usuário ou senha inválidos." });
    }

    if (gestor.tipo !== "ADMIN" && gestor.tipo !== "GESTOR") {
      console.warn("[AUTH] Usuário com tipo inesperado tentando logar:", gestor.tipo);
    }

    const token = gerarTokenPainel(gestor);

    return res.json({
  token,
  usuario: montarRespostaUsuarioPainel(gestor),
});
  } catch (err) {
    console.error("[AUTH] Erro inesperado no login:", err);
    return res.status(500).json({ error: "Erro interno no login." });
  }
});
// ======================================
// AUTH - VALIDAR TOKEN
// GET /auth/validar-token
// ======================================
app.get("/auth/validar-token", authPainel, async (req, res) => {
  try {
    const userId = req.usuarioPainel?.id;

    if (!userId) {
      return res.status(401).json({ error: "Não autenticado." });
    }

    const { data, error } = await supabase
      .from("gestores")
      .select("id, nome, email, tipo, status, precisa_trocar_senha")
      .eq("id", userId)
      .limit(1);

    if (error) {
      console.error("[AUTH/VALIDAR-TOKEN] Erro ao buscar usuário:", error);
      return res.status(500).json({ error: "Erro ao validar sessão." });
    }

    const gestor = data && data[0];

    if (!gestor) {
      return res.status(401).json({ error: "Usuário não encontrado." });
    }

    if (gestor.status && String(gestor.status).toUpperCase() !== "ATIVO") {
      return res.status(403).json({
        error: "Usuário inativo. Fale com o administrador do sistema.",
      });
    }

    return res.json({
  ok: true,
  usuario: montarRespostaUsuarioPainel(gestor),
});
  } catch (err) {
    console.error("[AUTH/VALIDAR-TOKEN] Erro inesperado:", err);
    return res.status(500).json({ error: "Erro interno ao validar token." });
  }
});

// ======================================
// AUTH - REFRESH TOKEN
// POST /auth/refresh
// ======================================
app.post("/auth/refresh", authPainel, async (req, res) => {
  try {
    const userId = req.usuarioPainel?.id;

    if (!userId) {
      return res.status(401).json({ error: "Não autenticado." });
    }

    const { data, error } = await supabase
      .from("gestores")
      .select("id, nome, email, tipo, status, precisa_trocar_senha")
      .eq("id", userId)
      .limit(1);

    if (error) {
      console.error("[AUTH/REFRESH] Erro ao buscar usuário:", error);
      return res.status(500).json({ error: "Erro ao renovar sessão." });
    }

    const gestor = data && data[0];

    if (!gestor) {
      return res.status(401).json({ error: "Usuário não encontrado." });
    }

    if (gestor.status && String(gestor.status).toUpperCase() !== "ATIVO") {
      return res.status(403).json({
        error: "Usuário inativo. Fale com o administrador do sistema.",
      });
    }

    const token = gerarTokenPainel(gestor);

    return res.json({
  token,
  usuario: montarRespostaUsuarioPainel(gestor),
});
  } catch (err) {
    console.error("[AUTH/REFRESH] Erro inesperado:", err);
    return res.status(500).json({ error: "Erro interno ao renovar token." });
  }
});
function montarRespostaUsuarioPainel(gestor) {
  return {
    id: gestor.id,
    nome: gestor.nome,
    email: gestor.email,
    tipo: String(gestor.tipo || "GESTOR").toLowerCase(),
    precisa_trocar_senha: !!gestor.precisa_trocar_senha,
  };
}

async function buscarGestorPorEmail(emailNorm, extraSelect = "") {
  const colunas = [
    "id",
    "nome",
    "email",
    "tipo",
    "status",
    "senha_hash",
    "precisa_trocar_senha",
    "reset_token_hash",
    "reset_token_expira_em",
    extraSelect || "",
  ]
    .filter(Boolean)
    .join(", ");

  const { data, error } = await supabase
    .from("gestores")
    .select(colunas)
    .eq("email", emailNorm)
    .limit(1);

  if (error) throw error;
  return (data || [])[0] || null;
}

async function gerarLinkResetParaGestor(gestor, assunto = "Redefinir senha (VaiTerPlay)") {
  const token = gerarTokenAleatorio(32);
  const tokenHash = sha256Hex(token);
  const expiraEm = new Date(Date.now() + 60 * 60 * 1000).toISOString();

  const { error: upErr } = await supabase
    .from("gestores")
    .update({
      reset_token_hash: tokenHash,
      reset_token_expira_em: expiraEm,
    })
    .eq("id", gestor.id);

  if (upErr) throw upErr;

  const base = getFrontendBaseUrl();
  const link = `${base}/resetar-senha?email=${encodeURIComponent(
    gestor.email
  )}&token=${encodeURIComponent(token)}`;

  const html = `
    <div style="font-family: Arial, sans-serif; line-height: 1.4;">
      <h2>${gestor.senha_hash ? "Redefinição de senha" : "Ativação de acesso"} – VaiTerPlay</h2>
      <p>Olá, ${gestor.nome || "Usuário"}.</p>
      <p>
        ${
          gestor.senha_hash
            ? "Para redefinir sua senha, clique no link abaixo:"
            : "Para criar sua senha e ativar seu acesso, clique no link abaixo:"
        }
      </p>
      <p><a href="${link}" target="_blank" rel="noreferrer">${link}</a></p>
      <p>Esse link expira em 1 hora.</p>
      <p>Se você não solicitou, ignore este email.</p>
    </div>
  `;

  const enviado = await enviarEmail(gestor.email, assunto, html);

  return {
    enviado,
    link,
  };
}

async function handleEsqueciSenha(req, res) {
  try {
    const { email } = req.body || {};
    const emailNorm = String(email || "").trim().toLowerCase();

    if (!emailNorm) {
      return res.json({ ok: true });
    }

    let gestor = null;
    try {
      gestor = await buscarGestorPorEmail(emailNorm);
    } catch (selErr) {
      console.error("[AUTH/ESQUECI] Erro ao buscar gestor:", selErr);
      return res.json({ ok: true });
    }

    if (!gestor) {
      return res.json({ ok: true });
    }

    if (gestor.status && String(gestor.status).toUpperCase() !== "ATIVO") {
      return res.json({ ok: true });
    }

    const { link } = await gerarLinkResetParaGestor(
      gestor,
      gestor.senha_hash
        ? "Redefinir senha (VaiTerPlay)"
        : "Ativar acesso (VaiTerPlay)"
    );

    return res.json({
      ok: true,
      link_dev: String(process.env.EMAIL_DEV_MODE || "1") === "1" ? link : undefined,
    });
  } catch (err) {
    console.error("[AUTH/ESQUECI] Erro inesperado:", err);
    return res.json({ ok: true });
  }
}

async function handleResetSenhaPublica(req, res) {
  try {
    const { email, token, novaSenha, confirmarSenha } = req.body || {};

    const emailNorm = String(email || "").trim().toLowerCase();
    const tokenStr = String(token || "").trim();
    const senhaNova = String(novaSenha || "");
    const senhaConf = confirmarSenha === undefined ? null : String(confirmarSenha || "");

    if (!emailNorm || !tokenStr || !senhaNova) {
      return res.status(400).json({
        error: "Email, token e nova senha são obrigatórios.",
      });
    }

    if (senhaConf !== null && senhaNova !== senhaConf) {
      return res.status(400).json({ error: "As senhas não conferem." });
    }

    const erroSenha = validarSenhaMedia(senhaNova);
    if (erroSenha) {
      return res.status(400).json({ error: erroSenha });
    }

    let gestor = null;
    try {
      gestor = await buscarGestorPorEmail(emailNorm);
    } catch (selErr) {
      console.error("[AUTH/RESET] Erro ao buscar gestor:", selErr);
      return res.status(400).json({ error: "Link inválido ou expirado." });
    }

    if (!gestor) {
      return res.status(400).json({ error: "Link inválido ou expirado." });
    }

    if (gestor.status && String(gestor.status).toUpperCase() !== "ATIVO") {
      return res.status(400).json({ error: "Link inválido ou expirado." });
    }

    if (!gestor.reset_token_hash || !gestor.reset_token_expira_em) {
      return res.status(400).json({ error: "Link inválido ou expirado." });
    }

    const exp = new Date(gestor.reset_token_expira_em).getTime();
    if (!exp || Date.now() > exp) {
      return res.status(400).json({ error: "Link expirado. Solicite novamente." });
    }

    const tokenHashRecebido = sha256Hex(tokenStr);
    if (tokenHashRecebido !== gestor.reset_token_hash) {
      return res.status(400).json({ error: "Link inválido ou expirado." });
    }

    const senhaHash = await bcrypt.hash(senhaNova, 10);

    const { error: upErr } = await supabase
      .from("gestores")
      .update({
        senha_hash: senhaHash,
        reset_token_hash: null,
        reset_token_expira_em: null,
        precisa_trocar_senha: false,
      })
      .eq("id", gestor.id);

    if (upErr) {
      console.error("[AUTH/RESET] Erro ao salvar senha:", upErr);
      return res.status(500).json({ error: "Erro ao salvar nova senha." });
    }

    return res.json({ ok: true });
  } catch (err) {
    console.error("[AUTH/RESET] Erro inesperado:", err);
    return res.status(500).json({ error: "Erro interno ao redefinir senha." });
  }
}

// Canon do front novo
app.post("/auth/esqueci-senha", handleEsqueciSenha);
app.post("/auth/resetar-senha", handleResetSenhaPublica);

// Aliases legados/compatibilidade
app.post("/auth/forgot", handleEsqueciSenha);
app.post("/auth/reset", handleResetSenhaPublica);
// ======================================
// ROTAS ADMIN - GESTORES (RESUMO)
// - Retorna gestores + empresas/complexos vinculados
// - Busca com join se existir relação; senão faz merge em 2 queries (fallback)
// ======================================
app.get(
  "/admin/gestores-resumo",
  authPainel,
  permitirTipos("ADMIN"),
  async (req, res) => {
    try {
      // 1) TENTA pegar com relação (se existir FK empresas.gestor_id -> gestores.id)
      const { data: dataJoin, error: errorJoin } = await supabase
        .from("gestores")
        .select(
          `
          id, nome, email, cpf, status, tipo, taxa_plataforma_global, senha_hash,
          empresas:empresas ( id, nome )
        `
        )
        .eq("tipo", "GESTOR")
        .order("nome", { ascending: true });

      if (!errorJoin) {
        return res.json(dataJoin || []);
      }

      // Se caiu aqui, provavelmente não existe relação definida/visível no PostgREST.
      console.warn(
        "[ADMIN/GESTORES-RESUMO] Join falhou, aplicando fallback (2 queries). Erro:",
        errorJoin
      );

      // 2) Fallback: busca gestores
      const { data: gs, error: e1 } = await supabase
        .from("gestores")
        .select("id, nome, email, cpf, status, tipo, taxa_plataforma_global, senha_hash")
        .eq("tipo", "GESTOR")
        .order("nome", { ascending: true });

      if (e1) {
        console.error("[ADMIN/GESTORES-RESUMO] Erro ao buscar gestores:", e1);
        return res.status(500).json({ error: "Erro ao buscar lista de gestores." });
      }

      const gestorIds = (gs || []).map((g) => g.id);
      if (gestorIds.length === 0) {
        return res.json([]);
      }

      // 3) Fallback: busca empresas vinculadas
      // ⚠️ IMPORTANTE: aqui assumimos que existe empresas.gestor_id
      const { data: emps, error: e2 } = await supabase
        .from("empresas")
        .select("id, nome, gestor_id")
        .in("gestor_id", gestorIds);

      if (e2) {
        console.error("[ADMIN/GESTORES-RESUMO] Erro ao buscar empresas:", e2);
        // Mesmo que empresas falhe, devolve gestores pelo menos
        return res.json((gs || []).map((g) => ({ ...g, empresas: [] })));
      }

      // 4) Merge
      const mapEmp = new Map();
      (emps || []).forEach((e) => {
        const arr = mapEmp.get(e.gestor_id) || [];
        arr.push({ id: e.id, nome: e.nome });
        mapEmp.set(e.gestor_id, arr);
      });

      const out = (gs || []).map((g) => ({
        ...g,
        empresas: mapEmp.get(g.id) || [],
      }));

      return res.json(out);
    } catch (err) {
      console.error("[ADMIN/GESTORES-RESUMO] Erro inesperado:", err);
      return res
        .status(500)
        .json({ error: "Erro interno ao buscar lista de gestores." });
    }
  }
);

// ======================================
// ADMIN - EDITAR GESTOR (status / taxa_plataforma_global)
// PUT /admin/gestores/:id
// Body: { status, taxa_plataforma_global }
// ======================================
app.put(
  "/admin/gestores/:id",
  authPainel,
  permitirTipos("ADMIN"),
  async (req, res) => {
    try {
      const gestorId = req.params.id;
      const { status, taxa_plataforma_global } = req.body || {};

      if (!gestorId) {
        return res.status(400).json({ error: "ID do gestor é obrigatório." });
      }

      let statusNorm = status ? String(status).toUpperCase().trim() : null;
      if (statusNorm && !["ATIVO", "INATIVO"].includes(statusNorm)) {
        return res.status(400).json({ error: "Status inválido. Use ATIVO ou INATIVO." });
      }

      let taxa = null;
      if (taxa_plataforma_global !== undefined && taxa_plataforma_global !== null && taxa_plataforma_global !== "") {
        const n = Number(taxa_plataforma_global);
        if (Number.isNaN(n)) {
          return res.status(400).json({ error: "taxa_plataforma_global inválida." });
        }
        taxa = n;
      }

      const updatePayload = {};
      if (statusNorm) updatePayload.status = statusNorm;
      if (taxa_plataforma_global === "" || taxa_plataforma_global === null) {
        updatePayload.taxa_plataforma_global = null;
      } else if (taxa !== null) {
        updatePayload.taxa_plataforma_global = taxa;
      }

      if (Object.keys(updatePayload).length === 0) {
        return res.status(400).json({ error: "Nada para atualizar." });
      }

      // Garante que só edita GESTOR (não mexe em ADMIN)
      const { data: alvo, error: alvoErr } = await supabase
        .from("gestores")
        .select("id, tipo")
        .eq("id", gestorId)
        .limit(1);

      if (alvoErr) {
        console.error("[ADMIN/EDITAR-GESTOR] Erro buscar alvo:", alvoErr);
        return res.status(500).json({ error: "Erro ao buscar gestor." });
      }

      const g = alvo && alvo[0];
      if (!g) {
        return res.status(404).json({ error: "Gestor não encontrado." });
      }
      if (String(g.tipo || "").toUpperCase() !== "GESTOR") {
        return res.status(403).json({ error: "Ação permitida apenas para usuários tipo GESTOR." });
      }

      const { data: updated, error: upErr } = await supabase
        .from("gestores")
        .update(updatePayload)
        .eq("id", gestorId)
        .select("id, nome, email, cpf, status, tipo, taxa_plataforma_global")
        .single();

      if (upErr) {
        console.error("[ADMIN/EDITAR-GESTOR] Erro update:", upErr);
        return res.status(500).json({ error: "Erro ao atualizar gestor." });
      }

      return res.json({ ok: true, gestor: updated });
    } catch (err) {
      console.error("[ADMIN/EDITAR-GESTOR] Erro inesperado:", err);
      return res.status(500).json({ error: "Erro interno ao atualizar gestor." });
    }
  }
);
// ======================================
// ADMIN - REENVIAR ATIVAÇÃO (Modelo A)
// POST /admin/gestores/:id/reenviar-ativacao
// Gera novo link para o gestor definir senha
// ======================================
app.post(
  "/admin/gestores/:id/reenviar-ativacao",
  authPainel,
  permitirTipos("ADMIN"),
  async (req, res) => {
    try {
      const gestorId = req.params.id;

      // 1) busca dados do gestor
      const { data: g, error: errGet } = await supabase
        .from("gestores")
        .select("id, nome, email, status, tipo, senha_hash")
        .eq("id", gestorId)
        .maybeSingle();

      if (errGet) {
        console.error("[ADMIN/REENVIAR-ATIVACAO] Erro buscar gestor:", errGet);
        return res.status(500).json({ error: "Erro ao buscar gestor." });
      }

      if (!g) {
        return res.status(404).json({ error: "Gestor não encontrado." });
      }

      if (String(g.tipo || "").toUpperCase() !== "GESTOR") {
        return res.status(400).json({ error: "Esse usuário não é do tipo GESTOR." });
      }

      if (g.status && String(g.status).toUpperCase() !== "ATIVO") {
        return res.status(403).json({ error: "Gestor está INATIVO. Reative para enviar ativação." });
      }

      // 2) gera token e salva hash + expiração (1h)
      const token = gerarTokenAleatorio(32);
      const tokenHash = sha256Hex(token);
      const expiraEm = new Date(Date.now() + 60 * 60 * 1000).toISOString();

      const { error: errUp } = await supabase
        .from("gestores")
        .update({
          reset_token_hash: tokenHash,
          reset_token_expira_em: expiraEm,
        })
        .eq("id", g.id);

      if (errUp) {
        console.error("[ADMIN/REENVIAR-ATIVACAO] Erro salvar token:", errUp);
        return res.status(500).json({ error: "Falha ao gerar link de ativação." });
      }

      // 3) monta link pro front
      const base = getFrontendBaseUrl();
      const link = `${base}/resetar-senha?email=${encodeURIComponent(
        g.email
      )}&token=${encodeURIComponent(token)}`;

      // 4) envia email (ou dev mode imprime/retorna link_dev)
      const html = `
        <div style="font-family: Arial, sans-serif; line-height: 1.4;">
          <h2>Ative seu acesso ao VaiTerPlay</h2>
          <p>Olá, ${g.nome || "Gestor"}.</p>
          <p>Para definir sua senha e entrar no painel, clique no link abaixo:</p>
          <p><a href="${link}" target="_blank" rel="noreferrer">${link}</a></p>
          <p>Esse link expira em 1 hora.</p>
        </div>
      `;

      await enviarEmail(g.email, "Link de ativação (VaiTerPlay)", html);

      return res.json({
        ok: true,
        message:
          "Ativação reenviada. Se o email estiver configurado, o gestor receberá o link.",
        link_dev: String(process.env.EMAIL_DEV_MODE || "1") === "1" ? link : undefined,
      });
    } catch (err) {
      console.error("[ADMIN/REENVIAR-ATIVACAO] Erro inesperado:", err);
      return res.status(500).json({ error: "Erro interno ao reenviar ativação." });
    }
  }
);


// ============================================================================
// BLOCO EMPRESAS - PAINEL ADMIN
// ============================================================================

// [ADMIN] Lista todas as empresas/complexos com taxa e status derivado
app.get(
  "/admin/empresas",
  authPainel,
  permitirTipos("ADMIN"),
  async (req, res) => {
    try {
      const { data, error } = await supabase
        .from("empresas")
        .select(
          `
          id,
          nome,
          endereco_resumo,
          descricao_complexo,
          gestor_id,
          link_google_maps,
          link_site_ou_rede,
          ativo,
          taxa_plataforma,
          desativado_por_tipo,
          motivo_desativacao,
          created_at
          `
        )
        
        .order("nome", { ascending: true });

      if (error) {
        console.error("[ADMIN/EMPRESAS] Erro ao buscar empresas:", error);
        return res
          .status(500)
          .json({ error: "Erro ao buscar empresas (admin)." });
      }

      const empresasTratadas = (data || []).map((e) => ({
        ...e,
        // Campo derivado só para uso na tela ADMIN:
        status: e.ativo ? "ATIVO" : "BLOQUEADO",
      }));

      return res.json(empresasTratadas);
    } catch (err) {
      console.error("[ADMIN/EMPRESAS] Erro inesperado:", err);
      return res
        .status(500)
        .json({ error: "Erro inesperado em /admin/empresas (GET)." });
    }
  }
);


// [ADMIN] Cria nova empresa/complexo com taxa e vínculo a um gestor
app.post(
  "/admin/empresas",
  authPainel,
  permitirTipos("ADMIN"),
  async (req, res) => {
    try {
      const {
        nome,
        endereco_resumo,
        descricao_complexo = null,
        link_google_maps = null,
        link_site_ou_rede = null,
        gestor_id,
        taxa_plataforma = 0,
        ativo = true,
      } = req.body;

      if (!nome || !endereco_resumo || !gestor_id) {
        return res.status(400).json({
          error:
            "Campos obrigatórios: nome, endereco_resumo e gestor_id em /admin/empresas (POST).",
        });
      }

      const taxaNumber = Number(taxa_plataforma);
      const taxaFinal = Number.isFinite(taxaNumber) ? taxaNumber : 0;

      const { data, error } = await supabase
        .from("empresas")
        .insert([
          {
            nome,
            endereco_resumo,
            descricao_complexo,
            link_google_maps,
            link_site_ou_rede,
            gestor_id,
            taxa_plataforma: taxaFinal,
            ativo: !!ativo,
            desativado_por_tipo: null,
            motivo_desativacao: null,
          },
        ])
        .select(
          `
          id,
          nome,
          endereco_resumo,
          descricao_complexo,
          gestor_id,
          link_google_maps,
          link_site_ou_rede,
          ativo,
          taxa_plataforma,
          desativado_por_tipo,
          motivo_desativacao,
          created_at
        `
        )
        .single();

      if (error) {
        console.error("[ADMIN/EMPRESAS] Erro ao criar empresa:", error);
        return res
          .status(500)
          .json({ error: "Erro ao criar empresa em /admin/empresas (POST)." });
      }

      return res.status(201).json(data);
    } catch (err) {
      console.error("[ADMIN/EMPRESAS] Erro inesperado (POST):", err);
      return res
        .status(500)
        .json({ error: "Erro inesperado em /admin/empresas (POST)." });
    }
  }
);


// [ADMIN] Atualiza empresa/complexo (inclui taxa_plataforma, ativo e bloqueio)
app.put(
  "/admin/empresas/:id",
  authPainel,
  permitirTipos("ADMIN"),
  async (req, res) => {
    try {
      const { id } = req.params;
      const {
        nome,
        endereco_resumo,
        descricao_complexo,
        link_google_maps,
        link_site_ou_rede,
        gestor_id,
        taxa_plataforma,
        ativo,
        motivo_desativacao, // opcional, só faz sentido quando ADMIN bloqueia
      } = req.body;

      if (!id) {
        return res.status(400).json({
          error: "Parâmetro :id é obrigatório em /admin/empresas/:id (PUT).",
        });
      }

      const updateFields = {};

      if (typeof nome === "string") updateFields.nome = nome;
      if (typeof endereco_resumo === "string")
        updateFields.endereco_resumo = endereco_resumo;
      if (typeof descricao_complexo === "string")
        updateFields.descricao_complexo = descricao_complexo;
      if (typeof link_google_maps === "string")
        updateFields.link_google_maps = link_google_maps;
      if (typeof link_site_ou_rede === "string")
        updateFields.link_site_ou_rede = link_site_ou_rede;
      if (typeof gestor_id === "string") updateFields.gestor_id = gestor_id;

      if (typeof taxa_plataforma !== "undefined") {
        const taxaNumber = Number(taxa_plataforma);
        updateFields.taxa_plataforma = Number.isFinite(taxaNumber)
          ? taxaNumber
          : 0;
      }

      // 🔒 Lógica de bloqueio / desbloqueio feita pelo ADMIN
      if (typeof ativo !== "undefined") {
        const ativoBool = !!ativo;
        updateFields.ativo = ativoBool;

        if (ativoBool) {
          // Admin REATIVOU: limpa desativação
          updateFields.desativado_por_tipo = null;
          updateFields.motivo_desativacao = null;
        } else {
          // Admin BLOQUEOU: marca como ADMIN
          updateFields.desativado_por_tipo = "ADMIN";
          if (typeof motivo_desativacao === "string") {
            updateFields.motivo_desativacao = motivo_desativacao;
          } else {
            updateFields.motivo_desativacao =
              "Bloqueado pelo administrador da plataforma.";
          }
        }
      }

      if (Object.keys(updateFields).length === 0) {
        return res.status(400).json({
          error:
            "Nenhum campo válido enviado para atualização em /admin/empresas/:id (PUT).",
        });
      }

      const { data, error } = await supabase
        .from("empresas")
        .update(updateFields)
        .eq("id", id)
        .select(
          `
          id,
          nome,
          endereco_resumo,
          descricao_complexo,
          gestor_id,
          link_google_maps,
          link_site_ou_rede,
          ativo,
          taxa_plataforma,
          desativado_por_tipo,
          motivo_desativacao,
          created_at
        `
        )
        .single();

      if (error) {
        console.error("[ADMIN/EMPRESAS] Erro ao atualizar empresa:", error);
        return res.status(500).json({
          error: "Erro ao atualizar empresa em /admin/empresas/:id (PUT).",
        });
      }

      return res.json(data);
    } catch (err) {
      console.error("[ADMIN/EMPRESAS] Erro inesperado (PUT):", err);
      return res
        .status(500)
        .json({ error: "Erro inesperado em /admin/empresas/:id (PUT)." });
    }
  }
);
// =========================
// ADMIN — ROTAS EXTRA (CONSULTA / DETALHES / TROCA GESTOR / HARD DELETE) + AUDIT LOG
// COLE ESTE BLOCO **EXATAMENTE ABAIXO** DO SEU:
//    PUT /admin/empresas/:id
// (ANTES do bloco de gestores)
// =========================

// ---------- AUDIT LOG (compatível com o schema real) ----------
async function logAudit(req, payload = {}) {
  try {
    const usuario = req.usuarioPainel || req.user || {};

    const row = {
      actor_tipo: usuario.tipo || "DESCONHECIDO",
      actor_id: usuario.id || null,

      acao: payload.acao || "N/A",

      entidade_tipo: payload.entidade_tipo || payload.entidade || null,
      entidade_id: payload.entidade_id || null,

      resumo: payload.resumo || null,
      payload: payload.payload || payload.detalhes || null,

      created_at: new Date().toISOString(),
    };

    const { error } = await supabase.from("audit_log").insert([row]);

    if (error) {
      console.warn("[AUDIT] Falha ao gravar audit_log:", error.message);
    }
  } catch (err) {
    console.warn("[AUDIT] Exceção ao gravar audit_log:", err?.message || err);
  }
}
// =========================
// ADMIN — AUDIT LOG (Histórico) + labels (nomes)
// GET /admin/audit-log?entidade_tipo=EMPRESA&entidade_id=...&limit=50
// Retorna itens com: actor_label e entidade_label
// =========================
app.get(
  "/admin/audit-log",
  authPainel,
  permitirTipos("ADMIN"),
  async (req, res) => {
    try {
      const entidade_tipo = (req.query.entidade_tipo || "")
        .toString()
        .trim()
        .toUpperCase();

      const entidade_id = (req.query.entidade_id || "").toString().trim();

      const limitRaw = Number(req.query.limit || 50);
      const limit = Number.isFinite(limitRaw)
        ? Math.min(Math.max(limitRaw, 1), 200)
        : 50;

      if (!entidade_tipo || !entidade_id) {
        return res.status(400).json({
          error:
            "Informe entidade_tipo e entidade_id. Ex.: /admin/audit-log?entidade_tipo=EMPRESA&entidade_id=UUID",
        });
      }

      // 1) Busca logs
      const { data, error } = await supabase
        .from("audit_log")
        .select(
          "id, created_at, actor_tipo, actor_id, acao, entidade_tipo, entidade_id, resumo, payload"
        )
        .eq("entidade_tipo", entidade_tipo)
        .eq("entidade_id", entidade_id)
        .order("created_at", { ascending: false })
        .limit(limit);

      if (error) {
        console.error("[ADMIN/AUDIT-LOG] Erro:", error);
        return res
          .status(500)
          .json({ error: "Erro ao buscar histórico (audit_log)." });
      }

      const itens = Array.isArray(data) ? data : [];

      // 2) Coleta IDs para enriquecer labels
      const actorIds = [
        ...new Set(itens.map((x) => x.actor_id).filter(Boolean)),
      ];

      const entEmpresaIds = [
        ...new Set(
          itens
            .filter((x) => (x.entidade_tipo || "").toUpperCase() === "EMPRESA")
            .map((x) => x.entidade_id)
            .filter(Boolean)
        ),
      ];

      const entGestorIds = [
        ...new Set(
          itens
            .filter((x) => (x.entidade_tipo || "").toUpperCase() === "GESTOR")
            .map((x) => x.entidade_id)
            .filter(Boolean)
        ),
      ];

      const entQuadraIds = [
        ...new Set(
          itens
            .filter((x) => (x.entidade_tipo || "").toUpperCase() === "QUADRA")
            .map((x) => x.entidade_id)
            .filter(Boolean)
        ),
      ];

      // 3) Busca labels em lote (não quebra se faltar tabela/coluna)
      const mapGestores = new Map();
      const mapEmpresas = new Map();
      const mapQuadras = new Map();

      // 3.1 Gestores (actor + entidade GESTOR)
      const gestorIdsParaBuscar = [...new Set([...actorIds, ...entGestorIds])];
      if (gestorIdsParaBuscar.length) {
        const { data: gs, error: eG } = await supabase
          .from("gestores")
          .select("id, nome, email, cpf, status")
          .in("id", gestorIdsParaBuscar);

        if (eG) {
          console.warn("[ADMIN/AUDIT-LOG] Falha ao buscar gestores (labels):", eG.message);
        } else {
          (gs || []).forEach((g) => {
            const nome = g?.nome || "Gestor";
            const email = g?.email ? ` • ${g.email}` : "";
            const cpf = g?.cpf ? ` • ${g.cpf}` : "";
            const status = g?.status ? ` • ${String(g.status).toUpperCase()}` : "";
            mapGestores.set(g.id, `${nome}${email}${cpf}${status}`);
          });
        }
      }

      // 3.2 Empresas (entidade EMPRESA)
      if (entEmpresaIds.length) {
        const { data: emps, error: eE } = await supabase
          .from("empresas")
          .select("id, nome, slug, endereco_resumo, ativo, gestor_id")
          .in("id", entEmpresaIds);

        if (eE) {
          console.warn("[ADMIN/AUDIT-LOG] Falha ao buscar empresas (labels):", eE.message);
        } else {
          (emps || []).forEach((e) => {
            const nome = e?.nome || "Complexo";
            const slug = e?.slug ? ` • ${e.slug}` : "";
            const end = e?.endereco_resumo ? ` • ${e.endereco_resumo}` : "";
            const ativo = e?.ativo === false ? " • INATIVO" : " • ATIVO";
            mapEmpresas.set(e.id, `${nome}${slug}${end}${ativo}`);
          });
        }
      }

      // 3.3 Quadras (entidade QUADRA)
      // OBS: seu schema parece usar "informacoes" (e NÃO "nome")
      if (entQuadraIds.length) {
        const { data: qds, error: eQ } = await supabase
          .from("quadras")
          .select("id, informacoes, modalidade, status, empresa_id")
          .in("id", entQuadraIds);

        if (eQ) {
          console.warn("[ADMIN/AUDIT-LOG] Falha ao buscar quadras (labels):", eQ.message);
        } else {
          (qds || []).forEach((q) => {
            const titulo = q?.informacoes || "Quadra";
            const mod = q?.modalidade ? ` • ${q.modalidade}` : "";
            const st = q?.status ? ` • ${q.status}` : "";
            mapQuadras.set(q.id, `${titulo}${mod}${st}`);
          });
        }
      }

      // 4) Enriquecimento final por item
      const itensEnriquecidos = itens.map((x) => {
        const actorTipo = (x.actor_tipo || "").toString().trim().toUpperCase();

        // actor_label: tenta gestores; se não achar, fallback para tipo + id curto
        const actorLabel =
          (x.actor_id && mapGestores.get(x.actor_id)) ||
          (x.actor_id
            ? `${actorTipo || "ATOR"} • ${String(x.actor_id).slice(0, 8)}…`
            : (actorTipo || "ATOR"));

        // entidade_label por tipo
        const entTipo = (x.entidade_tipo || "").toString().trim().toUpperCase();
        let entidadeLabel = `${entTipo || "ENTIDADE"} • ${String(x.entidade_id || "").slice(0, 8)}…`;

        if (entTipo === "EMPRESA" && x.entidade_id) {
          entidadeLabel =
            mapEmpresas.get(x.entidade_id) || entidadeLabel;
        } else if (entTipo === "GESTOR" && x.entidade_id) {
          entidadeLabel =
            mapGestores.get(x.entidade_id) || entidadeLabel;
        } else if (entTipo === "QUADRA" && x.entidade_id) {
          entidadeLabel =
            mapQuadras.get(x.entidade_id) || entidadeLabel;
        }

        return {
          ...x,
          actor_label: actorLabel,
          entidade_label: entidadeLabel,
        };
      });

      // 5) loga o acesso ao histórico também (se você já usa logAudit)
      // (se logAudit não existir no seu arquivo, comente este trecho)
      try {
        await logAudit(req, {
          acao: "ADMIN_AUDIT_LOG_LIST",
          entidade_tipo,
          entidade_id,
          resumo: `Listou histórico: ${entidade_tipo} ${entidade_id}`,
          payload: { limit },
        });
      } catch (_) {}

      return res.json({
        entidade_tipo,
        entidade_id,
        itens: itensEnriquecidos,
      });
    } catch (err) {
      console.error("[ADMIN/AUDIT-LOG] Erro inesperado:", err);
      return res.status(500).json({ error: "Erro interno ao buscar histórico." });
    }
  }
);
async function handleAdminConsulta(req, res) {
  try {
    const qRaw = String(req.query.q || "").trim();
    const q = qRaw.length ? qRaw : "";

    if (!q || q.length < 2) {
      return res.json({
        q: qRaw,
        gestores: [],
        empresas: [],
        aviso: "Informe pelo menos 2 caracteres em ?q=...",
      });
    }

    const gestoresQuery = supabase
      .from("gestores")
      .select("id, nome, email, cpf, tipo, status, created_at")
      .or(`nome.ilike.%${q}%,email.ilike.%${q}%,cpf.ilike.%${q}%`)
      .limit(10);

    const empresasQuery = supabase
      .from("empresas")
      .select("id, nome, slug, endereco_resumo, gestor_id, ativo, created_at")
      .or(`nome.ilike.%${q}%,slug.ilike.%${q}%,endereco_resumo.ilike.%${q}%`)
      .limit(10);

    const [{ data: gestores, error: e1 }, { data: empresas, error: e2 }] =
      await Promise.all([gestoresQuery, empresasQuery]);

    if (e1) {
      console.error("[ADMIN/CONSULTA] erro gestores:", e1);
      return res.status(500).json({ error: e1.message });
    }

    if (e2) {
      console.error("[ADMIN/CONSULTA] erro empresas:", e2);
      return res.status(500).json({ error: e2.message });
    }

    try {
      await logAudit(req, {
        acao: "ADMIN_CONSULTA",
        entidade: "mix",
        detalhes: { q },
      });
    } catch (_) {}

    return res.json({
      q,
      gestores: Array.isArray(gestores) ? gestores : [],
      empresas: Array.isArray(empresas) ? empresas : [],
    });
  } catch (err) {
    console.error("[ADMIN/CONSULTA] Erro:", err);
    return res.status(500).json({ error: "Erro interno ao consultar." });
  }
}
// =========================
// GET /admin/consulta?q=...
// → sugestões (gestores + empresas) por "contém"
// =========================
app.get(
  "/admin/consulta",
  authPainel,
  permitirTipos("ADMIN"),
  handleAdminConsulta
);

// =========================
// GET /admin/gestores/:id/detalhe
// → gestor + empresas + quadras (contagem e lista essencial)
// =========================
app.get(
  "/admin/gestores/:id/detalhe",
  authPainel,
  permitirTipos("ADMIN"),
  async (req, res) => {
    try {
      const gestorId = req.params.id;

      const { data: gestor, error: eG } = await supabase
        .from("gestores")
        .select("id, nome, email, cpf, tipo, status, created_at")
        .eq("id", gestorId)
        .maybeSingle();

      if (eG) return res.status(500).json({ error: eG.message });
      if (!gestor) return res.status(404).json({ error: "Gestor não encontrado." });

      const { data: empresas, error: eE } = await supabase
        .from("empresas")
        .select("id, nome, slug, endereco_resumo, ativo, created_at")
        .eq("gestor_id", gestorId)
        .order("created_at", { ascending: false });

      if (eE) return res.status(500).json({ error: eE.message });

      const empresaIds = (empresas || []).map((x) => x.id);
      let quadras = [];
      if (empresaIds.length) {
        const { data: qd, error: eQ } = await supabase
          .from("quadras")
          .select("id, empresa_id, informacoes, tipo, modalidade, status, created_at")
          .in("empresa_id", empresaIds)
          .order("created_at", { ascending: false })
          .limit(200); // essencial (limite pra não explodir payload)

        if (eQ) return res.status(500).json({ error: eQ.message });
        quadras = qd || [];
      }

      await logAudit(req, {
        acao: "ADMIN_GESTOR_DETALHE",
        entidade: "gestores",
        entidade_id: gestorId,
      });

      return res.json({
        gestor,
        contagens: {
          empresas: (empresas || []).length,
          quadras: (quadras || []).length,
        },
        empresas: empresas || [],
        quadras: quadras || [],
      });
    } catch (err) {
      console.error("[ADMIN/GESTOR/DETALHE] Erro:", err);
      return res.status(500).json({ error: "Erro interno ao buscar detalhe do gestor." });
    }
  }
);
function normalizarTipoUsuarioPainel(tipo) {
  return String(tipo || "").toUpperCase() === "ADMIN" ? "ADMIN" : "GESTOR";
}
// =========================
// ADMIN → USUÁRIOS (NOVO)
// =========================

app.post(
  "/admin/usuarios",
  authPainel,
  permitirTipos("ADMIN"),
  async (req, res) => {
    try {
      const {
        nome,
        email,
        cpf,
        tipo,
        telefone,
        taxa_plataforma_global,
      } = req.body || {};

      if (!nome || !email || !cpf) {
        return res.status(400).json({ error: "Dados obrigatórios ausentes." });
      }

      const nomeNorm = String(nome).trim();
      const emailNorm = String(email).trim().toLowerCase();
      const cpfNorm = String(cpf).replace(/\D/g, "");
      const tipoFinal = normalizarTipoUsuarioPainel(tipo);

      if (!nomeNorm || !emailNorm || !cpfNorm) {
        return res.status(400).json({
          error: "Nome, email e CPF são obrigatórios.",
        });
      }

      if (cpfNorm.length !== 11) {
        return res.status(400).json({
          error: "CPF inválido. Envie os 11 números do CPF.",
        });
      }

      let taxa = null;
      if (
        taxa_plataforma_global !== undefined &&
        taxa_plataforma_global !== null &&
        taxa_plataforma_global !== ""
      ) {
        const n = Number(taxa_plataforma_global);
        if (Number.isNaN(n)) {
          return res.status(400).json({
            error: "taxa_plataforma_global inválida.",
          });
        }
        taxa = n;
      }

      const { data: existentes, error: dupErr } = await supabase
        .from("gestores")
        .select("id, email, cpf")
        .or(`email.eq.${emailNorm},cpf.eq.${cpfNorm}`);

      if (dupErr) {
        console.error("[ADMIN/USUARIOS] Erro ao verificar duplicidade:", dupErr);
        return res.status(500).json({
          error: "Erro ao verificar duplicidade de usuário.",
        });
      }

      if (Array.isArray(existentes) && existentes.length > 0) {
        const temEmail = existentes.some(
          (g) => String(g.email || "").toLowerCase() === emailNorm
        );
        const temCpf = existentes.some(
          (g) => String(g.cpf || "") === cpfNorm
        );

        if (temEmail) {
          return res.status(409).json({ error: "Já existe usuário com este email." });
        }

        if (temCpf) {
          return res.status(409).json({ error: "Já existe usuário com este CPF." });
        }
      }

      const token = gerarTokenAleatorio(32);
      const tokenHash = sha256Hex(token);
      const expiraEm = new Date(Date.now() + 60 * 60 * 1000).toISOString();

      const insertPayload = {
        nome: nomeNorm,
        email: emailNorm,
        telefone: telefone ? String(telefone).trim() : null,
        cpf: cpfNorm,
        tipo: tipoFinal,
        status: "ATIVO",
        senha_hash: null,
        precisa_trocar_senha: true,
        reset_token_hash: tokenHash,
        reset_token_expira_em: expiraEm,
      };

      if (tipoFinal === "GESTOR") {
        insertPayload.taxa_plataforma_global = taxa;
      }

      const { data: criado, error: insErr } = await supabase
        .from("gestores")
        .insert(insertPayload)
        .select(
          "id, nome, email, cpf, telefone, status, tipo, taxa_plataforma_global, precisa_trocar_senha, created_at"
        )
        .single();

      if (insErr) {
        console.error("[ADMIN/USUARIOS] Erro ao inserir usuário:", insErr);
        const msg = String(insErr.message || "").toLowerCase();

        if (
          msg.includes("duplicate") ||
          msg.includes("unique") ||
          insErr.code === "23505"
        ) {
          return res.status(409).json({ error: "Email ou CPF já cadastrado." });
        }

        return res.status(500).json({ error: "Erro ao criar usuário." });
      }

      const base = getFrontendBaseUrl();
      const link = `${base}/resetar-senha?email=${encodeURIComponent(
        emailNorm
      )}&token=${encodeURIComponent(token)}`;

      const html = `
        <div style="font-family: Arial, sans-serif; line-height: 1.4;">
          <h2>Ative seu acesso ao VaiTerPlay</h2>
          <p>Olá, ${nomeNorm}.</p>
          <p>Seu acesso foi criado com perfil <strong>${tipoFinal}</strong>.</p>
          <p>Para definir sua senha e entrar no painel, clique no link abaixo:</p>
          <p><a href="${link}" target="_blank" rel="noreferrer">${link}</a></p>
          <p>Esse link expira em 1 hora.</p>
        </div>
      `;

      await enviarEmail(emailNorm, "Ativar acesso (VaiTerPlay)", html);

      await logAudit(req, {
        acao: "CRIAR_USUARIO_PAINEL",
        entidade_tipo: "USUARIO",
        entidade_id: criado.id,
        resumo: `Usuário criado: ${criado.nome} (${criado.tipo})`,
        detalhes: {
          email: criado.email,
          tipo: criado.tipo,
          cpf: criado.cpf,
        },
      });

      return res.status(201).json({
        ok: true,
        usuario: criado,
        link_dev:
          String(process.env.EMAIL_DEV_MODE || "1") === "1"
            ? link
            : undefined,
      });
    } catch (err) {
      console.error("[ADMIN/USUARIOS] Erro inesperado:", err);
      return res.status(500).json({ error: "Erro interno ao criar usuário." });
    }
  }
);

app.get(
  "/admin/usuarios",
  authPainel,
  permitirTipos("ADMIN"),
  async (req, res) => {
    try {
      const { data, error } = await supabase
        .from("gestores")
        .select(`
          id,
          nome,
          email,
          cpf,
          telefone,
          tipo,
          status,
          taxa_plataforma_global,
          precisa_trocar_senha,
          created_at
        `)
        .order("created_at", { ascending: false });

      if (error) {
        console.error("[ADMIN/USUARIOS][GET] Erro ao listar usuários:", error);
        return res.status(500).json({ error: "Erro ao listar usuários." });
      }

      return res.json({
        ok: true,
        usuarios: Array.isArray(data) ? data : [],
      });
    } catch (err) {
      console.error("[ADMIN/USUARIOS][GET] Erro inesperado:", err);
      return res.status(500).json({ error: "Erro interno ao listar usuários." });
    }
  }
);

app.put(
  "/admin/usuarios/:id/promover",
  authPainel,
  permitirTipos("ADMIN"),
  async (req, res) => {
    try {
      const { id } = req.params;

      const { data: usuario, error: findError } = await supabase
        .from("gestores")
        .select("id, tipo")
        .eq("id", id)
        .single();

      if (findError || !usuario) {
        return res.status(404).json({ error: "Usuário não encontrado." });
      }

      if (usuario.tipo === "ADMIN") {
        return res.status(400).json({ error: "Usuário já é ADMIN." });
      }

      const { error: updateError } = await supabase
        .from("gestores")
        .update({ tipo: "ADMIN" })
        .eq("id", id);

      if (updateError) throw updateError;

      return res.json({ ok: true });
    } catch (err) {
      console.error("Erro ao promover usuário:", err);
      return res.status(500).json({ error: "Erro interno." });
    }
  }
);

// =========================
// GET /admin/empresas/:id/detalhe
// → empresa + gestor + quadras (e contagens)
// =========================
app.get(
  "/admin/empresas/:id/detalhe",
  authPainel,
  permitirTipos("ADMIN"),
  async (req, res) => {
    try {
      const empresaId = req.params.id;

      const { data: empresa, error: eE } = await supabase
        .from("empresas")
        .select(
          "id, nome, slug, endereco_resumo, descricao_complexo, link_google_maps, link_site_ou_rede, gestor_id, ativo, taxa_plataforma, created_at"
        )
        .eq("id", empresaId)
        .maybeSingle();

      if (eE) return res.status(500).json({ error: eE.message });
      if (!empresa) return res.status(404).json({ error: "Empresa/Complexo não encontrado." });

      const gestorId = empresa.gestor_id;

      const { data: gestor, error: eG } = await supabase
        .from("gestores")
        .select("id, nome, email, cpf, tipo, status, created_at")
        .eq("id", gestorId)
        .maybeSingle();

      if (eG) return res.status(500).json({ error: eG.message });

      const { data: quadras, error: eQ } = await supabase
        .from("quadras")
        .select("id, empresa_id, informacoes, tipo, modalidade, status, created_at")
        .eq("empresa_id", empresaId)
        .order("created_at", { ascending: false });

      if (eQ) return res.status(500).json({ error: eQ.message });

      await logAudit(req, {
        acao: "ADMIN_EMPRESA_DETALHE",
        entidade: "empresas",
        entidade_id: empresaId,
      });

      return res.json({
        empresa,
        gestor: gestor || null,
        contagens: {
          quadras: (quadras || []).length,
        },
        quadras: quadras || [],
      });
    } catch (err) {
      console.error("[ADMIN/EMPRESA/DETALHE] Erro:", err);
      return res.status(500).json({ error: "Erro interno ao buscar detalhe da empresa." });
    }
  }
);

// =========================
// POST /admin/empresas/:id/trocar-gestor
// body: { novoGestorId, motivo? }
// → troca gestor e migra quadras
// =========================
app.post(
  "/admin/empresas/:id/trocar-gestor",
  authPainel,
  permitirTipos("ADMIN"),
  async (req, res) => {
    try {
      const empresaId = req.params.id;
      const { novoGestorId, motivo } = req.body || {};

      if (!novoGestorId) {
        return res.status(400).json({ error: "Informe { novoGestorId }." });
      }

      const { data: empresa, error: eE } = await supabase
        .from("empresas")
        .select("id, nome, gestor_id")
        .eq("id", empresaId)
        .maybeSingle();

      if (eE) return res.status(500).json({ error: eE.message });
      if (!empresa) {
        return res.status(404).json({ error: "Empresa/Complexo não encontrado." });
      }

      const gestorAnteriorId = empresa.gestor_id;

      const { data: novoGestor, error: eG } = await supabase
        .from("gestores")
        .select("id, nome, status, tipo")
        .eq("id", novoGestorId)
        .maybeSingle();

      if (eG) return res.status(500).json({ error: eG.message });
      if (!novoGestor) {
        return res.status(404).json({ error: "Novo gestor não encontrado." });
      }

      const { error: eU1 } = await supabase
        .from("empresas")
        .update({ gestor_id: novoGestorId })
        .eq("id", empresaId);

      if (eU1) return res.status(500).json({ error: eU1.message });

      let migrouQuadras = false;
      const { error: eU2 } = await supabase
        .from("quadras")
        .update({ gestor_id: novoGestorId })
        .eq("empresa_id", empresaId);

      if (eU2) {
        const msg = String(eU2.message || "").toLowerCase();

        if (msg.includes("does not exist") || msg.includes("42703")) {
          migrouQuadras = false;
        } else {
          return res.status(500).json({ error: eU2.message });
        }
      } else {
        migrouQuadras = true;
      }

      await logAudit(req, {
        acao: "ADMIN_TROCAR_GESTOR_EMPRESA",
        entidade: "empresas",
        entidade_id: empresaId,
        detalhes: {
          gestorAnteriorId,
          novoGestorId,
          migrouQuadras,
          motivo: motivo || null,
        },
      });

      return res.json({
        ok: true,
        empresaId,
        gestorAnteriorId,
        novoGestorId,
        migrouQuadras,
      });
    } catch (err) {
      console.error("[ADMIN/EMPRESA/TROCAR-GESTOR] Erro:", err);
      return res.status(500).json({ error: "Erro interno ao trocar gestor." });
    }
  }
);

// =========================
// DELETE /admin/empresas/:id
// → hard delete (com regra de segurança)
// Regras de segurança (deste bloco):
// 1) Exige ADMIN
// 2) Exige confirmação forte: ?confirm=DELETE
// 3) Se existir processamentos/reservas ativas (status != canceled) para quadras da empresa → bloqueia
// 4) Se existir env ADMIN_DELETE_KEY, exige header: x-admin-delete-key
// =========================
app.delete(
  "/admin/empresas/:id",
  authPainel,
  permitirTipos("ADMIN"),
  async (req, res) => {
    try {
      const empresaId = req.params.id;

      const confirm = (req.query.confirm || "").toString().trim().toUpperCase();
      if (confirm !== "DELETE") {
        return res.status(400).json({
          error: "Confirmação obrigatória. Use: DELETE /admin/empresas/:id?confirm=DELETE",
        });
      }

      // “chave mestre” opcional via .env
      if (process.env.ADMIN_DELETE_KEY) {
        const key = (req.headers["x-admin-delete-key"] || "").toString().trim();
        if (!key || key !== process.env.ADMIN_DELETE_KEY) {
          return res.status(403).json({ error: "Chave de exclusão inválida." });
        }
      }

      // Confirma empresa existe
      const { data: empresa, error: eE } = await supabase
        .from("empresas")
        .select("id, nome, gestor_id")
        .eq("id", empresaId)
        .maybeSingle();

      if (eE) return res.status(500).json({ error: eE.message });
      if (!empresa) return res.status(404).json({ error: "Empresa/Complexo não encontrado." });

      // Busca quadras da empresa
      const { data: quadras, error: eQ } = await supabase
        .from("quadras")
        .select("id")
        .eq("empresa_id", empresaId);

      if (eQ) return res.status(500).json({ error: eQ.message });

      const quadraIds = (quadras || []).map((q) => q.id);

      // Regra: se houver reservas “ativas” (qualquer status != canceled) bloqueia hard delete
      // (Se sua tabela/coluna for diferente, me diga e ajustamos)
      if (quadraIds.length) {
        const { data: reservaAtiva, error: eR } = await supabase
          .from("reservas")
          .select("id, status")
          .in("quadra_id", quadraIds)
          .not("status", "in", '("canceled","cancelado")')

          .limit(1);

        if (eR) {
          // Se não existir tabela reservas, não vai impedir (mas avisa no log)
          console.warn("[ADMIN/DELETE EMPRESA] Falha ao checar reservas:", eR.message);
        } else if (reservaAtiva && reservaAtiva.length) {
          return res.status(409).json({
            error:
              "Não posso apagar: existem reservas ativas (status diferente de 'canceled') vinculadas a quadras desta empresa.",
          });
        }
      }

      // Apaga dependências primeiro (ordem segura)
      // 1) quadras
      if (quadraIds.length) {
        const { error: eDq } = await supabase.from("quadras").delete().eq("empresa_id", empresaId);
        if (eDq) return res.status(500).json({ error: eDq.message });
      }

      // 2) empresa
      const { error: eDe } = await supabase.from("empresas").delete().eq("id", empresaId);
      if (eDe) return res.status(500).json({ error: eDe.message });

      await logAudit(req, {
        acao: "ADMIN_HARD_DELETE_EMPRESA",
        entidade: "empresas",
        entidade_id: empresaId,
        detalhes: {
          nome: empresa.nome,
          gestor_id: empresa.gestor_id,
          quadras_apagadas: quadraIds.length,
        },
      });

      return res.json({
        ok: true,
        empresaId,
        quadrasApagadas: quadraIds.length,
      });
    } catch (err) {
      console.error("[ADMIN/DELETE EMPRESA] Erro:", err);
      return res.status(500).json({ error: "Erro interno ao apagar empresa." });
    }
  }
);

// ======================================================
// ADMIN - EMPRESAS (ações avançadas + consulta + auditoria)
// - BLOQUEAR / REATIVAR
// - REMOVER (soft / arquivar)
// - EXCLUIR (hard com trava)
// - CONSULTAR (busca "contém" + detalhes)
// ======================================================

// ---------- helpers (audit log) ----------
async function adminAuditLog({
  adminId,
  acao,
  entidade_tipo,
  entidade_id,
  detalhes = null,
  resumo = null,
}) {
  try {
    const reqFake = {
      usuarioPainel: {
        id: adminId || null,
        tipo: "ADMIN",
      },
      user: {
        id: adminId || null,
        tipo: "ADMIN",
      },
    };

    await logAudit(reqFake, {
      acao,
      entidade_tipo,
      entidade_id,
      resumo: resumo || null,
      detalhes,
    });
  } catch (e) {
    console.warn(
      "[AUDIT] Não foi possível gravar auditoria canônica:",
      e?.message || e
    );
  }
}
async function buscarReservaDoGestor({ reservaId, gestorId }) {
  const { data, error } = await supabase
    .from("reservas")
    .select(`
      id,
      status,
      pago_via_pix,
      data,
      hora,
      quadra_id,
      quadras:quadras!inner (
        id,
        gestor_id,
        tipo,
        material,
        modalidade
      )
    `)
    .eq("id", reservaId)
    .eq("quadras.gestor_id", gestorId)
    .maybeSingle();

  if (error) throw error;
  return data || null;
}
// ---------- PATCH /admin/empresas/:id/bloquear ----------
app.patch(
  "/admin/empresas/:id/bloquear",
  authPainel,
  permitirTipos("ADMIN"),
  async (req, res) => {
    try {
      const adminId = req.usuarioPainel?.id;
      const { id } = req.params;
      const { motivo } = req.body || {};

      if (!id) return res.status(400).json({ error: "Parâmetro :id é obrigatório." });

      const { data, error } = await supabase
        .from("empresas")
        .update({
          ativo: false,
          desativado_por_tipo: "ADMIN",
          motivo_desativacao:
            typeof motivo === "string" && motivo.trim() ? motivo.trim() : "Bloqueado pelo administrador.",
        })
        .eq("id", id)
        .select("id, nome, ativo, desativado_por_tipo, motivo_desativacao")
        .single();

      if (error || !data) {
        console.error("[ADMIN/EMPRESAS][BLOQUEAR] Erro:", error);
        return res.status(500).json({ error: "Erro ao bloquear empresa." });
      }

      await logAudit(req, {
  acao: "BLOQUEAR_EMPRESA",
  entidade_tipo: "EMPRESA",
  entidade_id: id,
  resumo: `Empresa bloqueada: ${data.nome || id}`,
  detalhes: { motivo: data.motivo_desativacao },
});

      return res.json(data);
    } catch (err) {
      console.error("[ADMIN/EMPRESAS][BLOQUEAR] Erro inesperado:", err);
      return res.status(500).json({ error: "Erro interno ao bloquear empresa." });
    }
  }
);

// ---------- PATCH /admin/empresas/:id/reativar ----------
app.patch(
  "/admin/empresas/:id/reativar",
  authPainel,
  permitirTipos("ADMIN"),
  async (req, res) => {
    try {
      const adminId = req.usuarioPainel?.id;
      const { id } = req.params;

      if (!id) return res.status(400).json({ error: "Parâmetro :id é obrigatório." });

      const { data, error } = await supabase
        .from("empresas")
        .update({
          ativo: true,
          desativado_por_tipo: null,
          motivo_desativacao: null,
        })
        .eq("id", id)
        .select("id, nome, ativo, desativado_por_tipo, motivo_desativacao")
        .single();

      if (error || !data) {
        console.error("[ADMIN/EMPRESAS][REATIVAR] Erro:", error);
        return res.status(500).json({ error: "Erro ao reativar empresa." });
      }

      await logAudit(req, {
  acao: "REATIVAR_EMPRESA",
  entidade_tipo: "EMPRESA",
  entidade_id: id,
  resumo: `Empresa reativada: ${data.nome || id}`,
  detalhes: null,
});

      return res.json(data);
    } catch (err) {
      console.error("[ADMIN/EMPRESAS][REATIVAR] Erro inesperado:", err);
      return res.status(500).json({ error: "Erro interno ao reativar empresa." });
    }
  }
);

// ---------- PATCH /admin/empresas/:id/arquivar (soft delete) ----------
app.patch(
  "/admin/empresas/:id/arquivar",
  authPainel,
  permitirTipos("ADMIN"),
  async (req, res) => {
    try {
      const adminId = req.usuarioPainel?.id;
      const { id } = req.params;
      const { motivo } = req.body || {};

      if (!id) return res.status(400).json({ error: "Parâmetro :id é obrigatório." });

      const { data, error } = await supabase
        .from("empresas")
        .update({
          ativo: false,
          desativado_por_tipo: "ADMIN",
          motivo_desativacao:
            typeof motivo === "string" && motivo.trim() ? motivo.trim() : "Arquivado (soft) pelo administrador.",
        })
        .eq("id", id)
        .select("id, nome, ativo, desativado_por_tipo, motivo_desativacao")
        .single();

      if (error || !data) {
        console.error("[ADMIN/EMPRESAS][ARQUIVAR] Erro:", error);
        return res.status(500).json({ error: "Erro ao arquivar empresa." });
      }

      await adminAuditLog({
        adminId,
        acao: "ARQUIVAR_EMPRESA",
        entidade_tipo: "EMPRESA",
        entidade_id: id,
        detalhes: { motivo: data.motivo_desativacao },
      });

      return res.json(data);
    } catch (err) {
      console.error("[ADMIN/EMPRESAS][ARQUIVAR] Erro inesperado:", err);
      return res.status(500).json({ error: "Erro interno ao arquivar empresa." });
    }
  }
);

// ---------- DELETE /admin/empresas/:id/excluir (hard delete com trava) ----------
// Regra "B" (segura): só exclui se NÃO tiver quadras vinculadas.
// (Se você quiser refinar depois: também checar reservas.)
app.delete(
  "/admin/empresas/:id/excluir",
  authPainel,
  permitirTipos("ADMIN"),
  async (req, res) => {
    try {
      const adminId = req.usuarioPainel?.id;
      const { id } = req.params;

      if (!id) return res.status(400).json({ error: "Parâmetro :id é obrigatório." });

      // trava: não pode excluir se houver quadras vinculadas
      const { data: quadras, error: eQuadras } = await supabase
        .from("quadras")
        .select("id")
        .eq("empresa_id", id)
        .limit(1);

      if (eQuadras) {
        console.error("[ADMIN/EMPRESAS][EXCLUIR] Erro ao checar quadras:", eQuadras);
        return res.status(500).json({ error: "Erro ao validar exclusão (quadras)." });
      }

      if (Array.isArray(quadras) && quadras.length > 0) {
        return res.status(400).json({
          error:
            "Não é permitido EXCLUIR este complexo porque existem quadras vinculadas. Remova/realocar as quadras antes.",
        });
      }

      const { error } = await supabase.from("empresas").delete().eq("id", id);

      if (error) {
        console.error("[ADMIN/EMPRESAS][EXCLUIR] Erro ao excluir:", error);
        return res.status(500).json({ error: "Erro ao excluir empresa (hard)." });
      }

      await adminAuditLog({
        adminId,
        acao: "EXCLUIR_EMPRESA",
        entidade_tipo: "EMPRESA",
        entidade_id: id,
      });

      return res.json({ ok: true });
    } catch (err) {
      console.error("[ADMIN/EMPRESAS][EXCLUIR] Erro inesperado:", err);
      return res.status(500).json({ error: "Erro interno ao excluir empresa." });
    }
  }
);

// ---------- GET /admin/consultar?q= (busca "contém" em gestores e empresas) ----------
app.get(
  "/admin/consultar",
  authPainel,
  permitirTipos("ADMIN"),
  handleAdminConsulta
);

// ---------- GET /admin/consultar/gestor/:id (detalhe gestor + empresas + quadras) ----------
app.get(
  "/admin/consultar/gestor/:id",
  authPainel,
  permitirTipos("ADMIN"),
  async (req, res) => {
    try {
      const { id } = req.params;

      const { data: gestor, error: eG } = await supabase
        .from("gestores")
        .select("id, nome, email, cpf, status, created_at")
        .eq("id", id)
        .single();

      if (eG || !gestor) {
        return res.status(404).json({ error: "Gestor não encontrado." });
      }

      const { data: empresas, error: eE } = await supabase
        .from("empresas")
        .select("id, nome, ativo, desativado_por_tipo")
        .eq("gestor_id", id)
        .order("nome", { ascending: true });

      if (eE) {
        console.error("[ADMIN/CONSULTAR/GESTOR] erro empresas:", eE);
      }

      const { data: quadras, error: eQ } = await supabase
        .from("quadras")
        .select("id, empresa_id, informacoes, tipo, modalidade, status, created_at")
        .eq("gestor_id", id)
        .order("created_at", { ascending: false });

      if (eQ) {
        console.error("[ADMIN/CONSULTAR/GESTOR] erro quadras:", eQ);
      }

      let audit = [];
      try {
        const { data: a } = await supabase
          .from("audit_log")
          .select("id, acao, entidade_tipo, entidade_id, resumo, payload, created_at")
          .eq("entidade_tipo", "GESTOR")
          .eq("entidade_id", id)
          .order("created_at", { ascending: false })
          .limit(20);

        audit = Array.isArray(a) ? a : [];
      } catch (_) {}

      return res.json({
        gestor,
        empresas: Array.isArray(empresas) ? empresas : [],
        quadras: Array.isArray(quadras) ? quadras : [],
        audit,
      });
    } catch (err) {
      console.error("[ADMIN/CONSULTAR/GESTOR] Erro inesperado:", err);
      return res.status(500).json({ error: "Erro interno ao consultar gestor." });
    }
  }
);

// ---------- GET /admin/consultar/empresa/:id (detalhe empresa + gestor + quadras) ----------
app.get(
  "/admin/consultar/empresa/:id",
  authPainel,
  permitirTipos("ADMIN"),
  async (req, res) => {
    try {
      const { id } = req.params;

      const { data: empresa, error: eE } = await supabase
        .from("empresas")
        .select(
          "id, nome, gestor_id, ativo, desativado_por_tipo, motivo_desativacao, created_at"
        )
        .eq("id", id)
        .single();

      if (eE || !empresa) {
        return res.status(404).json({ error: "Empresa/complexo não encontrado." });
      }

      const { data: gestor, error: eG } = await supabase
        .from("gestores")
        .select("id, nome, email, cpf, status")
        .eq("id", empresa.gestor_id)
        .single();

      if (eG) {
        console.error("[ADMIN/CONSULTAR/EMPRESA] erro gestor:", eG);
      }

      const { data: quadras, error: eQ } = await supabase
        .from("quadras")
        .select("id, empresa_id, informacoes, tipo, modalidade, status, created_at")
        .eq("empresa_id", id)
        .order("created_at", { ascending: false });

      if (eQ) {
        console.error("[ADMIN/CONSULTAR/EMPRESA] erro quadras:", eQ);
      }

      let audit = [];
      try {
        const { data: a } = await supabase
          .from("audit_log")
          .select("id, acao, entidade_tipo, entidade_id, resumo, payload, created_at")
          .eq("entidade_tipo", "EMPRESA")
          .eq("entidade_id", id)
          .order("created_at", { ascending: false })
          .limit(20);

        audit = Array.isArray(a) ? a : [];
      } catch (_) {}

      return res.json({
        empresa,
        gestor: gestor || null,
        quadras: Array.isArray(quadras) ? quadras : [],
        audit,
      });
    } catch (err) {
      console.error("[ADMIN/CONSULTAR/EMPRESA] Erro inesperado:", err);
      return res.status(500).json({ error: "Erro interno ao consultar empresa." });
    }
  }
);

// ======================================
// ADMIN - CRIAR GESTOR (Modelo A - ativação por link)
// POST /admin/gestores
// Body: { nome, email, telefone?, cpf, taxa_plataforma_global? }
// ======================================
app.post(
  "/admin/gestores",
  authPainel,
  permitirTipos("ADMIN"),
  async (req, res) => {
    try {
      const { nome, email, telefone, cpf, taxa_plataforma_global } = req.body || {};

      const nomeNorm = String(nome || "").trim();
      const emailNorm = String(email || "").trim().toLowerCase();
      const cpfNorm = String(cpf || "").replace(/\D/g, "").trim();

      if (!nomeNorm || !emailNorm || !cpfNorm) {
        return res.status(400).json({ error: "Nome, email e CPF são obrigatórios." });
      }

      if (cpfNorm.length !== 11) {
        return res.status(400).json({ error: "CPF inválido (precisa ter 11 dígitos)." });
      }

      let taxa = null;
      if (taxa_plataforma_global !== undefined && taxa_plataforma_global !== null && taxa_plataforma_global !== "") {
        const n = Number(taxa_plataforma_global);
        if (Number.isNaN(n)) {
          return res.status(400).json({ error: "taxa_plataforma_global inválida." });
        }
        taxa = n;
      }

      // Checa duplicidade amigável (email e CPF)
      const { data: jaExiste, error: exErr } = await supabase
        .from("gestores")
        .select("id, email, cpf")
        .or(`email.eq.${emailNorm},cpf.eq.${cpfNorm}`)
        .limit(5);

      if (exErr) {
        console.error("[ADMIN/CRIAR-GESTOR] Erro checando duplicidade:", exErr);
        return res.status(500).json({ error: "Erro ao validar duplicidade." });
      }

      if (Array.isArray(jaExiste) && jaExiste.length > 0) {
        const temEmail = jaExiste.some((g) => String(g.email).toLowerCase() === emailNorm);
        const temCpf = jaExiste.some((g) => String(g.cpf) === cpfNorm);
        if (temEmail) return res.status(409).json({ error: "Já existe gestor com este email." });
        if (temCpf) return res.status(409).json({ error: "Já existe gestor com este CPF." });
      }

      // Gera token reset (ativação)
      const token = gerarTokenAleatorio(32);
      const tokenHash = sha256Hex(token);
      const expiraEm = new Date(Date.now() + 60 * 60 * 1000).toISOString(); // 1h

      // Cria gestor SEM senha (senha_hash null)
      const insertPayload = {
        nome: nomeNorm,
        email: emailNorm,
        telefone: telefone ? String(telefone).trim() : null,
        cpf: cpfNorm,
        tipo: "GESTOR",
        status: "ATIVO",
        senha_hash: null,
        precisa_trocar_senha: true, // ✅ nasce exigindo definir/trocar senha
        taxa_plataforma_global: taxa, // null ou número
        reset_token_hash: tokenHash,
        reset_token_expira_em: expiraEm,
      };

      const { data: criado, error: insErr } = await supabase
        .from("gestores")
        .insert(insertPayload)
        .select("id, nome, email, cpf, status, tipo, taxa_plataforma_global, precisa_trocar_senha, created_at")
        .single();

      if (insErr) {
        console.error("[ADMIN/CRIAR-GESTOR] Erro insert:", insErr);
        const msg = String(insErr.message || "").toLowerCase();
        if (msg.includes("duplicate") || msg.includes("unique") || insErr.code === "23505") {
          return res.status(409).json({ error: "Email já cadastrado." });
        }
        return res.status(500).json({ error: "Erro ao criar gestor." });
      }

      // Link pro front
      const base = getFrontendBaseUrl();
      const link = `${base}/resetar-senha?email=${encodeURIComponent(
        emailNorm
      )}&token=${encodeURIComponent(token)}`;

      const html = `
        <div style="font-family: Arial, sans-serif; line-height: 1.4;">
          <h2>Bem-vindo ao VaiTerPlay</h2>
          <p>Olá, ${nomeNorm}.</p>
          <p>Para ativar seu acesso e criar sua senha, clique no link abaixo:</p>
          <p><a href="${link}" target="_blank" rel="noreferrer">${link}</a></p>
          <p>Esse link expira em 1 hora.</p>
        </div>
      `;

      await enviarEmail(emailNorm, "Ativar acesso (VaiTerPlay)", html);

      const devMode = String(process.env.EMAIL_DEV_MODE || "1") === "1";

      return res.status(201).json({
        ok: true,
        gestor: criado,
        link_dev: devMode ? link : undefined,
      });
    } catch (err) {
      console.error("[ADMIN/CRIAR-GESTOR] Erro inesperado:", err);
      return res.status(500).json({ error: "Erro interno ao criar gestor." });
    }
  }
);


// ======================================
// AUTH - TROCAR SENHA LOGADO
// POST /auth/change-password
// PUT /auth/trocar-senha
// Body aceito:
// { senhaAtual, novaSenha }
// ou
// { senha_atual, nova_senha }
// ======================================
async function handleTrocarSenha(req, res) {
  try {
    const userId = req.usuarioPainel?.id;
    const senhaAtual =
      req.body?.senhaAtual ??
      req.body?.senha_atual ??
      req.body?.senha_atual?.trim?.();
    const novaSenha =
      req.body?.novaSenha ??
      req.body?.nova_senha ??
      req.body?.nova_senha?.trim?.();

    if (!userId) {
      return res.status(401).json({ error: "Não autenticado." });
    }

    if (!senhaAtual || !novaSenha) {
      return res.status(400).json({
        error: "Senha atual e nova senha são obrigatórias.",
      });
    }

    const msgSenha = validarSenhaMedia(String(novaSenha));
    if (msgSenha) {
      return res.status(400).json({ error: msgSenha });
    }

    const { data, error } = await supabase
      .from("gestores")
      .select("id, senha_hash, status")
      .eq("id", userId)
      .limit(1);

    if (error) {
      console.error("[AUTH/TROCAR-SENHA] Erro ao buscar usuário:", error);
      return res.status(500).json({ error: "Erro ao buscar usuário." });
    }

    const gestor = data && data[0];

    if (!gestor) {
      return res.status(404).json({ error: "Usuário não encontrado." });
    }

    if (gestor.status && String(gestor.status).toUpperCase() !== "ATIVO") {
      return res.status(403).json({
        error: "Usuário inativo. Fale com o administrador do sistema.",
      });
    }

    if (!gestor.senha_hash) {
      return res.status(400).json({
        error: "Usuário ainda não tem senha definida.",
      });
    }

    const senhaOk = await bcrypt.compare(
      String(senhaAtual),
      String(gestor.senha_hash)
    );

    if (!senhaOk) {
      return res.status(401).json({ error: "Senha atual incorreta." });
    }

    const novoHash = await bcrypt.hash(String(novaSenha), 10);

    const { error: upErr } = await supabase
      .from("gestores")
      .update({
        senha_hash: novoHash,
        precisa_trocar_senha: false,
      })
      .eq("id", userId);

    if (upErr) {
      console.error("[AUTH/TROCAR-SENHA] Erro ao atualizar senha:", upErr);
      return res.status(500).json({ error: "Erro ao atualizar senha." });
    }

    return res.json({ ok: true });
  } catch (err) {
    console.error("[AUTH/TROCAR-SENHA] Erro inesperado:", err);
    return res.status(500).json({ error: "Erro interno." });
  }
}

app.post("/auth/change-password", authPainel, handleTrocarSenha);
app.put("/auth/trocar-senha", authPainel, handleTrocarSenha);


// ============================================================================
// BLOCO EMPRESAS + CONFIGURAÇÕES - PAINEL GESTOR (1 GESTOR = 1 COMPLEXO)
// ============================================================================
const BUCKET_LOGO_EMPRESA = process.env.SUPABASE_BUCKET_EMPRESAS || "vtpbuckets";

function montarEnderecoResumo({
  endereco,
  numero,
  complemento,
  bairro,
  cidade,
  estado,
  cep,
}) {
  const partes = [];

  const linha1 = [endereco, numero].filter(Boolean).join(", ");
  if (linha1) partes.push(linha1);

  if (complemento) partes.push(complemento);

  const linha2 = [bairro, cidade].filter(Boolean).join(" - ");
  if (linha2) partes.push(linha2);

  const linha3 = [estado, cep].filter(Boolean).join(" - ");
  if (linha3) partes.push(linha3);

  return partes.join(" | ") || null;
}

async function buscarPrimeiraEmpresaDoGestor(gestorId) {
  const { data, error } = await supabase
    .from("empresas")
    .select(`
      id,
      nome,
      slug,
      logo_url,
      endereco_resumo,
      ativo,
      created_at,
      descricao_complexo,
      gestor_id,
      link_site_ou_rede,
      link_google_maps,
      taxa_plataforma,
      desativado_por_tipo,
      motivo_desativacao,
      cnpj,
      email,
      telefone,
      cep,
      endereco,
      numero,
      complemento,
      bairro,
      cidade,
      estado,
      chave_pix,
      nome_titular,
      mensalidade_valor,
      mensalidade_vencimento
    `)
    .eq("gestor_id", gestorId)
    .order("created_at", { ascending: true })
    .limit(1);

  return {
    empresa: data?.[0] || null,
    error,
  };
}

function mapEmpresaParaConfiguracoes(empresa) {
  return {
    id: empresa?.id || null,
    nome: empresa?.nome || "",
    cnpj: empresa?.cnpj || "",
    cep: empresa?.cep || "",
    endereco: empresa?.endereco || "",
    numero: empresa?.numero || "",
    complemento: empresa?.complemento || "",
    bairro: empresa?.bairro || "",
    cidade: empresa?.cidade || "",
    estado: empresa?.estado || "",
    email: empresa?.email || "",
    telefone: empresa?.telefone || "",
    descricao: empresa?.descricao_complexo || "",
    logoUrl: empresa?.logo_url || null,
    chavePix: empresa?.chave_pix || "",
    nomeTitular: empresa?.nome_titular || "",
    enderecoResumo: empresa?.endereco_resumo || "",
    ativo: empresa?.ativo ?? true,

    // NOVOS CAMPOS
    link_maps: empresa?.link_google_maps || "",
    rede_social: empresa?.link_site_ou_rede || "",
  };
}
// Lista empresas/complexos vinculados ao GESTOR logado
// NOVA REGRA: retorna no máximo 1 item
app.get(
  "/gestor/empresas",
  authPainel,
  permitirTipos("GESTOR"),
  async (req, res) => {
    try {
      const gestorId = req.usuarioPainel.id;

      const { empresa, error } = await buscarPrimeiraEmpresaDoGestor(gestorId);

      if (error) {
        console.error("[GESTOR/EMPRESAS] Erro ao buscar empresa:", error);
        return res
          .status(500)
          .json({ error: "Erro ao buscar empresa (gestor)." });
      }

      return res.json(empresa ? [empresa] : []);
    } catch (err) {
      console.error("[GESTOR/EMPRESAS] Erro inesperado em /gestor/empresas:", err);
      return res
        .status(500)
        .json({ error: "Erro inesperado em /gestor/empresas." });
    }
  }
);

// Cria empresa vinculada ao GESTOR logado
// NOVA REGRA: 1 gestor = 1 complexo
app.post(
  "/gestor/empresas",
  authPainel,
  permitirTipos("GESTOR"),
  async (req, res) => {
    try {
      const gestorId = req.usuarioPainel.id;

      const { empresa: existente, error: errorBusca } =
        await buscarPrimeiraEmpresaDoGestor(gestorId);

      if (errorBusca) {
        console.error("[GESTOR/EMPRESAS] Erro ao validar empresa existente:", errorBusca);
        return res
          .status(500)
          .json({ error: "Erro ao validar empresa existente." });
      }

      if (existente) {
        return res.status(409).json({
          error: "Este gestor já possui um complexo cadastrado.",
        });
      }

      const {
        nome,
        endereco_resumo,
        link_google_maps,
        link_site_ou_rede,
        descricao_complexo,
      } = req.body || {};

      if (!nome || !endereco_resumo) {
        return res.status(400).json({
          error: "Campos obrigatórios: nome e endereco_resumo.",
        });
      }

      const payload = {
        nome,
        endereco_resumo,
        link_google_maps: link_google_maps || null,
        link_site_ou_rede: link_site_ou_rede || null,
        descricao_complexo: descricao_complexo || null,
        gestor_id: gestorId,
        ativo: true,
      };

      const { data, error } = await supabase
        .from("empresas")
        .insert([payload])
        .select()
        .single();

      if (error) {
        console.error("[GESTOR/EMPRESAS] Erro ao criar empresa:", error);
        return res
          .status(500)
          .json({ error: "Erro ao criar empresa (gestor)." });
      }

      return res.status(201).json(data);
    } catch (err) {
      console.error("[GESTOR/EMPRESAS] Erro inesperado ao criar empresa:", err);
      return res
        .status(500)
        .json({ error: "Erro interno ao criar empresa (gestor)." });
    }
  }
);

// Detalha a empresa/complexo único do GESTOR logado
app.get(
  "/gestor/empresas/:id",
  authPainel,
  permitirTipos("GESTOR"),
  async (req, res) => {
    try {
      const gestorId = req.usuarioPainel.id;
      const { id } = req.params;

      if (!id) {
        return res
          .status(400)
          .json({ error: "Parâmetro :id é obrigatório em /gestor/empresas/:id (GET)." });
      }

      const { empresa, error } = await buscarPrimeiraEmpresaDoGestor(gestorId);

      if (error) {
        console.error("[GESTOR/EMPRESAS] Erro ao buscar empresa:", error);
        return res
          .status(500)
          .json({ error: "Erro ao buscar empresa do gestor." });
      }

      if (!empresa || empresa.id !== id) {
        return res
          .status(404)
          .json({ error: "Empresa não encontrada para este gestor." });
      }

      return res.json(empresa);
    } catch (err) {
      console.error("[GESTOR/EMPRESAS] Erro inesperado em GET /gestor/empresas/:id:", err);
      return res
        .status(500)
        .json({ error: "Erro interno ao buscar empresa do gestor." });
    }
  }
);

// Atualiza a empresa/complexo único do GESTOR logado
app.put(
  "/gestor/empresas/:id",
  authPainel,
  permitirTipos("GESTOR"),
  async (req, res) => {
    try {
      const gestorId = req.usuarioPainel.id;
      const { id } = req.params;

      if (!id) {
        return res
          .status(400)
          .json({ error: "Parâmetro :id é obrigatório em /gestor/empresas/:id (PUT)." });
      }

      const { empresa: empresaExistente, error: errorEmpresa } =
        await buscarPrimeiraEmpresaDoGestor(gestorId);

      if (errorEmpresa) {
        console.error("[GESTOR/EMPRESAS] Erro ao buscar empresa:", errorEmpresa);
        return res
          .status(500)
          .json({ error: "Erro ao buscar empresa do gestor." });
      }

      if (!empresaExistente || empresaExistente.id !== id) {
        return res
          .status(404)
          .json({ error: "Empresa não encontrada para este gestor." });
      }

      const {
        nome,
        endereco_resumo,
        descricao_complexo,
        link_google_maps,
        link_site_ou_rede,
      } = req.body || {};

      const updateFields = {};

      if (typeof nome === "string") updateFields.nome = nome;
      if (typeof endereco_resumo === "string") {
        updateFields.endereco_resumo = endereco_resumo;
      }
      if (typeof descricao_complexo === "string") {
        updateFields.descricao_complexo = descricao_complexo;
      }
      if (typeof link_google_maps === "string") {
        updateFields.link_google_maps = link_google_maps || null;
      }
      if (typeof link_site_ou_rede === "string") {
        updateFields.link_site_ou_rede = link_site_ou_rede || null;
      }

      if (Object.keys(updateFields).length === 0) {
        return res.status(400).json({
          error:
            "Nenhum campo válido enviado para atualização em /gestor/empresas/:id (PUT).",
        });
      }

      const { data, error } = await supabase
        .from("empresas")
        .update(updateFields)
        .eq("id", id)
        .eq("gestor_id", gestorId)
        .select()
        .single();

      if (error) {
        console.error("[GESTOR/EMPRESAS] Erro ao atualizar empresa:", error);
        return res
          .status(500)
          .json({ error: "Erro ao atualizar empresa (gestor)." });
      }

      return res.json(data);
    } catch (err) {
      console.error("[GESTOR/EMPRESAS] Erro inesperado em PUT /gestor/empresas/:id:", err);
      return res
        .status(500)
        .json({ error: "Erro interno ao atualizar empresa do gestor." });
    }
  }
);

// ==============================
// CONFIGURAÇÕES DO COMPLEXO
// ==============================

// GET /gestor/configuracoes/complexo
app.get(
  "/gestor/configuracoes/complexo",
  authPainel,
  permitirTipos("GESTOR"),
  async (req, res) => {
    try {
      const gestorId = req.usuarioPainel.id;

      const { empresa, error } = await buscarPrimeiraEmpresaDoGestor(gestorId);

      if (error) {
        console.error("[GESTOR/CONFIG] Erro ao buscar complexo:", error);
        return res.status(500).json({ error: "Erro ao buscar configurações do complexo." });
      }

      return res.json(mapEmpresaParaConfiguracoes(empresa));
    } catch (err) {
      console.error("[GESTOR/CONFIG] Erro inesperado em GET /gestor/configuracoes/complexo:", err);
      return res.status(500).json({ error: "Erro interno ao buscar configurações." });
    }
  }
);

app.put(
  "/gestor/configuracoes/complexo",
  authPainel,
  permitirTipos("GESTOR"),
  async (req, res) => {
    try {
      const gestorId = req.usuarioPainel.id;

      const {
        nome,
        cnpj,
        email,
        telefone,
        descricao,
        link_maps,
        rede_social,
      } = req.body || {};

      if (!nome || !email || !telefone) {
        return res.status(400).json({
          error: "Nome, email e telefone são obrigatórios.",
        });
      }

      const { empresa, error } = await buscarPrimeiraEmpresaDoGestor(gestorId);

      if (error) {
        console.error("[GESTOR/CONFIG] Erro ao buscar complexo atual:", error);
        return res.status(500).json({ error: "Erro ao buscar complexo atual." });
      }

      let empresaFinal = null;

      if (!empresa) {
        const payload = {
          nome,
          cnpj: cnpj || null,
          email,
          telefone,
          descricao_complexo: descricao || null,
          link_google_maps: link_maps || null,
          link_site_ou_rede: rede_social || null,
          gestor_id: gestorId,
          ativo: true,
        };

        const { data, error: insertError } = await supabase
          .from("empresas")
          .insert([payload])
          .select()
          .single();

        if (insertError) {
          console.error("[GESTOR/CONFIG] Erro ao criar complexo:", insertError);
          return res.status(500).json({ error: "Erro ao criar complexo." });
        }

        empresaFinal = data;
      } else {
        const { data, error: updateError } = await supabase
          .from("empresas")
          .update({
            nome,
            cnpj: cnpj || null,
            email,
            telefone,
            descricao_complexo: descricao || null,
            link_google_maps: link_maps || null,
            link_site_ou_rede: rede_social || null,
          })
          .eq("id", empresa.id)
          .eq("gestor_id", gestorId)
          .select()
          .single();

        if (updateError) {
          console.error("[GESTOR/CONFIG] Erro ao atualizar complexo:", updateError);
          return res.status(500).json({ error: "Erro ao atualizar complexo." });
        }

        empresaFinal = data;
      }

      return res.json(mapEmpresaParaConfiguracoes(empresaFinal));
    } catch (err) {
      console.error("[GESTOR/CONFIG] Erro inesperado em PUT /gestor/configuracoes/complexo:", err);
      return res.status(500).json({ error: "Erro interno ao salvar dados do complexo." });
    }
  }
);

// PUT /gestor/configuracoes/endereco
app.put(
  "/gestor/configuracoes/endereco",
  authPainel,
  permitirTipos("GESTOR"),
  async (req, res) => {
    try {
      const gestorId = req.usuarioPainel.id;

      const {
        cep,
        endereco,
        numero,
        complemento,
        bairro,
        cidade,
        estado,
      } = req.body || {};

      if (!cep || !endereco || !numero || !bairro || !cidade || !estado) {
        return res.status(400).json({
          error: "CEP, endereço, número, bairro, cidade e estado são obrigatórios.",
        });
      }

      const { empresa, error } = await buscarPrimeiraEmpresaDoGestor(gestorId);

      if (error) {
        console.error("[GESTOR/CONFIG] Erro ao buscar complexo atual:", error);
        return res.status(500).json({ error: "Erro ao buscar complexo atual." });
      }

      if (!empresa) {
        return res.status(400).json({
          error: "Salve primeiro os dados do complexo antes do endereço.",
        });
      }

      const endereco_resumo = montarEnderecoResumo({
        endereco,
        numero,
        complemento,
        bairro,
        cidade,
        estado,
        cep,
      });

      const { data, error: updateError } = await supabase
        .from("empresas")
        .update({
          cep,
          endereco,
          numero,
          complemento: complemento || null,
          bairro,
          cidade,
          estado,
          endereco_resumo,
        })
        .eq("id", empresa.id)
        .eq("gestor_id", gestorId)
        .select()
        .single();

      if (updateError) {
        console.error("[GESTOR/CONFIG] Erro ao atualizar endereço:", updateError);
        return res.status(500).json({ error: "Erro ao atualizar endereço." });
      }

      return res.json(mapEmpresaParaConfiguracoes(data));
    } catch (err) {
      console.error("[GESTOR/CONFIG] Erro inesperado em PUT /gestor/configuracoes/endereco:", err);
      return res.status(500).json({ error: "Erro interno ao salvar endereço." });
    }
  }
);

// PUT /gestor/configuracoes/financeiro
app.put(
  "/gestor/configuracoes/financeiro",
  authPainel,
  permitirTipos("GESTOR"),
  async (req, res) => {
    try {
      const gestorId = req.usuarioPainel.id;
      const { chavePix, nomeTitular } = req.body || {};

      if (!chavePix || !nomeTitular) {
        return res.status(400).json({
          error: "Chave PIX e nome do titular são obrigatórios.",
        });
      }

      const { empresa, error } = await buscarPrimeiraEmpresaDoGestor(gestorId);

      if (error) {
        console.error("[GESTOR/CONFIG] Erro ao buscar complexo atual:", error);
        return res.status(500).json({ error: "Erro ao buscar complexo atual." });
      }

      if (!empresa) {
        return res.status(400).json({
          error: "Salve primeiro os dados do complexo antes do financeiro.",
        });
      }

      const { data, error: updateError } = await supabase
        .from("empresas")
        .update({
          chave_pix: chavePix,
          nome_titular: nomeTitular,
        })
        .eq("id", empresa.id)
        .eq("gestor_id", gestorId)
        .select()
        .single();

      if (updateError) {
        console.error("[GESTOR/CONFIG] Erro ao atualizar financeiro:", updateError);
        return res.status(500).json({ error: "Erro ao atualizar financeiro." });
      }

      return res.json(mapEmpresaParaConfiguracoes(data));
    } catch (err) {
      console.error("[GESTOR/CONFIG] Erro inesperado em PUT /gestor/configuracoes/financeiro:", err);
      return res.status(500).json({ error: "Erro interno ao salvar financeiro." });
    }
  }
);

// POST /gestor/configuracoes/logo
app.post(
  "/gestor/configuracoes/logo",
  authPainel,
  permitirTipos("GESTOR"),
  upload.single("logo"),
  async (req, res) => {
    try {
      const gestorId = req.usuarioPainel.id;
      const file = req.file;

      if (!file) {
        return res.status(400).json({ error: "Arquivo de logo não enviado." });
      }

      const { empresa, error } = await buscarPrimeiraEmpresaDoGestor(gestorId);

      if (error) {
        console.error("[GESTOR/CONFIG] Erro ao buscar complexo atual:", error);
        return res.status(500).json({ error: "Erro ao buscar complexo atual." });
      }

      if (!empresa) {
        return res.status(400).json({
          error: "Salve primeiro os dados do complexo antes de enviar a logo.",
        });
      }

      const ext = (file.originalname || "logo.png").split(".").pop() || "png";
      const pathInterno = `empresas/${gestorId}/${empresa.id}/logo-${Date.now()}.${ext}`;

      const { error: uploadError } = await supabase.storage
        .from(BUCKET_LOGO_EMPRESA)
        .upload(pathInterno, file.buffer, {
          contentType: file.mimetype,
          upsert: true,
        });

      if (uploadError) {
        console.error("[GESTOR/CONFIG] Erro no upload da logo:", uploadError);
        return res.status(500).json({ error: "Erro ao enviar logo." });
      }

      const { data: publicData } = supabase.storage
        .from(BUCKET_LOGO_EMPRESA)
        .getPublicUrl(pathInterno);

      const logoUrl = publicData?.publicUrl || null;

      const { data: empresaAtualizada, error: updateError } = await supabase
        .from("empresas")
        .update({ logo_url: logoUrl })
        .eq("id", empresa.id)
        .eq("gestor_id", gestorId)
        .select()
        .single();

      if (updateError) {
        console.error("[GESTOR/CONFIG] Erro ao salvar URL da logo:", updateError);
        return res.status(500).json({ error: "Erro ao salvar logo." });
      }

      return res.json(mapEmpresaParaConfiguracoes(empresaAtualizada));
    } catch (err) {
      console.error("[GESTOR/CONFIG] Erro inesperado em POST /gestor/configuracoes/logo:", err);
      return res.status(500).json({ error: "Erro interno ao enviar logo." });
    }
  }
);
// GESTOR desativa um complexo/empresa (soft delete)
// - Marca ativo = false
// - desativado_por_tipo = 'GESTOR'
// - motivo_desativacao opcional
app.patch(
  "/gestor/empresas/:id/desativar",
  authPainel,
  permitirTipos("GESTOR"),
  async (req, res) => {
    try {
      const gestorId = req.usuarioPainel.id;
      const { id } = req.params;
      const { motivo } = req.body || {};

      if (!id) {
        return res.status(400).json({
          error:
            "Parâmetro :id é obrigatório em /gestor/empresas/:id/desativar (PATCH).",
        });
      }

      console.log(
        "[GESTOR/EMPRESAS][DESATIVAR] Gestor",
        gestorId,
        "tentando desativar empresa",
        id
      );

      const { data, error } = await supabase
        .from("empresas")
        .update({
          ativo: false,
          desativado_por_tipo: "GESTOR",
          motivo_desativacao:
            typeof motivo === "string" && motivo.trim().length > 0
              ? motivo.trim()
              : "Desativado pelo gestor.",
        })
        .eq("id", id)
        .eq("gestor_id", gestorId)
        .select(
          `
          id,
          nome,
          ativo,
          desativado_por_tipo,
          motivo_desativacao
        `
        )
        .single();

      if (error || !data) {
        console.error(
          "[GESTOR/EMPRESAS][DESATIVAR] Erro ao atualizar empresa:",
          error
        );
        return res
          .status(500)
          .json({ error: "Erro ao desativar empresa (gestor)." });
      }

      console.log(
        "[GESTOR/EMPRESAS][DESATIVAR] Empresa desativada com sucesso:",
        data
      );

      return res.json(data);
    } catch (err) {
      console.error(
        "[GESTOR/EMPRESAS][DESATIVAR] Erro inesperado:",
        err
      );
      return res
        .status(500)
        .json({ error: "Erro interno ao desativar empresa do gestor." });
    }
  }
);

// GESTOR tenta reativar um complexo/empresa
// - Só permite se NÃO estiver desativado_por_tipo = 'ADMIN'
app.patch(
  "/gestor/empresas/:id/reativar",
  authPainel,
  permitirTipos("GESTOR"),
  async (req, res) => {
    try {
      const gestorId = req.usuarioPainel.id;
      const { id } = req.params;

      if (!id) {
        return res.status(400).json({
          error:
            "Parâmetro :id é obrigatório em /gestor/empresas/:id/reativar (PATCH).",
        });
      }

      // Busca empresa e garante que pertence ao gestor
      const { data: empresa, error: errorEmpresa } = await supabase
        .from("empresas")
        .select(
          `
          id,
          gestor_id,
          ativo,
          desativado_por_tipo
        `
        )
        .eq("id", id)
        .eq("gestor_id", gestorId)
        .single();

      if (errorEmpresa || !empresa) {
        console.error(
          "[GESTOR/EMPRESAS] Empresa não encontrada para reativação:",
          errorEmpresa
        );
        return res
          .status(404)
          .json({ error: "Empresa não encontrada para este gestor." });
      }

      // Se ADMIN bloqueou, gestor não reativa
      if (empresa.desativado_por_tipo === "ADMIN") {
        return res.status(403).json({
          error:
            "Este complexo foi bloqueado pelo administrador da plataforma. Fale com o suporte.",
        });
      }

      const { data, error } = await supabase
        .from("empresas")
        .update({
          ativo: true,
          desativado_por_tipo: null,
          motivo_desativacao: null,
        })
        .eq("id", id)
        .eq("gestor_id", gestorId)
        .select(
          `
          id,
          nome,
          ativo,
          desativado_por_tipo,
          motivo_desativacao
        `
        )
        .single();

      if (error) {
        console.error("[GESTOR/EMPRESAS] Erro ao reativar empresa:", error);
        return res
          .status(500)
          .json({ error: "Erro ao reativar empresa (gestor)." });
      }

      return res.json(data);
    } catch (err) {
      console.error(
        "[GESTOR/EMPRESAS] Erro inesperado em PATCH /gestor/empresas/:id/reativar:",
        err
      );
      return res
        .status(500)
        .json({ error: "Erro interno ao reativar empresa do gestor." });
    }
  }
);
// ======================================
// ROTAS ADMIN - QUADRAS (GLOBAL)
// - Admin vê/cria/edita/desativa/reativa/exclui (soft delete) qualquer quadra
// - Admin escolhe a EMPRESA; gestor_id é inferido automaticamente (empresa.gestor_id)
// - Admin pode definir taxa_plataforma_override (se preenchida, sobrescreve a taxa global do gestor)
// ======================================

// Helper: busca empresa e valida
async function adminBuscarEmpresaOuFalhar(empresaId) {
  const { data: empresa, error } = await supabase
    .from("empresas")
    .select("id, nome, gestor_id, ativo")
    .eq("id", empresaId)
    .maybeSingle();

  if (error) return { error: error.message, status: 500 };
  if (!empresa) return { error: "Empresa/Complexo não encontrado.", status: 404 };
  if (!empresa.gestor_id)
    return {
      error: "Esta empresa não possui gestor vinculado (gestor_id vazio).",
      status: 400,
    };
  if (empresa.ativo === false)
    return {
      error:
        "Empresa/Complexo está desativado. Reative a empresa antes de cadastrar/editar quadras.",
      status: 400,
    };

  return { empresa };
}

// Lista global de quadras
// GET /admin/quadras?empresaId=&gestorId=&status=&q=&incluirExcluidas=1
app.get("/admin/quadras", authPainel, permitirTipos("ADMIN"), async (req, res) => {
  try {
    const { empresaId, gestorId, status, q, incluirExcluidas } = req.query;

    let query = supabase
      .from("quadras")
      .select(
        `
        id,
        empresa_id,
        gestor_id,
        tipo,
        material,
        modalidade,
        informacoes,
        aviso,
        status,
        desativado_por_tipo,
        motivo_desativacao,
        taxa_plataforma_override,
        url_imagem_header,
        url_imagem_2,
        url_imagem_3,
        created_at,
        empresa:empresas(id,nome,endereco_resumo,gestor_id),
        gestor:gestores(id,nome)
      `
      )
      .order("created_at", { ascending: false });

    if (empresaId) query = query.eq("empresa_id", empresaId);
    if (gestorId) query = query.eq("gestor_id", gestorId);
    if (status) query = query.eq("status", status);

    // Soft delete: por padrão, escondemos status=excluida (se você optar por usar isso)
    if (!String(incluirExcluidas || "").trim()) {
      query = query.neq("status", "excluida");
    }

    // busca simples (ilike) em tipo/material/modalidade
    if (q && String(q).trim()) {
      const qq = `%${String(q).trim()}%`;
      query = query.or(
        `tipo.ilike.${qq},material.ilike.${qq},modalidade.ilike.${qq}`
      );
    }

    const { data, error } = await query;
    if (error) return res.status(500).json({ error: error.message });

    return res.json(data || []);
  } catch (err) {
    console.error("[ADMIN/QUADRAS][GET] Erro:", err);
    return res.status(500).json({ error: "Erro interno ao listar quadras (admin)." });
  }
});

// Detalhe (para edição)
// GET /admin/quadras/:id
app.get("/admin/quadras/:id", authPainel, permitirTipos("ADMIN"), async (req, res) => {
  try {
    const quadraId = req.params.id;

    const { data, error } = await supabase
      .from("quadras")
      .select(
        `
        id,
        empresa_id,
        gestor_id,
        tipo,
        material,
        modalidade,
        informacoes,
        aviso,
        status,
        desativado_por_tipo,
        motivo_desativacao,
        taxa_plataforma_override,
        url_imagem_header,
        url_imagem_2,
        url_imagem_3,
        created_at,
        empresa:empresas(id,nome,endereco_resumo,gestor_id),
        gestor:gestores(id,nome)
      `
      )
      .eq("id", quadraId)
      .maybeSingle();

    if (error) return res.status(500).json({ error: error.message });
    if (!data) return res.status(404).json({ error: "Quadra não encontrada." });

    return res.json(data);
  } catch (err) {
    console.error("[ADMIN/QUADRAS][GET/:id] Erro:", err);
    return res.status(500).json({ error: "Erro interno ao buscar quadra (admin)." });
  }
});

// Criar quadra + fotos (form-data)
// POST /admin/quadras
// Campos (form-data):
//  - empresaId (obrigatório)
//  - tipo, material, modalidade (obrigatório)
//  - aviso, informacoes, status (opcionais)
//  - taxa_plataforma_override (opcional)
//  - foto1, foto2, foto3 (opcionais)
app.post(
  "/admin/quadras",
  authPainel,
  permitirTipos("ADMIN"),
  upload.fields([
    { name: "foto1", maxCount: 1 },
    { name: "foto2", maxCount: 1 },
    { name: "foto3", maxCount: 1 },
  ]),
  async (req, res) => {
    try {
      const adminId = req.usuarioPainel.id;

      const {
        empresaId,
        tipo,
        material,
        modalidade,
        informacoes,
        aviso,
        status,
        taxa_plataforma_override,
      } = req.body || {};

      if (!empresaId || !tipo || !material || !modalidade) {
        return res.status(400).json({
          error: "Campos obrigatórios: empresaId, tipo, material e modalidade.",
        });
      }

      // empresa -> gestor
      const { empresa, error: eMsg, status: eStatus } =
        await adminBuscarEmpresaOuFalhar(empresaId);
      if (!empresa) return res.status(eStatus).json({ error: eMsg });

      // payload quadra
      const payloadQuadra = {
        gestor_id: empresa.gestor_id,
        empresa_id: empresaId,
        tipo,
        material,
        modalidade,
        informacoes: informacoes || null,
        aviso: aviso || null,
        status: status || "ativa",
        taxa_plataforma_override:
          taxa_plataforma_override === "" || taxa_plataforma_override == null
            ? null
            : Number(taxa_plataforma_override),
        url_imagem_header: null,
        url_imagem_2: null,
        url_imagem_3: null,
        desativado_por_tipo: null,
        motivo_desativacao: null,
      };

      const { data: quadra, error: insertError } = await supabase
        .from("quadras")
        .insert([payloadQuadra])
        .select(
          `
          id,
          empresa_id,
          gestor_id,
          tipo,
          material,
          modalidade,
          informacoes,
          aviso,
          status,
          taxa_plataforma_override,
          url_imagem_header,
          url_imagem_2,
          url_imagem_3
        `
        )
        .single();

      if (insertError || !quadra) {
        console.error("[ADMIN/QUADRAS][POST] Erro ao criar quadra:", insertError);
        return res.status(500).json({ error: "Erro ao criar quadra (admin)." });
      }

      // Upload fotos (mesma lógica do gestor, mas usando gestor_id inferido)
      const bucketName = "quadras";

      async function processarFoto(formKey, campoDb) {
        const file = req.files?.[formKey]?.[0];
        if (!file) return null;

        const ext = (file.originalname || "").split(".").pop() || "jpg";
        const pathInterno = `${quadra.gestor_id}/${quadra.id}/${campoDb}.${ext}`;

        const { error: uploadError } = await supabase.storage
          .from(bucketName)
          .upload(pathInterno, file.buffer, {
            contentType: file.mimetype,
            upsert: true,
          });

        if (uploadError) {
          console.error(`[ADMIN/QUADRAS][POST] Erro upload ${campoDb}:`, uploadError);
          return null;
        }

        const { data: publicData } = supabase.storage
          .from(bucketName)
          .getPublicUrl(pathInterno);

        return publicData?.publicUrl || null;
      }

      const url1 = await processarFoto("foto1", "url_imagem_header");
      const url2 = await processarFoto("foto2", "url_imagem_2");
      const url3 = await processarFoto("foto3", "url_imagem_3");

      const updates = {};
      if (url1) updates.url_imagem_header = url1;
      if (url2) updates.url_imagem_2 = url2;
      if (url3) updates.url_imagem_3 = url3;

      let quadraFinal = quadra;

      if (Object.keys(updates).length > 0) {
        const { data: quadraAtualizada } = await supabase
          .from("quadras")
          .update(updates)
          .eq("id", quadra.id)
          .select(
            `
            id,
            empresa_id,
            gestor_id,
            tipo,
            material,
            modalidade,
            informacoes,
            aviso,
            status,
            taxa_plataforma_override,
            url_imagem_header,
            url_imagem_2,
            url_imagem_3
          `
          )
          .single();

        if (quadraAtualizada) quadraFinal = quadraAtualizada;
      }

      // log audit (se você já está usando)
      if (typeof logAudit === "function") {
        await logAudit(req, {
          acao: "ADMIN_QUADRA_CRIADA",
          entidade: "quadras",
          entidade_id: quadraFinal.id,
          detalhes: { admin_id: adminId, empresa_id: empresaId },
        });
      }

      return res.status(201).json(quadraFinal);
    } catch (err) {
      console.error("[ADMIN/QUADRAS][POST] Erro inesperado:", err);
      return res.status(500).json({ error: "Erro interno ao criar quadra (admin)." });
    }
  }
);

// Editar quadra (sem fotos) — JSON
// PUT /admin/quadras/:id
app.put("/admin/quadras/:id", authPainel, permitirTipos("ADMIN"), async (req, res) => {
  try {
    const quadraId = req.params.id;

    const {
      empresa_id, // pode trocar empresa na edição
      tipo,
      material,
      modalidade,
      informacoes,
      aviso,
      status,
      taxa_plataforma_override,
    } = req.body || {};

    // busca quadra
    const { data: quadraAtual, error: eQ } = await supabase
      .from("quadras")
      .select("id, empresa_id, gestor_id, status")
      .eq("id", quadraId)
      .maybeSingle();

    if (eQ) return res.status(500).json({ error: eQ.message });
    if (!quadraAtual) return res.status(404).json({ error: "Quadra não encontrada." });

    // se mudar empresa, inferir gestor_id novo
    let novoGestorId = quadraAtual.gestor_id;
    let novaEmpresaId = quadraAtual.empresa_id;

    if (empresa_id && empresa_id !== quadraAtual.empresa_id) {
      const { empresa, error: eMsg, status: eStatus } =
        await adminBuscarEmpresaOuFalhar(empresa_id);
      if (!empresa) return res.status(eStatus).json({ error: eMsg });

      novaEmpresaId = empresa_id;
      novoGestorId = empresa.gestor_id;
    }

    const updatePayload = {
      empresa_id: novaEmpresaId,
      gestor_id: novoGestorId,
      tipo: tipo ?? null,
      material: material ?? null,
      modalidade: modalidade ?? null,
      informacoes: informacoes ?? null,
      aviso: aviso ?? null,
      status: status ?? quadraAtual.status ?? "ativa",
      taxa_plataforma_override:
        taxa_plataforma_override === "" || taxa_plataforma_override == null
          ? null
          : Number(taxa_plataforma_override),
    };

    const { data, error } = await supabase
      .from("quadras")
      .update(updatePayload)
      .eq("id", quadraId)
      .select(
        `
        id,
        empresa_id,
        gestor_id,
        tipo,
        material,
        modalidade,
        informacoes,
        aviso,
        status,
        desativado_por_tipo,
        motivo_desativacao,
        taxa_plataforma_override,
        url_imagem_header,
        url_imagem_2,
        url_imagem_3
      `
      )
      .single();

    if (error) return res.status(500).json({ error: error.message });

    if (typeof logAudit === "function") {
      await logAudit(req, {
        acao: "ADMIN_QUADRA_EDITADA",
        entidade: "quadras",
        entidade_id: quadraId,
        detalhes: { empresa_id: data.empresa_id },
      });
    }

    return res.json(data);
  } catch (err) {
    console.error("[ADMIN/QUADRAS][PUT] Erro:", err);
    return res.status(500).json({ error: "Erro interno ao editar quadra (admin)." });
  }
});

// Editar fotos
// PUT /admin/quadras/:id/fotos  (form-data com foto1/foto2/foto3)
app.put(
  "/admin/quadras/:id/fotos",
  authPainel,
  permitirTipos("ADMIN"),
  async (req, res) => {
    return res.status(410).json({
      error: "Rotas de fotos de quadra foram descontinuadas na V2.0 final.",
    });
  }
);

// Desativar (admin)
// PATCH /admin/quadras/:id/desativar  body opcional: { motivo }
app.patch(
  "/admin/quadras/:id/desativar",
  authPainel,
  permitirTipos("ADMIN"),
  async (req, res) => {
    try {
      const quadraId = req.params.id;
      const { motivo } = req.body || {};

      const { data, error } = await supabase
        .from("quadras")
        .update({
          status: "inativa",
          desativado_por_tipo: "ADMIN",
          motivo_desativacao: motivo || "Bloqueada pelo administrador",
        })
        .eq("id", quadraId)
        .select(
          `
          id,
          status,
          desativado_por_tipo,
          motivo_desativacao
        `
        )
        .single();

      if (error) return res.status(500).json({ error: error.message });
      return res.json(data);
    } catch (err) {
      console.error("[ADMIN/QUADRAS][DESATIVAR] Erro:", err);
      return res.status(500).json({ error: "Erro interno ao desativar quadra (admin)." });
    }
  }
);

// Reativar (admin)
// PATCH /admin/quadras/:id/reativar
app.patch(
  "/admin/quadras/:id/reativar",
  authPainel,
  permitirTipos("ADMIN"),
  async (req, res) => {
    try {
      const quadraId = req.params.id;

      const { data, error } = await supabase
        .from("quadras")
        .update({
          status: "ativa",
          desativado_por_tipo: null,
          motivo_desativacao: null,
        })
        .eq("id", quadraId)
        .select(
          `
          id,
          status,
          desativado_por_tipo,
          motivo_desativacao
        `
        )
        .single();

      if (error) return res.status(500).json({ error: error.message });
      return res.json(data);
    } catch (err) {
      console.error("[ADMIN/QUADRAS][REATIVAR] Erro:", err);
      return res.status(500).json({ error: "Erro interno ao reativar quadra (admin)." });
    }
  }
);

// Soft delete (admin)
// DELETE /admin/quadras/:id  -> marca status='excluida' e registra motivo
app.delete("/admin/quadras/:id", authPainel, permitirTipos("ADMIN"), async (req, res) => {
  try {
    const quadraId = req.params.id;

    const { data, error } = await supabase
      .from("quadras")
      .update({
        status: "excluida",
        desativado_por_tipo: "ADMIN",
        motivo_desativacao: "Excluída (soft delete) pelo administrador",
      })
      .eq("id", quadraId)
      .select("id, status, desativado_por_tipo, motivo_desativacao")
      .single();

    if (error) return res.status(500).json({ error: error.message });

    return res.status(200).json(data);
  } catch (err) {
    console.error("[ADMIN/QUADRAS][DELETE] Erro:", err);
    return res.status(500).json({ error: "Erro interno ao excluir quadra (admin)." });
  }
});

// ======================================
// ROTAS GESTOR - QUADRAS (V2.0)
// 1 gestor = 1 complexo
// múltiplas modalidades + quantidade
// sem fotos / sem aviso / sem infos adicionais no fluxo novo
// ======================================

function normalizarListaModalidades(valor) {
  if (Array.isArray(valor)) {
    return valor
      .map((item) => String(item || "").trim())
      .filter(Boolean);
  }

  if (typeof valor === "string") {
    const texto = valor.trim();
    if (!texto) return [];

    // aceita JSON stringificado
    if (texto.startsWith("[")) {
      try {
        const arr = JSON.parse(texto);
        if (Array.isArray(arr)) {
          return arr
            .map((item) => String(item || "").trim())
            .filter(Boolean);
        }
      } catch (_) {}
    }

    // aceita CSV
    return texto
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);
  }

  return [];
}

function montarNomeQuadraV2({ apelido, estrutura, modalidades }) {
  const apelidoLimpo = String(apelido || "").trim();
  if (apelidoLimpo) return apelidoLimpo;

  const estruturaLimpa = String(estrutura || "").trim();
  const primeiraModalidade = Array.isArray(modalidades) ? modalidades[0] : null;

  if (estruturaLimpa && primeiraModalidade) {
    return `${estruturaLimpa} - ${primeiraModalidade}`;
  }

  if (estruturaLimpa) return estruturaLimpa;
  if (primeiraModalidade) return String(primeiraModalidade);

  return "Quadra";
}

function mapQuadraGestorV2(quadra) {
  const modalidades = Array.isArray(quadra?.modalidades)
    ? quadra.modalidades
    : [];

  const estrutura = quadra?.tipo || "";
  const descricao = quadra?.descricao || "";

  return {
    id: quadra?.id || null,
    nome: quadra?.apelido || montarNomeQuadraV2({
      apelido: quadra?.apelido,
      estrutura,
      modalidades,
    }),
    apelido: quadra?.apelido || "",
    estrutura,
    tipo: estrutura,
    material: quadra?.material || "",
    modalidades,
    modalidade: modalidades[0] || "",
    quantidade_quadras: Number(quadra?.quantidade_quadras || 1),
    quantidadeQuadras: Number(quadra?.quantidade_quadras || 1),
    descricao,
    informacoes: descricao,
    aviso: null,
    status: quadra?.status || "ativa",
    empresa_id: quadra?.empresa_id || null,
    gestor_id: quadra?.gestor_id || null,
    created_at: quadra?.created_at || null,
    url_imagem_header: null,
    url_imagem_2: null,
    url_imagem_3: null,
  };
}

// POST /gestor/quadras
app.post(
  "/gestor/quadras",
  authPainel,
  permitirTipos("GESTOR"),
  async (req, res) => {
    try {
      const gestorId = req.usuarioPainel.id;

      const { empresa, error: errorEmpresa } =
        await buscarPrimeiraEmpresaDoGestor(gestorId);

      if (errorEmpresa) {
        console.error("[GESTOR/QUADRAS][POST] Erro ao buscar complexo:", errorEmpresa);
        return res.status(500).json({ error: "Erro ao buscar complexo do gestor." });
      }

      if (!empresa) {
        return res.status(400).json({
          error: "Cadastre primeiro o complexo em Configurações antes de criar quadras.",
        });
      }

      if (empresa.ativo === false) {
        return res.status(400).json({
          error: "O complexo está inativo. Reative-o antes de cadastrar quadras.",
        });
      }

      const estrutura = req.body?.estrutura ?? req.body?.tipo ?? "";
      const material = req.body?.material ?? "";
      const apelido = req.body?.apelido ?? "";
      const descricao = req.body?.descricao ?? req.body?.informacoes ?? "";
      const quantidadeRaw =
        req.body?.quantidadeQuadras ?? req.body?.quantidade_quadras ?? 1;
      const modalidades = normalizarListaModalidades(
        req.body?.modalidades ?? req.body?.modalidade
      );

      if (!estrutura || !material || modalidades.length === 0) {
        return res.status(400).json({
          error: "Estrutura, material e pelo menos uma modalidade são obrigatórios.",
        });
      }

      const quantidade = Number(quantidadeRaw);
      if (!Number.isInteger(quantidade) || quantidade <= 0) {
        return res.status(400).json({
          error: "A quantidade de quadras deve ser um número inteiro maior que zero.",
        });
      }

      const payload = {
        gestor_id: gestorId,
        empresa_id: empresa.id,
        tipo: String(estrutura).trim(),
        material: String(material).trim(),
        modalidade: modalidades[0] || null,
        modalidades,
        quantidade_quadras: quantidade,
        apelido: String(apelido || "").trim() || null,
        descricao: String(descricao || "").trim() || null,
        informacoes: null,
        aviso: null,
        url_imagem_header: null,
        url_imagem_2: null,
        url_imagem_3: null,
        status: "ativa",
      };

      const { data, error } = await supabase
        .from("quadras")
        .insert([payload])
        .select(`
          id,
          empresa_id,
          gestor_id,
          tipo,
          material,
          modalidade,
          modalidades,
          quantidade_quadras,
          apelido,
          descricao,
          status,
          created_at
        `)
        .single();

      if (error || !data) {
        console.error("[GESTOR/QUADRAS][POST] Erro ao criar quadra:", error);
        return res.status(500).json({ error: "Erro ao criar quadra." });
      }

      return res.status(201).json(mapQuadraGestorV2(data));
    } catch (err) {
      console.error("[GESTOR/QUADRAS][POST] Erro inesperado:", err);
      return res.status(500).json({ error: "Erro interno ao criar quadra." });
    }
  }
);

// GET /gestor/quadras
app.get(
  "/gestor/quadras",
  authPainel,
  permitirTipos("GESTOR"),
  async (req, res) => {
    try {
      const gestorId = req.usuarioPainel.id;
      const { status } = req.query || {};

      let query = supabase
        .from("quadras")
        .select(`
          id,
          empresa_id,
          gestor_id,
          tipo,
          material,
          modalidade,
          modalidades,
          quantidade_quadras,
          apelido,
          descricao,
          status,
          created_at
        `)
        .eq("gestor_id", gestorId)
        .order("created_at", { ascending: true });

      if (status) {
        query = query.eq("status", status);
      }

      const { data, error } = await query;

      if (error) {
        console.error("[GESTOR/QUADRAS][GET] Erro ao buscar quadras:", error);
        return res.status(500).json({ error: "Erro ao buscar quadras do gestor." });
      }

      return res.json((data || []).map(mapQuadraGestorV2));
    } catch (err) {
      console.error("[GESTOR/QUADRAS][GET] Erro inesperado:", err);
      return res.status(500).json({ error: "Erro interno ao buscar quadras." });
    }
  }
);

// GET /gestor/quadras/:id
app.get(
  "/gestor/quadras/:id",
  authPainel,
  permitirTipos("GESTOR"),
  async (req, res) => {
    try {
      const gestorId = req.usuarioPainel.id;
      const quadraId = req.params.id;

      const { data, error } = await supabase
        .from("quadras")
        .select(`
          id,
          empresa_id,
          gestor_id,
          tipo,
          material,
          modalidade,
          modalidades,
          quantidade_quadras,
          apelido,
          descricao,
          status,
          created_at
        `)
        .eq("id", quadraId)
        .eq("gestor_id", gestorId)
        .single();

      if (error || !data) {
        console.error("[GESTOR/QUADRAS][GET/:id] Erro ao buscar quadra:", error);
        return res.status(404).json({ error: "Quadra não encontrada para este gestor." });
      }

      return res.json(mapQuadraGestorV2(data));
    } catch (err) {
      console.error("[GESTOR/QUADRAS][GET/:id] Erro inesperado:", err);
      return res.status(500).json({ error: "Erro interno ao buscar quadra." });
    }
  }
);

// PUT /gestor/quadras/:id
app.put(
  "/gestor/quadras/:id",
  authPainel,
  permitirTipos("GESTOR"),
  async (req, res) => {
    try {
      const gestorId = req.usuarioPainel.id;
      const quadraId = req.params.id;

      const { data: existente, error: errorBusca } = await supabase
        .from("quadras")
        .select(`
          id,
          empresa_id,
          gestor_id,
          tipo,
          material,
          modalidade,
          modalidades,
          quantidade_quadras,
          apelido,
          descricao,
          status
        `)
        .eq("id", quadraId)
        .eq("gestor_id", gestorId)
        .single();

      if (errorBusca || !existente) {
        console.error("[GESTOR/QUADRAS][PUT] Quadra não encontrada:", errorBusca);
        return res.status(404).json({ error: "Quadra não encontrada para este gestor." });
      }

      const estrutura =
        typeof req.body?.estrutura !== "undefined"
          ? req.body.estrutura
          : req.body?.tipo;

      const material = req.body?.material;
      const apelido = req.body?.apelido;
      const descricao =
        typeof req.body?.descricao !== "undefined"
          ? req.body.descricao
          : req.body?.informacoes;

      const quantidadeRaw =
        typeof req.body?.quantidadeQuadras !== "undefined"
          ? req.body.quantidadeQuadras
          : req.body?.quantidade_quadras;

      const modalidadesEnviadas =
        typeof req.body?.modalidades !== "undefined" ||
        typeof req.body?.modalidade !== "undefined";

      const payload = {};

      if (typeof estrutura !== "undefined") {
        if (!String(estrutura).trim()) {
          return res.status(400).json({ error: "Estrutura não pode ficar vazia." });
        }
        payload.tipo = String(estrutura).trim();
      }

      if (typeof material !== "undefined") {
        if (!String(material).trim()) {
          return res.status(400).json({ error: "Material não pode ficar vazio." });
        }
        payload.material = String(material).trim();
      }

      if (typeof apelido !== "undefined") {
        payload.apelido = String(apelido || "").trim() || null;
      }

      if (typeof descricao !== "undefined") {
        payload.descricao = String(descricao || "").trim() || null;
        payload.informacoes = null;
        payload.aviso = null;
      }

      if (typeof quantidadeRaw !== "undefined") {
        const quantidade = Number(quantidadeRaw);
        if (!Number.isInteger(quantidade) || quantidade <= 0) {
          return res.status(400).json({
            error: "A quantidade de quadras deve ser um número inteiro maior que zero.",
          });
        }
        payload.quantidade_quadras = quantidade;
      }

      if (modalidadesEnviadas) {
        const modalidades = normalizarListaModalidades(
          req.body?.modalidades ?? req.body?.modalidade
        );

        if (modalidades.length === 0) {
          return res.status(400).json({
            error: "Informe pelo menos uma modalidade válida.",
          });
        }

        payload.modalidades = modalidades;
        payload.modalidade = modalidades[0];
      }

      if (typeof req.body?.status !== "undefined") {
        payload.status = String(req.body.status || "").trim() || existente.status || "ativa";
      }

      // sempre limpa o legado visual no fluxo novo
      payload.aviso = null;
      payload.url_imagem_header = null;
      payload.url_imagem_2 = null;
      payload.url_imagem_3 = null;

      if (Object.keys(payload).length === 0) {
        return res.status(400).json({
          error: "Nenhum campo válido para atualizar.",
        });
      }

      const { data, error } = await supabase
        .from("quadras")
        .update(payload)
        .eq("id", quadraId)
        .eq("gestor_id", gestorId)
        .select(`
          id,
          empresa_id,
          gestor_id,
          tipo,
          material,
          modalidade,
          modalidades,
          quantidade_quadras,
          apelido,
          descricao,
          status,
          created_at
        `)
        .single();

      if (error || !data) {
        console.error("[GESTOR/QUADRAS][PUT] Erro ao atualizar quadra:", error);
        return res.status(500).json({ error: "Erro ao atualizar quadra." });
      }

      return res.json(mapQuadraGestorV2(data));
    } catch (err) {
      console.error("[GESTOR/QUADRAS][PUT] Erro inesperado:", err);
      return res.status(500).json({ error: "Erro interno ao atualizar quadra." });
    }
  }
);

// PUT /gestor/quadras/:id/fotos
// Mantido só para compatibilidade; fotos foram removidas do fluxo novo
app.put(
  "/gestor/quadras/:id/fotos",
  authPainel,
  permitirTipos("GESTOR"),
  async (req, res) => {
    return res.status(410).json({
      error: "Rotas de fotos de quadra foram descontinuadas na V2.0 final.",
    });
  }
);

// DELETE /gestor/quadras/:id/foto/:slot
// Mantido só para compatibilidade; fotos foram removidas do fluxo novo
app.delete(
  "/gestor/quadras/:id/foto/:slot",
  authPainel,
  permitirTipos("GESTOR"),
  async (req, res) => {
    return res.status(410).json({
      error: "Fotos de quadra foram removidas do cadastro na V2.0.",
    });
  }
);
// GESTOR desativa uma quadra (soft delete via status)
app.patch(
  "/gestor/quadras/:id/desativar",
  authPainel,
  permitirTipos("GESTOR"),
  async (req, res) => {
    try {
      const gestorId = req.usuarioPainel.id;
      const quadraId = req.params.id;
      const { motivo } = req.body || {};

      if (!quadraId) {
        return res.status(400).json({
          error:
            "Parâmetro :id é obrigatório em /gestor/quadras/:id/desativar (PATCH).",
        });
      }

      // Garante que a quadra pertence ao gestor
      const { data: quadra, error: errorQuadra } = await supabase
        .from("quadras")
        .select("id, gestor_id, status")
        .eq("id", quadraId)
        .eq("gestor_id", gestorId)
        .single();

      if (errorQuadra || !quadra) {
        console.error(
          "[GESTOR/QUADRAS][DESATIVAR] Quadra não encontrada para este gestor:",
          errorQuadra
        );
        return res.status(404).json({
          error: "Quadra não encontrada para este gestor.",
        });
      }

      const { data, error } = await supabase
        .from("quadras")
        .update({
          status: "inativa",
          desativado_por_tipo: "GESTOR",
          motivo_desativacao:
            typeof motivo === "string" && motivo.trim().length > 0
              ? motivo.trim()
              : "Desativada pelo gestor.",
        })
        .eq("id", quadraId)
        .eq("gestor_id", gestorId)
        .select(
          `
          id,
          status,
          desativado_por_tipo,
          motivo_desativacao
        `
        )
        .single();

      if (error || !data) {
        console.error(
          "[GESTOR/QUADRAS][DESATIVAR] Erro ao atualizar quadra:",
          error
        );
        return res
          .status(500)
          .json({ error: "Erro ao desativar quadra (gestor)." });
      }

      return res.json(data);
    } catch (err) {
      console.error(
        "[GESTOR/QUADRAS][DESATIVAR] Erro inesperado:",
        err
      );
      return res
        .status(500)
        .json({ error: "Erro interno ao desativar quadra do gestor." });
    }
  }
);

// GESTOR reativa uma quadra (desde que não tenha sido bloqueada pelo ADMIN)
app.patch(
  "/gestor/quadras/:id/reativar",
  authPainel,
  permitirTipos("GESTOR"),
  async (req, res) => {
    try {
      const gestorId = req.usuarioPainel.id;
      const quadraId = req.params.id;

      if (!quadraId) {
        return res.status(400).json({
          error:
            "Parâmetro :id é obrigatório em /gestor/quadras/:id/reativar (PATCH).",
        });
      }

      // Busca quadra e garante que pertence ao gestor
      const { data: quadra, error: errorQuadra } = await supabase
        .from("quadras")
        .select(
          `
          id,
          gestor_id,
          status,
          desativado_por_tipo,
          motivo_desativacao
        `
        )
        .eq("id", quadraId)
        .eq("gestor_id", gestorId)
        .single();

      if (errorQuadra || !quadra) {
        console.error(
          "[GESTOR/QUADRAS][REATIVAR] Quadra não encontrada:",
          errorQuadra
        );
        return res.status(404).json({
          error: "Quadra não encontrada para este gestor.",
        });
      }

      // Se ADMIN bloqueou, gestor não reativa
      if (quadra.desativado_por_tipo === "ADMIN") {
        return res.status(403).json({
          error:
            "Esta quadra foi bloqueada pelo administrador da plataforma. Fale com o suporte.",
        });
      }

      const { data, error } = await supabase
        .from("quadras")
        .update({
          status: "ativa",
          desativado_por_tipo: null,
          motivo_desativacao: null,
        })
        .eq("id", quadraId)
        .eq("gestor_id", gestorId)
        .select(
          `
          id,
          status,
          desativado_por_tipo,
          motivo_desativacao
        `
        )
        .single();

      if (error) {
        console.error(
          "[GESTOR/QUADRAS][REATIVAR] Erro ao reativar quadra:",
          error
        );
        return res
          .status(500)
          .json({ error: "Erro ao reativar quadra (gestor)." });
      }

      return res.json(data);
    } catch (err) {
      console.error(
        "[GESTOR/QUADRAS][REATIVAR] Erro inesperado:",
        err
      );
      return res
        .status(500)
        .json({ error: "Erro interno ao reativar quadra do gestor." });
    }
  }
);

// Remove uma quadra do gestor logado
app.delete(
  "/gestor/quadras/:id",
  authPainel,
  permitirTipos("GESTOR"),
  async (req, res) => {
    try {
      const gestorId = req.usuarioPainel.id;
      const quadraId = req.params.id;

      const { error } = await supabase
        .from("quadras")
        .delete()
        .eq("id", quadraId)
        .eq("gestor_id", gestorId);

      if (error) {
        console.error("[GESTOR/QUADRAS] Erro ao excluir quadra:", error);
        return res
          .status(500)
          .json({ error: "Erro ao excluir quadra." });
      }

      return res.status(204).send();
    } catch (err) {
      console.error("[GESTOR/QUADRAS] Erro inesperado ao excluir quadra:", err);
      return res
        .status(500)
        .json({ error: "Erro interno ao excluir quadra." });
    }
  }
);
// -----------------------------------------
// ROTAS AGENDA – GESTOR
// Tabelas:
// - regras_horarios: id, id_quadra, dia_da_semana, hora_inicio, hora_fim, valor, created_at
// - bloqueios_quadra: id, quadra_id, data, hora_inicio, hora_fim, motivo, created_at
//
// OBS IMPORTANTES:
// - No BANCO é id_quadra / dia_da_semana / valor.
// - Na API eu devolvo como quadra_id / dia_semana / preco_hora
//   para casar com o frontend GestorAgendaPage.
// - Campo "ativo" NÃO existe na tabela; eu devolvo sempre ativo: true no JSON.
// -----------------------------------------

// Função auxiliar: verifica se a quadra pertence ao gestor
async function validarQuadraDoGestor(quadraId, gestorId) {
  const { data: quadra, error } = await supabase
    .from("quadras")
    .select("id, gestor_id")
    .eq("id", quadraId)
    .single();

  if (error) {
    console.error("[AGENDA] Erro ao buscar quadra em validarQuadraDoGestor:", error);
    throw new Error("Erro ao validar quadra");
  }

  if (!quadra) {
    throw new Error("Quadra não encontrada");
  }

  if (quadra.gestor_id !== gestorId) {
    throw new Error("Quadra não pertence a este gestor");
  }

  return quadra;
}
// -----------------------------------------
// REGRAS DE HORÁRIO
// -----------------------------------------

/**
 * Gera slots de hora cheia entre dois horários.
 * Exemplo: "10:00" -> "18:00"  ===>
 *  [ ["10:00","11:00"], ["11:00","12:00"], ... , ["17:00","18:00"] ]
 *
 * O horário final é EXCLUSIVO: 10–18 gera 8 slots de 1h.
 */
function gerarSlotsHoraCheia(horaInicio, horaFim) {
  const parse = (str) => {
    const [h, m] = String(str).split(":").map(Number);
    return { h: Number.isFinite(h) ? h : 0, m: Number.isFinite(m) ? m : 0 };
  };

  const inicio = parse(horaInicio);
  const fim = parse(horaFim);

  const inicioMin = inicio.h * 60 + inicio.m;
  const fimMin = fim.h * 60 + fim.m;

  if (fimMin <= inicioMin) {
    throw new Error("horaInicio deve ser menor que horaFim para geração de slots.");
  }

  const slots = [];
  for (let t = inicioMin; t < fimMin; t += 60) {
    const hIni = Math.floor(t / 60);
    const mIni = t % 60;
    const hFim = Math.floor((t + 60) / 60);
    const mFim = (t + 60) % 60;

    if (t + 60 > fimMin) break;

    const fmt = (h, m) =>
      `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;

    slots.push({
      hora_inicio: fmt(hIni, mIni),
      hora_fim: fmt(hFim, mFim),
    });
  }

  return slots;
}

// GET /gestor/agenda/regras
// Lista regras de horário de uma quadra do gestor logado
app.get(
  "/gestor/agenda/regras",
  authPainel,
  permitirTipos("GESTOR"),
  async (req, res) => {
    try {
      const gestorId = req.usuarioPainel.id;
      const { quadraId } = req.query;

      if (!quadraId) {
        return res.status(400).json({
          error: "Parâmetro quadraId é obrigatório em /gestor/agenda/regras.",
        });
      }

      await validarQuadraDoGestor(quadraId, gestorId);

      const { data, error } = await supabase
        .from("regras_horarios")
        .select(
          `
          id,
          id_quadra,
          dia_da_semana,
          hora_inicio,
          hora_fim,
          valor,
          created_at
        `
        )
        .eq("id_quadra", quadraId)
        .order("dia_da_semana", { ascending: true })
        .order("hora_inicio", { ascending: true });

      if (error) {
        console.error("[AGENDA/REGRAS][GET] Erro ao buscar regras_horarios:", error);
        return res
          .status(500)
          .json({ error: "Erro ao buscar regras de horário" });
      }

      const regras = (data || []).map((r) => ({
        id: r.id,
        quadra_id: r.id_quadra,
        dia_semana: r.dia_da_semana,
        hora_inicio: r.hora_inicio,
        hora_fim: r.hora_fim,
        preco_hora: r.valor,
        ativo: true,
        created_at: r.created_at,
      }));

      return res.json({ regras });
    } catch (err) {
      console.error("[AGENDA/REGRAS][GET] Erro geral:", err.message);
      if (err.message === "Quadra não pertence a este gestor") {
        return res.status(403).json({ error: err.message });
      }
      if (err.message === "Quadra não encontrada") {
        return res.status(404).json({ error: err.message });
      }
      return res
        .status(500)
        .json({ error: "Erro interno ao listar regras de horário." });
    }
  }
);

// POST /gestor/agenda/regras/lote
// Cria regras em lote, EXPANDINDO o intervalo em horários cheios (ex.: 10–18 => 10–11, 11–12, ..., 17–18)
//
// Body esperado:
// {
//   "quadraIds": ["idQuadraA","idQuadraB",...],
//   "diasSemana": [1,2,3,4,5],          // 0 = Domingo ... 6 = Sábado
//   "horaInicio": "10:00",              // inclusivo
//   "horaFim": "18:00",                 // exclusivo (limite superior)
//   "precoHora": 100.0,
//   "ativo": true
// }
app.post(
  "/gestor/agenda/regras/lote",
  authPainel,
  permitirTipos("GESTOR"),
  async (req, res) => {
    try {
      const gestorId = req.usuarioPainel.id;
      const {
        quadraIds,
        diasSemana,
        horaInicio,
        horaFim,
        precoHora,
        ativo = true, // não existe no banco, só semântica de API
      } = req.body || {};

      if (!Array.isArray(quadraIds) || quadraIds.length === 0) {
        return res.status(400).json({
          error:
            "Informe pelo menos uma quadra em quadraIds para criar regras em lote.",
        });
      }

      if (!Array.isArray(diasSemana) || diasSemana.length === 0) {
        return res.status(400).json({
          error:
            "Informe pelo menos um dia da semana em diasSemana (0=Domingo ... 6=Sábado).",
        });
      }

      if (!horaInicio || !horaFim) {
        return res
          .status(400)
          .json({ error: "Campos obrigatórios: horaInicio e horaFim." });
      }

      // Converte HH:MM em minutos para validar intervalo e gerar horários cheios
      const parseHoraParaMinutos = (horaStr) => {
        if (!horaStr) return NaN;
        const [hStr, mStr] = String(horaStr).split(":");
        const h = Number(hStr);
        const m = Number(mStr ?? "0");
        if (Number.isNaN(h) || Number.isNaN(m)) return NaN;
        return h * 60 + m;
      };

      const minutosInicio = parseHoraParaMinutos(horaInicio);
      const minutosFim = parseHoraParaMinutos(horaFim);

      if (!Number.isFinite(minutosInicio) || !Number.isFinite(minutosFim)) {
        return res.status(400).json({
          error: "Formato de hora inválido. Use HH:MM (ex.: '10:00').",
        });
      }

      if (minutosInicio >= minutosFim) {
        return res.status(400).json({
          error: "horaInicio deve ser menor que horaFim.",
        });
      }

      // Gera os intervalos de 1h: 10–18 => [10–11, 11–12, ..., 17–18]
      const slots = [];
      for (let min = minutosInicio; min + 60 <= minutosFim; min += 60) {
        const h1 = Math.floor(min / 60);
        const h2 = h1 + 1;
        const hh1 = String(h1).padStart(2, "0");
        const hh2 = String(h2).padStart(2, "0");
        slots.push({
          hora_inicio: `${hh1}:00`,
          hora_fim: `${hh2}:00`,
        });
      }

      if (slots.length === 0) {
        return res.status(400).json({
          error:
            "Intervalo informado não gera nenhum horário cheio. " +
            "Exemplo válido: horaInicio='10:00' e horaFim='18:00'.",
        });
      }

      const precoNormalizado =
        precoHora === "" || precoHora === undefined || precoHora === null
          ? null
          : Number(String(precoHora).replace(",", "."));

      // Confere se TODAS as quadras pertencem ao gestor logado
      const { data: quadrasDoGestor, error: erroQuadras } = await supabase
        .from("quadras")
        .select("id, gestor_id, empresa_id")
        .in("id", quadraIds)
        .eq("gestor_id", gestorId);

      if (erroQuadras) {
        console.error(
          "[AGENDA/REGRAS-LOTE] Erro ao buscar quadras do gestor:",
          erroQuadras
        );
        return res
          .status(500)
          .json({ error: "Erro ao validar quadras do gestor." });
      }

      if (!quadrasDoGestor || quadrasDoGestor.length !== quadraIds.length) {
        return res.status(403).json({
          error:
            "Uma ou mais quadras não pertencem a este gestor (ou não foram encontradas).",
        });
      }

      // Busca TODAS as regras existentes para essas quadras/dias,
      // para detectar conflito de dia+horário (hora cheia)
      const { data: regrasExistentes, error: erroRegrasExistentes } =
        await supabase
          .from("regras_horarios")
          .select("id_quadra, dia_da_semana, hora_inicio, hora_fim")
          .in("id_quadra", quadraIds)
          .in("dia_da_semana", diasSemana);

      if (erroRegrasExistentes) {
        console.error(
          "[AGENDA/REGRAS-LOTE] Erro ao buscar regras existentes:",
          erroRegrasExistentes
        );
        return res
          .status(500)
          .json({ error: "Erro ao verificar regras existentes." });
      }

      // Monta um Set com todas as combinações já existentes
      const chaveRegra = (quadraId, dia, hIni, hFim) =>
        `${quadraId}::${dia}::${hIni}::${hFim}`;

      const existentesSet = new Set(
        (regrasExistentes || []).map((r) =>
          chaveRegra(r.id_quadra, r.dia_da_semana, r.hora_inicio, r.hora_fim)
        )
      );

      const inserts = [];
      const conflitos = [];

      for (const quadraId of quadraIds) {
        for (const dia of diasSemana) {
          for (const slot of slots) {
            const chave = chaveRegra(
              quadraId,
              dia,
              slot.hora_inicio,
              slot.hora_fim
            );

            if (existentesSet.has(chave)) {
              conflitos.push({
                quadra_id: quadraId,
                dia_semana: dia,
                hora_inicio: slot.hora_inicio,
                hora_fim: slot.hora_fim,
              });
              continue;
            }

            inserts.push({
              id_quadra: quadraId,
              dia_da_semana: dia,
              hora_inicio: slot.hora_inicio,
              hora_fim: slot.hora_fim,
              valor: precoNormalizado,
            });
          }
        }
      }

      // Se houver qualquer conflito, NÃO insere nada e orienta a usar a edição
      if (conflitos.length > 0) {
        return res.status(409).json({
          error:
            "Já existem regras para alguns desses dias/horários. " +
            "Use a tela de edição para alterar preço ou horário.",
          conflitos,
        });
      }

      if (inserts.length === 0) {
        return res.status(400).json({
          error:
            "Esses dias e horários já estão cadastrados para as quadras selecionadas. Nada novo foi criado.",
        });
      }

      const { data: regrasCriadasRaw, error: erroInsert } = await supabase
        .from("regras_horarios")
        .insert(inserts)
        .select(
          `
          id,
          id_quadra,
          dia_da_semana,
          hora_inicio,
          hora_fim,
          valor,
          created_at
        `
        );

      if (erroInsert) {
        console.error(
          "[AGENDA/REGRAS-LOTE] Erro ao criar regras em lote:",
          erroInsert
        );

        // 🔴 Tratamento específico para erro 23505 (unique constraint)
        if (erroInsert.code === "23505") {
          return res.status(409).json({
            error:
              "Já existem regras para alguns desses dias/horários (chave única). " +
              "Use a tela de edição para alterar preço ou horário.",
          });
        }

        return res
          .status(500)
          .json({ error: "Erro ao criar regras de horário em lote." });
      }

      const regrasCriadas = (regrasCriadasRaw || []).map((r) => ({
        id: r.id,
        quadra_id: r.id_quadra,
        dia_semana: r.dia_da_semana,
        hora_inicio: r.hora_inicio,
        hora_fim: r.hora_fim,
        preco_hora: r.valor,
        ativo: true,
        created_at: r.created_at,
      }));

      return res.status(201).json({
        message: "Regras criadas em lote com sucesso (horários cheios).",
        regras: regrasCriadas,
      });
    } catch (err) {
      console.error("[AGENDA/REGRAS-LOTE] Erro geral:", err);

      if (err.code === "23505") {
        // fallback se o erro escapar do bloco do insert
        return res.status(409).json({
          error:
            "Já existem regras para alguns desses dias/horários (chave única). " +
            "Use a tela de edição para alterar preço ou horário.",
        });
      }

      return res
        .status(500)
        .json({ error: "Erro interno ao criar regras de horário em lote." });
    }
  }
);

// POST /gestor/agenda/regras
// Cria VÁRIAS regras de horário de 1h (10–11, 11–12, ..., 17–18) para UMA quadra e UM dia
// Body esperado:
// {
//   "quadraId": "uuid-da-quadra",
//   "diaSemana": 1, // 0 a 6 ou 1 a 7, conforme seu padrão atual
//   "horaInicio": "10:00",
//   "horaFim": "18:00",
//   "precoHora": 100.0,
//   "ativo": true   // ignorado no banco
// }
app.post(
  "/gestor/agenda/regras",
  authPainel,
  permitirTipos("GESTOR"),
  async (req, res) => {
    try {
      const gestorId = req.usuarioPainel.id;
      const {
        quadraId,
        diaSemana,
        horaInicio,
        horaFim,
        precoHora,
        ativo = true, // ignorado no banco, sempre tratamos como ativo
      } = req.body || {};

      if (!quadraId || diaSemana === undefined || !horaInicio || !horaFim) {
        return res.status(400).json({
          error:
            "Campos obrigatórios: quadraId, diaSemana, horaInicio, horaFim.",
        });
      }

      // Garante que a quadra pertence a este gestor
      await validarQuadraDoGestor(quadraId, gestorId);

      // Gera slots de 1h (10–11, 11–12, ..., 17–18)
      let slots;
      try {
        slots = gerarSlotsHoraCheia(horaInicio, horaFim);
      } catch (e) {
        // Erros de validação de horário (formato, intervalo, etc.)
        return res.status(400).json({ error: e.message });
      }

      const precoNormalizado =
        precoHora === "" || precoHora === undefined || precoHora === null
          ? null
          : Number(String(precoHora).replace(",", "."));

      // Verifica se já existem horários nesse intervalo para esta quadra/dia
      const horaInicioMenor = slots[0].hora_inicio;
      const horaFimMaior = slots[slots.length - 1].hora_fim;

      const { data: existentes, error: erroExistentes } = await supabase
        .from("regras_horarios")
        .select("id, hora_inicio, hora_fim")
        .eq("id_quadra", quadraId)
        .eq("dia_da_semana", diaSemana)
        .gte("hora_inicio", horaInicioMenor)
        .lt("hora_inicio", horaFimMaior);

      if (erroExistentes) {
        console.error(
          "[AGENDA/REGRAS][POST] Erro ao buscar regras existentes:",
          erroExistentes
        );
        return res.status(500).json({
          error: "Erro ao verificar horários já cadastrados para esta quadra.",
        });
      }

      if (existentes && existentes.length > 0) {
        const conflitosStr = existentes
          .map((r) => `${r.hora_inicio}–${r.hora_fim}`)
          .join(", ");

        return res.status(409).json({
          error:
            "Já existe(m) horário(s) cadastrado(s) para este dia e quadra " +
            `no intervalo informado: ${conflitosStr}. ` +
            "Use a tela de edição para ajustar esses horários.",
        });
      }

      // Monta inserts de 1h cada
      const inserts = slots.map((slot) => ({
        id_quadra: quadraId,
        dia_da_semana: diaSemana,
        hora_inicio: slot.hora_inicio,
        hora_fim: slot.hora_fim,
        valor: precoNormalizado,
      }));

      const { data, error } = await supabase
        .from("regras_horarios")
        .insert(inserts)
        .select(
          `
          id,
          id_quadra,
          dia_da_semana,
          hora_inicio,
          hora_fim,
          valor,
          created_at
        `
        )
        .order("dia_da_semana", { ascending: true })
        .order("hora_inicio", { ascending: true });

      if (error) {
        console.error("[AGENDA/REGRAS][POST] Erro ao inserir regras:", error);

        // 🔴 Tratamento específico do erro 23505 (chave única duplicada)
        if (error.code === "23505") {
          return res.status(409).json({
            error:
              "Já existe regra de horário para esse dia/horário. Use a tela de edição para alterar ou excluir.",
          });
        }

        return res
          .status(500)
          .json({ error: "Erro ao criar regras de horário." });
      }

      // Adapta para o frontend (mantendo compatibilidade com 'regra' + 'regras')
      const regras = (data || []).map((r) => ({
        id: r.id,
        quadra_id: r.id_quadra,
        dia_semana: r.dia_da_semana,
        hora_inicio: r.hora_inicio,
        hora_fim: r.hora_fim,
        preco_hora: r.valor,
        ativo: true,
        created_at: r.created_at,
      }));

      // regra = primeira (para não quebrar quem usa um único objeto)
      const regra = regras[0] || null;

      return res.status(201).json({ regra, regras });
    } catch (err) {
      console.error("[AGENDA/REGRAS][POST] Erro geral:", err.message);

      if (err.code === "23505") {
        // fallback, se por algum motivo o erro "vazar" pro catch externo
        return res.status(409).json({
          error:
            "Já existe regra de horário para esse dia/horário. Use a tela de edição para alterar ou excluir.",
        });
      }

      if (err.message === "Quadra não pertence a este gestor") {
        return res.status(403).json({ error: err.message });
      }
      if (err.message === "Quadra não encontrada") {
        return res.status(404).json({ error: err.message });
      }
      return res
        .status(500)
        .json({ error: "Erro interno ao criar regra de horário." });
    }
  }
);




// PUT /gestor/agenda/regras/:id
// Edição de uma regra (alterar hora e/ou valor)
app.put(
  "/gestor/agenda/regras/:id",
  authPainel,
  permitirTipos("GESTOR"),
  async (req, res) => {
    try {
      const gestorId = req.usuarioPainel.id;
      const regraId = req.params.id;

      const { quadraId, diaSemana, horaInicio, horaFim, precoHora } = req.body || {};

      if (!regraId) {
        return res.status(400).json({ error: "Campo obrigatório: id da regra na URL." });
      }

      if (diaSemana === undefined || diaSemana === null) {
        return res.status(400).json({ error: "Campo diaSemana é obrigatório para edição." });
      }

      if (!horaInicio || !horaFim) {
        return res.status(400).json({ error: "Campos obrigatórios: horaInicio e horaFim." });
      }

      // 1) Busca regra atual (e trava a quadra real da regra)
      const { data: regraAtual, error: errRegra } = await supabase
        .from("regras_horarios")
        .select("id, id_quadra")
        .eq("id", regraId)
        .single();

      if (errRegra) {
        console.error("[AGENDA/REGRAS][PUT] Erro ao buscar regra:", errRegra);
        return res.status(500).json({ error: "Erro ao buscar regra de horário." });
      }

      if (!regraAtual) {
        return res.status(404).json({ error: "Regra de horário não encontrada para este id." });
      }

      // 2) Segurança: valida a quadra da regra (não a quadra do body)
      await validarQuadraDoGestor(regraAtual.id_quadra, gestorId);

      // 3) Se veio quadraId no body e não bate, rejeita (evita mover regra de quadra)
      if (quadraId && String(quadraId) !== String(regraAtual.id_quadra)) {
        return res.status(400).json({
          error: "QuadraId não confere com a quadra desta regra. Recarregue a página e tente novamente.",
        });
      }

      const precoNormalizado =
        precoHora === "" || precoHora === undefined || precoHora === null
          ? null
          : Number(String(precoHora).replace(",", "."));

      // 4) Pré-checagem de duplicidade (evita estourar 23505)
      const { data: conflito, error: errConflito } = await supabase
        .from("regras_horarios")
        .select("id")
        .eq("id_quadra", regraAtual.id_quadra)
        .eq("dia_da_semana", diaSemana)
        .eq("hora_inicio", horaInicio)
        .neq("id", regraId)
        .maybeSingle();

      if (errConflito) {
        console.error("[AGENDA/REGRAS][PUT] Erro ao checar duplicidade:", errConflito);
        return res.status(500).json({ error: "Erro ao validar duplicidade de regra." });
      }

      if (conflito?.id) {
        return res.status(409).json({
          error:
            "Já existe outra regra com este dia/horário (mesma quadra). Ajuste o horário ou edite/exclua a regra existente.",
        });
      }

      // 5) Atualiza sem permitir trocar id_quadra
      const { data, error } = await supabase
        .from("regras_horarios")
        .update({
          dia_da_semana: diaSemana,
          hora_inicio: horaInicio,
          hora_fim: horaFim,
          valor: precoNormalizado,
        })
        .eq("id", regraId)
        .select(
          `
          id,
          id_quadra,
          dia_da_semana,
          hora_inicio,
          hora_fim,
          valor,
          created_at
        `
        )
        .single();

      if (error) {
        console.error("[AGENDA/REGRAS][PUT] Erro ao atualizar regra:", error);

        // Se ainda assim acontecer 23505 (corrida/concurrency), devolve 409 amigável
        if (error.code === "23505") {
          return res.status(409).json({
            error:
              "Já existe outra regra com este dia/horário. Ajuste ou exclua a regra duplicada.",
          });
        }

        return res.status(500).json({ error: "Erro ao atualizar regra de horário." });
      }

      if (!data) {
        return res.status(404).json({ error: "Regra de horário não encontrada para este id." });
      }

      return res.json({
        id: data.id,
        quadra_id: data.id_quadra,
        dia_semana: data.dia_da_semana,
        hora_inicio: data.hora_inicio,
        hora_fim: data.hora_fim,
        preco_hora: data.valor,
        ativo: true,
        created_at: data.created_at,
      });
    } catch (err) {
      console.error("[AGENDA/REGRAS][PUT] Erro geral:", err);

      if (err.message === "Quadra não pertence a este gestor") {
        return res.status(403).json({ error: err.message });
      }
      if (err.message === "Quadra não encontrada") {
        return res.status(404).json({ error: err.message });
      }

      return res.status(500).json({ error: "Erro interno ao atualizar regra de horário." });
    }
  }
);


// DELETE /gestor/agenda/regras/:id
// Remove uma regra de horário específica (hard delete usando apenas o ID)
app.delete(
  "/gestor/agenda/regras/:id",
  authPainel,
  permitirTipos("GESTOR"),
  async (req, res) => {
    try {
      const gestorId = req.usuarioPainel.id;
      const regraId = req.params.id;

      if (!regraId) {
        return res.status(400).json({
          error:
            "Parâmetro :id é obrigatório em /gestor/agenda/regras/:id.",
        });
      }

      // Busca a regra para descobrir a quadra e validar a posse
      const { data: regra, error: erroBusca } = await supabase
        .from("regras_horarios")
        .select("id, id_quadra")
        .eq("id", regraId)
        .single();

      if (erroBusca) {
        console.error(
          "[AGENDA/REGRAS][DELETE] Erro ao buscar regra:",
          erroBusca
        );
        return res
          .status(500)
          .json({ error: "Erro ao buscar regra antes de excluir." });
      }

      if (!regra) {
        return res
          .status(404)
          .json({ error: "Regra de horário não encontrada." });
      }

      await validarQuadraDoGestor(regra.id_quadra, gestorId);

      const { error: erroDelete } = await supabase
        .from("regras_horarios")
        .delete()
        .eq("id", regraId);

      if (erroDelete) {
        console.error(
          "[AGENDA/REGRAS][DELETE] Erro ao excluir regra:",
          erroDelete
        );
        return res
          .status(500)
          .json({ error: "Erro interno ao excluir regra de horário." });
      }

      return res.json({ success: true });
    } catch (err) {
      console.error("[AGENDA/REGRAS][DELETE] Erro geral:", err);
      return res
        .status(500)
        .json({ error: "Erro interno ao excluir regra de horário." });
    }
  }
);


// BLOQUEIOS
// -----------------------------------------
// Bloqueios são SEMPRE por DATA específica (ex: 2025-12-24) e faixa de horário.
// Diferente das regras (que são recorrentes por dia_da_semana).

function normalizarHoraBloqueioPainel(valor, aceitar2359 = false) {
  if (!valor) return null;
  const s = String(valor).trim();
  const match = s.match(/^(\d{2}):(\d{2})(?::\d{2})?$/);
  if (!match) return null;

  const hh = Number(match[1]);
  const mm = Number(match[2]);

  if (Number.isNaN(hh) || Number.isNaN(mm)) return null;
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;

  if (aceitar2359 && hh === 23 && mm === 59) return "23:59";
  if (mm !== 0) return null;

  return `${String(hh).padStart(2, "0")}:00`;
}

function horaBloqueioParaMinutos(valor) {
  if (!valor) return null;
  const hhmm = String(valor).slice(0, 5);
  if (hhmm === "23:59") return 23 * 60 + 59;

  const normalizada = normalizarHoraBloqueioPainel(hhmm, true);
  if (!normalizada) return null;

  const [hh, mm] = normalizada.split(":").map(Number);
  return hh * 60 + mm;
}

function faixasSeSobrepoem(inicioA, fimA, inicioB, fimB) {
  return inicioA < fimB && inicioB < fimA;
}

function mapBloqueioAgendaGestor(item) {
  return {
    ...item,
    quantidade_bloqueada: Number(item?.quantidade_bloqueada || 1),
    quantidadeBloqueada: Number(item?.quantidade_bloqueada || 1),
  };
}

async function buscarQuadraBloqueioDoGestor(quadraId, gestorId) {
  const { data, error } = await supabase
    .from("quadras")
    .select("id, gestor_id, status, quantidade_quadras")
    .eq("id", quadraId)
    .single();

  if (error) throw error;
  if (!data) throw new Error("Quadra não encontrada");
  if (String(data.gestor_id) !== String(gestorId)) {
    throw new Error("Quadra não pertence a este gestor");
  }

  return data;
}

function somarQuantidadeBloqueadaEmFaixa(
  bloqueios,
  horaInicio,
  horaFim,
  ignoreId = null
) {
  const inicioMin = horaBloqueioParaMinutos(horaInicio);
  const fimMin = horaBloqueioParaMinutos(horaFim);

  if (inicioMin === null || fimMin === null) return 0;

  return (bloqueios || []).reduce((acc, item) => {
    if (ignoreId && String(item.id) === String(ignoreId)) return acc;

    if (!item.hora_inicio && !item.hora_fim) {
      return acc + Math.max(1, Number(item.quantidade_bloqueada || 1));
    }

    const ini = horaBloqueioParaMinutos(item.hora_inicio);
    const fim = horaBloqueioParaMinutos(item.hora_fim);

    if (ini === null || fim === null) return acc;

    if (faixasSeSobrepoem(inicioMin, fimMin, ini, fim)) {
      return acc + Math.max(1, Number(item.quantidade_bloqueada || 1));
    }

    return acc;
  }, 0);
}

// GET /gestor/agenda/bloqueios
app.get(
  "/gestor/agenda/bloqueios",
  authPainel,
  permitirTipos("GESTOR"),
  async (req, res) => {
    try {
      const gestorId = req.usuarioPainel.id;
      const { quadraId } = req.query || {};

      if (!quadraId) {
        return res.status(400).json({
          error: "Parâmetro quadraId é obrigatório em /gestor/agenda/bloqueios.",
        });
      }

      await buscarQuadraBloqueioDoGestor(quadraId, gestorId);

      const { data, error } = await supabase
        .from("bloqueios_quadra")
        .select(`
          id,
          quadra_id,
          data,
          hora_inicio,
          hora_fim,
          motivo,
          quantidade_bloqueada,
          created_at
        `)
        .eq("quadra_id", quadraId)
        .order("data", { ascending: true })
        .order("hora_inicio", { ascending: true });

      if (error) {
        console.error("[AGENDA/BLOQUEIOS][GET] Erro ao buscar bloqueios:", error);
        return res.status(500).json({ error: "Erro ao buscar bloqueios da quadra." });
      }

      return res.json({
        bloqueios: (data || []).map(mapBloqueioAgendaGestor),
      });
    } catch (err) {
      console.error("[AGENDA/BLOQUEIOS][GET] Erro geral:", err);
      if (err.message === "Quadra não pertence a este gestor") {
        return res.status(403).json({ error: err.message });
      }
      if (err.message === "Quadra não encontrada") {
        return res.status(404).json({ error: err.message });
      }
      return res.status(500).json({
        error: "Erro interno ao listar bloqueios da quadra.",
      });
    }
  }
);

// POST /gestor/agenda/bloqueios
app.post(
  "/gestor/agenda/bloqueios",
  authPainel,
  permitirTipos("GESTOR"),
  async (req, res) => {
    try {
      const gestorId = req.usuarioPainel.id;
      const {
        quadraId,
        data,
        horaInicio,
        horaFim,
        motivo,
        quantidadeBloqueada,
        quantidade_bloqueada,
      } = req.body || {};

      if (!quadraId || !data || !horaInicio || !horaFim) {
        return res.status(400).json({
          error: "Campos obrigatórios: quadraId, data, horaInicio e horaFim.",
        });
      }

      const dataObj = parseDataAgendamentoBr(data);
      if (!dataObj) {
        return res.status(400).json({
          error: "Data inválida. Use AAAA-MM-DD ou DD/MM/AAAA.",
        });
      }
      const dataISO = formatDateISO(dataObj);

      const horaInicioNorm = normalizarHoraBloqueioPainel(horaInicio, false);
      const horaFimNorm = normalizarHoraBloqueioPainel(horaFim, true);

      if (!horaInicioNorm || !horaFimNorm) {
        return res.status(400).json({
          error: "Os horários devem estar em hora cheia. Ex.: 08:00 até 22:00. Use 23:59 só para fechar o dia.",
        });
      }

      const inicioMin = horaBloqueioParaMinutos(horaInicioNorm);
      const fimMin = horaBloqueioParaMinutos(horaFimNorm);

      if (inicioMin === null || fimMin === null || fimMin <= inicioMin) {
        return res.status(400).json({
          error: "Hora final deve ser maior que a hora inicial.",
        });
      }

      const qtdSolicitada = Math.max(
        1,
        Number(quantidadeBloqueada ?? quantidade_bloqueada ?? 1)
      );

      if (!Number.isInteger(qtdSolicitada) || qtdSolicitada <= 0) {
        return res.status(400).json({
          error: "quantidadeBloqueada deve ser um inteiro maior que zero.",
        });
      }

      const quadra = await buscarQuadraBloqueioDoGestor(quadraId, gestorId);
      const quantidadeTotal = Math.max(1, Number(quadra.quantidade_quadras || 1));

      if (qtdSolicitada > quantidadeTotal) {
        return res.status(400).json({
          error: "A quantidade bloqueada não pode ser maior que a quantidade total da quadra.",
        });
      }

      const { data: bloqueiosExistentes, error: bloqueiosError } = await supabase
        .from("bloqueios_quadra")
        .select(`
          id,
          hora_inicio,
          hora_fim,
          quantidade_bloqueada
        `)
        .eq("quadra_id", quadraId)
        .eq("data", dataISO);

      if (bloqueiosError) {
        console.error("[AGENDA/BLOQUEIOS][POST] Erro ao buscar bloqueios existentes:", bloqueiosError);
        return res.status(500).json({ error: "Erro ao validar bloqueios existentes." });
      }

      const quantidadeJaBloqueada = somarQuantidadeBloqueadaEmFaixa(
        bloqueiosExistentes || [],
        horaInicioNorm,
        horaFimNorm
      );

      if (quantidadeJaBloqueada + qtdSolicitada > quantidadeTotal) {
        return res.status(409).json({
          error: "Este bloqueio excede a quantidade disponível de quadras iguais para este horário.",
        });
      }

      const { data: created, error } = await supabase
        .from("bloqueios_quadra")
        .insert({
          quadra_id: quadraId,
          data: dataISO,
          hora_inicio: horaInicioNorm,
          hora_fim: horaFimNorm,
          motivo: motivo || null,
          quantidade_bloqueada: qtdSolicitada,
          criado_por: gestorId,
        })
        .select(`
          id,
          quadra_id,
          data,
          hora_inicio,
          hora_fim,
          motivo,
          quantidade_bloqueada,
          created_at
        `)
        .single();

      if (error) {
        console.error("[AGENDA/BLOQUEIOS][POST] Erro ao criar bloqueio:", error);
        return res.status(500).json({ error: "Erro ao criar bloqueio da quadra." });
      }

      return res.status(201).json({
        bloqueio: mapBloqueioAgendaGestor(created),
      });
    } catch (err) {
      console.error("[AGENDA/BLOQUEIOS][POST] Erro geral:", err);
      if (err.message === "Quadra não pertence a este gestor") {
        return res.status(403).json({ error: err.message });
      }
      if (err.message === "Quadra não encontrada") {
        return res.status(404).json({ error: err.message });
      }
      return res.status(500).json({
        error: "Erro interno ao criar bloqueio da quadra.",
      });
    }
  }
);
// =========================================
// AGENDA / VISÃO DE SLOTS (PAINEL GESTOR)
// rota única oficial da agenda cinema
// =========================================

function hhmmAgendaCinema(valor) {
  if (!valor) return null;
  return String(valor).slice(0, 5);
}

function minutosAgendaCinema(valor) {
  const hhmm = hhmmAgendaCinema(valor);
  if (!hhmm) return null;
  const [hh, mm] = hhmm.split(":").map(Number);
  if (Number.isNaN(hh) || Number.isNaN(mm)) return null;
  return hh * 60 + mm;
}

function faixasSobrepoemAgendaCinema(inicioA, fimA, inicioB, fimB) {
  return inicioA < fimB && inicioB < fimA;
}

function somarBloqueiosNoSlotAgendaCinema(bloqueiosDoDia, slotInicio, slotFim) {
  const slotInicioMin = minutosAgendaCinema(slotInicio);
  const slotFimMin = minutosAgendaCinema(slotFim);

  if (slotInicioMin === null || slotFimMin === null) return 0;

  return (bloqueiosDoDia || []).reduce((acc, b) => {
    if (!b.hora_inicio && !b.hora_fim) {
      return acc + Math.max(1, Number(b.quantidade_bloqueada || 1));
    }

    const ini = minutosAgendaCinema(b.hora_inicio);
    const fim = minutosAgendaCinema(b.hora_fim);

    if (ini === null || fim === null) return acc;

    if (faixasSobrepoemAgendaCinema(slotInicioMin, slotFimMin, ini, fim)) {
      return acc + Math.max(1, Number(b.quantidade_bloqueada || 1));
    }

    return acc;
  }, 0);
}

function normalizarPeriodoAgendaCinema(periodo) {
  const p = String(periodo || "semana").toLowerCase();
  if (["semana", "mes", "intervalo"].includes(p)) return p;
  return "semana";
}

app.get(
  "/gestor/agenda/slots",
  authPainel,
  permitirTipos("GESTOR"),
  async (req, res) => {
    try {
      const gestorId = req.usuarioPainel.id;
      const {
        quadraId,
        periodo = "semana",
        dataInicio,
        dataFim,
        filtro = "todas",
      } = req.query || {};

      if (!quadraId) {
        return res.status(400).json({
          error: "Parâmetro quadraId é obrigatório em /gestor/agenda/slots.",
        });
      }

      const { data: quadra, error: quadraError } = await supabase
        .from("quadras")
        .select(`
          id,
          gestor_id,
          status,
          quantidade_quadras,
          tipo,
          material,
          modalidade,
          modalidades,
          apelido,
          descricao
        `)
        .eq("id", quadraId)
        .single();

      if (quadraError) {
        console.error("[AGENDA/SLOTS][GET] Erro ao validar quadra:", quadraError);
        return res.status(500).json({
          error: "Erro ao validar quadra em /gestor/agenda/slots.",
        });
      }

      if (!quadra) {
        return res.status(404).json({ error: "Quadra não encontrada." });
      }

      if (String(quadra.gestor_id) !== String(gestorId)) {
        return res.status(403).json({ error: "Quadra não pertence a este gestor." });
      }

      const periodoFinal = normalizarPeriodoAgendaCinema(periodo);

      const hoje = new Date();
      hoje.setHours(0, 0, 0, 0);

      let dtInicio = parseDataAgendamentoBr(dataInicio) || new Date(hoje.getTime());
      dtInicio.setHours(0, 0, 0, 0);

      let dtFim;

      if (periodoFinal === "intervalo") {
        dtFim =
          parseDataAgendamentoBr(dataFim) ||
          new Date(dtInicio.getTime() + 6 * 24 * 60 * 60 * 1000);
      } else if (periodoFinal === "mes") {
        dtFim = new Date(dtInicio.getTime() + 29 * 24 * 60 * 60 * 1000);
      } else {
        dtFim = new Date(dtInicio.getTime() + 6 * 24 * 60 * 60 * 1000);
      }

      dtFim.setHours(0, 0, 0, 0);

      if (dtFim.getTime() < dtInicio.getTime()) {
        return res.status(400).json({
          error: "dataFim não pode ser menor que dataInicio em /gestor/agenda/slots.",
        });
      }

      const diffDias = Math.floor(
        (dtFim.getTime() - dtInicio.getTime()) / (1000 * 60 * 60 * 24)
      );
      if (diffDias > 60) {
        return res.status(400).json({
          error: "Intervalo máximo permitido é de 60 dias em /gestor/agenda/slots.",
        });
      }

      const dataInicioISO = formatDateISO(dtInicio);
      const dataFimISO = formatDateISO(dtFim);

      const { data: regras, error: errRegras } = await supabase
        .from("regras_horarios")
        .select(`
          id,
          id_quadra,
          dia_da_semana,
          hora_inicio,
          hora_fim,
          valor,
          created_at
        `)
        .eq("id_quadra", quadraId)
        .order("hora_inicio", { ascending: true });

      if (errRegras) {
        console.error("[AGENDA/SLOTS][GET] Erro ao buscar regras_horarios:", errRegras);
        return res.status(500).json({
          error: "Erro ao buscar regras de horário em /gestor/agenda/slots.",
        });
      }

      const { data: reservas, error: errReservas } = await supabase
        .from("reservas")
        .select(`
          id,
          quadra_id,
          data,
          hora,
          status,
          preco_total,
          user_cpf,
          nome_cliente,
          phone
        `)
        .eq("quadra_id", quadraId)
        .gte("data", dataInicioISO)
        .lte("data", dataFimISO)
        .in("status", ["pending", "paid", "pendente", "pago"]);

      if (errReservas) {
        console.error("[AGENDA/SLOTS][GET] Erro ao buscar reservas:", errReservas);
        return res.status(500).json({
          error: "Erro ao buscar reservas em /gestor/agenda/slots.",
        });
      }

      const { data: bloqueios, error: errBloqueios } = await supabase
        .from("bloqueios_quadra")
        .select(`
          id,
          quadra_id,
          data,
          hora_inicio,
          hora_fim,
          motivo,
          quantidade_bloqueada
        `)
        .eq("quadra_id", quadraId)
        .gte("data", dataInicioISO)
        .lte("data", dataFimISO);

      if (errBloqueios) {
        console.error("[AGENDA/SLOTS][GET] Erro ao buscar bloqueios_quadra:", errBloqueios);
        return res.status(500).json({
          error: "Erro ao buscar bloqueios em /gestor/agenda/slots.",
        });
      }

      const regrasPorDiaSemana = new Map();
      for (const r of regras || []) {
        const key = Number(r.dia_da_semana);
        if (!regrasPorDiaSemana.has(key)) {
          regrasPorDiaSemana.set(key, []);
        }
        regrasPorDiaSemana.get(key).push(r);
      }

      const reservasPorChave = new Map();
      for (const r of reservas || []) {
        const dataStr = String(r.data).slice(0, 10);
        const horaStr = String(r.hora).slice(0, 5);
        const key = `${dataStr}|${horaStr}`;
        const lista = reservasPorChave.get(key) || [];
        lista.push(r);
        reservasPorChave.set(key, lista);
      }

      const bloqueiosPorData = new Map();
      for (const b of bloqueios || []) {
        const dataStr = String(b.data).slice(0, 10);
        const lista = bloqueiosPorData.get(dataStr) || [];
        lista.push(b);
        bloqueiosPorData.set(dataStr, lista);
      }

      const filtroNorm = String(filtro || "todas").toLowerCase();
      const filtroValido = ["todas", "disponivel", "reservada", "bloqueada"];
      const filtroFinal = filtroValido.includes(filtroNorm) ? filtroNorm : "todas";

      const quantidadeTotalQuadra = Math.max(
        1,
        Number(quadra.quantidade_quadras || 1)
      );

      const dias = [];
      const cursor = new Date(dtInicio.getTime());

      while (cursor.getTime() <= dtFim.getTime()) {
        const iso = formatDateISO(cursor);
        const diaSemana = cursor.getDay();

        const regrasDoDia = regrasPorDiaSemana.get(diaSemana) || [];
        const bloqueiosDoDia = bloqueiosPorData.get(iso) || [];
        const slotsDia = [];

        for (const regra of regrasDoDia) {
          let slotsRegra = [];
          try {
            slotsRegra = gerarSlotsHoraCheia(regra.hora_inicio, regra.hora_fim);
          } catch (e) {
            console.error("[AGENDA/SLOTS][GET] Erro ao gerar slots:", e);
            continue;
          }

          for (const slot of slotsRegra) {
            const horaInicioSlot = hhmmAgendaCinema(slot.hora_inicio);
            const horaFimSlot = hhmmAgendaCinema(slot.hora_fim);

            const chave = `${iso}|${horaInicioSlot}`;
            const reservasNoSlot = reservasPorChave.get(chave) || [];
            const ocupadas = reservasNoSlot.length;

            const quantidadeBloqueada = somarBloqueiosNoSlotAgendaCinema(
              bloqueiosDoDia,
              horaInicioSlot,
              horaFimSlot
            );

            const capacidadeDisponivel = Math.max(
              0,
              quantidadeTotalQuadra - quantidadeBloqueada
            );

            let status = "DISPONIVEL";
            let reservaInfo = null;
            let bloqueioInfo = null;

            if (capacidadeDisponivel <= 0) {
              status = "BLOQUEADO";
              const bloqueioPrincipal =
                (bloqueiosDoDia || []).find((b) => {
                  if (!b.hora_inicio && !b.hora_fim) return true;
                  const ini = minutosAgendaCinema(b.hora_inicio);
                  const fim = minutosAgendaCinema(b.hora_fim);
                  const slotIni = minutosAgendaCinema(horaInicioSlot);
                  const slotFim = minutosAgendaCinema(horaFimSlot);
                  if (
                    ini === null ||
                    fim === null ||
                    slotIni === null ||
                    slotFim === null
                  ) {
                    return false;
                  }
                  return faixasSobrepoemAgendaCinema(slotIni, slotFim, ini, fim);
                }) || null;

              bloqueioInfo = bloqueioPrincipal
                ? {
                    id: bloqueioPrincipal.id,
                    motivo: bloqueioPrincipal.motivo,
                    quantidade_bloqueada: Number(
                      bloqueioPrincipal.quantidade_bloqueada || 1
                    ),
                  }
                : {
                    id: null,
                    motivo: "Bloqueado",
                    quantidade_bloqueada: quantidadeBloqueada,
                  };
            } else if (ocupadas >= capacidadeDisponivel) {
              status = "RESERVADO";
              const primeiraReserva = reservasNoSlot[0] || null;
              reservaInfo = primeiraReserva
                ? {
                    id: primeiraReserva.id,
                    status: primeiraReserva.status,
                    preco_total: Number(primeiraReserva.preco_total || 0),
                    user_cpf: primeiraReserva.user_cpf,
                    nome_cliente: primeiraReserva.nome_cliente || "",
                    phone: primeiraReserva.phone,
                    quantidade_ocupada: ocupadas,
                  }
                : {
                    id: null,
                    quantidade_ocupada: ocupadas,
                  };
            }

            const statusLower = status.toLowerCase();

            if (
              filtroFinal !== "todas" &&
              !(
                (filtroFinal === "disponivel" && statusLower === "disponivel") ||
                (filtroFinal === "reservada" && statusLower === "reservado") ||
                (filtroFinal === "bloqueada" && statusLower === "bloqueado")
              )
            ) {
              continue;
            }

            slotsDia.push({
              data: iso,
              hora_inicio: horaInicioSlot,
              hora_fim: horaFimSlot,
              status,
              reserva: reservaInfo,
              bloqueio: bloqueioInfo,
              preco_hora: Number(regra.valor || 0),
              regra_id: regra.id,
              quantidade_total: quantidadeTotalQuadra,
              quantidade_bloqueada: quantidadeBloqueada,
              quantidade_ocupada: ocupadas,
              quantidade_disponivel: Math.max(0, capacidadeDisponivel - ocupadas),
            });
          }
        }

        dias.push({
          data: iso,
          dia_semana: diaSemana,
          slots: slotsDia,
        });

        cursor.setDate(cursor.getDate() + 1);
      }

      return res.json({
        quadra_id: quadraId,
        periodo: periodoFinal,
        filtro: filtroFinal,
        data_inicio: dataInicioISO,
        data_fim: dataFimISO,
        dias,
      });
    } catch (err) {
      console.error("[AGENDA/SLOTS][GET] Erro geral:", err);
      return res.status(500).json({
        error: "Erro interno em /gestor/agenda/slots.",
      });
    }
  }
);
// POST /gestor/agenda/bloqueios/lote
app.post(
  "/gestor/agenda/bloqueios/lote",
  authPainel,
  permitirTipos("GESTOR"),
  async (req, res) => {
    try {
      const gestorId = req.usuarioPainel.id;
      const {
        quadraId,
        quadraIds,
        data,
        horaInicio,
        horaFim,
        motivo,
        quantidadeBloqueada,
        quantidade_bloqueada,
      } = req.body || {};

      const ids =
        Array.isArray(quadraIds) && quadraIds.length > 0
          ? [...new Set(quadraIds.filter(Boolean))]
          : quadraId
            ? [quadraId]
            : [];

      if (ids.length === 0) {
        return res.status(400).json({
          error: "Informe quadraId ou pelo menos um item em quadraIds.",
        });
      }

      if (!data || !horaInicio || !horaFim) {
        return res.status(400).json({
          error: "Campos obrigatórios: data, horaInicio e horaFim.",
        });
      }

      const dataObj = parseDataAgendamentoBr(data);
      if (!dataObj) {
        return res.status(400).json({
          error: "Data inválida. Use AAAA-MM-DD ou DD/MM/AAAA.",
        });
      }
      const dataISO = formatDateISO(dataObj);

      const horaInicioNorm = normalizarHoraBloqueioPainel(horaInicio, false);
      const horaFimNorm = normalizarHoraBloqueioPainel(horaFim, true);

      if (!horaInicioNorm || !horaFimNorm) {
        return res.status(400).json({
          error: "Os horários devem estar em hora cheia. Use 23:59 só para fechar o dia.",
        });
      }

      const inicioMin = horaBloqueioParaMinutos(horaInicioNorm);
      const fimMin = horaBloqueioParaMinutos(horaFimNorm);

      if (inicioMin === null || fimMin === null || fimMin <= inicioMin) {
        return res.status(400).json({
          error: "Hora final deve ser maior que a hora inicial.",
        });
      }

      const qtdSolicitada = Math.max(
        1,
        Number(quantidadeBloqueada ?? quantidade_bloqueada ?? 1)
      );

      if (!Number.isInteger(qtdSolicitada) || qtdSolicitada <= 0) {
        return res.status(400).json({
          error: "quantidadeBloqueada deve ser um inteiro maior que zero.",
        });
      }

      const { data: quadras, error: erroQuadras } = await supabase
        .from("quadras")
        .select("id, gestor_id, quantidade_quadras")
        .in("id", ids)
        .eq("gestor_id", gestorId);

      if (erroQuadras) {
        console.error("[AGENDA/BLOQUEIOS-LOTE] Erro ao buscar quadras:", erroQuadras);
        return res.status(500).json({ error: "Erro ao validar quadras do gestor." });
      }

      if (!quadras || quadras.length !== ids.length) {
        return res.status(403).json({
          error: "Uma ou mais quadras não pertencem a este gestor.",
        });
      }

      const { data: bloqueiosExistentes, error: bloqueiosError } = await supabase
        .from("bloqueios_quadra")
        .select(`
          id,
          quadra_id,
          hora_inicio,
          hora_fim,
          quantidade_bloqueada
        `)
        .in("quadra_id", ids)
        .eq("data", dataISO);

      if (bloqueiosError) {
        console.error("[AGENDA/BLOQUEIOS-LOTE] Erro ao buscar bloqueios existentes:", bloqueiosError);
        return res.status(500).json({ error: "Erro ao validar bloqueios existentes." });
      }

      const bloqueiosPorQuadra = new Map();
      for (const item of bloqueiosExistentes || []) {
        const lista = bloqueiosPorQuadra.get(item.quadra_id) || [];
        lista.push(item);
        bloqueiosPorQuadra.set(item.quadra_id, lista);
      }

      for (const quadra of quadras) {
        const quantidadeTotal = Math.max(1, Number(quadra.quantidade_quadras || 1));

        if (qtdSolicitada > quantidadeTotal) {
          return res.status(400).json({
            error: "A quantidade bloqueada não pode ser maior que a quantidade total da quadra.",
          });
        }

        const quantidadeJaBloqueada = somarQuantidadeBloqueadaEmFaixa(
          bloqueiosPorQuadra.get(quadra.id) || [],
          horaInicioNorm,
          horaFimNorm
        );

        if (quantidadeJaBloqueada + qtdSolicitada > quantidadeTotal) {
          return res.status(409).json({
            error: "Este bloqueio excede a quantidade disponível de quadras iguais para pelo menos uma das quadras selecionadas.",
          });
        }
      }

      const inserts = ids.map((id) => ({
        quadra_id: id,
        data: dataISO,
        hora_inicio: horaInicioNorm,
        hora_fim: horaFimNorm,
        motivo: motivo || null,
        quantidade_bloqueada: qtdSolicitada,
        criado_por: gestorId,
      }));

      const { data: bloqueiosCriados, error: erroInsert } = await supabase
        .from("bloqueios_quadra")
        .insert(inserts)
        .select(`
          id,
          quadra_id,
          data,
          hora_inicio,
          hora_fim,
          motivo,
          quantidade_bloqueada,
          created_at
        `);

      if (erroInsert) {
        console.error("[AGENDA/BLOQUEIOS-LOTE] Erro ao criar bloqueios em lote:", erroInsert);
        return res.status(500).json({ error: "Erro ao criar bloqueios em lote." });
      }

      return res.status(201).json({
        bloqueios: (bloqueiosCriados || []).map(mapBloqueioAgendaGestor),
      });
    } catch (err) {
      console.error("[AGENDA/BLOQUEIOS-LOTE][POST] Erro geral:", err);
      return res.status(500).json({
        error: "Erro interno ao criar bloqueios em lote.",
      });
    }
  }
);

// PUT /gestor/agenda/bloqueios/:id
app.put(
  "/gestor/agenda/bloqueios/:id",
  authPainel,
  permitirTipos("GESTOR"),
  async (req, res) => {
    try {
      const gestorId = req.usuarioPainel.id;
      const bloqueioId = req.params.id;
      const {
        quadraId,
        data,
        horaInicio,
        horaFim,
        motivo,
        quantidadeBloqueada,
        quantidade_bloqueada,
      } = req.body || {};

      if (!bloqueioId || !quadraId || !data || !horaInicio || !horaFim) {
        return res.status(400).json({
          error: "Campos obrigatórios: id, quadraId, data, horaInicio e horaFim.",
        });
      }

      const quadra = await buscarQuadraBloqueioDoGestor(quadraId, gestorId);

      const dataObj = parseDataAgendamentoBr(data);
      if (!dataObj) {
        return res.status(400).json({
          error: "Data inválida. Use AAAA-MM-DD ou DD/MM/AAAA.",
        });
      }
      const dataISO = formatDateISO(dataObj);

      const horaInicioNorm = normalizarHoraBloqueioPainel(horaInicio, false);
      const horaFimNorm = normalizarHoraBloqueioPainel(horaFim, true);

      if (!horaInicioNorm || !horaFimNorm) {
        return res.status(400).json({
          error: "Os horários devem estar em hora cheia. Use 23:59 só para fechar o dia.",
        });
      }

      const inicioMin = horaBloqueioParaMinutos(horaInicioNorm);
      const fimMin = horaBloqueioParaMinutos(horaFimNorm);

      if (inicioMin === null || fimMin === null || fimMin <= inicioMin) {
        return res.status(400).json({
          error: "Hora final deve ser maior que a hora inicial.",
        });
      }

      const qtdSolicitada = Math.max(
        1,
        Number(quantidadeBloqueada ?? quantidade_bloqueada ?? 1)
      );
      const quantidadeTotal = Math.max(1, Number(quadra.quantidade_quadras || 1));

      if (!Number.isInteger(qtdSolicitada) || qtdSolicitada <= 0) {
        return res.status(400).json({
          error: "quantidadeBloqueada deve ser um inteiro maior que zero.",
        });
      }

      if (qtdSolicitada > quantidadeTotal) {
        return res.status(400).json({
          error: "A quantidade bloqueada não pode ser maior que a quantidade total da quadra.",
        });
      }

      const { data: bloqueiosExistentes, error: bloqueiosError } = await supabase
        .from("bloqueios_quadra")
        .select(`
          id,
          hora_inicio,
          hora_fim,
          quantidade_bloqueada
        `)
        .eq("quadra_id", quadraId)
        .eq("data", dataISO);

      if (bloqueiosError) {
        console.error("[AGENDA/BLOQUEIOS][PUT] Erro ao buscar bloqueios existentes:", bloqueiosError);
        return res.status(500).json({ error: "Erro ao validar bloqueios existentes." });
      }

      const quantidadeJaBloqueada = somarQuantidadeBloqueadaEmFaixa(
        bloqueiosExistentes || [],
        horaInicioNorm,
        horaFimNorm,
        bloqueioId
      );

      if (quantidadeJaBloqueada + qtdSolicitada > quantidadeTotal) {
        return res.status(409).json({
          error: "Esta edição excede a quantidade disponível de quadras iguais para este horário.",
        });
      }

      const { data: updated, error } = await supabase
        .from("bloqueios_quadra")
        .update({
          quadra_id: quadraId,
          data: dataISO,
          hora_inicio: horaInicioNorm,
          hora_fim: horaFimNorm,
          motivo: motivo || null,
          quantidade_bloqueada: qtdSolicitada,
          criado_por: gestorId,
        })
        .eq("id", bloqueioId)
        .eq("quadra_id", quadraId)
        .select(`
          id,
          quadra_id,
          data,
          hora_inicio,
          hora_fim,
          motivo,
          quantidade_bloqueada,
          created_at
        `)
        .single();

      if (error) {
        console.error("[AGENDA/BLOQUEIOS][PUT] Erro ao atualizar bloqueio:", error);
        return res.status(500).json({ error: "Erro ao atualizar bloqueio da quadra." });
      }

      if (!updated) {
        return res.status(404).json({ error: "Bloqueio não encontrado para este id." });
      }

      return res.json({
        bloqueio: mapBloqueioAgendaGestor(updated),
      });
    } catch (err) {
      console.error("[AGENDA/BLOQUEIOS][PUT] Erro geral:", err);
      if (err.message === "Quadra não pertence a este gestor") {
        return res.status(403).json({ error: err.message });
      }
      if (err.message === "Quadra não encontrada") {
        return res.status(404).json({ error: err.message });
      }
      return res.status(500).json({
        error: "Erro interno ao atualizar bloqueio da quadra.",
      });
    }
  }
);

// DELETE /gestor/agenda/bloqueios/:id
app.delete(
  "/gestor/agenda/bloqueios/:id",
  authPainel,
  permitirTipos("GESTOR"),
  async (req, res) => {
    try {
      const gestorId = req.usuarioPainel.id;
      const bloqueioId = req.params.id;

      if (!bloqueioId) {
        return res.status(400).json({
          error: "Parâmetro :id é obrigatório em /gestor/agenda/bloqueios/:id.",
        });
      }

      const { data: bloqueio, error: erroBusca } = await supabase
        .from("bloqueios_quadra")
        .select("id, quadra_id")
        .eq("id", bloqueioId)
        .single();

      if (erroBusca) {
        console.error("[AGENDA/BLOQUEIOS][DELETE] Erro ao buscar bloqueio:", erroBusca);
        return res.status(500).json({
          error: "Erro ao buscar bloqueio antes de excluir.",
        });
      }

      if (!bloqueio) {
        return res.status(404).json({ error: "Bloqueio não encontrado." });
      }

      await buscarQuadraBloqueioDoGestor(bloqueio.quadra_id, gestorId);

      const { error: erroDelete } = await supabase
        .from("bloqueios_quadra")
        .delete()
        .eq("id", bloqueioId);

      if (erroDelete) {
        console.error("[AGENDA/BLOQUEIOS][DELETE] Erro ao excluir bloqueio:", erroDelete);
        return res.status(500).json({ error: "Erro ao excluir bloqueio." });
      }

      return res.json({ ok: true });
    } catch (err) {
      console.error("[AGENDA/BLOQUEIOS][DELETE] Erro geral:", err);
      if (err.message === "Quadra não pertence a este gestor") {
        return res.status(403).json({ error: err.message });
      }
      if (err.message === "Quadra não encontrada") {
        return res.status(404).json({ error: err.message });
      }
      return res.status(500).json({
        error: "Erro interno ao excluir bloqueio da quadra.",
      });
    }
  }
);
// ==========================================================
// AGENDA (SLOTS) - ADMIN
//   - clone do gestor, mas permite ADMIN ver qualquer quadra
// ==========================================================
app.get(
  "/admin/agenda/slots",
  authPainel,
  permitirTipos("ADMIN"),
  async (req, res) => {
    try {
      const {
        quadraId,
        periodo = "semana",
        dataInicio,
        dataFim,
        filtro = "todas",
      } = req.query || {};

      if (!quadraId) {
        return res.status(400).json({
          error: "Parâmetro quadraId é obrigatório em /admin/agenda/slots.",
        });
      }

      // 1) ADMIN: valida apenas se a quadra existe (e usa supabaseAdmin p/ furar RLS)
      const { data: quadraExist, error: qErr } = await supabaseAdmin
        .from("quadras")
        .select("id")
        .eq("id", quadraId)
        .maybeSingle();

      if (qErr) {
        console.error("[ADMIN/AGENDA/SLOTS] Erro ao validar quadra:", qErr);
        return res.status(500).json({ error: "Erro ao validar quadra." });
      }
      if (!quadraExist) {
        return res.status(404).json({ error: "Quadra não encontrada." });
      }

      // 2) Calcula intervalo de datas (mesma regra do gestor)
      function normalizarDataBase(str) {
        if (!str) return null;
        const dt = parseDataAgendamentoBr(str); // aceita AAAA-MM-DD ou DD/MM/AAAA
        return dt;
      }

      let dtInicio;
      let dtFim;

      const hoje = new Date();
      hoje.setHours(0, 0, 0, 0);

      if (String(periodo).toLowerCase() === "intervalo") {
        dtInicio = normalizarDataBase(dataInicio) || hoje;
        dtFim =
          normalizarDataBase(dataFim) ||
          new Date(dtInicio.getTime() + 6 * 24 * 60 * 60 * 1000);
      } else {
        dtInicio = normalizarDataBase(dataInicio) || hoje;
        const baseMs = dtInicio.getTime();

        if (String(periodo).toLowerCase() === "mes") {
          dtFim = new Date(baseMs + 29 * 24 * 60 * 60 * 1000); // 30 dias
        } else {
          dtFim = new Date(baseMs + 6 * 24 * 60 * 60 * 1000); // 7 dias
        }
      }

      // Garante dtInicio <= dtFim
      if (dtFim.getTime() < dtInicio.getTime()) {
        const tmp = dtInicio;
        dtInicio = dtFim;
        dtFim = tmp;
      }

      const dataInicioISO = formatDateISO(dtInicio);
      const dataFimISO = formatDateISO(dtFim);

      // 3) Busca REGRAS da quadra
      const { data: regras, error: errRegras } = await supabaseAdmin
        .from("regras_horarios")
        .select(
          `
          id,
          id_quadra,
          dia_da_semana,
          hora_inicio,
          hora_fim,
          valor
        `
        )
        .eq("id_quadra", quadraId);

      if (errRegras) {
        console.error("[ADMIN/AGENDA/SLOTS][GET] Erro ao buscar regras_horarios:", errRegras);
        return res
          .status(500)
          .json({ error: "Erro ao buscar regras de horário em /admin/agenda/slots." });
      }

      const regrasList = regras || [];

      // Mapa por dia_da_semana
      const regrasPorDiaSemana = new Map();
      for (const r of regrasList) {
        const key = Number(r.dia_da_semana);
        if (!regrasPorDiaSemana.has(key)) regrasPorDiaSemana.set(key, []);
        regrasPorDiaSemana.get(key).push(r);
      }

      // 4) Busca RESERVAS no período (pending/paid)
      const { data: reservas, error: errReservas } = await supabaseAdmin
        .from("reservas")
        .select(
          `
          id,
          quadra_id,
          data,
          hora,
          status,
          preco_total,
          user_cpf,
          phone,
          origem
        `
        )
        .eq("quadra_id", quadraId)
        .gte("data", dataInicioISO)
        .lte("data", dataFimISO)
        .in("status", ["pending", "paid", "pendente", "pago"]);

      if (errReservas) {
        console.error("[ADMIN/AGENDA/SLOTS][GET] Erro ao buscar reservas:", errReservas);
        return res
          .status(500)
          .json({ error: "Erro ao buscar reservas em /admin/agenda/slots." });
      }

      const reservasList = reservas || [];

      // Mapa chave = "YYYY-MM-DD|HH:MM"
      const reservasPorChave = new Map();
      for (const r of reservasList) {
        const dataStr = String(r.data).slice(0, 10);
        const horaStr = String(r.hora || "").slice(0, 5);
        if (!dataStr || !horaStr) continue;
        reservasPorChave.set(`${dataStr}|${horaStr}`, r);
      }


      // 5) Busca BLOQUEIOS no período
      const { data: bloqueios, error: errBloq } = await supabaseAdmin
        .from("bloqueios_quadra")
        .select(
          `
          id,
          quadra_id,
          data,
          hora_inicio,
          hora_fim,
          motivo
        `
        )
        .eq("quadra_id", quadraId)
        .gte("data", dataInicioISO)
        .lte("data", dataFimISO);

      if (errBloq) {
        console.error("[ADMIN/AGENDA/SLOTS][GET] Erro ao buscar bloqueios:", errBloq);
        return res
          .status(500)
          .json({ error: "Erro ao buscar bloqueios em /admin/agenda/slots." });
      }

      const bloqueiosList = bloqueios || [];

      // Mapa por data "YYYY-MM-DD" -> lista de bloqueios
      const bloqueiosPorData = new Map();
      for (const b of bloqueiosList) {
        const dataStr = String(b.data).slice(0, 10);
        if (!bloqueiosPorData.has(dataStr)) bloqueiosPorData.set(dataStr, []);
        bloqueiosPorData.get(dataStr).push(b);
      }

      // 6) Filtro de status para resposta
      const filtroNorm = String(filtro || "todas").toLowerCase();
      const filtroValido = ["todas", "disponivel", "reservada", "bloqueada"];
      const filtroFinal = filtroValido.includes(filtroNorm) ? filtroNorm : "todas";

      // 7) Gera lista de datas do intervalo
      const dias = [];
      const dtCursor = new Date(dtInicio.getTime());

      while (dtCursor.getTime() <= dtFim.getTime()) {
        const iso = dtCursor.toISOString().slice(0, 10); // YYYY-MM-DD
        const weekday = dtCursor.getDay(); // 0=Domingo ... 6=Sábado

        const regrasDoDia = regrasPorDiaSemana.get(weekday) || [];
        const bloqueiosDoDia = bloqueiosPorData.get(iso) || [];

        const slotsDia = [];

        for (const regra of regrasDoDia) {
          let slotsRegra = [];
          try {
            slotsRegra = gerarSlotsHoraCheia(regra.hora_inicio, regra.hora_fim);
          } catch (e) {
            console.error("[ADMIN/AGENDA/SLOTS][GET] Erro ao gerar slots para regra:", regra, e);
            continue;
          }

          for (const slot of slotsRegra) {
            const horaInicioSlot = slot.hora_inicio; // HH:MM
            const horaFimSlot = slot.hora_fim;       // HH:MM

            // prioridade: BLOQUEIO > RESERVA
            let statusSlot = "DISPONIVEL";
            let reservaInfo = null;
            let bloqueioInfo = null;

            // 7.1) checa bloqueio
            if (bloqueiosDoDia.length > 0) {
              for (const b of bloqueiosDoDia) {
                const bHoraInicio = b.hora_inicio;
                const bHoraFim = b.hora_fim;

                // bloqueio de dia inteiro
                if (!bHoraInicio && !bHoraFim) {
                  statusSlot = "BLOQUEADO";
                  bloqueioInfo = { id: b.id, motivo: b.motivo, tipo: "DIA_INTEIRO" };
                  break;
                }

                // faixa de horário
                if (bHoraInicio && bHoraFim) {
                  const [bhIni, bmIni] = String(bHoraInicio).slice(0, 5).split(":").map(Number);
                  const [bhFim, bmFim] = String(bHoraFim).slice(0, 5).split(":").map(Number);
                  const [shIni, smIni] = String(horaInicioSlot).slice(0, 5).split(":").map(Number);

                  const slotMin = shIni * 60 + smIni;
                  const bIniMin = bhIni * 60 + bmIni;
                  const bFimMin = bhFim * 60 + bmFim;

                  if (slotMin >= bIniMin && slotMin < bFimMin) {
                    statusSlot = "BLOQUEADO";
                    bloqueioInfo = { id: b.id, motivo: b.motivo, tipo: "FAIXA_HORARIO" };
                    break;
                  }
                }
              }
            }

            // 7.2) se não bloqueado, checa reserva
            if (statusSlot !== "BLOQUEADO") {
              const chave = `${iso}|${String(horaInicioSlot).slice(0, 5)}`;
              const r = reservasPorChave.get(chave);
              if (r) {
                statusSlot = "RESERVADO";
                reservaInfo = {
                  id: r.id,
                  status: r.status,
                  origem: r.origem,
                  preco_total: Number(r.preco_total || 0),
                  user_cpf: r.user_cpf,
                  phone: r.phone,
                };
              }
            }

            // 7.3) aplica filtro
            const statusLower = statusSlot.toLowerCase(); // disponivel | reservado | bloqueado
            if (
              filtroFinal !== "todas" &&
              !(
                (filtroFinal === "disponivel" && statusLower === "disponivel") ||
                (filtroFinal === "reservada" && statusLower === "reservado") ||
                (filtroFinal === "bloqueada" && statusLower === "bloqueado")
              )
            ) {
              continue;
            }

            slotsDia.push({
              data: iso,
              hora_inicio: horaInicioSlot,
              hora_fim: horaFimSlot,
              status: statusSlot, // "DISPONIVEL" | "RESERVADO" | "BLOQUEADO"
              reserva: reservaInfo,
              bloqueio: bloqueioInfo,
              preco_hora: Number(regra.valor || 0),
              regra_id: regra.id,
            });
          }
        }

        dias.push({
          data: iso,
          dia_semana: weekday,
          slots: slotsDia,
        });

        dtCursor.setDate(dtCursor.getDate() + 1);
      }

      return res.json({
        quadra_id: quadraId,
        data_inicio: dataInicioISO,
        data_fim: dataFimISO,
        periodo: String(periodo || "semana").toLowerCase(),
        filtro: filtroFinal,
        dias,
      });
    } catch (err) {
      console.error("[ADMIN/AGENDA/SLOTS][GET] Erro geral:", err);
      return res.status(500).json({
        error: "Erro interno em /admin/agenda/slots.",
      });
    }
  }
);

// -----------------------------------------
// GET /gestor/reservas/grade  → visão "cinema" da agenda
// Query params:
//   - quadraId   (obrigatório)
//   - dataInicio (opcional, YYYY-MM-DD) → se não vier, assume hoje
//   - dataFim    (opcional, YYYY-MM-DD) → se não vier, assume dataInicio + 6 dias
//   - filtro     (opcional: 'disponiveis' | 'reservadas' | 'bloqueadas' | 'todas')
// -----------------------------------------
app.get(
  "/gestor/reservas/grade",
  authPainel,
  permitirTipos("GESTOR"),
  async (req, res) => {
    try {
      const gestorId = req.usuarioPainel.id;
      const { quadraId, dataInicio, dataFim, filtro } = req.query || {};

      if (!quadraId) {
        return res.status(400).json({
          error:
            "Parâmetro quadraId é obrigatório em /gestor/reservas/grade.",
        });
      }

      // Garante que a quadra realmente pertence ao gestor logado
      await validarQuadraDoGestor(quadraId, gestorId);

      // -------------------------------------
      // Monta intervalo de datas (default = hoje + 6 dias)
      // -------------------------------------
      const hoje = new Date();
      const normalizarData = (d) => {
        // força horário meio-dia pra evitar problema de fuso no toISOString()
        const dt = new Date(d);
        dt.setHours(12, 0, 0, 0);
        return dt;
      };

            let inicioDate = dataInicio
        ? normalizarData(dataInicio)
        : normalizarData(hoje);

      let fimDate;

      if (dataFim) {
        // Se o front mandar dataFim, respeitamos
        fimDate = normalizarData(dataFim);
      } else {
        // Se não passar dataFim, mostra 7 dias (0..6) → hoje + 6
        fimDate = new Date(inicioDate.getTime());
        fimDate.setDate(fimDate.getDate() + 6);
      }

      // Valida ordem das datas
      if (fimDate < inicioDate) {
        return res.status(400).json({
          error:
            "dataFim não pode ser anterior a dataInicio em /gestor/reservas/grade.",
        });
      }

      // 🔒 Proteção: intervalo máximo de 60 dias
      const diffMs = fimDate.getTime() - inicioDate.getTime();
      const diffDias = Math.floor(diffMs / (1000 * 60 * 60 * 24));
      if (diffDias > 60) {
        return res.status(400).json({
          error:
            "Intervalo máximo permitido é de 60 dias em /gestor/reservas/grade.",
        });
      }

      // Gera lista de dias entre inicioDate e fimDate (inclusive)
      const diasIntervalo = [];

      const iter = new Date(inicioDate.getTime());
      while (iter <= fimDate) {
        const isoData = iter.toISOString().slice(0, 10); // YYYY-MM-DD
        const diaSemana = iter.getDay(); // 0=Domingo ... 6=Sábado
        diasIntervalo.push({ data: isoData, diaSemana });
        iter.setDate(iter.getDate() + 1);
      }

      const datasApenas = diasIntervalo.map((d) => d.data);

      // -------------------------------------
      // 1) Busca regras de horário da quadra
      // -------------------------------------
      const { data: regras, error: erroRegras } = await supabase
        .from("regras_horarios")
        .select(
          `
          id,
          id_quadra,
          dia_da_semana,
          hora_inicio,
          hora_fim,
          valor
        `
        )
        .eq("id_quadra", quadraId);

      if (erroRegras) {
        console.error(
          "[GESTOR/RESERVAS/GRADE] Erro ao buscar regras_horarios:",
          erroRegras
        );
        return res
          .status(500)
          .json({ error: "Erro ao buscar regras de horário da quadra." });
      }

      const regrasLista = regras || [];

      // -------------------------------------
      // 2) Busca reservas da quadra no intervalo
      // -------------------------------------
      const { data: reservas, error: erroReservas } = await supabase
  .from("reservas")
  .select(
    `
    id,
    quadra_id,
    data,
    hora,
    user_cpf,
    phone,
    preco_total,
    status,
    origem
  `
  )
  .eq("quadra_id", quadraId)
  .in("data", datasApenas);


      if (erroReservas) {
        console.error(
          "[GESTOR/RESERVAS/GRADE] Erro ao buscar reservas:",
          erroReservas
        );
        return res
          .status(500)
          .json({ error: "Erro ao buscar reservas da quadra." });
      }

            // Considera apenas reservas que realmente ocupam o horário:
      // - pending ou paid = bloqueiam o slot
      // - canceled = não entra no mapa (libera o slot)
      const reservasLista = (reservas || []).filter((r) => {
        if (!r.status) return false;
        const st = r.status.toString().toLowerCase().trim();
        return st === "pending" || st === "paid";
      });

      // Mapa rápido de reservas por (data + hora_inicio)
      const reservasPorDataHora = new Map();
      for (const r of reservasLista) {
        // hora pode vir como 'HH:MM:SS' → normalizamos para 'HH:MM'
        const horaStr = (r.hora || "").toString();
        const horaCurta = horaStr.slice(0, 5); // '18:00:00' → '18:00'

        // chave tipo '2025-12-10T18:00'
        const chave = `${r.data}T${horaCurta}`;
        reservasPorDataHora.set(chave, r);
      }

      // -------------------------------------


      // -------------------------------------
      // 3) Busca bloqueios da quadra no intervalo
      // -------------------------------------
      const { data: bloqueios, error: erroBloqueios } = await supabase
        .from("bloqueios_quadra")
        .select(
          `
          id,
          quadra_id,
          data,
          hora_inicio,
          hora_fim,
          motivo
        `
        )
        .eq("quadra_id", quadraId)
        .in("data", datasApenas);

      if (erroBloqueios) {
        console.error(
          "[GESTOR/RESERVAS/GRADE] Erro ao buscar bloqueios_quadra:",
          erroBloqueios
        );
        return res
          .status(500)
          .json({ error: "Erro ao buscar bloqueios da quadra." });
      }

      const bloqueiosLista = bloqueios || [];

      // Mapa de bloqueios por data (cada data → array de bloqueios)
      const bloqueiosPorData = new Map();
      for (const b of bloqueiosLista) {
        if (!bloqueiosPorData.has(b.data)) {
          bloqueiosPorData.set(b.data, []);
        }
        bloqueiosPorData.get(b.data).push(b);
      }

      // helper pra comparar strings de horário HH:MM:SS
      const horaMenorOuIgual = (a, b) => a <= b;
      const horaMaiorOuIgual = (a, b) => a >= b;

      // helper: verifica se um slot (hora_inicio/hora_fim) cai em algum bloqueio naquele dia
      function encontrarBloqueioParaSlot(dataISO, slotInicio, slotFim) {
        const lista = bloqueiosPorData.get(dataISO);
        if (!lista || lista.length === 0) return null;

        // Consideramos "overlap" se tiver interseção no intervalo
        // (slotInicio < bloqueio.hora_fim && slotFim > bloqueio.hora_inicio)
        return (
          lista.find((b) => {
            const bInicio = b.hora_inicio;
            const bFim = b.hora_fim;

            const cond1 = slotInicio < bFim;
            const cond2 = slotFim > bInicio;
            return cond1 && cond2;
          }) || null
        );
      }

      // Normaliza filtro
      const filtroNorm =
        (filtro || "todas").toString().trim().toLowerCase(); // todas, disponiveis, reservadas, bloqueadas

      // -------------------------------------
      // Monta a grade final
      // -------------------------------------
      const grade = [];

      for (const dia of diasIntervalo) {
        const { data: dataISO, diaSemana } = dia;

        // regras daquele dia da semana
        const regrasDoDia = regrasLista.filter(
          (r) => Number(r.dia_da_semana) === Number(diaSemana)
        );

        const slotsDia = [];

        for (const regra of regrasDoDia) {
          // Gera slots de 1h dentro da regra
          let slotsRegra;
          try {
            slotsRegra = gerarSlotsHoraCheia(
              regra.hora_inicio,
              regra.hora_fim
            );
          } catch (e) {
            console.error(
              "[GESTOR/RESERVAS/GRADE] Erro em gerarSlotsHoraCheia:",
              e
            );
            // pulo essa regra problemática, mas continuo as demais
            continue;
          }

          for (const slot of slotsRegra) {
            const slotInicio = slot.hora_inicio; // 'HH:MM'
            // Aqui considero hora_fim exata do slot
            const slotFim = slot.hora_fim; // 'HH:MM'

            // Reserva: chave = data + 'T' + hora_inicio
            // Importante: no Postgres time costuma vir 'HH:MM:SS'
            // então aqui assumo que r.hora (reservas.hora) tem o mesmo padrão de hora_inicio
            const chaveReserva = `${dataISO}T${slotInicio}`;
            const reserva = reservasPorDataHora.get(chaveReserva) || null;

            // Bloqueio: qualquer bloqueio que interseccione esse intervalo
            const bloqueio = encontrarBloqueioParaSlot(
              dataISO,
              slotInicio,
              slotFim
            );

            let status = "disponivel"; // default = verde
            if (bloqueio) {
              status = "bloqueado"; // cinza
            } else if (reserva) {
              status = "reservado"; // vermelho
            }

            // Aplica filtro, se houver
            const statusFiltro =
              status === "disponivel"
                ? "disponiveis"
                : status === "reservado"
                ? "reservadas"
                : "bloqueadas";

            if (
              filtroNorm !== "todas" &&
              filtroNorm !== statusFiltro
            ) {
              continue;
            }

            // Sugerimos cor aqui, mas o front decide o CSS
            let cor = "verde";
            if (status === "reservado") cor = "vermelho";
            if (status === "bloqueado") cor = "cinza";

            slotsDia.push({
              data: dataISO,
              dia_semana: diaSemana,
              hora_inicio: slotInicio,
              hora_fim: slotFim,
              preco_hora: regra.valor,
              status, // 'disponivel' | 'reservado' | 'bloqueado'
              cor, // 'verde' | 'vermelho' | 'cinza'
              reserva, // objeto da tabela reservas (se existir)
              bloqueio, // objeto da tabela bloqueios_quadra (se existir)
            });
          }
        }

        grade.push({
          data: dataISO,
          dia_semana: diaSemana,
          slots: slotsDia,
        });
      }

      return res.json({
        quadraId,
        dataInicio: diasIntervalo[0]?.data || null,
        dataFim: diasIntervalo[diasIntervalo.length - 1]?.data || null,
        filtro: filtroNorm,
        grade,
      });
    } catch (err) {
      console.error("[GESTOR/RESERVAS/GRADE] Erro geral:", err);

      if (err.message === "Quadra não pertence a este gestor") {
        return res.status(403).json({ error: err.message });
      }
      if (err.message === "Quadra não encontrada") {
        return res.status(404).json({ error: err.message });
      }

      return res
        .status(500)
        .json({ error: "Erro interno ao montar grade de reservas." });
    }
  }
);
// ==========================================================
// MÓDULO FINANCEIRO (Pagamentos + Repasses)
// - Usa tabelas existentes: pagamentos, repasses, repasses_pagamentos
// - authPainel + req.user.id
// ==========================================================

// ---------- helpers ----------
function parseDateISO(s) {
  // aceita "YYYY-MM-DD"
  if (!s || typeof s !== "string") return null;
  const ok = /^\d{4}-\d{2}-\d{2}$/.test(s);
  return ok ? s : null;
}

function defaultPeriodo() {
  // últimos 30 dias
  const fim = new Date();
  const ini = new Date();
  ini.setDate(ini.getDate() - 30);
  const toISO = (d) => d.toISOString().slice(0, 10);
  return { inicio: toISO(ini), fim: toISO(fim) };
}

function round2(v) {
  return Math.round((Number(v || 0) + Number.EPSILON) * 100) / 100;
}

function calcularTrialEndsAt(dias) {
  const n = Number(dias);
  const diasValidos = [14, 30].includes(n) ? n : 14;
  const d = new Date();
  d.setDate(d.getDate() + diasValidos);
  return d.toISOString();
}

function empresaEstaEmTrial(empresa) {
  if (!empresa?.trial_ends_at) return false;
  return new Date(empresa.trial_ends_at).getTime() > Date.now();
}

async function buscarEmpresaDoGestorComTrial(gestorId) {
  const { data, error } = await supabase
    .from("empresas")
    .select(`
      id,
      nome,
      gestor_id,
      taxa_plataforma,
      trial_ends_at,
      dias_trial_inicial,
      chave_pix,
      nome_titular,
      meta_waba_id,
      meta_phone_number_id,
      meta_access_token
    `)
    .eq("gestor_id", gestorId)
    .order("created_at", { ascending: true })
    .limit(1);

  return {
    empresa: data?.[0] || null,
    error,
  };
}

function calcularTaxaNovaRegra({ reserva }) {
  const valorReserva = Number(reserva?.preco_total || reserva?.valor || 0);
  const pagoViaPix = reserva?.pago_via_pix === true;

  if (pagoViaPix) {
    return {
      taxa: round2(valorReserva * 0.05),
      tipo_taxa: "pix_5",
    };
  }

  return {
    taxa: 0,
    tipo_taxa: "local_0",
  };
}

async function criarOuAtualizarPagamentoDaReserva(reserva, quadra, empresa) {
  const total = Number(reserva.preco_total || 0);
  const regra = calcularTaxaNovaRegra({ empresa, reserva });
  const liquido = round2(total - regra.taxa);

  const payloadPagamento = {
    reserva_id: reserva.id,
    valor_total: total,
    taxa_plataforma: regra.taxa,
    valor_liquido_gestor: liquido,
    status: String(reserva.status || "pending").toLowerCase(),
    meio_pagamento: reserva.pago_via_pix ? "pix" : "offline",
    mp_payment_id: reserva.pago_via_pix ? (reserva.id_transacao_pix || null) : `OFFLINE_${reserva.id}`,
    mp_qr_code: null,
    mp_payload: null,
    tipo_taxa: regra.tipo_taxa,
    referencia_reserva_origem: reserva.origem || "painel",
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  const { data, error } = await supabase
    .from("pagamentos")
    .upsert([payloadPagamento], { onConflict: "mp_payment_id" })
    .select("*")
    .maybeSingle();

  if (error) {
    console.error("[FINANCEIRO] Erro ao upsert pagamento da reserva:", error);
    throw error;
  }

  return data;
}

// Busca todas as quadras do gestor
async function getQuadraIdsDoGestor(gestorId) {
  const { data, error } = await supabase
    .from("quadras")
    .select("id")
    .eq("gestor_id", gestorId);

  if (error) throw error;
  return (data || []).map((x) => x.id);
}

// Busca reservas do gestor (por período opcional)
async function getReservaIdsDoGestor(quadraIds, inicio, fim) {
  if (!quadraIds || quadraIds.length === 0) return [];

  let q = supabase
    .from("reservas")
    .select("id")
    .in("quadra_id", quadraIds);

  // se seu schema usa outra coluna de data/hora, ajuste aqui.
  // (você já usa reservas.data e reservas.hora no webhook)
  if (inicio) q = q.gte("data", inicio);
  if (fim) q = q.lte("data", fim);

  const { data, error } = await q;
  if (error) throw error;
  return (data || []).map((x) => x.id);
}

// Busca pagamentos por lista de reservas (com paginação simples)
async function getPagamentosByReservaIds(reservaIds, opts = {}) {
  const { inicio, fim, status, limit = 2000, offset = 0 } = opts;

  if (!reservaIds || reservaIds.length === 0) return [];

  let q = supabase
    .from("pagamentos")
    .select(
      `
      id,
      reserva_id,
      valor_total,
      taxa_plataforma,
      valor_liquido_gestor,
      status,
      meio_pagamento,
      mp_payment_id,
      created_at,
      updated_at
      `
    )
    .in("reserva_id", reservaIds)
    .order("created_at", { ascending: false })
    .range(offset, offset + limit - 1);

  if (status) q = q.eq("status", status);

  const { data, error } = await q;
  if (error) throw error;
  return data || [];
}

async function getPagamentosIdsJaRepassados(pagamentoIds) {
  if (!pagamentoIds || pagamentoIds.length === 0) return new Set();

  const { data, error } = await supabase
    .from("repasses_pagamentos")
    .select("pagamento_id")
    .in("pagamento_id", pagamentoIds);

  if (error) throw error;

  const set = new Set();
  (data || []).forEach((x) => set.add(x.pagamento_id));
  return set;
}

// Guardas “não quebráveis”: se não existir tipo/role, não bloqueia.
// Você pode endurecer depois.
function requireAdminSoft(req, res) {
  const t = req.user?.tipo || req.user?.role || req.user?.perfil;
  if (!t) return true; // não bloqueia se você não setou isso no token
  const ok = String(t).toUpperCase().includes("ADMIN");
  if (!ok) {
    res.status(403).json({ error: "Acesso restrito ao ADMIN." });
    return false;
  }
  return true;
}

// ==========================================================
// (1) GESTOR — RESUMO FINANCEIRO
// GET /gestor/financeiro/resumo?inicio=YYYY-MM-DD&fim=YYYY-MM-DD&status=paid
// ==========================================================
app.get("/gestor/financeiro/resumo", authPainel, permitirTipos("GESTOR"), async (req, res) => {
  try {
    // ✅ PADRÃO DO SEU PROJETO: authPainel -> req.usuarioPainel
    const gestorId = req.usuarioPainel?.id;

    const def = defaultPeriodo();
    const inicio = parseDateISO(req.query.inicio) || def.inicio;
    const fim = parseDateISO(req.query.fim) || def.fim;
    const status = req.query.status || "paid";

    const quadraIds = await getQuadraIdsDoGestor(gestorId);
    const reservaIds = await getReservaIdsDoGestor(quadraIds, inicio, fim);
    const pagamentos = await getPagamentosByReservaIds(reservaIds, {
      status,
      limit: 2000,
      offset: 0
    });

    const total_bruto = round2(pagamentos.reduce((a, p) => a + Number(p.valor_total || 0), 0));
    const total_taxa = round2(pagamentos.reduce((a, p) => a + Number(p.taxa_plataforma || 0), 0));
    const total_liquido = round2(pagamentos.reduce((a, p) => a + Number(p.valor_liquido_gestor || 0), 0));

    const pagamentoIds = pagamentos.map((p) => p.id);
    const setRepassados = await getPagamentosIdsJaRepassados(pagamentoIds);

    const repassados_count = pagamentoIds.filter((id) => setRepassados.has(id)).length;
    const pendentes_repasse_count = pagamentoIds.length - repassados_count;

    return res.json({
      periodo: { inicio, fim },
      status,
      qtd_pagamentos: pagamentos.length,
      total_bruto,
      total_taxa,
      total_liquido,
      repassados_count,
      pendentes_repasse_count
    });
  } catch (err) {
    console.error("[GESTOR/FINANCEIRO] Erro em /gestor/financeiro/resumo:", err);
    return res.status(500).json({ error: "Erro ao calcular resumo financeiro do gestor." });
  }
});

// ==========================================================
// (2) GESTOR — LISTA DE PAGAMENTOS (com repassado/pending repasse)
// GET /gestor/financeiro/pagamentos?inicio&fim&status&pagina&limite
// ==========================================================
app.get("/gestor/financeiro/pagamentos", authPainel, permitirTipos("GESTOR"), async (req, res) => {
  try {
    // ✅ PADRÃO DO SEU PROJETO: authPainel -> req.usuarioPainel
    const gestorId = req.usuarioPainel?.id;

    const def = defaultPeriodo();
    const inicio = parseDateISO(req.query.inicio) || def.inicio;
    const fim = parseDateISO(req.query.fim) || def.fim;
    const status = req.query.status || "paid";

    const pagina = Math.max(1, Number(req.query.pagina || 1));
    const limite = Math.min(2000, Math.max(10, Number(req.query.limite || 200)));
    const offset = (pagina - 1) * limite;

    const quadraIds = await getQuadraIdsDoGestor(gestorId);
    const reservaIds = await getReservaIdsDoGestor(quadraIds, inicio, fim);

    const pagamentos = await getPagamentosByReservaIds(reservaIds, {
      status,
      limit: limite,
      offset
    });

    const pagamentoIds = pagamentos.map((p) => p.id);
    const setRepassados = await getPagamentosIdsJaRepassados(pagamentoIds);

    const itens = pagamentos.map((p) => ({
      ...p, // ✅ corrigido (antes estava ".p" no seu arquivo)
      repassado: setRepassados.has(p.id)
    }));

    return res.json({
      periodo: { inicio, fim },
      status,
      pagina,
      limite,
      itens
    });
  } catch (err) {
    console.error("[GESTOR/FINANCEIRO] Erro em /gestor/financeiro/pagamentos:", err);
    return res.status(500).json({ error: "Erro ao listar pagamentos do gestor." });
  }
});


// ==========================================================
// (3) GESTOR — LISTA DE REPASSES  [SCHEMA B]
// GET /gestor/financeiro/repasses?ano=2025&mes=12&status=pendente|pago
// - Schema B: competencia (date) + valor_total_bruto/taxa/liquido
// ==========================================================
app.get("/gestor/financeiro/repasses", authPainel, permitirTipos("GESTOR"), async (req, res) => {
  try {
    // ✅ PADRÃO DO SEU PROJETO: authPainel -> req.usuarioPainel
    const gestorId = req.usuarioPainel?.id;

    if (!gestorId) {
      return res.status(401).json({ error: "Usuário não autenticado." });
    }

    let q = supabase
      .from("repasses")
      .select(
        `
        id,
        gestor_id,
        competencia,
        valor_total_bruto,
        valor_total_taxa,
        valor_total_liquido,
        status,
        data_pagamento,
        observacao,
        created_at,
        updated_at
        `
      )
      .eq("gestor_id", gestorId)
      .order("competencia", { ascending: false })
      .order("created_at", { ascending: false });

    // Filtros
    const ano = req.query.ano ? Number(req.query.ano) : null;
    const mes = req.query.mes ? Number(req.query.mes) : null;

    // ✅ Se vier ano+mes, filtra pela competência do mês:
    // competencia >= YYYY-MM-01 e < YYYY-(MM+1)-01
    if (ano && mes) {
      if (!Number.isFinite(ano) || !Number.isFinite(mes) || mes < 1 || mes > 12) {
        return res.status(400).json({ error: "ano/mes inválidos." });
      }

      const mes2 = String(mes).padStart(2, "0");
      const inicio = `${ano}-${mes2}-01`;

      const prox = new Date(ano, mes, 1); // mês seguinte, dia 1
      const fim = `${prox.getFullYear()}-${String(prox.getMonth() + 1).padStart(2, "0")}-01`;

      q = q.gte("competencia", inicio).lt("competencia", fim);
    } else if (ano || mes) {
      // ✅ Se vier só ano OU só mês, é melhor avisar do que dar resultado errado
      return res
        .status(400)
        .json({ error: "Envie ano e mes juntos (ex: ?ano=2025&mes=12) para filtrar por competência." });
    }

    if (req.query.status) q = q.eq("status", String(req.query.status));

    const { data, error } = await q;

    if (error) {
      console.error("[GESTOR/FINANCEIRO] Erro ao buscar repasses:", error);
      return res.status(500).json({ error: "Erro ao buscar repasses do gestor." });
    }

    // Normaliza saída pro frontend receber sempre números
    const itens = (data || []).map((r) => ({
      ...r,
      valor_total_bruto: Number(r.valor_total_bruto || 0),
      valor_total_taxa: Number(r.valor_total_taxa || 0),
      valor_total_liquido: Number(r.valor_total_liquido || 0),
      competencia: r.competencia ? String(r.competencia).slice(0, 10) : null
    }));

    return res.json({ itens });
  } catch (err) {
    console.error("[GESTOR/FINANCEIRO] Erro em /gestor/financeiro/repasses:", err);
    return res.status(500).json({ error: "Erro ao listar repasses do gestor." });
  }
});



// ==========================================================
// (4) ADMIN — RESUMO FINANCEIRO GLOBAL
// Aceita: ?inicio&fim  OU ?from&to  (compat)
// Também aceita: ?gestorId=UUID (opcional) e ?status (default paid)
// Retorno em camelCase para bater com AdminFinanceiroPage
// ==========================================================
app.get("/admin/financeiro/resumo", authPainel, async (req, res) => {
  try {
    if (!requireAdminSoft(req, res)) return;

    const def = defaultPeriodo();

    // compat: front manda from/to, mas aqui aceitamos ambos
    const inicio = parseDateISO(req.query.inicio) || parseDateISO(req.query.from) || def.inicio;
    const fim = parseDateISO(req.query.fim) || parseDateISO(req.query.to) || def.fim;

    const status = String(req.query.status || "paid");
    const gestorId = req.query.gestorId ? String(req.query.gestorId) : null;

    // 1) Buscar pagamentos do período
    // Se filtrar por gestor, usa o caminho seguro (quadras -> reservas -> pagamentos)
    let pagamentos = [];

    if (gestorId) {
      const quadraIds = await getQuadraIdsDoGestor(gestorId);
      const reservaIds = await getReservaIdsDoGestor(quadraIds, inicio, fim);
      pagamentos = await getPagamentosByReservaIds(reservaIds, { status, limit: 2000, offset: 0 });
    } else {
      // Global: por created_at (financeiro)
      let q = supabase
        .from("pagamentos")
        .select("id, valor_total, taxa_plataforma, valor_liquido_gestor, status, created_at")
        .order("created_at", { ascending: false });

      if (status) q = q.eq("status", status);
      if (inicio) q = q.gte("created_at", `${inicio}T00:00:00.000Z`);
      if (fim) q = q.lte("created_at", `${fim}T23:59:59.999Z`);

      const { data, error } = await q;
      if (error) {
        console.error("[ADMIN/FINANCEIRO] Erro ao buscar pagamentos:", error);
        return res.status(500).json({ error: "Erro ao buscar pagamentos do período." });
      }
      pagamentos = data || [];
    }

    // 2) Pendentes de repasse = pagamentos (paid) que não estão em repasses_pagamentos
    const pagamentoIds = (pagamentos || []).map((p) => p.id);
    const setRepassados = await getPagamentosIdsJaRepassados(pagamentoIds);

    const pendentesList = (pagamentos || []).filter((p) => !setRepassados.has(p.id));
    const repassadosList = (pagamentos || []).filter((p) => setRepassados.has(p.id));

    const pendentesQtd = pendentesList.length;
    const pendentesValor = round2(pendentesList.reduce((a, p) => a + Number(p.valor_liquido_gestor || 0), 0));

    const repassadosQtd = repassadosList.length;
    const repassadosValor = round2(repassadosList.reduce((a, p) => a + Number(p.valor_liquido_gestor || 0), 0));

    // 3) Repasses (tabela repasses)
    // (simples: pega últimos 2000; se quiser filtrar por período/gestor depois, refinamos)
    const { data: repasses, error: repErr } = await supabase
      .from("repasses")
      .select("id, status, valor_total_liquido, gestor_id, created_at, competencia")
      .order("created_at", { ascending: false })
      .limit(2000);

    if (repErr) console.warn("[ADMIN/FINANCEIRO] Aviso ao buscar repasses:", repErr);

    const repassesFiltrados = (repasses || []).filter((r) => {
      if (gestorId && String(r.gestor_id) !== gestorId) return false;
      return true;
    });

    const repPend = repassesFiltrados.filter((r) => String(r.status) === "pendente");
    const repPago = repassesFiltrados.filter((r) => String(r.status) !== "pendente");

    const repPendQtd = repPend.length;
    const repPendValor = round2(repPend.reduce((a, r) => a + Number(r.valor_total_liquido || 0), 0));

    const repPagoQtd = repPago.length;
    const repPagoValor = round2(repPago.reduce((a, r) => a + Number(r.valor_total_liquido || 0), 0));

    // 4) Retorno no formato que o AdminFinanceiroPage espera (camelCase + objetos)
    return res.json({
      periodo: { inicio, fim },
      status,
      gestorId: gestorId || null,

      pendentesRepasse: { qtd: pendentesQtd, valor: pendentesValor },
      repassados: { qtd: repassadosQtd, valor: repassadosValor },

      repassesPendentes: { qtd: repPendQtd, valor: repPendValor },
      repassesPagos: { qtd: repPagoQtd, valor: repPagoValor }
    });
  } catch (err) {
    console.error("[ADMIN/FINANCEIRO] Erro em /admin/financeiro/resumo:", err);
    return res.status(500).json({ error: "Erro ao calcular resumo financeiro do admin." });
  }
});





// ==========================================================
// (5) ADMIN — VISÃO POR GESTOR (consolidado simples)
// GET /admin/financeiro/gestores?inicio&fim&status=paid
// ==========================================================
app.get("/admin/financeiro/gestores", authPainel, async (req, res) => {
  try {
    if (!requireAdminSoft(req, res)) return;

    const def = defaultPeriodo();
    const inicio = parseDateISO(req.query.inicio) || def.inicio;
    const fim = parseDateISO(req.query.fim) || def.fim;
    const status = req.query.status || "paid";

    // Estratégia segura sem join avançado:
    // - Para cada gestor: pega quadras -> reservas -> pagamentos -> soma.
    const { data: gestores, error: gErr } = await supabase
      .from("gestores")
      .select("id, nome, email")
      .order("nome", { ascending: true });

    if (gErr) {
      console.error("[ADMIN/FINANCEIRO] Erro ao buscar gestores:", gErr);
      return res.status(500).json({ error: "Erro ao buscar gestores." });
    }

    const itens = [];
    for (const g of gestores || []) {
      const quadraIds = await getQuadraIdsDoGestor(g.id);
      const reservaIds = await getReservaIdsDoGestor(quadraIds, inicio, fim);
      const pagamentos = await getPagamentosByReservaIds(reservaIds, {
        status,
        limit: 2000,
        offset: 0
      });

      const total_bruto = round2(pagamentos.reduce((a, p) => a + Number(p.valor_total || 0), 0));
      const total_taxa = round2(pagamentos.reduce((a, p) => a + Number(p.taxa_plataforma || 0), 0));
      const total_liquido = round2(
        pagamentos.reduce((a, p) => a + Number(p.valor_liquido_gestor || 0), 0)
      );

      const ids = pagamentos.map((p) => p.id);
      const setRepassados = await getPagamentosIdsJaRepassados(ids);
      const pendentes_repasse = ids.filter((id) => !setRepassados.has(id)).length;

      itens.push({
        gestor: { id: g.id, nome: g.nome, email: g.email },
        qtd_pagamentos: pagamentos.length,
        total_bruto,
        total_taxa,
        total_liquido,
        pendentes_repasse
      });
    }

    return res.json({ periodo: { inicio, fim }, status, itens });
  } catch (err) {
    console.error("[ADMIN/FINANCEIRO] Erro em /admin/financeiro/gestores:", err);
    return res.status(500).json({ error: "Erro ao consolidar financeiro por gestor." });
  }
});

// ==========================================================
// (6) ADMIN — LISTAR PAGAMENTOS ELEGÍVEIS PARA REPASSE
// GET /admin/repasses/eligiveis?gestorId=UUID&inicio&fim
// Retorna pagamentos paid do gestor no período que NÃO estão em repasses_pagamentos
// ==========================================================
app.get("/admin/repasses/eligiveis", authPainel, async (req, res) => {
  try {
    if (!requireAdminSoft(req, res)) return;

    const gestorId = req.query.gestorId;
    if (!gestorId) return res.status(400).json({ error: "gestorId é obrigatório." });

    const def = defaultPeriodo();
    const inicio = parseDateISO(req.query.inicio) || def.inicio;
    const fim = parseDateISO(req.query.fim) || def.fim;

    const quadraIds = await getQuadraIdsDoGestor(gestorId);
    const reservaIds = await getReservaIdsDoGestor(quadraIds, inicio, fim);

    const pagamentos = await getPagamentosByReservaIds(reservaIds, {
      status: "paid",
      limit: 2000,
      offset: 0
    });

    const ids = pagamentos.map((p) => p.id);
    const setRepassados = await getPagamentosIdsJaRepassados(ids);

    const elegiveis = pagamentos.filter((p) => !setRepassados.has(p.id));

    return res.json({ periodo: { inicio, fim }, gestorId, itens: elegiveis });
  } catch (err) {
    console.error("[ADMIN/REPASSES] Erro em /admin/repasses/eligiveis:", err);
    return res.status(500).json({ error: "Erro ao listar pagamentos elegíveis para repasse." });
  }
});

// ==========================================================
// (7) ADMIN — CRIAR REPASSE (manual)  [SCHEMA B FINAL]
// POST /admin/repasses
// ==========================================================
app.post("/admin/repasses", authPainel, async (req, res) => {
  try {
    if (!requireAdminSoft(req, res)) return;

    const {
      gestor_id,
      competencia, // "YYYY-MM-01"
      competencia_mes,
      competencia_ano,
      inicio,
      fim,
      observacao,
      vincular_todos
    } = req.body || {};

    if (!gestor_id) {
      return res.status(400).json({ error: "gestor_id é obrigatório." });
    }

    // ================================
    // 1) Resolver competência (DATE)
    // ================================
    let competenciaDate = null;

    if (competencia) {
      const c = String(competencia).slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(c)) {
        return res.status(400).json({ error: "competencia inválida. Use YYYY-MM-01." });
      }
      competenciaDate = `${c.slice(0, 7)}-01`; // força dia 01
    } else if (competencia_mes && competencia_ano) {
      const ano = Number(competencia_ano);
      const mes = Number(competencia_mes);
      if (!Number.isFinite(ano) || !Number.isFinite(mes) || mes < 1 || mes > 12) {
        return res.status(400).json({ error: "competencia_mes/competencia_ano inválidos." });
      }
      competenciaDate = `${ano}-${String(mes).padStart(2, "0")}-01`;
    } else {
      return res.status(400).json({
        error: "Informe competencia (YYYY-MM-01) ou competencia_mes + competencia_ano."
      });
    }

    // =========================================
    // 2) Evitar repasse duplicado (CRÍTICO)
    // =========================================
    const { data: repasseExistente } = await supabase
      .from("repasses")
      .select("id")
      .eq("gestor_id", gestor_id)
      .eq("competencia", competenciaDate)
      .maybeSingle();

    if (repasseExistente) {
      return res.status(409).json({
        error: "Já existe repasse para este gestor nesta competência.",
        repasse_id: repasseExistente.id
      });
    }

    // ================================
    // 3) Definir período de cálculo
    // ================================
    const def = defaultPeriodo();
    const ini = parseDateISO(inicio) || def.inicio;
    const fi = parseDateISO(fim) || def.fim;

    // ================================
    // 4) Buscar pagamentos elegíveis
    // ================================
    const quadraIds = await getQuadraIdsDoGestor(gestor_id);
    const reservaIds = await getReservaIdsDoGestor(quadraIds, ini, fi);

    const pagamentos = await getPagamentosByReservaIds(reservaIds, {
      status: "paid",
      limit: 2000,
      offset: 0
    });

    const ids = pagamentos.map((p) => p.id);
    const setRepassados = await getPagamentosIdsJaRepassados(ids);
    const elegiveis = pagamentos.filter((p) => !setRepassados.has(p.id));

    const total_bruto = round2(elegiveis.reduce((a, p) => a + Number(p.valor_total || 0), 0));
    const total_taxa = round2(elegiveis.reduce((a, p) => a + Number(p.taxa_plataforma || 0), 0));
    const total_liquido = round2(elegiveis.reduce((a, p) => a + Number(p.valor_liquido_gestor || 0), 0));

    // ================================
    // 5) Criar repasse (Schema B)
    // ================================
    const { data: repasseCriado, error: repErr } = await supabase
      .from("repasses")
      .insert([{
        gestor_id,
        competencia: competenciaDate,
        valor_total_bruto: total_bruto,
        valor_total_taxa: total_taxa,
        valor_total_liquido: total_liquido,
        status: "pendente",
        data_pagamento: null,
        observacao: observacao || null,
        updated_at: new Date().toISOString()
      }])
      .select("*")
      .single();

    if (repErr) {
      console.error("[ADMIN/REPASSES] Erro ao criar repasse:", repErr);
      return res.status(500).json({ error: "Erro ao criar repasse." });
    }

    // ================================
    // 6) Vincular pagamentos (opcional)
    // ================================
    if (vincular_todos && elegiveis.length > 0) {
      const links = elegiveis.map((p) => ({
        repasse_id: repasseCriado.id,
        pagamento_id: p.id
      }));

      const { error: linkErr } = await supabase
        .from("repasses_pagamentos")
        .insert(links);

      if (linkErr) {
        console.error("[ADMIN/REPASSES] Erro ao vincular pagamentos:", linkErr);
        return res.json({
          repasse: repasseCriado,
          aviso: "Repasse criado, mas falhou ao vincular pagamentos automaticamente.",
          qtd_elegiveis: elegiveis.length
        });
      }
    }

    return res.json({
      repasse: repasseCriado,
      periodo: { inicio: ini, fim: fi },
      qtd_elegiveis: elegiveis.length
    });

  } catch (err) {
    console.error("[ADMIN/REPASSES] Erro em POST /admin/repasses:", err);
    return res.status(500).json({ error: "Erro inesperado ao criar repasse." });
  }
});



// ==========================================================
// (8) ADMIN — VINCULAR PAGAMENTOS A UM REPASSE
// POST /admin/repasses/:repasseId/vincular
// body: { pagamento_ids: [uuid, uuid, ...] }
// ==========================================================
app.post("/admin/repasses/:repasseId/vincular", authPainel, async (req, res) => {
  try {
    if (!requireAdminSoft(req, res)) return;

    const repasseId = req.params.repasseId;
    const { pagamento_ids } = req.body || {};

    if (!repasseId) return res.status(400).json({ error: "repasseId é obrigatório." });
    if (!Array.isArray(pagamento_ids) || pagamento_ids.length === 0) {
      return res.status(400).json({ error: "pagamento_ids deve ser um array não vazio." });
    }

    const links = pagamento_ids.map((pid) => ({
      repasse_id: repasseId,
      pagamento_id: pid
    }));

    const { error } = await supabase.from("repasses_pagamentos").insert(links);

    if (error) {
      console.error("[ADMIN/REPASSES] Erro ao vincular pagamentos:", error);
      return res.status(500).json({ error: "Erro ao vincular pagamentos ao repasse." });
    }

    return res.json({ ok: true, repasseId, vinculados: pagamento_ids.length });
  } catch (err) {
    console.error("[ADMIN/REPASSES] Erro em /admin/repasses/:repasseId/vincular:", err);
    return res.status(500).json({ error: "Erro inesperado ao vincular pagamentos." });
  }
});

// ==========================================================
// (9) ADMIN — MARCAR REPASSE COMO PAGO (manual)  [SCHEMA B]
// PUT /admin/repasses/:repasseId/marcar-pago
// body: { observacao? }
// ==========================================================
app.put("/admin/repasses/:repasseId/marcar-pago", authPainel, async (req, res) => {
  try {
    if (!requireAdminSoft(req, res)) return;

    const repasseId = req.params.repasseId;
    const { observacao } = req.body || {};

    if (!repasseId) return res.status(400).json({ error: "repasseId é obrigatório." });

    // SCHEMA B: data_pagamento é DATE
    const hojeDate = new Date().toISOString().slice(0, 10); // YYYY-MM-DD

    const { data, error } = await supabase
      .from("repasses")
      .update({
        status: "pago",
        data_pagamento: hojeDate,
        observacao: observacao || null,
        updated_at: new Date().toISOString()
      })
      .eq("id", repasseId)
      .select(
        "id, gestor_id, competencia, valor_total_bruto, valor_total_taxa, valor_total_liquido, status, data_pagamento, observacao, created_at, updated_at"
      )
      .single();

    if (error) {
      console.error("[ADMIN/REPASSES] Erro ao marcar repasse como pago:", error);
      return res.status(500).json({ error: "Erro ao marcar repasse como pago." });
    }

    return res.json({ ok: true, repasse: data });
  } catch (err) {
    console.error("[ADMIN/REPASSES] Erro em /admin/repasses/:repasseId/marcar-pago:", err);
    return res.status(500).json({ error: "Erro inesperado ao marcar repasse como pago." });
  }
});

// ==========================================================
// DEBUG (DEV) — SIMULAR PAGAMENTO PIX APROVADO
// POST /debug/financeiro/simular-pagamento
// body: { reservaId: "UUID" }
// - Atualiza reserva -> paid
// - Cria/atualiza pagamentos (idempotente)
// Segurança: só funciona fora de production OU com DEBUG_KEY correta
// ==========================================================
app.post("/debug/financeiro/simular-pagamento", authPainel, async (req, res) => {
  try {
    // 🔒 Trava em produção
    const isProd = String(process.env.NODE_ENV || "").toLowerCase() === "production";
    const debugKeyEnv = process.env.DEBUG_KEY || "";

    if (isProd) {
      const headerKey =
        req.headers["x-debug-key"] ||
        req.headers["X-Debug-Key"] ||
        req.headers["x-debug-key".toLowerCase()];

      if (!debugKeyEnv || String(headerKey || "") !== String(debugKeyEnv)) {
        return res.status(403).json({ error: "Debug desabilitado em produção." });
      }
    }

    // (Opcional) Só admin usa debug:
    // Se no seu token não existir tipo/role, não bloqueia (soft).
    const t = req.user?.tipo || req.user?.role || req.user?.perfil;
    if (t && !String(t).toUpperCase().includes("ADMIN")) {
      return res.status(403).json({ error: "Somente ADMIN pode simular pagamento." });
    }

    const { reservaId } = req.body || {};
    if (!reservaId) return res.status(400).json({ error: "reservaId é obrigatório." });

    // 1) Busca reserva
    const { data: reserva, error: rErr } = await supabase
      .from("reservas")
      .select("id, status, preco_total, quadra_id")
      .eq("id", reservaId)
      .single();

    if (rErr || !reserva) {
      console.error("[DEBUG/SIMULAR] Erro ao buscar reserva:", rErr);
      return res.status(404).json({ error: "Reserva não encontrada." });
    }

    // 2) Busca quadra -> empresa
    const { data: quadra, error: qErr } = await supabase
      .from("quadras")
      .select("id, empresa_id, gestor_id")
      .eq("id", reserva.quadra_id)
      .single();

    if (qErr || !quadra) {
      console.error("[DEBUG/SIMULAR] Erro ao buscar quadra:", qErr);
      return res.status(404).json({ error: "Quadra não encontrada para esta reserva." });
    }

    // 3) Busca empresa -> taxa
    let taxaPercent = 0;
    if (quadra.empresa_id) {
      const { data: emp, error: eErr } = await supabase
        .from("empresas")
        .select("id, taxa_plataforma")
        .eq("id", quadra.empresa_id)
        .single();

      if (!eErr && emp) {
        const n = Number(emp.taxa_plataforma);
        taxaPercent = Number.isFinite(n) ? n : 0;
      }
    }

    const round2 = (v) => Math.round((Number(v) + Number.EPSILON) * 100) / 100;
    const total = Number(reserva.preco_total || 0);
    const taxaValor = round2(total * (taxaPercent / 100));
    const liquido = round2(total - taxaValor);

    // 4) Atualiza reserva -> paid (se ainda não estiver)
    if (String(reserva.status || "").toLowerCase() !== "paid") {
      const { error: upErr } = await supabase
        .from("reservas")
        .update({
          status: "paid",
          updated_at: new Date().toISOString()
        })
        .eq("id", reserva.id);

      if (upErr) {
        console.error("[DEBUG/SIMULAR] Erro ao atualizar reserva:", upErr);
        return res.status(500).json({ error: "Falha ao marcar reserva como paid." });
      }
    }

    // 5) Cria/atualiza pagamentos (idempotente)
    const fakeMpId = `SIM_${reserva.id}`; // mp_payment_id "fake" único por reserva

    const { data: jaExiste, error: jaErr } = await supabase
      .from("pagamentos")
      .select("id")
      .eq("mp_payment_id", fakeMpId)
      .maybeSingle();

    if (jaErr) {
      console.warn("[DEBUG/SIMULAR] Aviso ao checar pagamento existente:", jaErr);
    }

    let pagamentoFinal = null;

    if (!jaExiste) {
      const { data: ins, error: insErr } = await supabase
        .from("pagamentos")
        .insert([
          {
            reserva_id: reserva.id,
            valor_total: total,
            taxa_plataforma: taxaValor,
            valor_liquido_gestor: liquido,
            status: "paid",
            meio_pagamento: "pix",
            mp_payment_id: fakeMpId,
            mp_qr_code: null,
            mp_payload: null
          }
        ])
        .select(
          "id, reserva_id, valor_total, taxa_plataforma, valor_liquido_gestor, status, meio_pagamento, mp_payment_id, created_at"
        )
        .single();

      if (insErr) {
        console.error("[DEBUG/SIMULAR] Erro ao inserir em pagamentos:", insErr);
        return res.status(500).json({ error: "Falha ao criar pagamento simulado." });
      }

      pagamentoFinal = ins;
    } else {
      const { data: upd, error: updErr } = await supabase
        .from("pagamentos")
        .update({
          status: "paid",
          valor_total: total,
          taxa_plataforma: taxaValor,
          valor_liquido_gestor: liquido,
          updated_at: new Date().toISOString()
        })
        .eq("mp_payment_id", fakeMpId)
        .select(
          "id, reserva_id, valor_total, taxa_plataforma, valor_liquido_gestor, status, meio_pagamento, mp_payment_id, created_at, updated_at"
        )
        .single();

      if (updErr) {
        console.warn("[DEBUG/SIMULAR] Aviso ao atualizar pagamento existente:", updErr);
      }

      pagamentoFinal = upd || { ok: true };
    }

    return res.json({
      ok: true,
      reserva: { id: reserva.id, status: "paid", preco_total: total, quadra_id: reserva.quadra_id },
      taxaPercent,
      pagamento: pagamentoFinal
    });
  } catch (err) {
    console.error("[DEBUG/SIMULAR] Erro inesperado:", err);
    return res.status(500).json({ error: "Erro inesperado ao simular pagamento." });
  }
});

// -----------------------------------------
// 4. Helpers WhatsApp
// -----------------------------------------
async function callWhatsAppAPI(payload) {
  const url = `https://graph.facebook.com/v20.0/${WHATSAPP_PHONE_ID}/messages`;

  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${WHATSAPP_TOKEN}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(payload)
  });

  if (!res.ok) {
    const text = await res.text();
    console.error("[WhatsApp] Erro ao enviar mensagem:", res.status, text);
    throw new Error(`WhatsApp API error ${res.status}: ${text}`);
  }

  const data = await res.json();
  console.log("[WhatsApp] Resposta OK:", JSON.stringify(data));
  return data;
}
// -----------------------------------------
// Validador simples de URL HTTPS
// -----------------------------------------
function isValidHttpsUrl(url) {
  if (!url || typeof url !== "string") return false;

  const trimmed = url.trim();
  if (!trimmed.toLowerCase().startsWith("https://")) {
    return false;
  }

  try {
    new URL(trimmed);
    return true;
  } catch (e) {
    return false;
  }
}


function buildTextMessage(waId, body) {
  return {
    messaging_product: "whatsapp",
    to: waId,
    type: "text",
    text: { body }
  };
}

async function buildWelcomeMenuMessage(waId) {
  const defaultImageUrl =
    "https://viwmjgaxztmiehyzknko.supabase.co/storage/v1/object/public/vtpbuckets/bemvindo.jpg";

  // Texto principal (corpo) – CMS + fallback
  const bodyText = await getMensagemWhatsapp({
    chave: "BOAS_VINDAS_BODY",
    contexto: "whatsapp_boas_vindas",
    defaultText:
      "🎉 Bem-vindo ao *Vai Ter Play*!\nAgende sua quadra com rapidez e segurança.\nEscolha uma opção para continuar 👇",
    gestorId: null,
    quadraId: null
  });

  // Rodapé – CMS + fallback
  const footerText = await getMensagemWhatsapp({
    chave: "BOAS_VINDAS_FOOTER",
    contexto: "whatsapp_boas_vindas",
    defaultText: "Estamos aqui para te ajudar! 💪",
    gestorId: null,
    quadraId: null
  });

  // Imagem – CMS (URL) + fallback na imagem atual
  const imageUrl = await getMensagemWhatsapp({
    chave: "BOAS_VINDAS_IMAGEM_URL",
    contexto: "whatsapp_boas_vindas",
    defaultText: defaultImageUrl,
    gestorId: null,
    quadraId: null
  });

  return {
    messaging_product: "whatsapp",
    to: waId,
    type: "interactive",
    interactive: {
      type: "button",
      header: {
        type: "image",
        image: { link: imageUrl }
      },
      body: {
        text: bodyText
      },
      footer: {
        text: footerText
      },
      action: {
        buttons: [
          {
            // 🔁 AGORA É "Onde Jogar"
            type: "reply",
            reply: {
              id: "BTN_MENU_ONDE_JOGAR",
              title: "Onde Jogar"
            }
          },
          {
            type: "reply",
            reply: {
              id: "BTN_AGENDAR_QUADRA",
              title: "Agendar quadra"
            }
          },
          {
            type: "reply",
            reply: {
              id: "BTN_MEUS_AGENDAMENTOS",
              title: "Meus agendamentos"
            }
          }
        ]
      }
    }
  };
}


// =========================================
// CMS – Mensagens WhatsApp (helper genérico)
// =========================================
async function getMensagemWhatsapp({
  chave,
  contexto,
  defaultText,
  gestorId = null,
  quadraId = null
}) {
  try {
    const { data, error } = await supabase
      .from("mensagens_whatsapp")
      .select("conteudo, gestor_id, quadra_id")
      .eq("chave", chave)
      .eq("contexto", contexto);

    if (error) {
      console.error("[CMS MSG WHATS] Erro ao buscar mensagem:", error);
      return defaultText;
    }

    if (!data || data.length === 0) {
      return defaultText;
    }

    let escolhido = null;

    // 1) mais específico: gestor + quadra
    if (quadraId && gestorId) {
      escolhido = data.find(
        (m) => m.quadra_id === quadraId && m.gestor_id === gestorId
      );
    }

    // 2) só gestor (qualquer quadra)
    if (!escolhido && gestorId) {
      escolhido = data.find(
        (m) =>
          m.gestor_id === gestorId &&
          (m.quadra_id === null || m.quadra_id === undefined)
      );
    }

    // 3) global (nem gestor nem quadra)
    if (!escolhido) {
      escolhido = data.find(
        (m) =>
          (m.gestor_id === null || m.gestor_id === undefined) &&
          (m.quadra_id === null || m.quadra_id === undefined)
      );
    }

      if (escolhido && escolhido.conteudo) {
      let texto = escolhido.conteudo;

      if (typeof texto === "string") {
        // Converte "\n" literal em quebra de linha real
        texto = texto.replace(/\\n/g, "\n");
      }

      return texto;
    }

    return defaultText;

  } catch (err) {
    console.error("[CMS MSG WHATS] Erro inesperado ao buscar mensagem:", err);
    return defaultText;
  }
}


function buildFlowOpenMessage(
  waId,
  flowId,
  cta,
  flowToken,
  bodyTextOverride,
  headerTextOverride,
  footerTextOverride
) {
  console.log("[FLOW DEBUG] Abrindo flow:", {
    waId,
    flowId,
    cta,
    flowToken
  });

  // Detecta se é o Flow de AGENDAMENTO (aquele que usa /flow-data)
  const isAgendamentoFlow = String(flowId) === String(FLOW_ID_AGENDAMENTO);

  // Parâmetros básicos exigidos pelo WhatsApp Flows
  const baseParameters = {
    flow_message_version: "3",
    flow_id: flowId,
    flow_cta: cta,
    mode: "published",
    flow_token: flowToken
  };

  // 🔥 Para o Flow de agendamento, pedimos que ele use data_exchange
  // ao abrir (action = INIT) chamando o /flow-data.
  // ❗ Atenção: para CTA Flow, NÃO PODE ter flow_action_payload.
  if (isAgendamentoFlow) {
    baseParameters.flow_action = "data_exchange";
    // NADA de flow_action_payload aqui, senão dá o erro 400 que você viu
  }

  const msg = {
    messaging_product: "whatsapp",
    to: waId,
    type: "interactive",
    interactive: {
      type: "flow",
      header: {
        type: "text",
        text: headerTextOverride || "VaiTerPlay ⚽ Agendamento"
      },
      body: {
        text:
          bodyTextOverride ||
          "Você escolheu o método de agendamento de quadras mais moderno e rápido do Brasil.\n\nToque em *Confirmo* para continuar."
      },
      footer: {
        text: footerTextOverride || "VaiTerPlay • agendamentos em segundos"
      },
      action: {
        name: "flow",
        parameters: baseParameters
      }
    }
  };

  console.log(
    "[FLOW DEBUG] Payload enviado para WhatsApp:",
    JSON.stringify(msg, null, 2)
  );

  return msg;
}
function montarFlowTokenAgendamento(empresaId) {
  const empresaIdStr = String(empresaId || "").trim();
  if (!empresaIdStr) {
    throw new Error("empresaId é obrigatório para montar o flow_token.");
  }

  return `vtp_flow_${empresaIdStr}`;
}

function enviarFlowAgendamento({
  waId,
  empresaId,
  bodyTextOverride,
  headerTextOverride,
  footerTextOverride
}) {
  if (!waId) {
    throw new Error("waId é obrigatório para abrir o Flow.");
  }

  if (!empresaId) {
    throw new Error("empresaId é obrigatório para abrir o Flow.");
  }

  const flowToken = montarFlowTokenAgendamento(empresaId);

  return buildFlowOpenMessage(
    waId,
    FLOW_ID_AGENDAMENTO,
    "Confirmo",
    flowToken,
    bodyTextOverride ||
      "Você está agendando neste complexo. Toque em *Confirmo* para continuar.",
    headerTextOverride || "VaiTerPlay ⚽ Agendamento",
    footerTextOverride || "VaiTerPlay • agendamento rápido"
  );
}


// -----------------------------------------
// 5. Helpers de resposta HTTP
// -----------------------------------------
function sendError(res, status = 500, message = "Erro interno", extra = {}) {
  console.error("[ERRO]", message, extra);
  return res.status(status).json({ ok: false, error: message, ...extra });
}

// -----------------------------------------
// 6. WEBHOOK GET (verificação do Meta)
// -----------------------------------------
app.get("/webhook", (req, res) => {
  const mode = req.query["hub.mode"];
  const token = req.query["hub.verify_token"];
  const challenge = req.query["hub.challenge"];

  if (mode === "subscribe" && token === WEBHOOK_VERIFY_TOKEN) {
    console.log("[WEBHOOK GET] Verificação OK");
    return res.status(200).send(challenge);
  }

  console.log("[WEBHOOK GET] Verificação falhou");
  return res.sendStatus(403);
});

// -----------------------------------------
// 7. Validação da assinatura (segurança)
// -----------------------------------------
function isValidSignature(req) {
  try {
    const signatureHeader = req.headers["x-hub-signature-256"];
    if (!signatureHeader) {
      console.log("[ASSINATURA] Header x-hub-signature-256 ausente");
      return false;
    }
    const [prefix, receivedHash] = String(signatureHeader).split("=");
    if (prefix !== "sha256" || !receivedHash) {
      console.log("[ASSINATURA] Formato da assinatura inválido");
      return false;
    }

    const body = req.rawBody || "";
    const expectedHash = crypto.createHmac("sha256", APP_SECRET).update(body).digest("hex");

    console.log("[WEBHOOK POST] assinatura recebida = sha256=" + receivedHash);
    console.log("[WEBHOOK POST] assinatura esperada = sha256=" + expectedHash);

    const received = Buffer.from(receivedHash, "hex");
    const expected = Buffer.from(expectedHash, "hex");
    if (received.length !== expected.length) {
      console.log("[ASSINATURA] Tamanho diferente");
      return false;
    }
    if (!crypto.timingSafeEqual(received, expected)) {
      console.log("[ASSINATURA] Assinatura inválida");
      return false;
    }

    return true;
  } catch (err) {
    console.error("[ASSINATURA] Erro ao validar:", err);
    return false;
  }
}

// -----------------------------------------
// 8. Helpers de negócio (Supabase)
// -----------------------------------------
function normalizarCpf(cpf) {
  if (!cpf) return null;
  const digits = String(cpf).replace(/\D/g, "");
  if (digits.length !== 11) return null;
  return digits.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4");
}

// ---------------------------------------------------------
// 1) Garantir que o usuário existe na tabela "usuarios"
//    - Se ainda não existir -> insere
//    - Se já existir (erro 23505) -> busca e reaproveita
// ---------------------------------------------------------
async function upsertUsuario({ nome_completo, cpf, waId }) {
  let usuarioId;

  try {
    const { data: novoUsuario, error: usuarioInsertError } = await supabase
      .from("usuarios")
      .insert({
        celular: waId,               // ex: '5522988088929'
        nome_completo,               // vem do Flow
        cpf: normalizarCpf(cpf)      // salva formatado
        // email: null,
        // taxa_plataforma_percent: 10.0 // já tem default na tabela
      })
      .select()
      .single();

    if (usuarioInsertError) {
      // 🔁 Caso clássico: o celular já está cadastrado
      if (usuarioInsertError.code === "23505") {
        console.log("[SUPA] Usuário já existe, buscando pelo celular...");

        const { data: usuarioExistente, error: usuarioBuscaError } = await supabase
          .from("usuarios")
          .select("*")
          .eq("celular", waId)
          .single();

        if (usuarioBuscaError) {
          console.error("[SUPA] Erro ao buscar usuário existente:", usuarioBuscaError);
          throw usuarioBuscaError;
        }

        usuarioId = usuarioExistente.id;
      } else {
        // 🧨 Qualquer outro erro de banco, aí sim paramos tudo
        console.error("[SUPA] Erro ao inserir usuário:", usuarioInsertError);
        throw usuarioInsertError;
      }
    } else {
      // ✅ Inseriu usuário agora
      usuarioId = novoUsuario.id;
    }
  } catch (err) {
    console.error("[FLOW Agendamento] Erro ao garantir usuário:", err);
    throw err; // vai ser tratado no catch geral do fluxo
  }

  return usuarioId;
}

async function buscarQuadra(id_quadra) {
  const { data, error } = await supabase
    .from("quadras")
    .select("*")
    .eq("id", id_quadra)
    .single();

  if (error) {
    console.error("[SUPA] Erro ao buscar quadra:", error);
    throw error;
  }
  return data;
}

async function buscarRegraHorario(id_regra) {
  const { data, error } = await supabase
    .from("regras_horarios")
    .select("*")
    .eq("id", id_regra)
    .single();

  if (error) {
    console.error("[SUPA] Erro ao buscar regra de horário:", error);
    throw error;
  }
  return data;
}

/**
 * Criar agendamento:
 * - Verifica se já existe reserva (mesma quadra + data + hora) com status pending/paid
 *   → se existir, lança erro HORARIO_INDISPONIVEL (UX rápida)
 * - Tenta inserir a reserva com status "pending"
 *   → se bater no índice único parcial (erro 23505), também trata como HORARIO_INDISPONIVEL
 */
async function criarAgendamento({
  id_usuario,
  id_quadra,
  data_agendamento,
  regra,
  waId,
  cpf
}) {
// 0) Normaliza CPF (PADRÃO NOVO: salvar só números em reservas.user_cpf)
const cpfDigits = String(cpf || "").replace(/\D/g, "");

// fallback defensivo: se vier algo estranho, não quebra o insert
const cpfParaSalvar = cpfDigits.length === 11 ? cpfDigits : (String(cpf || "").trim() || null);

// 1) Verificar, via SELECT, se já existe reserva para mesma quadra + data + hora (pending ou paid)
const { data: reservasExistentes, error: erroCheck } = await supabase
  .from("reservas")
  .select("id, status")
  .eq("quadra_id", id_quadra)
  .eq("data", data_agendamento)
  .eq("hora", regra.hora_inicio)
  .in("status", ["pending", "paid", "pendente", "pago"]);

if (erroCheck) {
  console.error("[SUPA] Erro ao checar conflito de horário:", erroCheck);
  throw erroCheck;
}

if (reservasExistentes && reservasExistentes.length > 0) {
  const err = new Error("HORARIO_INDISPONIVEL");
  err.code = "HORARIO_INDISPONIVEL";
  throw err;
}

// 2) Tentar criar a reserva (sem deletar nada, confiando no índice parcial)
try {
  const { data, error } = await supabase
    .from("reservas")
    .insert([
      {
        usuario_id: id_usuario,
        quadra_id: id_quadra,
        data: data_agendamento,
        hora: regra.hora_inicio,
        user_cpf: cpfParaSalvar, // ✅ AGORA SALVA SÓ NÚMEROS
        preco_total: regra.valor,
        status: "pending",
        phone: waId,
        origem: "whatsapp",
        created_at: new Date().toISOString()
        // id_transacao_pix: será preenchido depois, quando o PIX for criado
      }
    ])
    .select()
    .single();

  
    // Se o Supabase retornou erro, tratamos aqui
    if (error) {
      // 23505 = violação de UNIQUE (índice parcial de horário ativo)
      if (error.code === "23505") {
        console.warn(
          "[SUPA] Conflito de horário ao inserir (erro 23505). Tratando como HORARIO_INDISPONIVEL."
        );
        const err = new Error("HORARIO_INDISPONIVEL");
        err.code = "HORARIO_INDISPONIVEL";
        throw err;
      }

      console.error("[SUPA] Erro ao criar agendamento:", error);
      throw error;
    }

    return data;
  } catch (err) {
    // Segurança extra: se por algum motivo o erro vier via exceção e não via `error`
    if (err && err.code === "23505") {
      console.warn(
        "[SUPA] Conflito de horário (catch) ao inserir. Tratando como HORARIO_INDISPONIVEL."
      );
      const conflito = new Error("HORARIO_INDISPONIVEL");
      conflito.code = "HORARIO_INDISPONIVEL";
      throw conflito;
    }

    console.error("[SUPA] Erro inesperado em criarAgendamento:", err);
    throw err;
  }
}
async function criarAgendamentosMultiplosFlow({
  id_usuario,
  id_quadra,
  data_agendamento,
  horarios,
  waId,
  cpf
}) {
  const dataObj = parseDataAgendamentoBr(data_agendamento);
  if (!dataObj) {
    const err = new Error("DATA_INVALIDA");
    err.code = "DATA_INVALIDA";
    throw err;
  }

  const dataISO = formatDateISO(dataObj);
  const diaSemana = dataObj.getDay();
  const horariosSelecionados = normalizarArrayHorariosFlow(horarios);

  if (!horariosSelecionados.length) {
    const err = new Error("HORARIOS_INVALIDOS");
    err.code = "HORARIOS_INVALIDOS";
    throw err;
  }

  const { data: regrasDia, error: regrasError } = await supabase
    .from("regras_horarios")
    .select("*")
    .eq("id_quadra", id_quadra)
    .eq("dia_da_semana", diaSemana)
    .order("hora_inicio", { ascending: true });

  if (regrasError) {
    throw regrasError;
  }

  const regrasMap = new Map(
    (regrasDia || []).map((r) => [String(r.hora_inicio).slice(0, 5), r])
  );

  const reservasCriadas = [];
  let valorTotal = 0;

  for (const hora of horariosSelecionados) {
    const regra = regrasMap.get(hora);

    if (!regra) {
      const err = new Error(`HORARIO_NAO_ENCONTRADO_${hora}`);
      err.code = "HORARIO_NAO_ENCONTRADO";
      throw err;
    }

    const reserva = await criarAgendamento({
      id_usuario,
      id_quadra,
      data_agendamento: dataISO,
      regra,
      waId,
      cpf
    });

    reservasCriadas.push(reserva);
    valorTotal += Number(regra.valor || 0);
  }

  return {
    reservas: reservasCriadas,
    valorTotal: round2Flow(valorTotal),
    horariosSelecionados
  };
}
async function enviarResumoAgendamentoPendente(waId, agendamento, quadra) {
  const quadraNome = buildNomeQuadraDinamico(quadra);

  // pega só HH:mm
  const horaStr = (agendamento.hora || "").slice(0, 5);

  // data em BR
  const dataBr = String(agendamento.data || "").split("-").reverse().join("/");

  const mensagem =
    `📋 *Reserva registrada (aguardando pagamento)*\n\n` +
    `Quadra: ${quadraNome}\n` +
    `Data: ${dataBr}${horaStr ? ` às ${horaStr}` : ""}\n` +
    `Valor: R$ ${Number(agendamento.preco_total || 0).toFixed(2)}\n\n` +
    `✅ *Importante:* esse horário fica *segurado pra você por alguns minutos*.\n` +
    `Se o pagamento não for confirmado, o sistema libera o horário automaticamente.\n\n` +
    `O código PIX foi enviado em outra mensagem.\n` +
    `Assim que o pagamento for confirmado, você recebe a confirmação aqui no WhatsApp.`;

  await callWhatsAppAPI(buildTextMessage(waId, mensagem));
}


async function enviarResumoAgendamentos(waId, cpfBruto) {
  try {
    // 1. Tratamento do CPF (Deixa apenas números)
    const cpfDigits = String(cpfBruto || "").replace(/\D/g, "");

    if (cpfDigits.length !== 11) {
      await callWhatsAppAPI(
        buildTextMessage(
          waId,
          "CPF inválido. Digite os *11 números* (sem pontos e traço)."
        )
      );
      return;
    }

    // Compatibilidade: CPF antigo formatado (ex: 123.456.789-00)
    const cpfFormatado = typeof normalizarCpf === "function" ? normalizarCpf(cpfDigits) : null;

    // 2. Definição das Datas (Hoje, -60 dias e +60 dias)
    const hoje = new Date();
    hoje.setHours(0, 0, 0, 0);

    const inicio = new Date(hoje);
    inicio.setDate(inicio.getDate() - 60);

    const fim = new Date(hoje);
    fim.setDate(fim.getDate() + 60);

    const formatISODate = (d) => {
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, "0");
      const day = String(d.getDate()).padStart(2, "0");
      return `${y}-${m}-${day}`;
    };

    const inicioStr = formatISODate(inicio);
    const fimStr = formatISODate(fim);

    // 3. Consulta ao Supabase (compatível com CPF antigo e novo)
    let query = supabase
      .from("reservas")
      .select("id, data, hora, status, quadras ( id, tipo, material, modalidade )")
      .gte("data", inicioStr)
      .lte("data", fimStr)
      .order("data", { ascending: true });

    if (cpfFormatado) {
      // Busca tanto "12345678900" quanto "123.456.789-00"
      query = query.or(`user_cpf.eq.${cpfDigits},user_cpf.eq.${cpfFormatado}`);
    } else {
      query = query.eq("user_cpf", cpfDigits);
    }

    const { data, error } = await query;

    if (error) throw error;

    // 4. Verificação se encontrou algo
    if (!data || data.length === 0) {
      await callWhatsAppAPI(
        buildTextMessage(
          waId,
          "Não encontramos agendamentos para este CPF nos últimos ou próximos 60 dias."
        )
      );
      return;
    }

    // 5. Montagem da Mensagem de Resposta
    let mensagem = "📆 *Seus agendamentos (período de 120 dias)*\n\n";

    data.forEach((r) => {
      const quadraNome = r.quadras
        ? buildNomeQuadraDinamico(r.quadras)
        : "Quadra não identificada";

      const dataFormatadaBR = String(r.data || "")
        .split("-")
        .reverse()
        .join("/");

      // ✅ descrição baseada na data/hora (passado vs futuro/hoje)
      const descricao = typeof getDescricaoReservaPorData === "function"
        ? getDescricaoReservaPorData(r.data, r.hora)
        : "";

      mensagem +=
        `• ID: ${r.id}\n` +
        `  Quadra: ${quadraNome}\n` +
        `  Data: ${dataFormatadaBR} às ${r.hora}\n` +
        `  Status: ${String(r.status).toLowerCase() === "paid" ? "✅ Pago" : "⏳ Pendente"}\n` +
        (descricao ? `  ${descricao}\n` : "") +
        `\n`;
    });

    await callWhatsAppAPI(buildTextMessage(waId, mensagem));
  } catch (err) {
    console.error("[FUNÇÃO] Erro em enviarResumoAgendamentos:", err);
    await callWhatsAppAPI(
      buildTextMessage(
        waId,
        "Ocorreu um erro ao buscar seus agendamentos. Tente novamente mais tarde."
      )
    );
  }
}


function parseDataHoraReservaToDate(dataISO, horaStr) {
  if (!dataISO) return null;

  const [y, m, d] = String(dataISO).split("-").map((x) => parseInt(x, 10));
  if (!y || !m || !d) return null;

  let hh = 0,
    mm = 0,
    ss = 0;

  if (horaStr) {
    const parts = String(horaStr).split(":");
    hh = parseInt(parts[0] || "0", 10) || 0;
    mm = parseInt(parts[1] || "0", 10) || 0;
    ss = parseInt(parts[2] || "0", 10) || 0;
  }

  return new Date(y, m - 1, d, hh, mm, ss, 0);
}

function getDescricaoReservaPorData(dataISO, horaStr) {
  const dtReserva = parseDataHoraReservaToDate(dataISO, horaStr);

  // fallback seguro
  if (!dtReserva) {
    return "Imprevistos acontecem? Para cancelar ou reagendar, fale diretamente com o estabelecimento.";
  }

  const agora = new Date();
  const isPassado = dtReserva.getTime() < agora.getTime();

  return isPassado
    ? "Agendamento finalizado. Para novas reservas, inicie uma nova conversa."
    : "Imprevistos acontecem? Para cancelar ou reagendar, fale diretamente com o estabelecimento.";
}



// -----------------------------------------
// Helper: monta o "nome" dinâmico da quadra
// (TIPO + MATERIAL + MODALIDADE)
// -----------------------------------------
function buildNomeQuadraDinamico(quadraLike) {
  if (!quadraLike || typeof quadraLike !== "object") {
    return "QUADRA SEM DEFINIÇÃO";
  }

  const partes = [
    quadraLike.tipo || "",
    quadraLike.material || "",
    quadraLike.modalidade || ""
  ]
    .map((s) => String(s).trim().toUpperCase())
    .filter((s) => s.length > 0);

  if (partes.length === 0) {
    return "QUADRA SEM DEFINIÇÃO";
  }

  return partes.join(" ");
}
// -----------------------------------------
// SESSÃO SIMPLES POR CONTATO (V2.0)
// Regra nova: 1 número = 1 complexo
// Não existe mais LISTANDO_COMPLEXOS
// -----------------------------------------
const sessions = {}; // chave = waId

function getSession(waId) {
  if (!waId) {
    return {
      state: "IDLE",          // IDLE | LISTANDO_QUADRAS | MOSTRANDO_QUADRA | AGUARDANDO_CPF_MEUS_AGENDAMENTOS
      quadrasList: [],
      empresaSelecionada: null
    };
  }

  if (!sessions[waId]) {
    sessions[waId] = {
      state: "IDLE",
      quadrasList: [],
      empresaSelecionada: null
    };
  }

  return sessions[waId];
}

function resetSessionNavigation(session) {
  if (!session) return;
  session.state = "IDLE";
  session.quadrasList = [];
  session.empresaSelecionada = null;
}

// -----------------------------------------
// Lista as quadras do complexo já resolvido pelo phone_number_id
// -----------------------------------------
async function sendQuadrasDoComplexo(waId, empresa) {
  const session = getSession(waId);

  if (!empresa || !empresa.id) {
    await callWhatsAppAPI(
      buildTextMessage(
        waId,
        "Não consegui identificar o complexo deste número. Digite *menu* para voltar ao início."
      )
    );
    return;
  }

  const { data, error } = await supabase
    .from("quadras")
    .select(`
      id,
      tipo,
      material,
      modalidade,
      informacoes,
      aviso,
      url_imagem_header,
      url_imagem_2,
      url_imagem_3,
      gestor_id,
      empresa_id,
      status
    `)
    .eq("empresa_id", empresa.id)
    .eq("status", "ativa")
    .order("tipo", { ascending: true })
    .order("material", { ascending: true })
    .order("modalidade", { ascending: true });

  if (error) {
    console.error("[SUPABASE] Erro ao buscar quadras do complexo:", error);
    await callWhatsAppAPI(
      buildTextMessage(
        waId,
        "Não consegui carregar as quadras desse complexo agora. Tente novamente em instantes."
      )
    );
    return;
  }

  if (!data || data.length === 0) {
    await callWhatsAppAPI(
      buildTextMessage(
        waId,
        "Ainda não temos quadras cadastradas para esse complexo."
      )
    );
    return;
  }

  session.state = "LISTANDO_QUADRAS";
  session.empresaSelecionada = empresa;
  session.quadrasList = data;

  const linkSite = isValidHttpsUrl(empresa.link_site_ou_rede)
    ? empresa.link_site_ou_rede.trim()
    : "";

  const linkMaps = isValidHttpsUrl(empresa.link_google_maps)
    ? empresa.link_google_maps.trim()
    : "";

  let texto = `🏟️ *${empresa.nome || "Complexo"}*\n`;

  if (empresa.endereco_resumo) {
    texto += `📍 ${empresa.endereco_resumo}\n`;
  }

  if (linkSite) {
    texto += `🌐 Site/Redes: ${linkSite}\n`;
  }

  if (linkMaps) {
    texto += `🗺️ Maps: ${linkMaps}\n`;
  }

  texto += "\n*Escolha uma quadra:*\n\n";

  data.forEach((q, idx) => {
    const idxHumano = idx + 1;
    const tituloQuadra = buildNomeQuadraDinamico(q);
    texto += `${idxHumano} - ${tituloQuadra}\n`;
  });

  texto += "\nDigite o número da quadra ou *menu* para voltar ao início.";

  await callWhatsAppAPI(buildTextMessage(waId, texto));
}
// -----------------------------------------
// 3º nível: detalhes da quadra + fotos + botões
// -----------------------------------------
async function sendQuadraDetailsWithPhoto(waId, quadra) {
  const session = getSession(waId);
  session.state = "MOSTRANDO_QUADRA";

  // 1. Dados do COMPLEXO (vem da sessão)
  const empresa = session.empresaSelecionada || {};

  const nomeComplexo =
    (empresa && empresa.nome) ||
    quadra.nome_complexo ||
    "Complexo esportivo";

  // Endereço AGORA vem só da EMPRESA
  const enderecoComplexo =
    (empresa && empresa.endereco_resumo) ||
    "Endereço não informado. Consulte o gestor do complexo.";

  // 2. Nome da quadra: TIPO + MATERIAL + MODALIDADE (SEM fallback para quadra.nome de banco)
  const nomeQuadraLinha = buildNomeQuadraDinamico(quadra);

  // 3. Informações e aviso da quadra (continuam na TABELA QUADRAS)
  const informacoes = quadra.informacoes || "";
  const avisoExtra = quadra.aviso || "";

  // Links AGORA vêm da EMPRESA
  const rawLinkMaps = empresa.link_google_maps || "";
  const rawLinkSite = empresa.link_site_ou_rede || "";

  const linkMaps = isValidHttpsUrl(rawLinkMaps)
    ? rawLinkMaps.trim()
    : "";
  const linkSite = isValidHttpsUrl(rawLinkSite)
    ? rawLinkSite.trim()
    : "";

  // 4. Fotos: Header + Foto 2 + Foto 3
  const rawFotoPrincipal = quadra.url_imagem_header || quadra.foto || "";
  const rawFoto2 = quadra.url_imagem_2 || "";
  const rawFoto3 = quadra.url_imagem_3 || ""; // <--- Garanta que essa linha existe

  const fotoPrincipal = isValidHttpsUrl(rawFotoPrincipal)
    ? rawFotoPrincipal.trim()
    : "";

  // Adicione a rawFoto3 dentro dos colchetes [ ]
  const fotosExtras = [rawFoto2, rawFoto3] 
    .map((u) => (isValidHttpsUrl(u) ? u.trim() : ""))
    .filter((u) => u.length > 0);

  // 5. Texto principal (caption)
  const captionLines = [];

  // Linha 1: Nome do Complexo
  captionLines.push(`🏟️ *${nomeComplexo}*`);

  // Linha 2: Nome da quadra (tipo + material + modalidade)
  captionLines.push(`🥅 ${nomeQuadraLinha}`);

  // Linha 3: Endereço
  if (enderecoComplexo) captionLines.push(`📍 ${enderecoComplexo}`);

  // Informações da quadra
  if (informacoes) captionLines.push(`ℹ️ ${informacoes}`);

  // Aviso da QUADRA (ex: chuteira, descalço etc.)
  if (avisoExtra) captionLines.push(`⚠️ ${avisoExtra}`);

  // Links da EMPRESA
  if (linkSite) captionLines.push(`🌐 Site/Redes: ${linkSite}`);
  if (linkMaps) captionLines.push(`🗺️ Maps: ${linkMaps}`);

  captionLines.push("");
  captionLines.push(
    "Se decidir escolher essa quadra, *guarde esse nome*."
  );
  captionLines.push(
    "Ele será oferecido na próxima etapa de agendamento 😉"
  );

  if (!fotoPrincipal && fotosExtras.length === 0) {
    captionLines.push("");
    captionLines.push("📷 Fotos em breve ou não cadastradas.");
  } else if (!fotoPrincipal && fotosExtras.length > 0) {
    captionLines.push("");
    captionLines.push("📷 Confira algumas fotos dessa quadra abaixo.");
  }

  const caption = captionLines.join("\n");

  // 6. PRIMEIRO: card principal (foto ou texto)
  if (fotoPrincipal) {
    await callWhatsAppAPI({
      messaging_product: "whatsapp",
      to: waId,
      type: "image",
      image: {
        link: fotoPrincipal,
        caption
      }
    });
  } else {
    await callWhatsAppAPI(buildTextMessage(waId, caption));
  }

  // 7. SEGUNDO: fotos extras (apenas url_imagem_2 agora), sem legenda grande
  for (const foto of fotosExtras) {
    await callWhatsAppAPI({
      messaging_product: "whatsapp",
      to: waId,
      type: "image",
      image: {
        link: foto
      }
    });
  }

  // 8. TERCEIRO: card "O que você quer fazer agora?"
  await new Promise((resolve) => setTimeout(resolve, 1500)); // 1,5s

  const textoOQueFazer = await getMensagemWhatsapp({
    chave: "O_QUE_FAZER_AGORA",
    contexto: "whatsapp_card_opcoes",
    defaultText: "O que você quer fazer agora?",
    gestorId: quadra.gestor_id || null,
    quadraId: quadra.id || quadra.quadra_id || null
  });

  const botoesMsg = {
    messaging_product: "whatsapp",
    to: waId,
    type: "interactive",
    interactive: {
      type: "button",
      body: {
        text: textoOQueFazer
      },
      action: {
        buttons: [
          {
            type: "reply",
            reply: {
              id: "BTN_AGENDAR_QUADRA",
              title: "Agendar esta quadra"
            }
          },
          {
            type: "reply",
            reply: {
              id: "BTN_VER_OUTRA_QUADRA",
              title: "Ver outra quadra"
            }
          },
          {
            type: "reply",
            reply: {
              id: "BTN_MENU_PRINCIPAL",
              title: "Menu Principal"
            }
          }
        ]
      }
    }
  };

  await callWhatsAppAPI(botoesMsg);
}




// Helper para interpretar datas vindas do Flow
// Aceita: AAAA-MM-DD, DD/MM/AAAA
function parseDataAgendamentoBr(str) {
  if (!str) return null;
  const s = String(str).trim();

  const isoMatch = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoMatch) {
    const [, year, month, day] = isoMatch;
    const dt = new Date(Number(year), Number(month) - 1, Number(day));
    return isNaN(dt.getTime()) ? null : dt;
  }

  const brMatch = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (brMatch) {
    const [, dia, mes, ano] = brMatch;
    const dt = new Date(Number(ano), Number(mes) - 1, Number(dia));
    return isNaN(dt.getTime()) ? null : dt;
  }

  return null;
}

function formatDateISO(dateObj) {
  if (!(dateObj instanceof Date) || Number.isNaN(dateObj.getTime())) return null;
  return dateObj.toISOString().slice(0, 10);
}
// ===== BLOCO H - FLOW CRYPTO (decryptFlowRequest, encryptFlowResponse, buildFlowResponsePayload) =====
// -----------------------------------------
// 9. Helpers de criptografia para /flow-data
//     (implementação alinhada ao exemplo oficial da Meta)
// -----------------------------------------


/**
 * Função oficial de decrypt da Meta, adaptada:
 * - Lê encrypted_aes_key / encrypted_flow_data / initial_vector
 * - Descriptografa AES key com RSA-OAEP SHA-256
 * - Descriptografa payload com AES-128-GCM
 */
function decryptFlowRequest(body) {
  console.log(
    "[CRYPTO] decryptFlowRequest() raw body:",
    JSON.stringify(body, null, 2)
  );

  const { encrypted_aes_key, encrypted_flow_data, initial_vector } = body || {};

  if (!encrypted_aes_key || !encrypted_flow_data || !initial_vector) {
    const err = new Error(
      "Corpo criptografado inválido: campos encrypted_aes_key/encrypted_flow_data/initial_vector ausentes."
    );
    err.name = "DecryptInvalidBody";
    throw err;
  }

  // 1) Decrypt da AES key criada pelo cliente (igual ao exemplo da doc)
  let decryptedAesKey;
  try {
    decryptedAesKey = crypto.privateDecrypt(
      {
        key: crypto.createPrivateKey(PRIVATE_KEY),
        padding: crypto.constants.RSA_PKCS1_OAEP_PADDING,
        oaepHash: "sha256"
      },
      Buffer.from(encrypted_aes_key, "base64")
    );
  } catch (err) {
    console.error("[CRYPTO] Erro ao descriptografar AES key (RSA-OAEP-256):", err);
    // Esse erro é exatamente o 'oaep decoding error' que você viu
    err.name = "DecryptAESKeyError";
    throw err;
  }

  // 2) Decrypt do flow_data (AES-128-GCM) – exatamente como na doc
  const flowDataBuffer = Buffer.from(encrypted_flow_data, "base64");
  const initialVectorBuffer = Buffer.from(initial_vector, "base64");

  const TAG_LENGTH = 16;
  if (flowDataBuffer.length <= TAG_LENGTH) {
    const err = new Error("encrypted_flow_data muito curto para conter tag GCM.");
    err.name = "DecryptFlowDataError";
    throw err;
  }

  const encrypted_flow_data_body = flowDataBuffer.subarray(0, -TAG_LENGTH);
  const encrypted_flow_data_tag = flowDataBuffer.subarray(-TAG_LENGTH);

  const decipher = crypto.createDecipheriv(
    "aes-128-gcm",
    decryptedAesKey,
    initialVectorBuffer
  );
  decipher.setAuthTag(encrypted_flow_data_tag);

  let decryptedJSONString;
  try {
    decryptedJSONString = Buffer.concat([
      decipher.update(encrypted_flow_data_body),
      decipher.final()
    ]).toString("utf-8");
  } catch (err) {
    console.error("[CRYPTO] Erro ao descriptografar payload AES-GCM:", err);
    err.name = "DecryptFlowDataError";
    throw err;
  }

  let decryptedBody;
  try {
    decryptedBody = JSON.parse(decryptedJSONString);
  } catch (err) {
    console.error(
      "[CRYPTO] Payload descriptografado não é JSON válido:",
      decryptedJSONString
    );
    err.name = "DecryptJSONError";
    throw err;
  }

  console.log("[CRYPTO] Payload decriptado com sucesso.");

  return {
    decryptedBody,
    aesKeyBuffer: decryptedAesKey,
    initialVectorBuffer
  };
}

/**
 * Implementação oficial de encrypt da Meta:
 * - Usa a MESMA AES key recebida
 * - Usa IV invertido bit a bit
 * - AES-128-GCM
 * - Resposta: Base64 (string) em texto plano
 */
function encryptFlowResponse(responseObject, aesKeyBuffer, initialVectorBuffer) {
  // Flip no IV (igual à doc)
  const flipped_iv = [];
  for (const pair of initialVectorBuffer.entries()) {
    flipped_iv.push(~pair[1]);
  }

  const cipher = crypto.createCipheriv(
    "aes-128-gcm",
    aesKeyBuffer,
    Buffer.from(flipped_iv)
  );

  const encryptedBuffer = Buffer.concat([
    cipher.update(JSON.stringify(responseObject), "utf-8"),
    cipher.final(),
    cipher.getAuthTag()
  ]);

  const base64Response = encryptedBuffer.toString("base64");
  console.log("[CRYPTO] Resposta encryptada (Base64).");
  return base64Response;
}

function buildFlowResponsePayload(payloadReq, screen, dataForScreen) {
  return {
    screen: screen || payloadReq.screen || null,
    data: dataForScreen || {}
  };
}
// ==========================================================
// ARMAZENAMENTO TEMPORÁRIO DE QR CODES PIX EM MEMÓRIA
// ==========================================================

// Mapa em memória: cada qrId aponta para um Buffer da imagem
const qrCodeStore = new Map();

// Endpoint para servir o QR Code como imagem via URL temporária
// Ex.: http://localhost:3000/qr-temp/ALGUM_ID
app.get("/qr-temp/:id", (req, res) => {
  const { id } = req.params;
  const buffer = qrCodeStore.get(id);

  if (!buffer) {
    return res.status(404).send("QR Code expirado ou não encontrado.");
  }

  res.setHeader("Content-Type", "image/png");
  res.send(buffer);
});

// ==========================================================
// PROXY DE IMAGENS (CDN local pro WhatsApp Flow)
// ==========================================================
app.get("/img", async (req, res) => {
  try {
    const url = req.query.url;
    if (!url || !url.startsWith("https")) {
      return res.status(400).send("URL inválida");
    }

    const response = await fetch(url);
    if (!response.ok) {
      return res.status(404).send("Imagem não encontrada");
    }

    // Passa o header original ou força para jpeg
    res.set("Content-Type", response.headers.get("content-type") || "image/jpeg");
    const buffer = Buffer.from(await response.arrayBuffer());
    res.send(buffer);
  } catch (e) {
    console.error("Erro no proxy de imagem:", e.message);
    res.status(400).send("Erro ao carregar imagem");
  }
});
// ==========================================================
// WEBHOOK DO MERCADO PAGO (confirmação automática de pagamento)
// ==========================================================
app.post("/mp-webhook", async (req, res) => {
  try {
    console.log("[MP WEBHOOK] body recebido:", JSON.stringify(req.body, null, 2));
    console.log("[MP WEBHOOK] query recebida:", JSON.stringify(req.query || {}, null, 2));

    const body = req.body || {};
    const type = (body.type || req.query.type || req.query.topic || "")
      .toString()
      .toLowerCase();
    const action = (body.action || "").toString().toLowerCase();

    const paymentId =
      body?.data?.id ||
      body?.data?.["id"] ||
      body?.id ||
      req.query?.data_id ||
      req.query?.["data.id"] ||
      req.query?.id ||
      null;

    const isPaymentEvent =
      type === "payment" ||
      type === "payments" ||
      action.includes("payment") ||
      req.query?.topic === "payment" ||
      req.query?.type === "payment";

    if (!isPaymentEvent || !paymentId) {
      console.log("[MP WEBHOOK] Evento ignorado (não é payment ou sem paymentId).", {
        type,
        action,
        paymentId,
      });
      return res.sendStatus(200);
    }

    // 1) Busca pagamento completo no MP
    const payment = await mpPayment.get({ id: paymentId });
    const p = payment?.response || payment;

    console.log("[MP WEBHOOK] Pagamento recuperado:", {
      id: p?.id,
      status: p?.status,
      status_detail: p?.status_detail,
    });

    if (String(p?.status || "").toLowerCase() !== "approved") {
      console.log("[MP WEBHOOK] Pagamento ainda não aprovado. Status:", p?.status);
      return res.sendStatus(200);
    }

    // 2) Atualiza reserva para paid + pago_via_pix (idempotente)
    const { data: reservaAtualizada, error: updErr } = await supabase
      .from("reservas")
      .update({
        status: "paid",
        pago_via_pix: true, // ✅ importante pro seu financeiro bater certinho
        updated_at: new Date().toISOString(),
      })
      .eq("id_transacao_pix", String(p.id))
      .neq("status", "paid")
      .select(
        `
        id,
        phone,
        data,
        hora,
        preco_total,
        quadras (
          id,
          tipo,
          material,
          modalidade,
          gestor_id,
          empresa_id,
          taxa_plataforma_override
        )
        `
      )
      .maybeSingle();

    if (updErr) {
      console.error("[MP WEBHOOK] Erro ao atualizar reserva no Supabase:", updErr);
      return res.sendStatus(200);
    }

    if (!reservaAtualizada) {
      console.log(
        "[MP WEBHOOK] Reserva não atualizada (não encontrada OU já estava paid) para id_transacao_pix =",
        String(p.id)
      );
      return res.sendStatus(200);
    }

    // 2.1) Registra/atualiza em pagamentos (regra nova: PIX = 5%)
try {
  const round2 = (v) =>
    Math.round((Number(v || 0) + Number.EPSILON) * 100) / 100;

  const total = Number(reservaAtualizada.preco_total || 0);
  const taxaValor = round2(total * 0.05);
  const liquido = round2(total - taxaValor);

  const mpQr = p?.point_of_interaction?.transaction_data?.qr_code || null;
  const mpPayload =
    p?.point_of_interaction?.transaction_data?.qr_code_base64 || null;

  const payloadPagamento = {
    reserva_id: reservaAtualizada.id,
    valor_total: total,
    taxa_plataforma: taxaValor,
    valor_liquido_gestor: liquido,
    status: "paid",
    meio_pagamento: "pix",
    mp_payment_id: String(p.id),
    mp_qr_code: mpQr,
    mp_payload: mpPayload,
    tipo_taxa: "pix_5",
    referencia_reserva_origem: "whatsapp",
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  const { data: pagUpsert, error: upsertErr } = await supabase
    .from("pagamentos")
    .upsert([payloadPagamento], { onConflict: "mp_payment_id" })
    .select("id, mp_payment_id, reserva_id")
    .maybeSingle();

  if (upsertErr) {
    console.error("[MP WEBHOOK] Erro ao upsert em pagamentos:", upsertErr);
  } else {
    console.log(
      "[MP WEBHOOK] Pagamento registrado/atualizado em pagamentos:",
      pagUpsert
    );
  }
} catch (e) {
  console.error("[MP WEBHOOK] Falha inesperada ao registrar pagamentos:", e);
}

    // 3) WhatsApp confirmação
    const telefone = reservaAtualizada.phone;
    const nomeQuadra = buildNomeQuadraDinamico(reservaAtualizada.quadras || null);
    const dataReserva = reservaAtualizada.data;
    const horaReserva = reservaAtualizada.hora;

    if (telefone) {
      const msgConfirmacao =
        `✅ *Pagamento confirmado!*\n\n` +
        `Sua reserva foi aprovada com sucesso.\n\n` +
        `Quadra: ${nomeQuadra}\n` +
        `Data: ${dataReserva}\n` +
        `Hora: ${horaReserva}\n\n` +
        `Obrigado por usar o VaiTerPlay!`;

      await callWhatsAppAPI(buildTextMessage(telefone, msgConfirmacao));
    } else {
      console.warn("[MP WEBHOOK] Reserva atualizada, mas sem telefone cadastrado:", reservaAtualizada);
    }

    return res.sendStatus(200);
  } catch (err) {
    console.error("[MP WEBHOOK] Erro ao processar webhook do Mercado Pago:", err);
    return res.sendStatus(200);
  }
});
function extrairFlowTokenAgendamento(decryptedBody = {}) {
  const dataIn = decryptedBody?.data || {};
  const payloadIn = decryptedBody?.payload || {};
  const screenState = decryptedBody?.screen_state || {};

  const candidatos = [
    decryptedBody?.flow_token,
    dataIn?.flow_token,
    payloadIn?.flow_token,
    screenState?.QUADRA_SELECT_SCREEN?.data?.flow_token,
    screenState?.QUADRA_DETAIL_SCREEN?.data?.flow_token,
    screenState?.DATE_TIME_SCREEN?.data?.flow_token,
    screenState?.CADASTRO_SCREEN?.data?.flow_token,
    screenState?.RESUMO_RESERVA?.data?.flow_token,
    screenState?.REVIEW_SCREEN?.data?.flow_token,
  ].filter(Boolean);

  return candidatos[0] || null;
}

function extrairEmpresaIdDoFlowToken(flowToken) {
  const raw = String(flowToken || "").trim();
  const prefix = "vtp_flow_";

  if (!raw.startsWith(prefix)) return null;

  return raw.slice(prefix.length).trim() || null;
}

function normalizarScreenFlow(screenRaw, action) {
  if (screenRaw && typeof screenRaw === "object") {
    return screenRaw.id || screenRaw.name || null;
  }

  if (screenRaw) return screenRaw;

  if (action === "INIT") return "QUADRA_SELECT_SCREEN";

  return null;
}

function horaCurtaFlow(valor) {
  return String(valor || "").slice(0, 5);
}

function horaCheiaFlow(valor) {
  const hhmm = horaCurtaFlow(valor);
  return /^\d{2}:\d{2}$/.test(hhmm) && hhmm.endsWith(":00");
}

function horaParaMinutosFlow(valor) {
  const hhmm = horaCurtaFlow(valor);
  if (!/^\d{2}:\d{2}$/.test(hhmm)) return null;
  const [h, m] = hhmm.split(":").map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return null;
  return h * 60 + m;
}

function round2Flow(v) {
  return Math.round((Number(v || 0) + Number.EPSILON) * 100) / 100;
}

function formatMoneyBRFlow(v) {
  return `R$ ${Number(v || 0).toFixed(2).replace(".", ",")}`;
}

function normalizarArrayHorariosFlow(input) {
  let arr = [];

  if (Array.isArray(input)) {
    arr = input;
  } else if (typeof input === "string" && input.trim()) {
    arr = [input.trim()];
  }

  const unicos = [...new Set(
    arr
      .map((h) => horaCurtaFlow(h))
      .filter((h) => /^\d{2}:\d{2}$/.test(h))
      .filter((h) => horaCheiaFlow(h))
  )];

  return unicos.sort((a, b) => a.localeCompare(b));
}

function slotBateBloqueioFlow(horaInicioSlot, bloqueios = []) {
  const slotMin = horaParaMinutosFlow(horaInicioSlot);
  if (slotMin === null) return false;

  for (const bloqueio of bloqueios || []) {
    const ini = bloqueio?.hora_inicio ? horaParaMinutosFlow(bloqueio.hora_inicio) : 0;
    const fim = bloqueio?.hora_fim ? horaParaMinutosFlow(bloqueio.hora_fim) : 24 * 60;

    if (ini === null || fim === null) continue;

    if (slotMin >= ini && slotMin < fim) {
      return true;
    }
  }

  return false;
}

async function carregarEmpresaFlowV2(empresaId) {
  const { data, error } = await supabase
    .from("empresas")
    .select(`
      id,
      nome,
      ativo,
      endereco_resumo,
      descricao_complexo,
      link_google_maps,
      link_site_ou_rede
    `)
    .eq("id", empresaId)
    .eq("ativo", true)
    .maybeSingle();

  if (error) throw error;
  return data || null;
}

async function carregarQuadrasFlowV2(empresaId) {
  const { data, error } = await supabase
    .from("quadras")
    .select(`
      id,
      tipo,
      material,
      modalidade,
      informacoes,
      aviso,
      empresa_id,
      status
    `)
    .eq("empresa_id", empresaId)
    .eq("status", "ativa")
    .order("tipo", { ascending: true })
    .order("material", { ascending: true })
    .order("modalidade", { ascending: true });

  if (error) throw error;
  return data || [];
}

async function carregarQuadraFlowV2(empresaId, quadraId) {
  const { data, error } = await supabase
    .from("quadras")
    .select(`
      id,
      tipo,
      material,
      modalidade,
      informacoes,
      aviso,
      empresa_id,
      status
    `)
    .eq("id", quadraId)
    .eq("empresa_id", empresaId)
    .eq("status", "ativa")
    .maybeSingle();

  if (error) throw error;
  return data || null;
}

async function carregarRegrasDaDataFlowV2(quadraId, dataISO) {
  const dataObj = parseDataAgendamentoBr(dataISO);
  if (!dataObj) return [];

  const diaSemana = dataObj.getDay();

  const { data, error } = await supabase
    .from("regras_horarios")
    .select(`
      id,
      id_quadra,
      dia_da_semana,
      hora_inicio,
      hora_fim,
      valor
    `)
    .eq("id_quadra", quadraId)
    .eq("dia_da_semana", diaSemana)
    .order("hora_inicio", { ascending: true });

  if (error) throw error;
  return data || [];
}

async function carregarHorariosDisponiveisFlowV2({ quadraId, dataISO }) {
  const regras = await carregarRegrasDaDataFlowV2(quadraId, dataISO);

  const { data: reservas, error: reservasError } = await supabase
    .from("reservas")
    .select("id, hora, status")
    .eq("quadra_id", quadraId)
    .eq("data", dataISO)
    .in("status", ["pending", "paid", "pendente", "pago"]);

  if (reservasError) throw reservasError;

  const { data: bloqueios, error: bloqueiosError } = await supabase
    .from("bloqueios_quadra")
    .select("id, data, hora_inicio, hora_fim")
    .eq("quadra_id", quadraId)
    .eq("data", dataISO);

  if (bloqueiosError) throw bloqueiosError;

  const horasOcupadas = new Set(
    (reservas || []).map((r) => horaCurtaFlow(r.hora)).filter(Boolean)
  );

  const opcoes = (regras || [])
    .filter((r) => horaCheiaFlow(r.hora_inicio))
    .filter((r) => !horasOcupadas.has(horaCurtaFlow(r.hora_inicio)))
    .filter((r) => !slotBateBloqueioFlow(r.hora_inicio, bloqueios || []))
    .map((r) => ({
      id: horaCurtaFlow(r.hora_inicio), // multi-horário envia HH:MM
      title: `${horaCurtaFlow(r.hora_inicio)} - ${horaCurtaFlow(r.hora_fim)}`,
      description: formatMoneyBRFlow(r.valor),
    }));

  return {
    regras,
    opcoes,
  };
}

function montarResumoFlowV2({
  regras,
  horariosSelecionados,
  quadra,
  empresa,
  dataAgendamento,
  nomeCompleto = "",
  cpf = "",
}) {
  const regrasMap = new Map(
    (regras || []).map((r) => [horaCurtaFlow(r.hora_inicio), r])
  );

  const regrasSelecionadas = horariosSelecionados
    .map((h) => regrasMap.get(horaCurtaFlow(h)))
    .filter(Boolean);

  if (!regrasSelecionadas.length) {
    throw new Error("Nenhum horário válido foi selecionado.");
  }

  const valores = regrasSelecionadas.map((r) => Number(r.valor || 0));
  const valorUnitarioBase = Number(valores[0] || 0);
  const todosMesmoValor = valores.every((v) => Number(v) === valorUnitarioBase);

  const valorTotal = todosMesmoValor
    ? round2Flow(valorUnitarioBase * regrasSelecionadas.length)
    : round2Flow(valores.reduce((acc, v) => acc + Number(v || 0), 0));

  return {
    empresa_id: String(empresa.id),
    quadra_id: String(quadra.id),
    data_agendamento: String(dataAgendamento),
    horarios: horariosSelecionados,
    quantidade_horarios: regrasSelecionadas.length,
    valor_unitario: valorUnitarioBase,
    valor_total: valorTotal,
    titulo_complexo: empresa.nome || "Complexo",
    quadra_nome: buildNomeQuadraDinamico(quadra),
    resumo_horarios: horariosSelecionados.join(", "),
    nome_completo: nomeCompleto || "",
    cpf: cpf || "",
  };
}
function normalizarFormaPagamentoFlow(valor) {
  const v = String(valor || "").trim().toLowerCase();
  return v === "local" ? "local" : "pix";
}
app.post("/flow-data", async (req, res) => {
  console.log("[FLOW DATA V2] body recebido (bruto):", JSON.stringify(req.body, null, 2));

  const body = req.body || {};

  if (!body || Object.keys(body).length === 0) {
    return res.status(200).json({ data: { status: "active" } });
  }

  if (
    body.action === "ping" &&
    body.version === "3.0" &&
    !body.encrypted_aes_key &&
    !body.encrypted_flow_data
  ) {
    return res.status(200).json({ data: { status: "active" } });
  }

  if (
    body.data &&
    body.data.error &&
    !body.encrypted_aes_key &&
    !body.encrypted_flow_data
  ) {
    return res.status(200).json({ data: { acknowledged: true } });
  }

  let decryptedBody;
  let aesKeyBuffer;
  let initialVectorBuffer;

  try {
    const decryptResult = decryptFlowRequest(body);
    decryptedBody = decryptResult.decryptedBody;
    aesKeyBuffer = decryptResult.aesKeyBuffer;
    initialVectorBuffer = decryptResult.initialVectorBuffer;
  } catch (err) {
    console.error("[FLOW DATA V2] ERRO ao descriptografar payload:", err);
    return res.status(400).json({
      ok: false,
      error: "Erro ao descriptografar payload do Flow."
    });
  }

  const action = decryptedBody?.action;
  const dataIn = decryptedBody?.data || {};
  const payloadIn = decryptedBody?.payload || {};
  const screenState = decryptedBody?.screen_state || {};
  const version = decryptedBody?.version || "3.0";
  const currentScreen = normalizarScreenFlow(decryptedBody?.screen, action);
  const flowToken = extrairFlowTokenAgendamento(decryptedBody);
  const empresaId = extrairEmpresaIdDoFlowToken(flowToken);
  const formaPagamentoIn = normalizarFormaPagamentoFlow(
  dataIn.forma_pagamento ||
    payloadIn.forma_pagamento ||
    screenState?.RESUMO_RESERVA?.data?.forma_pagamento ||
    screenState?.REVIEW_SCREEN?.data?.forma_pagamento ||
    screenState?.CADASTRO_SCREEN?.data?.forma_pagamento ||
    screenState?.DATE_TIME_SCREEN?.data?.forma_pagamento ||
    "pix"
);

  console.log("[FLOW DATA V2] payload decriptado =", decryptedBody);
  console.log("[FLOW DATA V2] action =", action, "| currentScreen =", currentScreen, "| empresaId =", empresaId);

  if (action === "ping") {
    const encryptedResponsePing = encryptFlowResponse(
      { data: { status: "active" } },
      aesKeyBuffer,
      initialVectorBuffer
    );
    return res.status(200).type("text/plain").send(encryptedResponsePing);
  }

  if (!["INIT", "BACK", "data_exchange"].includes(action)) {
    const encryptedInvalid = encryptFlowResponse(
      {
        version,
        screen: currentScreen || "QUADRA_SELECT_SCREEN",
        data: {
          error_message: `Ação não suportada: ${action}`
        }
      },
      aesKeyBuffer,
      initialVectorBuffer
    );
    return res.status(200).type("text/plain").send(encryptedInvalid);
  }

  let responsePayload = null;

  try {
    if (!empresaId) {
      responsePayload = {
        version,
        screen: currentScreen || "QUADRA_SELECT_SCREEN",
        data: {
          error_message: "Não foi possível identificar o complexo deste número. Abra o agendamento novamente pelo WhatsApp."
        }
      };
    } else {
      const empresa = await carregarEmpresaFlowV2(empresaId);

      if (!empresa) {
        responsePayload = {
          version,
          screen: currentScreen || "QUADRA_SELECT_SCREEN",
          data: {
            error_message: "Este complexo não está ativo ou não foi encontrado."
          }
        };
      }

      // =====================================================
      // TELA 1 — QUADRA_SELECT_SCREEN
      // =====================================================
      else if (currentScreen === "QUADRA_SELECT_SCREEN") {
        if (action === "INIT" || action === "BACK") {
          const quadras = await carregarQuadrasFlowV2(empresa.id);

          responsePayload = {
            version,
            screen: "QUADRA_SELECT_SCREEN",
            data: {
              flow_token: flowToken,
              empresa_id: String(empresa.id),
              titulo: empresa.nome || "Escolha uma quadra",
              descricao: empresa.descricao_complexo || "",
              quadras: quadras.map((q) => ({
                id: String(q.id),
                title: buildNomeQuadraDinamico(q),
                description: q.informacoes || ""
              }))
            }
          };
        } else {
          const quadraId =
            dataIn.quadra_id ||
            payloadIn.quadra_id ||
            screenState?.QUADRA_SELECT_SCREEN?.data?.quadra_id ||
            null;

          if (!quadraId) {
            responsePayload = {
              version,
              screen: "QUADRA_SELECT_SCREEN",
              data: {
                flow_token: flowToken,
                empresa_id: String(empresa.id),
                error_message: "Selecione uma quadra para continuar."
              }
            };
          } else {
            const quadra = await carregarQuadraFlowV2(empresa.id, quadraId);

            if (!quadra) {
              responsePayload = {
                version,
                screen: "QUADRA_SELECT_SCREEN",
                data: {
                  flow_token: flowToken,
                  empresa_id: String(empresa.id),
                  error_message: "A quadra escolhida não pertence a este complexo."
                }
              };
            } else {
              responsePayload = {
                version,
                screen: "QUADRA_DETAIL_SCREEN",
                data: {
                  flow_token: flowToken,
                  empresa_id: String(empresa.id),
                  quadra_id: String(quadra.id),
                  titulo: empresa.nome || "Complexo",
                  quadra: {
                    id: String(quadra.id),
                    nome: buildNomeQuadraDinamico(quadra),
                    aviso: quadra.aviso || "",
                    endereco: empresa.endereco_resumo || "",
                    foto: "",
                    link_google_maps: empresa.link_google_maps || "",
                    link_site_ou_rede: empresa.link_site_ou_rede || ""
                  }
                }
              };
            }
          }
        }
      }

      // =====================================================
      // TELA 2 — QUADRA_DETAIL_SCREEN
      // =====================================================
      else if (currentScreen === "QUADRA_DETAIL_SCREEN") {
        const quadraId =
          dataIn.quadra_id ||
          payloadIn.quadra_id ||
          screenState?.QUADRA_DETAIL_SCREEN?.data?.quadra_id ||
          screenState?.QUADRA_SELECT_SCREEN?.data?.quadra_id ||
          null;

        responsePayload = {
          version,
          screen: "DATE_TIME_SCREEN",
          data: {
            flow_token: flowToken,
            empresa_id: String(empresa.id),
            quadra_id: quadraId ? String(quadraId) : "",
            data_agendamento: "",
            forma_pagamento: formaPagamentoIn,
            horarios: [
              {
                id: "__SELECIONE_DATA__",
                title: "Selecione uma data",
                description: "Depois toque em Buscar horários"
              }
            ],
            error_message: ""
          }
        };
      }

      // =====================================================
      // TELA 3 — DATE_TIME_SCREEN (multi-horário)
      // =====================================================
      else if (currentScreen === "DATE_TIME_SCREEN") {
        const quadraId =
          dataIn.quadra_id ||
          payloadIn.quadra_id ||
          screenState?.DATE_TIME_SCREEN?.data?.quadra_id ||
          screenState?.QUADRA_DETAIL_SCREEN?.data?.quadra_id ||
          null;

        const dataAgendamento =
          dataIn.data_agendamento ||
          payloadIn.data_agendamento ||
          screenState?.DATE_TIME_SCREEN?.data?.data_agendamento ||
          "";

        const horariosSelecionados = normalizarArrayHorariosFlow(
          dataIn.horarios ||
          payloadIn.horarios ||
          dataIn.horarios_selecionados ||
          payloadIn.horarios_selecionados ||
          screenState?.DATE_TIME_SCREEN?.data?.horarios ||
          []
        );

        if (!quadraId) {
          responsePayload = {
            version,
            screen: "DATE_TIME_SCREEN",
            data: {
              flow_token: flowToken,
              empresa_id: String(empresa.id),
              forma_pagamento: formaPagamentoIn,
              error_message: "Não foi possível identificar a quadra selecionada."
            }
          };
        } else if (action === "data_exchange" && dataAgendamento && horariosSelecionados.length === 0) {
          const { opcoes } = await carregarHorariosDisponiveisFlowV2({
            quadraId,
            dataISO: dataAgendamento
          });

          responsePayload = {
            version,
            screen: "DATE_TIME_SCREEN",
            data: {
              flow_token: flowToken,
              empresa_id: String(empresa.id),
              quadra_id: String(quadraId),
              data_agendamento: String(dataAgendamento),
              forma_pagamento: formaPagamentoIn,
              horarios: opcoes.length > 0
                ? opcoes
                : [
                    {
                      id: "__SEM_HORARIOS__",
                      title: "Sem horários disponíveis",
                      description: "Escolha outra data no calendário"
                    }
                  ],
              error_message: opcoes.length > 0
                ? ""
                : "Não há horários disponíveis para esta data."
            }
          };
        } else if (action === "data_exchange" && dataAgendamento && horariosSelecionados.length > 0) {
          const quadra = await carregarQuadraFlowV2(empresa.id, quadraId);
          const { regras, opcoes } = await carregarHorariosDisponiveisFlowV2({
            quadraId,
            dataISO: dataAgendamento
          });

          const setDisponiveis = new Set((opcoes || []).map((o) => String(o.id)));
          const horariosInvalidos = horariosSelecionados.filter((h) => !setDisponiveis.has(h));

          if (!quadra || horariosInvalidos.length > 0) {
            responsePayload = {
              version,
              screen: "DATE_TIME_SCREEN",
              data: {
                flow_token: flowToken,
                empresa_id: String(empresa.id),
                quadra_id: String(quadraId),
                data_agendamento: String(dataAgendamento),
                horarios: opcoes,
                error_message: "Um ou mais horários selecionados não estão mais disponíveis. Atualize a lista e tente novamente."
              }
            };
          } else {
            const resumo = montarResumoFlowV2({
              regras,
              horariosSelecionados,
              quadra,
              empresa,
              dataAgendamento
            });

            responsePayload = {
  version,
  screen: "CADASTRO_SCREEN",
  data: {
    flow_token: flowToken,
    ...resumo,
    forma_pagamento: formaPagamentoIn
  }
};
          }
        } else {
          responsePayload = {
            version,
            screen: "DATE_TIME_SCREEN",
            data: {
              flow_token: flowToken,
              empresa_id: String(empresa.id),
              quadra_id: quadraId ? String(quadraId) : "",
              data_agendamento: dataAgendamento || "",
              forma_pagamento: formaPagamentoIn,
              horarios: [
                {
                  id: "__SELECIONE_DATA__",
                  title: "Selecione uma data",
                  description: "Depois toque em Buscar horários"
                }
              ],
              error_message: ""
            }
          };
        }
      }

      // =====================================================
      // TELA 4 — CADASTRO_SCREEN
      // =====================================================
      else if (currentScreen === "CADASTRO_SCREEN") {
        const quadraId =
          dataIn.quadra_id ||
          payloadIn.quadra_id ||
          screenState?.CADASTRO_SCREEN?.data?.quadra_id ||
          screenState?.DATE_TIME_SCREEN?.data?.quadra_id ||
          null;

        const dataAgendamento =
          dataIn.data_agendamento ||
          payloadIn.data_agendamento ||
          screenState?.CADASTRO_SCREEN?.data?.data_agendamento ||
          screenState?.DATE_TIME_SCREEN?.data?.data_agendamento ||
          "";

        const horariosSelecionados = normalizarArrayHorariosFlow(
          dataIn.horarios ||
          payloadIn.horarios ||
          screenState?.CADASTRO_SCREEN?.data?.horarios ||
          screenState?.DATE_TIME_SCREEN?.data?.horarios ||
          []
        );

        const nomeCompleto =
          dataIn.nome_completo ||
          payloadIn.nome_completo ||
          screenState?.CADASTRO_SCREEN?.data?.nome_completo ||
          "";

        const cpf =
          dataIn.cpf ||
          payloadIn.cpf ||
          screenState?.CADASTRO_SCREEN?.data?.cpf ||
          "";

        const quadra = quadraId
          ? await carregarQuadraFlowV2(empresa.id, quadraId)
          : null;

        const { regras, opcoes } =
          quadraId && dataAgendamento
            ? await carregarHorariosDisponiveisFlowV2({
                quadraId,
                dataISO: dataAgendamento
              })
            : { regras: [], opcoes: [] };

        const setDisponiveis = new Set((opcoes || []).map((o) => String(o.id)));
        const horariosInvalidos = horariosSelecionados.filter((h) => !setDisponiveis.has(h));

        if (!quadra || !dataAgendamento || !horariosSelecionados.length || !nomeCompleto || !cpf || horariosInvalidos.length > 0) {
          responsePayload = {
            version,
            screen: "CADASTRO_SCREEN",
            data: {
              flow_token: flowToken,
              empresa_id: String(empresa.id),
              quadra_id: quadraId ? String(quadraId) : "",
              data_agendamento: dataAgendamento || "",
              horarios: horariosSelecionados,
              nome_completo: nomeCompleto || "",
              cpf: cpf || "",
              forma_pagamento: formaPagamentoIn,
              error_message: "Preencha os dados obrigatórios e confirme horários válidos."
            }
          };
        } else {
          const resumo = montarResumoFlowV2({
            regras,
            horariosSelecionados,
            quadra,
            empresa,
            dataAgendamento,
            nomeCompleto,
            cpf
          });

          responsePayload = {
  version,
  screen: "RESUMO_RESERVA",
  data: {
    flow_token: flowToken,
    ...resumo,
    forma_pagamento: formaPagamentoIn
  }
};
        }
      }

      // =====================================================
      // TELA 5 — RESUMO_RESERVA / REVIEW_SCREEN
      // =====================================================
      else if (currentScreen === "RESUMO_RESERVA" || currentScreen === "REVIEW_SCREEN") {
        const quadraId =
          dataIn.quadra_id ||
          payloadIn.quadra_id ||
          screenState?.RESUMO_RESERVA?.data?.quadra_id ||
          screenState?.REVIEW_SCREEN?.data?.quadra_id ||
          screenState?.CADASTRO_SCREEN?.data?.quadra_id ||
          null;

        const dataAgendamento =
          dataIn.data_agendamento ||
          payloadIn.data_agendamento ||
          screenState?.RESUMO_RESERVA?.data?.data_agendamento ||
          screenState?.REVIEW_SCREEN?.data?.data_agendamento ||
          screenState?.CADASTRO_SCREEN?.data?.data_agendamento ||
          "";

        const horariosSelecionados = normalizarArrayHorariosFlow(
          dataIn.horarios ||
          payloadIn.horarios ||
          screenState?.RESUMO_RESERVA?.data?.horarios ||
          screenState?.REVIEW_SCREEN?.data?.horarios ||
          screenState?.CADASTRO_SCREEN?.data?.horarios ||
          []
        );

        const nomeCompleto =
          dataIn.nome_completo ||
          payloadIn.nome_completo ||
          screenState?.RESUMO_RESERVA?.data?.nome_completo ||
          screenState?.REVIEW_SCREEN?.data?.nome_completo ||
          screenState?.CADASTRO_SCREEN?.data?.nome_completo ||
          "";

        const cpf =
          dataIn.cpf ||
          payloadIn.cpf ||
          screenState?.RESUMO_RESERVA?.data?.cpf ||
          screenState?.REVIEW_SCREEN?.data?.cpf ||
          screenState?.CADASTRO_SCREEN?.data?.cpf ||
          "";

        const quadra = quadraId
          ? await carregarQuadraFlowV2(empresa.id, quadraId)
          : null;

        const { regras } =
          quadraId && dataAgendamento
            ? await carregarHorariosDisponiveisFlowV2({
                quadraId,
                dataISO: dataAgendamento
              })
            : { regras: [] };

        if (!quadra || !dataAgendamento || !horariosSelecionados.length) {
          responsePayload = {
            version,
            screen: "RESUMO_RESERVA",
            data: {
              flow_token: flowToken,
              empresa_id: String(empresa.id),
              forma_pagamento: formaPagamentoIn,
              error_message: "Resumo inválido. Volte e selecione os horários novamente."
            }
          };
        } else {
          const resumo = montarResumoFlowV2({
            regras,
            horariosSelecionados,
            quadra,
            empresa,
            dataAgendamento,
            nomeCompleto,
            cpf
          });

          responsePayload = {
  version,
  screen: "RESUMO_RESERVA",
  data: {
    flow_token: flowToken,
    ...resumo,
    forma_pagamento: formaPagamentoIn
  }
};
        }
      }

      // =====================================================
      // FALLBACK
      // =====================================================
      else {
        const quadras = await carregarQuadrasFlowV2(empresa.id);

        responsePayload = {
          version,
          screen: "QUADRA_SELECT_SCREEN",
          data: {
            flow_token: flowToken,
            empresa_id: String(empresa.id),
            titulo: empresa.nome || "Escolha uma quadra",
            descricao: empresa.descricao_complexo || "",
            quadras: quadras.map((q) => ({
              id: String(q.id),
              title: buildNomeQuadraDinamico(q),
              description: q.informacoes || ""
            }))
          }
        };
      }
    }
  } catch (err) {
    console.error("[FLOW DATA V2] ERRO interno no roteamento:", err);

    responsePayload = {
      version,
      screen: currentScreen || "QUADRA_SELECT_SCREEN",
      data: {
        error_message: "Erro interno ao processar o fluxo. Tente novamente em alguns instantes."
      }
    };
  }

  const encryptedResponse = encryptFlowResponse(
    responsePayload,
    aesKeyBuffer,
    initialVectorBuffer
  );

  return res.status(200).type("text/plain").send(encryptedResponse);
});
// =========================================
// V2.0 FINAL — Sessões simples do bot
// =========================================
const userSessions = Object.create(null);

function getUserSession(waId, empresaId = null) {
  if (!userSessions[waId]) {
    userSessions[waId] = {
      state: "MENU", // MENU | AGUARDANDO_CONFIRMACAO_AGENDAMENTO | AGUARDANDO_CPF_MEUS_AGENDAMENTOS
      empresaId: empresaId || null,
      updatedAt: new Date().toISOString(),
    };
  }

  if (empresaId) {
    userSessions[waId].empresaId = empresaId;
  }

  userSessions[waId].updatedAt = new Date().toISOString();
  return userSessions[waId];
}

function resetUserSession(waId, empresaId = null) {
  userSessions[waId] = {
    state: "MENU",
    empresaId: empresaId || null,
    updatedAt: new Date().toISOString(),
  };
  return userSessions[waId];
}

function normalizarTextoBot(valor = "") {
  return String(valor || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function parseJsonSafe(value, fallback = {}) {
  if (!value) return fallback;
  if (typeof value === "object") return value;

  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

async function enviarMenuInicialTexto(waId) {
  const texto = [
    "Olá! Escolha uma opção:",
    "",
    "1. Agendar Quadra",
    "2. Meus Agendamentos",
    "3. Atendimento",
  ].join("\n");

  await callWhatsAppAPI(buildTextMessage(waId, texto));
}

async function obterConversaHumanaAtiva({ gestorId, waId }) {
  const { data, error } = await supabase
    .from("conversas_atendimento")
    .select("id, gestor_id, telefone_contato, bot_pausado, status")
    .eq("gestor_id", gestorId)
    .eq("telefone_contato", waId)
    .eq("bot_pausado", true)
    .order("updated_at", { ascending: false })
    .limit(1);

  if (error) throw error;
  return (data || [])[0] || null;
}

async function registrarMensagemHumanaCliente(conversaId, mensagemTexto) {
  const mensagemFinal =
    String(mensagemTexto || "").trim() || "[mensagem sem texto]";

  const { error: msgError } = await supabase
    .from("conversa_mensagens")
    .insert([
      {
        conversa_id: conversaId,
        remetente_tipo: "cliente",
        remetente_id: null,
        mensagem: mensagemFinal,
        lida: false,
        created_at: new Date().toISOString(),
      },
    ]);

  if (msgError) throw msgError;

  const { error: updError } = await supabase
    .from("conversas_atendimento")
    .update({
      status: "nao_lida",
      ultima_mensagem: mensagemFinal,
      ultima_mensagem_em: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", conversaId);

  if (updError) throw updError;
}

async function ativarAtendimentoHumano({
  empresa,
  waId,
  nomeContato,
  mensagemInicial,
}) {
  const mensagemFinal =
    String(mensagemInicial || "").trim() ||
    "Cliente solicitou atendimento humano.";

  const { data: existentes, error: searchError } = await supabase
    .from("conversas_atendimento")
    .select("id")
    .eq("gestor_id", empresa.gestor_id)
    .eq("telefone_contato", waId)
    .order("updated_at", { ascending: false })
    .limit(1);

  if (searchError) throw searchError;

  const conversaExistente = (existentes || [])[0] || null;
  let conversaId = conversaExistente?.id || null;

  if (!conversaId) {
    const { data: criada, error: createError } = await supabase
      .from("conversas_atendimento")
      .insert([
        {
          gestor_id: empresa.gestor_id,
          tipo_conversa: "humano",
          status: "nao_lida",
          nome_contato: nomeContato || null,
          telefone_contato: waId,
          ultima_mensagem: mensagemFinal,
          ultima_mensagem_em: new Date().toISOString(),
          modo_atendimento: "humano",
          bot_pausado: true,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
      ])
      .select("id")
      .single();

    if (createError || !criada) {
      throw createError || new Error("Não foi possível criar a conversa.");
    }

    conversaId = criada.id;
  } else {
    const { error: updateError } = await supabase
      .from("conversas_atendimento")
      .update({
        tipo_conversa: "humano",
        status: "nao_lida",
        nome_contato: nomeContato || null,
        telefone_contato: waId,
        ultima_mensagem: mensagemFinal,
        ultima_mensagem_em: new Date().toISOString(),
        modo_atendimento: "humano",
        bot_pausado: true,
        updated_at: new Date().toISOString(),
      })
      .eq("id", conversaId);

    if (updateError) throw updateError;
  }

  await registrarMensagemHumanaCliente(conversaId, mensagemFinal);
  return conversaId;
}

function getTodaySaoPauloISO() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());

  const year = parts.find((p) => p.type === "year")?.value;
  const month = parts.find((p) => p.type === "month")?.value;
  const day = parts.find((p) => p.type === "day")?.value;

  return `${year}-${month}-${day}`;
}

function addMonthsToISODate(dateISO, months = 1) {
  const [year, month, day] = String(dateISO || "")
    .slice(0, 10)
    .split("-")
    .map(Number);

  if (!year || !month || !day) return null;

  const base = new Date(year, month - 1 + months, 1);
  const lastDayOfTargetMonth = new Date(
    base.getFullYear(),
    base.getMonth() + 1,
    0
  ).getDate();

  const safeDay = Math.min(day, lastDayOfTargetMonth);

  return `${base.getFullYear()}-${String(base.getMonth() + 1).padStart(
    2,
    "0"
  )}-${String(safeDay).padStart(2, "0")}`;
}

async function buscarReservasAtivasPorCpfNoComplexo({ empresaId, cpf }) {
  const cpfDigits = String(cpf || "").replace(/\D/g, "");
  if (cpfDigits.length !== 11) return [];

  const hojeISO = getTodaySaoPauloISO();

  const { data: quadras, error: quadrasError } = await supabase
    .from("quadras")
    .select("id, tipo, material, modalidade")
    .eq("empresa_id", empresaId);

  if (quadrasError) throw quadrasError;

  const quadraIds = (quadras || []).map((q) => q.id).filter(Boolean);
  if (quadraIds.length === 0) return [];

  const quadrasMap = new Map(
    (quadras || []).map((q) => [q.id, q])
  );

  const { data: reservas, error: reservasError } = await supabase
    .from("reservas")
    .select(`
      id,
      quadra_id,
      usuario_id,
      nome_cliente,
      user_cpf,
      phone,
      data,
      hora,
      status,
      preco_total,
      pago_via_pix
    `)
    .in("quadra_id", quadraIds)
    .gte("data", hojeISO)
    .or(`user_cpf.eq.${cpfDigits},user_cpf.eq.${normalizarCpf(cpfDigits)}`);

  if (reservasError) throw reservasError;

  const usuarioIds = [...new Set(
    (reservas || []).map((r) => r.usuario_id).filter(Boolean)
  )];

  let usuariosMap = new Map();

  if (usuarioIds.length > 0) {
    const { data: usuarios, error: usuariosError } = await supabase
      .from("usuarios")
      .select("id, nome_completo, cpf, celular")
      .in("id", usuarioIds);

    if (usuariosError) throw usuariosError;
    usuariosMap = new Map((usuarios || []).map((u) => [u.id, u]));
  }

  const ativas = (reservas || [])
    .filter((r) => {
      const st = normalizarStatusFinanceiroV2(r.status);
      return st === "pending" || st === "paid";
    })
    .sort((a, b) => {
      const aKey = `${a.data || ""} ${a.hora || ""}`;
      const bKey = `${b.data || ""} ${b.hora || ""}`;
      return aKey.localeCompare(bKey);
    })
    .map((r) => {
      const usuario = r.usuario_id ? usuariosMap.get(r.usuario_id) : null;
      const quadra = quadrasMap.get(r.quadra_id);

      return {
        ...r,
        nome_cliente_final:
          String(r.nome_cliente || usuario?.nome_completo || "").trim() ||
          "Cliente",
        cpf_final:
          normalizarCpf(
            String(r.user_cpf || usuario?.cpf || "").replace(/\D/g, "")
          ) || "—",
        telefone_final:
          String(r.phone || usuario?.celular || "").trim() || "—",
        quadra_nome: quadra
          ? buildNomeQuadraDinamico(quadra)
          : "Quadra não identificada",
      };
    });

  return ativas;
}

async function buscarPagamentosPixDetalhados({
  gestorId = null,
  empresaId = null,
  quadraId = null,
  from = null,
  to = null,
}) {
  let quadrasQuery = supabase
    .from("quadras")
    .select("id, empresa_id, gestor_id, tipo, material, modalidade");

  if (gestorId) quadrasQuery = quadrasQuery.eq("gestor_id", gestorId);
  if (empresaId) quadrasQuery = quadrasQuery.eq("empresa_id", empresaId);
  if (quadraId) quadrasQuery = quadrasQuery.eq("id", quadraId);

  const { data: quadras, error: quadrasError } = await quadrasQuery;
  if (quadrasError) throw quadrasError;

  const quadraIds = (quadras || []).map((q) => q.id).filter(Boolean);
  if (quadraIds.length === 0) return [];

  const quadrasMap = new Map((quadras || []).map((q) => [q.id, q]));

  const { data: reservas, error: reservasError } = await supabase
    .from("reservas")
    .select(`
      id,
      quadra_id,
      data,
      hora,
      status,
      user_cpf,
      phone,
      usuario_id,
      nome_cliente,
      preco_total,
      pago_via_pix
    `)
    .in("quadra_id", quadraIds)
    .eq("pago_via_pix", true);

  if (reservasError) throw reservasError;

  const reservasMap = new Map((reservas || []).map((r) => [r.id, r]));
  const reservaIds = [...reservasMap.keys()];

  if (reservaIds.length === 0) return [];

  let pagamentosQuery = supabase
    .from("pagamentos")
    .select(`
      id,
      reserva_id,
      valor_total,
      taxa_plataforma,
      valor_liquido_gestor,
      status,
      meio_pagamento,
      mp_payment_id,
      created_at,
      updated_at
    `)
    .in("reserva_id", reservaIds)
    .eq("meio_pagamento", "pix");

  if (from) pagamentosQuery = pagamentosQuery.gte("created_at", `${from}T00:00:00`);
  if (to) pagamentosQuery = pagamentosQuery.lte("created_at", `${to}T23:59:59`);

  const { data: pagamentos, error: pagamentosError } = await pagamentosQuery;
  if (pagamentosError) throw pagamentosError;

  return (pagamentos || [])
    .filter((p) => isPagamentoPago(p.status))
    .map((p) => {
      const reserva = reservasMap.get(p.reserva_id) || null;
      const quadra = reserva ? quadrasMap.get(reserva.quadra_id) || null : null;

      return {
        ...p,
        reserva,
        quadra,
        quadra_nome: quadra ? buildNomeQuadraDinamico(quadra) : "Quadra",
        data_reserva: reserva?.data || null,
        hora_reserva: reserva?.hora || null,
      };
    });
}

async function separarPagamentosPorEscrow(pagamentos = []) {
  const pagamentoIds = pagamentos.map((p) => p.id).filter(Boolean);
  const jaRepassados = await getPagamentosIdsJaRepassados(pagamentoIds);
  const hojeISO = getTodaySaoPauloISO();

  const disponiveis = [];
  const bloqueados = [];
  const repassados = [];

  for (const pagamento of pagamentos) {
    if (jaRepassados.has(pagamento.id)) {
      repassados.push(pagamento);
      continue;
    }

    const dataReserva = String(pagamento?.reserva?.data || "").slice(0, 10);

    if (dataReserva && dataReserva < hojeISO) {
      disponiveis.push(pagamento);
    } else {
      bloqueados.push(pagamento);
    }
  }

  return { disponiveis, bloqueados, repassados };
}

function resumirPagamentos(lista = []) {
  const receitaBruta = round2(
    lista.reduce((acc, item) => acc + Number(item.valor_total || 0), 0)
  );
  const taxaPlataforma = round2(
    lista.reduce((acc, item) => acc + Number(item.taxa_plataforma || 0), 0)
  );
  const valorLiquido = round2(
    lista.reduce((acc, item) => acc + Number(item.valor_liquido_gestor || 0), 0)
  );

  return {
    qtd_pagamentos: lista.length,
    receita_bruta: receitaBruta,
    taxa_plataforma: taxaPlataforma,
    valor_liquido: valorLiquido,
    ultimos_pagamentos: lista
      .slice()
      .sort((a, b) =>
        String(b.created_at || "").localeCompare(String(a.created_at || ""))
      )
      .slice(0, 20),
  };
}

async function calcularSaldoDisponivelEmpresaEscrow(empresaId) {
  const pagamentos = await buscarPagamentosPixDetalhados({ empresaId });
  const { disponiveis } = await separarPagamentosPorEscrow(pagamentos);
  const resumo = resumirPagamentos(disponiveis);

  return {
    pagamentos: disponiveis,
    saldo_disponivel: Number(resumo.valor_liquido || 0),
    resumo,
  };
}

async function processarConclusaoFlowAgendamento({
  waId,
  payload,
  empresaWebhook,
}) {
  const {
    quadra_id,
    data_agendamento,
    nome_completo,
    cpf,
  } = payload || {};

  const formaPagamento =
    String(payload?.forma_pagamento || "pix").trim().toLowerCase() === "local"
      ? "local"
      : "pix";

  const horariosSelecionados = normalizarArrayHorariosFlow(
    payload?.horarios ||
      payload?.horarios_selecionados ||
      payload?.horario_id ||
      []
  );

  const { data: quadraVinculada, error: quadraVinculadaError } = await supabase
    .from("quadras")
    .select("id, empresa_id")
    .eq("id", quadra_id)
    .maybeSingle();

  if (quadraVinculadaError) {
    throw quadraVinculadaError;
  }

  if (
    !quadraVinculada ||
    String(quadraVinculada.empresa_id) !== String(empresaWebhook.id)
  ) {
    await callWhatsAppAPI(
      buildTextMessage(
        waId,
        "A quadra escolhida não pertence a este complexo. Abra o agendamento novamente por este número."
      )
    );
    return;
  }

  const dataObj = parseDataAgendamentoBr(data_agendamento);
  if (!dataObj) {
    await callWhatsAppAPI(
      buildTextMessage(
        waId,
        "Não consegui entender a data escolhida. Selecione novamente no Flow."
      )
    );
    return;
  }

  const hoje = new Date();
  hoje.setHours(0, 0, 0, 0);

  const dataLimpa = new Date(dataObj.getTime());
  const diffDias = Math.floor(
    (dataLimpa.getTime() - hoje.getTime()) / (1000 * 60 * 60 * 24)
  );

  if (Number.isNaN(diffDias) || diffDias < 0 || diffDias > 60) {
    await callWhatsAppAPI(
      buildTextMessage(
        waId,
        "Para agendar, usamos apenas datas entre hoje e os próximos 60 dias."
      )
    );
    return;
  }

  if (
    !quadra_id ||
    !data_agendamento ||
    !horariosSelecionados.length ||
    !nome_completo ||
    !cpf
  ) {
    await callWhatsAppAPI(
      buildTextMessage(
        waId,
        "Os dados do agendamento vieram incompletos. Tente novamente."
      )
    );
    return;
  }

  const usuarioId = await upsertUsuario({
    nome_completo,
    cpf,
    waId,
  });

  const lote = await criarAgendamentosMultiplosFlow({
    id_usuario: usuarioId,
    id_quadra: quadra_id,
    data_agendamento,
    horarios: horariosSelecionados,
    waId,
    cpf,
  });

  const reservasCriadas = lote?.reservas || [];
  const valorTotal = Number(lote?.valorTotal || 0);
  const primeiraReserva = reservasCriadas[0];

  let quadraComEmpresa = null;
  const { data: qJoin } = await supabase
    .from("quadras")
    .select("*, empresas ( nome )")
    .eq("id", quadra_id)
    .maybeSingle();

  quadraComEmpresa = qJoin || (await buscarQuadra(quadra_id)) || {};
  const quadraNome = buildNomeQuadraDinamico(quadraComEmpresa);

  const empresaNome =
    quadraComEmpresa?.empresas?.nome ||
    empresaWebhook?.nome ||
    "Complexo";

  const dataBr = String(primeiraReserva?.data || data_agendamento)
    .slice(0, 10)
    .split("-")
    .reverse()
    .join("/");

  const horaStr =
    (primeiraReserva?.hora && String(primeiraReserva.hora).slice(0, 5)) ||
    (horariosSelecionados?.[0] && String(horariosSelecionados[0]).slice(0, 5)) ||
    "";

  const telefoneUsuario = payload?.telefone || waId;
  const cpfFormatado = normalizarCpf(cpf) || cpf;

  const mensagemResumo =
    "📝 *Confira os dados da sua reserva*\n\n" +
    `🏟️ Complexo: ${empresaNome}\n` +
    `⚽ Quadra: ${quadraNome}\n` +
    `📅 Data: ${dataBr}\n` +
    (horaStr ? `⏰ Hora: ${horaStr}\n` : "") +
    `👤 Responsável: ${nome_completo}\n` +
    `🆔 CPF: ${cpfFormatado}\n` +
    `📱 Telefone: ${telefoneUsuario}\n` +
    `💳 Forma de pagamento: ${formaPagamento === "local" ? "Pagar no local" : "PIX"}\n` +
    `💰 Valor total: ${Number(valorTotal || 0).toLocaleString("pt-BR", {
      style: "currency",
      currency: "BRL",
    })}`;

  await callWhatsAppAPI(buildTextMessage(waId, mensagemResumo));

  if (formaPagamento === "local") {
    await supabase
      .from("reservas")
      .update({
        status: "pending",
        pago_via_pix: false,
        updated_at: new Date().toISOString(),
      })
      .in("id", reservasCriadas.map((r) => r.id));

    await callWhatsAppAPI(
      buildTextMessage(
        waId,
        "✅ Sua reserva foi registrada com *pagamento no local*.\n\nEla ficará pendente até o atendimento do complexo e *não será cancelada automaticamente* pelo bot."
      )
    );

    return;
  }

  const expirationDate = new Date(
    Date.now() + 30 * 60 * 1000
  ).toISOString();

  const nomeSeguro = String(nome_completo || "Cliente VaiTerPlay").trim();
  const partesNome = nomeSeguro.split(/\s+/);
  const firstName = partesNome[0] || "Cliente";
  const lastName =
    partesNome.length > 1
      ? partesNome[partesNome.length - 1]
      : "VaiTerPlay";

  const payment = await mpPayment.create({
    body: {
      transaction_amount: valorTotal,
      description: `Reserva VaiTerPlay - ${quadraNome}`,
      payment_method_id: "pix",
      date_of_expiration: expirationDate,
      payer: {
        email: "cliente@vaiterplay.com",
        first_name: firstName,
        last_name: lastName,
      },
    },
  });

  const p = payment?.response || payment;
  const pixCode = p?.point_of_interaction?.transaction_data?.qr_code || null;

  await supabase
    .from("reservas")
    .update({
      id_transacao_pix: String(p.id),
      pago_via_pix: true,
      updated_at: new Date().toISOString(),
    })
    .in("id", reservasCriadas.map((r) => r.id));

  await callWhatsAppAPI(
    buildTextMessage(
      waId,
      "✅ PIX gerado!\n\nVou te enviar o código PIX na próxima mensagem. Assim que o pagamento for confirmado, sua reserva será marcada como paga automaticamente."
    )
  );

  if (pixCode) {
    await callWhatsAppAPI(buildTextMessage(waId, pixCode));
  } else {
    await callWhatsAppAPI(
      buildTextMessage(
        waId,
        "Não consegui obter o código PIX agora. Tente novamente em instantes."
      )
    );
  }
}
// -----------------------------------------
// 11. WEBHOOK POST (mensagens)
// -----------------------------------------
app.post("/webhook", async (req, res) => {
  if (!isValidSignature(req)) {
    return res.sendStatus(403);
  }

  try {
    const body = req.body;

    if (body.object !== "whatsapp_business_account") {
      return res.sendStatus(200);
    }

    const value = body?.entry?.[0]?.changes?.[0]?.value;
    if (!value) {
      return res.sendStatus(200);
    }

    const messages = value.messages || [];
    const statuses = value.statuses || [];

    if (!messages.length && statuses.length > 0) {
      return res.sendStatus(200);
    }

    if (!messages.length) {
      return res.sendStatus(200);
    }

    const msg = messages[0];
    const waId = msg?.from || null;
    const msgType = msg?.type || "";
    const interactive = msg?.interactive || {};
    const msgBody = msg?.text?.body || "";
    const contact = value?.contacts?.[0] || null;
    const phoneNumberId = value?.metadata?.phone_number_id || null;

    if (!waId || !phoneNumberId) {
      return res.sendStatus(200);
    }

    const { data: empresaWebhook, error: empresaError } = await supabase
      .from("empresas")
      .select(`
        id,
        nome,
        gestor_id,
        ativo,
        meta_phone_number_id
      `)
      .eq("meta_phone_number_id", String(phoneNumberId))
      .maybeSingle();

    if (empresaError || !empresaWebhook) {
      console.error(
        "[WEBHOOK POST] Erro ao resolver empresa por phone_number_id:",
        empresaError
      );
      return res.sendStatus(200);
    }

    const session = getUserSession(waId, empresaWebhook.id);

    const buttonId = String(interactive?.button_reply?.id || "").trim();
    const buttonTitle = String(interactive?.button_reply?.title || "").trim();
    const listId = String(interactive?.list_reply?.id || "").trim();
    const listTitle = String(interactive?.list_reply?.title || "").trim();

    const textoRaw = String(msgBody || buttonTitle || listTitle || "").trim();
    const textoNormalizado = normalizarTextoBot(textoRaw);

    // 1) Se já existe atendimento humano ativo, o bot não responde mais.
    const conversaHumanaAtiva = await obterConversaHumanaAtiva({
      gestorId: empresaWebhook.gestor_id,
      waId,
    }).catch((err) => {
      console.error("[WEBHOOK POST] Erro ao buscar conversa humana ativa:", err);
      return null;
    });

    if (conversaHumanaAtiva) {
      const fallbackMensagem =
        msgType === "text"
          ? textoRaw
          : msgType === "interactive"
          ? `[interactive:${interactive?.type || "desconhecido"}] ${textoRaw}`
          : `[${msgType}]`;

      await registrarMensagemHumanaCliente(
        conversaHumanaAtiva.id,
        fallbackMensagem
      ).catch((err) => {
        console.error("[WEBHOOK POST] Erro ao registrar mensagem humana:", err);
      });

      return res.sendStatus(200);
    }

    // 2) Flow concluído
    if (msgType === "interactive" && interactive?.type === "nfm_reply") {
      const payload = parseJsonSafe(
        interactive?.nfm_reply?.response_json,
        {}
      );

      const flowToken = payload?.flow_token || null;

      if (flowToken === "vaiterplay-meus-agendamentos" && payload?.cpf) {
        await enviarResumoAgendamentos(waId, payload.cpf);
        resetUserSession(waId, empresaWebhook.id);
        return res.sendStatus(200);
      }

      if (payload?.finalizado) {
        try {
          await processarConclusaoFlowAgendamento({
            waId,
            payload,
            empresaWebhook,
          });
        } catch (err) {
          console.error("[FLOW Agendamento] Erro ao processar conclusão:", err);

          if (err?.code === "HORARIO_INDISPONIVEL") {
            await callWhatsAppAPI(
              buildTextMessage(
                waId,
                "⛔ Esse horário acabou de ser reservado. Abra o fluxo novamente e escolha outro horário."
              )
            );
          } else {
            await callWhatsAppAPI(
              buildTextMessage(
                waId,
                "Tivemos um erro ao salvar seu agendamento. Tente novamente em alguns instantes."
              )
            );
          }
        }

        resetUserSession(waId, empresaWebhook.id);
        return res.sendStatus(200);
      }

      return res.sendStatus(200);
    }

    const opcaoEscolhida = (() => {
      if (buttonId === "BTN_AGENDAR_QUADRA") return "1";
      if (buttonId === "BTN_MEUS_AGENDAMENTOS") return "2";
      if (buttonId === "BTN_MENU_ATENDIMENTO") return "3";
      if (listId === "BTN_MENU_ATENDIMENTO") return "3";

      if (textoNormalizado === "1") return "1";
      if (textoNormalizado === "2") return "2";
      if (textoNormalizado === "3") return "3";

      if (["menu", "oi", "ola", "olá", "iniciar", "comecar", "começar"].includes(textoNormalizado)) {
        return "MENU";
      }

      return null;
    })();

    // 3) Estados da máquina
    if (session.state === "AGUARDANDO_CONFIRMACAO_AGENDAMENTO") {
      if (opcaoEscolhida === "1") {
        await callWhatsAppAPI(
          enviarFlowAgendamento({
            waId,
            empresaId: empresaWebhook.id,
            bodyTextOverride:
              "Perfeito. Toque em *Confirmo* para iniciar seu agendamento.",
          })
        );

        resetUserSession(waId, empresaWebhook.id);
        return res.sendStatus(200);
      }

      if (opcaoEscolhida === "2" || textoNormalizado === "nao" || textoNormalizado === "não") {
        resetUserSession(waId, empresaWebhook.id);
        await enviarMenuInicialTexto(waId);
        return res.sendStatus(200);
      }

      await callWhatsAppAPI(
        buildTextMessage(
          waId,
          "Deseja iniciar o agendamento?\n\n1. Sim\n2. Não"
        )
      );
      return res.sendStatus(200);
    }

    if (session.state === "AGUARDANDO_CPF_MEUS_AGENDAMENTOS") {
      const cpfDigits = String(textoRaw || "").replace(/\D/g, "");

      if (cpfDigits.length !== 11) {
        await callWhatsAppAPI(
          buildTextMessage(
            waId,
            "CPF inválido. Digite os 11 números do CPF, sem pontos e traço."
          )
        );
        return res.sendStatus(200);
      }

      const reservas = await buscarReservasAtivasPorCpfNoComplexo({
        empresaId: empresaWebhook.id,
        cpf: cpfDigits,
      });

      if (!reservas.length) {
        await callWhatsAppAPI(
          buildTextMessage(
            waId,
            "Não encontrei reservas ativas ou pendentes para este CPF neste complexo."
          )
        );
      } else {
        const linhas = reservas.map((r) => {
          const dataBr = String(r.data || "").split("-").reverse().join("/");
          const status =
            normalizarStatusFinanceiroV2(r.status) === "paid"
              ? "Pago"
              : "Pendente";

          return [
            `• ID: ${r.id}`,
            `  Cliente: ${r.nome_cliente_final}`,
            `  Quadra: ${r.quadra_nome}`,
            `  Data: ${dataBr} às ${String(r.hora || "").slice(0, 5)}`,
            `  Status: ${status}`,
            `  Pagamento: ${r.pago_via_pix ? "PIX" : "No local"}`,
          ].join("\n");
        });

        await callWhatsAppAPI(
          buildTextMessage(
            waId,
            `📅 *Seus agendamentos*\n\n${linhas.join("\n\n")}`
          )
        );
      }

      resetUserSession(waId, empresaWebhook.id);
      return res.sendStatus(200);
    }

    // 4) Comandos diretos
    if (opcaoEscolhida === "3" || textoNormalizado === "atendimento") {
      try {
        await ativarAtendimentoHumano({
          empresa: empresaWebhook,
          waId,
          nomeContato: contact?.profile?.name || null,
          mensagemInicial: textoRaw || "Cliente solicitou atendimento humano.",
        });

        await callWhatsAppAPI(
          buildTextMessage(
            waId,
            "Aguarde um instante, o nosso gestor irá atendê-lo em breve."
          )
        );
      } catch (err) {
        console.error("[WEBHOOK POST] Erro ao ativar atendimento humano:", err);
        await callWhatsAppAPI(
          buildTextMessage(
            waId,
            "Não consegui encaminhar o atendimento agora. Tente novamente em instantes."
          )
        );
      }

      return res.sendStatus(200);
    }

    if (opcaoEscolhida === "1") {
      session.state = "AGUARDANDO_CONFIRMACAO_AGENDAMENTO";
      await callWhatsAppAPI(
        buildTextMessage(
          waId,
          "Deseja iniciar o agendamento?\n\n1. Sim\n2. Não"
        )
      );
      return res.sendStatus(200);
    }

    if (opcaoEscolhida === "2") {
      session.state = "AGUARDANDO_CPF_MEUS_AGENDAMENTOS";
      await callWhatsAppAPI(
        buildTextMessage(
          waId,
          "Digite o CPF da reserva com os 11 números, sem pontos e traço."
        )
      );
      return res.sendStatus(200);
    }

    await enviarMenuInicialTexto(waId);
    return res.sendStatus(200);
  } catch (err) {
    console.error("[WEBHOOK POST] Erro geral:", err);
    return sendError(res, 500, "Erro inesperado", {
      detail: err.message,
    });
  }
});

// =========================================
// 11. Dashboards (Admin / Gestor)
// =========================================

// Pequeno helper para gerar array de datas 'YYYY-MM-DD' entre dois limites (inclusive)
function buildDateArray(fromStr, toStr) {
  const result = [];
  const start = new Date(fromStr);
  const end = new Date(toStr);

  // Normaliza para meia-noite UTC para evitar problemas de fuso
  start.setUTCHours(0, 0, 0, 0);
  end.setUTCHours(0, 0, 0, 0);

  for (let d = new Date(start); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
    result.push(d.toISOString().slice(0, 10)); // 'YYYY-MM-DD'
  }
  return result;
}

// -----------------------------------------
// Helper: Dashboard Admin - visão geral
// REGRA NOVA:
// - "Faturamento" e "Reservas pagas" contam SOMENTE:
//   origem="whatsapp" + pago_via_pix=true + status="paid"
// - Reservas do painel (origem="painel") NÃO entram no faturamento
// -----------------------------------------
async function buildAdminDashboardOverview(params) {
  const { from, to } = params || {};

  // Se não vierem datas, assume últimos 7 dias (hoje - 6 até hoje)
  const hoje = new Date();
  const seteDiasAtras = new Date();
  seteDiasAtras.setDate(hoje.getDate() - 6);

  const fromStr =
    typeof from === "string" && from.length >= 10
      ? from.slice(0, 10)
      : seteDiasAtras.toISOString().slice(0, 10);

  const toStr =
    typeof to === "string" && to.length >= 10
      ? to.slice(0, 10)
      : hoje.toISOString().slice(0, 10);

  // 1) Busca reservas no período (somente leitura)
  // ✅ adiciona pago_via_pix + origem
  let query = supabase
    .from("reservas")
    .select(
      `
      id,
      data,
      hora,
      status,
      preco_total,
      user_cpf,
      phone,
      pago_via_pix,
      origem,
      quadras (
        id,
        tipo,
        material,
        modalidade
      )
    `
    )
    .gte("data", fromStr)
    .lte("data", toStr);

  const { data: reservas, error } = await query;

  if (error) {
    console.error("[DASHBOARD] Erro ao buscar reservas (admin):", error);
    throw error;
  }

  const reservasList = reservas || [];

  // Helper local: reserva conta como "PIX RECEBIDO"?
  // ✅ regra: whatsapp + pago_via_pix + paid
  function isPixRecebido(reserva) {
    const st = String(reserva?.status || "").toLowerCase().trim();
    const origem = String(reserva?.origem || "").toLowerCase().trim();
    const pagoViaPix = reserva?.pago_via_pix === true;

    return origem === "whatsapp" && pagoViaPix && st === "paid";
  }

  // 2) KPIs gerais
  let totalReservas = 0;
  let reservasPagasPix = 0;       // ✅ pagas via PIX (regra acima)
  let reservasPendentes = 0;
  let reservasCanceladas = 0;
  let receitaBrutaPix = 0;        // ✅ faturamento real (PIX)

  // Mapas auxiliares
  const porDia = new Map(); // dia (AAAA-MM-DD) -> { criadas, pagas_pix }
  const porQuadra = new Map(); // quadra_id -> { quadra_id, quadra_nome, reservas_pagas_pix, receita_bruta_pix }

  for (const r of reservasList) {
    totalReservas += 1;

    const status = String(r.status || "").toLowerCase().trim();
    const valor = Number(r.preco_total || 0);
    const dia = typeof r.data === "string" ? r.data.slice(0, 10) : null;

    // contadores gerais (status da reserva)
    if (status === "pending") {
      reservasPendentes += 1;
    } else if (status === "cancelled" || status === "canceled") {
      reservasCanceladas += 1;
    }

    // ✅ faturamento/“pagas” só se for PIX recebido
    const pixOk = isPixRecebido(r);
    if (pixOk) {
      reservasPagasPix += 1;
      receitaBrutaPix += valor;
    }

    // por dia – reservas criadas e pagas via pix
    if (dia) {
      if (!porDia.has(dia)) {
        porDia.set(dia, { criadas: 0, pagas_pix: 0 });
      }
      const infoDia = porDia.get(dia);
      infoDia.criadas += 1;
      if (pixOk) infoDia.pagas_pix += 1;
    }

    // por quadra – só conta pagas via pix
    const quadraId = r.quadras ? r.quadras.id : null;
    const quadraNome = buildNomeQuadraDinamico(r.quadras || null);

    if (quadraId) {
      if (!porQuadra.has(quadraId)) {
        porQuadra.set(quadraId, {
          quadra_id: quadraId,
          quadra_nome: quadraNome,
          reservas_pagas_pix: 0,
          receita_bruta_pix: 0
        });
      }
      const infoQuadra = porQuadra.get(quadraId);
      if (pixOk) {
        infoQuadra.reservas_pagas_pix += 1;
        infoQuadra.receita_bruta_pix += valor;
      }
    }
  }

  // Monta arrays ordenados por data
  const labels = buildDateArray(fromStr, toStr);
  const reservasCriadas = [];
  const reservasPagasArray = [];

  for (const dia of labels) {
    const info = porDia.get(dia) || { criadas: 0, pagas_pix: 0 };
    reservasCriadas.push(info.criadas);
    reservasPagasArray.push(info.pagas_pix);
  }

  // Top quadras – agora ordena por faturamento pix (desc)
  const vendasPorQuadra = Array.from(porQuadra.values()).sort(
    (a, b) => b.receita_bruta_pix - a.receita_bruta_pix
  );

  // Últimas reservas (até 20) — mantém como “últimas reservas do sistema”
  const ultimasReservas = reservasList
    .slice()
    .sort((a, b) => {
      const da = String(a.data || "");
      const db = String(b.data || "");
      if (da === db) {
        const ha = String(a.hora || "");
        const hb = String(b.hora || "");
        return hb.localeCompare(ha);
      }
      return db.localeCompare(da);
    })
    .slice(0, 20)
    .map((r) => ({
      id: r.id,
      data: r.data,
      hora: r.hora,
      status: r.status,
      preco_total: Number(r.preco_total || 0),
      quadra_nome: buildNomeQuadraDinamico(r.quadras || null),
      user_cpf: r.user_cpf,
      phone: r.phone,
      origem: r.origem,
      pago_via_pix: r.pago_via_pix === true
    }));

  return {
    period: { from: fromStr, to: toStr },
    kpis: {
      total_reservas: totalReservas,
      reservas_pagas: reservasPagasPix,      // ✅ agora é PIX pago
      reservas_pendentes: reservasPendentes,
      reservas_canceladas: reservasCanceladas,
      receita_bruta: receitaBrutaPix        // ✅ agora é PIX recebido
    },
    utilizacao_canal: {
      labels,
      reservas_criadas: reservasCriadas,
      reservas_pagas: reservasPagasArray     // ✅ pagas via PIX por dia
    },
    // ✅ mantém o nome para não quebrar o frontend, mas agora é baseado em PIX
    vendas_por_quadra: vendasPorQuadra.map((x) => ({
      quadra_id: x.quadra_id,
      quadra_nome: x.quadra_nome,
      reservas_pagas: x.reservas_pagas_pix,
      receita_bruta: x.receita_bruta_pix
    })),
    ultimas_reservas: ultimasReservas
  };
}


// -----------------------------------------
// Rota: Dashboard Admin - visão geral
// -----------------------------------------
app.get(
  ["/admin/dashboard", "/admin/dashboard-overview"],
  autenticarPainel,
  garantirAdmin,
  async (req, res) => {
  try {
    const { from, to } = req.query;

    const overview = await buildAdminDashboardOverview({
      from,
      to
    });

    return res.status(200).json(overview);
  } catch (err) {
    console.error("[DASHBOARD] Erro em /admin/dashboard-overview:", err);
    return res.status(500).json({
      error: "Erro ao montar dashboard admin",
      detail: err.message
    });
  }
});

// -----------------------------------------
// Helper: Dashboard Gestor - visão geral (PIX real + repasses)
// -----------------------------------------
async function buildGestorDashboardOverview(params) {
  const { gestorId, from, to } = params || {};

  if (!gestorId) {
    throw new Error("gestorId é obrigatório para o dashboard do gestor");
  }

  // Período padrão: mês atual
  const hoje = new Date();
  const yyyy = hoje.getFullYear();
  const mm = String(hoje.getMonth() + 1).padStart(2, "0");

  const defaultFrom = `${yyyy}-${mm}-01`;
  const defaultTo = new Date(yyyy, hoje.getMonth() + 1, 0).toISOString().slice(0, 10);

  const fromStr =
    typeof from === "string" && from.length >= 10 ? from.slice(0, 10) : defaultFrom;

  const toStr =
    typeof to === "string" && to.length >= 10 ? to.slice(0, 10) : defaultTo;

  // -----------------------------
  // 1) Reservas (para contagens)
  // -----------------------------
  const { data: reservas, error: errRes } = await supabase
  .from("reservas")
  .select(
    `
    id,
    data,
    hora,
    status,
    preco_total,
    origem,
    user_cpf,
    phone,
    pago_via_pix,
    quadras:quadras!inner (
      id,
      tipo,
      material,
      modalidade,
      gestor_id
    )
  `
  )
  .gte("data", fromStr)
  .lte("data", toStr)
  .eq("quadras.gestor_id", gestorId)
  .not("status", "in", '("canceled","cancelled","cancelado","no_show")');

  if (errRes) {
    console.error("[DASHBOARD GESTOR] Erro ao buscar reservas:", errRes);
    throw errRes;
  }

  const reservasList = (reservas || []).filter(
  (r) => !isReservaExcluidaDeRelatorio(r.status)
);

  let totalReservas = 0;
  let reservasPagas = 0;
  let reservasPendentes = 0;
  let reservasCanceladas = 0;

  const porDia = new Map(); // dia -> { criadas, pagas }
  const porQuadraReservas = new Map(); // quadra_id -> { quadra_id, quadra_nome, total_reservas, pagas, pendentes, canceladas }

  for (const r of reservasList) {
  const st = normalizeReservaStatusOperacional(r.status);
  const dia = typeof r.data === "string" ? r.data.slice(0, 10) : null;
  const quadra = r.quadras || null;
  const quadraId = quadra?.id || null;

  if (isReservaExcluidaDeRelatorio(st)) {
    continue;
  }

  if (isReservaEfetivada(st)) {
    totalReservas += 1;
    reservasPagas += 1;
  } else if (st === "pending") {
    reservasPendentes += 1;
  }

  if (dia) {
    if (!porDia.has(dia)) {
      porDia.set(dia, { criadas: 0, pagas: 0 });
    }

    const infoDia = porDia.get(dia);

    if (isReservaEfetivada(st)) {
      infoDia.criadas += 1;
      infoDia.pagas += 1;
    }
  }

  if (quadraId) {
    if (!porQuadraReservas.has(quadraId)) {
      porQuadraReservas.set(quadraId, {
        quadra_id: quadraId,
        quadra_nome: buildNomeQuadraDinamico(quadra),
        total_reservas: 0,
        pagas: 0,
        pendentes: 0,
        canceladas: 0,
      });
    }

    const row = porQuadraReservas.get(quadraId);

    if (isReservaEfetivada(st)) {
      row.total_reservas += 1;
      row.pagas += 1;
    } else if (st === "pending") {
      row.pendentes += 1;
    }
  }
}

  const labels = buildDateArray(fromStr, toStr);
  const reservasCriadas = [];
  const reservasPagasArray = [];
  for (const d of labels) {
    const info = porDia.get(d) || { criadas: 0, pagas: 0 };
    reservasCriadas.push(info.criadas);
    reservasPagasArray.push(info.pagas);
  }

  const ultimasReservas = reservasList
    .slice()
    .sort((a, b) => {
      const da = String(a.data || "");
      const db = String(b.data || "");
      if (da === db) return String(b.hora || "").localeCompare(String(a.hora || ""));
      return db.localeCompare(da);
    })
    .slice(0, 20)
    .map((r) => ({
      id: r.id,
      data: r.data,
      hora: r.hora,
      status: r.status,
      preco_total: Number(r.preco_total || 0),
      origem: r.origem || null,
      quadra_nome: buildNomeQuadraDinamico(r.quadras || null),
      user_cpf: r.user_cpf,
      phone: r.phone
    }));

  // -----------------------------
  // 2) PIX real (pagamentos)
  // - faturamento do dashboard do gestor = SOMENTE pagamentos pagos
  // -----------------------------
  const fromDateTime = `${fromStr}T00:00:00`;
  const toDateTime = `${toStr}T23:59:59`;

  const { data: pagamentos, error: errPag } = await supabase
    .from("pagamentos")
    .select("*")
    .gte("created_at", fromDateTime)
    .lte("created_at", toDateTime);

  if (errPag) {
    console.error("[DASHBOARD GESTOR] Erro ao buscar pagamentos:", errPag);
    throw errPag;
  }

  const pagamentosList = pagamentos || [];

  // Puxa reservas/quadras dos pagamentos para filtrar só do gestor
  const reservaIdsPag = Array.from(
    new Set(
      pagamentosList
        .map((p) => p.reserva_id)
        .filter((id) => typeof id === "string" && id.length > 0)
    )
  );

  let reservasPagList = [];
  if (reservaIdsPag.length > 0) {
    const { data: rr, error: errR2 } = await supabase
      .from("reservas")
      .select("id, quadra_id, data, hora, preco_total, status")
      .in("id", reservaIdsPag);

    if (errR2) throw errR2;
    reservasPagList = rr || [];
  }

  const reservasPagMap = new Map();
  for (const r of reservasPagList) reservasPagMap.set(r.id, r);

  const quadraIdsPag = Array.from(
    new Set(
      reservasPagList
        .map((r) => r.quadra_id)
        .filter((id) => typeof id === "string" && id.length > 0)
    )
  );

  let quadrasPagList = [];
  if (quadraIdsPag.length > 0) {
    const { data: qq, error: errQ2 } = await supabase
      .from("quadras")
      .select("id, tipo, material, modalidade, gestor_id")
      .in("id", quadraIdsPag);

    if (errQ2) throw errQ2;
    quadrasPagList = qq || [];
  }

  const quadrasPagMap = new Map();
  for (const q of quadrasPagList) quadrasPagMap.set(q.id, q);

  // Filtra pagamentos que são do gestor
  const pagamentosDoGestor = pagamentosList.filter((p) => {
    const r = reservasPagMap.get(p.reserva_id);
    if (!r) return false;
    const q = quadrasPagMap.get(r.quadra_id);
    if (!q) return false;
    return String(q.gestor_id) === String(gestorId);
  });

  const pagamentosPagos = (pagamentosDoGestor || []).filter((p) => isPagamentoPago(p.status));
  const pagamentosPendentes = (pagamentosDoGestor || []).filter(
    (p) => !isPagamentoPago(p.status) && !isPagamentoCancelado(p.status)
  );

  let pixRecebidoValor = 0;
  for (const p of pagamentosPagos) pixRecebidoValor += Number(p.valor_total || 0);

  // Top quadras por faturamento (PIX pago)
  const porQuadraFaturamento = new Map();
  for (const p of pagamentosPagos) {
    const r = reservasPagMap.get(p.reserva_id);
    if (!r) continue;
    const q = quadrasPagMap.get(r.quadra_id);
    if (!q) continue;

    const key = q.id;
    if (!porQuadraFaturamento.has(key)) {
      porQuadraFaturamento.set(key, {
        quadra_id: q.id,
        quadra_nome: buildNomeQuadraDinamico(q),
        reservas_pagas: 0,
        faturamento: 0
      });
    }
    const row = porQuadraFaturamento.get(key);
    row.reservas_pagas += 1;
    row.faturamento += Number(p.valor_total || 0);
  }

  const vendasPorQuadra = Array.from(porQuadraFaturamento.values()).sort(
    (a, b) => b.faturamento - a.faturamento
  );

  // -----------------------------
  // 3) Repasses (gestor)
  // -----------------------------
  const { data: repasses, error: errRep } = await supabase
    .from("repasses")
    .select("*")
    .eq("gestor_id", gestorId)
    .order("created_at", { ascending: false });

  if (errRep) {
    console.error("[DASHBOARD GESTOR] Erro ao buscar repasses:", errRep);
    throw errRep;
  }

  const repassesList = repasses || [];

  // Soma repasses do mês (pela competencia YYYY-MM)
  const competenciaMes = fromStr.slice(0, 7); // "YYYY-MM"
  let repassesPendentesValor = 0;
  let repassesPagosValor = 0;

  for (const r of repassesList) {
    const comp = String(r.competencia || "").slice(0, 7);
    if (comp !== competenciaMes) continue;

    const st = String(r.status || "").toLowerCase().trim();
    const liq = Number(r.valor_total_liquido || 0);

    if (st === "pago" || st === "paid") repassesPagosValor += liq;
    else repassesPendentesValor += liq;
  }

  return {
    period: { from: fromStr, to: toStr },
    kpis: {
      total_reservas: totalReservas,
      reservas_pagas: reservasPagas,
      reservas_pendentes: reservasPendentes,
      reservas_canceladas: reservasCanceladas,

      pix_recebidos_qtd: pagamentosPagos.length,
      pix_recebidos_valor: pixRecebidoValor,
      pix_pendentes_qtd: pagamentosPendentes.length,

      repasses_pendentes_valor: repassesPendentesValor,
      repasses_pagos_valor: repassesPagosValor
    },
    utilizacao_canal: {
      labels,
      reservas_criadas: reservasCriadas,
      reservas_pagas: reservasPagasArray
    },
    reservas_por_quadra: Array.from(porQuadraReservas.values()).sort(
      (a, b) => b.total_reservas - a.total_reservas
    ),
    vendas_por_quadra: vendasPorQuadra,
    ultimas_reservas: ultimasReservas
  };
}


// -----------------------------------------
// Rota: Dashboard Gestor - visão geral
// -----------------------------------------
app.get("/gestor/dashboard-overview", autenticarPainel, async (req, res) => {

  try {
    const { from, to } = req.query;
    const gestorId = req.user.id;


    if (!gestorId) {
      return res.status(400).json({
        error: "Parâmetro gestorId é obrigatório em /gestor/dashboard-overview"
      });
    }

    const overview = await buildGestorDashboardOverview({
      gestorId,
      from,
      to
    });

    return res.status(200).json(overview);
  } catch (err) {
    console.error("[DASHBOARD GESTOR] Erro em /gestor/dashboard-overview:", err);
    return res.status(500).json({
      error: "Erro ao montar dashboard do gestor",
      detail: err.message
    });
  }
});
app.post(
  "/gestor/tickets",
  authPainel,
  permitirTipos("GESTOR"),
  async (req, res) => {
    try {
      const gestorId = req.usuarioPainel.id;
      const descricao = String(req.body?.descricao || "").trim();

      if (!descricao) {
        return res.status(400).json({
          error: "descricao é obrigatória.",
        });
      }

      const { data, error } = await supabase
        .from("admin_tickets")
        .insert([
          {
            gestor_id: gestorId,
            status: "aberto",
            descricao,
            created_at: new Date().toISOString(),
          },
        ])
        .select("*")
        .single();

      if (error) {
        console.error("[GESTOR/TICKETS] Erro ao abrir ticket:", error);
        return res.status(500).json({
          error: "Erro ao abrir chamado para o admin.",
        });
      }

      return res.status(201).json({
        ok: true,
        ticket: data,
      });
    } catch (err) {
      console.error("[GESTOR/TICKETS] Erro geral:", err);
      return res.status(500).json({
        error: "Erro interno ao abrir ticket.",
      });
    }
  }
);

// -----------------------------------------
// Helper: quais campos da QUADRA podem ser editados via painel
// -----------------------------------------
function buildQuadraUpdateBody(body) {
  if (!body || typeof body !== "object") {
    return {};
  }

  // Campos que EXISTEM na tabela quadras após a normalização
  const allowedFields = [
  "tipo",
  "material",
  "modalidade",
  "informacoes",
  "empresa_id"
];

  const updates = {};

  for (const field of allowedFields) {
    if (Object.prototype.hasOwnProperty.call(body, field)) {
      const value = body[field];

      // Se vier string, faz trim; se vazio, seta null
      if (typeof value === "string") {
        const trimmed = value.trim();
        updates[field] = trimmed.length > 0 ? trimmed : null;
      } else {
        updates[field] = value;
      }
    }
  }

  return updates;
}

function normalizarHoraReservaPainel(valor) {
  if (!valor) return null;
  const s = String(valor).trim();
  const match = s.match(/^(\d{2}):(\d{2})(?::\d{2})?$/);
  if (!match) return null;

  const hh = Number(match[1]);
  const mm = Number(match[2]);

  if (Number.isNaN(hh) || Number.isNaN(mm)) return null;
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;

  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}

function horaParaMinutosReserva(valor) {
  const hhmm = normalizarHoraReservaPainel(valor);
  if (!hhmm) return null;
  const [hh, mm] = hhmm.split(":").map(Number);
  return hh * 60 + mm;
}

function criarDataHoraLocalReserva(dataISO, horaHHMM) {
  const [ano, mes, dia] = String(dataISO).split("-").map(Number);
  const [hora, minuto] = String(horaHHMM).split(":").map(Number);
  return new Date(ano, (mes || 1) - 1, dia || 1, hora || 0, minuto || 0, 0, 0);
}

function statusReservaOcupaHorario(status) {
  const st = String(status || "").trim().toLowerCase();
  return ["pending", "paid", "pendente", "pago"].includes(st);
}

function statusPagamentoReserva(reserva, pagamento) {
  const stPg = String(pagamento?.status || "").trim().toLowerCase();
  if (["paid", "pago", "approved", "aprovado", "success", "sucesso"].includes(stPg)) {
    return "PAGO";
  }
  if (["pending", "pendente", "in_process", "processing", "aguardando"].includes(stPg)) {
    return "PENDENTE";
  }

  const stReserva = String(reserva?.status || "").trim().toLowerCase();
  if (["paid", "pago"].includes(stReserva)) return "PAGO";
  return "PENDENTE";
}

// -----------------------------------------
// GET /gestor/reservas  → lista reservas do gestor
// Query:
//   - quadraId (opcional)
//   - data (opcional, YYYY-MM-DD)
//   - dataInicio (opcional, YYYY-MM-DD)
//   - dataFim (opcional, YYYY-MM-DD)
//   - incluirCanceladas=true (opcional)
// -----------------------------------------
app.get(
  "/gestor/reservas",
  authPainel,
  permitirTipos("GESTOR"),
  async (req, res) => {
    try {
      const gestorId = req.usuarioPainel.id;
      const {
        quadraId,
        data,
        dataInicio,
        dataFim,
        incluirCanceladas,
      } = req.query || {};

      const hoje = new Date();
      const hojeISO = formatDateISO(hoje);

      let fromISO = hojeISO;
      let toISO = hojeISO;

      if (data) {
        const dt = parseDataAgendamentoBr(data);
        if (!dt) {
          return res.status(400).json({
            error: "Parâmetro data inválido. Use AAAA-MM-DD ou DD/MM/AAAA.",
          });
        }
        fromISO = formatDateISO(dt);
        toISO = fromISO;
      } else {
        if (dataInicio) {
          const dtIni = parseDataAgendamentoBr(dataInicio);
          if (!dtIni) {
            return res.status(400).json({
              error: "Parâmetro dataInicio inválido. Use AAAA-MM-DD ou DD/MM/AAAA.",
            });
          }
          fromISO = formatDateISO(dtIni);
        }

        if (dataFim) {
          const dtFim = parseDataAgendamentoBr(dataFim);
          if (!dtFim) {
            return res.status(400).json({
              error: "Parâmetro dataFim inválido. Use AAAA-MM-DD ou DD/MM/AAAA.",
            });
          }
          toISO = formatDateISO(dtFim);
        }
      }

      if (toISO < fromISO) {
        return res.status(400).json({
          error: "dataFim não pode ser menor que dataInicio.",
        });
      }

      const { data: quadras, error: quadrasError } = await supabase
        .from("quadras")
        .select(`
          id,
          empresa_id,
          gestor_id,
          tipo,
          material,
          modalidade,
          modalidades,
          quantidade_quadras,
          apelido,
          descricao,
          status,
          created_at
        `)
        .eq("gestor_id", gestorId)
        .order("created_at", { ascending: true });

      if (quadrasError) {
        console.error("[GESTOR/RESERVAS][GET] Erro ao buscar quadras:", quadrasError);
        return res.status(500).json({
          error: "Erro ao buscar quadras do gestor.",
        });
      }

      const quadrasLista = quadras || [];

      if (quadrasLista.length === 0) {
        return res.json({
          quadras: [],
          reservas: [],
          filtros: {
            quadraId: quadraId || null,
            dataInicio: fromISO,
            dataFim: toISO,
          },
        });
      }

      let quadrasFiltradas = quadrasLista;

      if (quadraId) {
        quadrasFiltradas = quadrasLista.filter((q) => q.id === quadraId);

        if (quadrasFiltradas.length === 0) {
          return res.json({
            quadras: quadrasLista.map(mapQuadraGestorV2),
            reservas: [],
            filtros: {
              quadraId,
              dataInicio: fromISO,
              dataFim: toISO,
            },
          });
        }
      }

      const quadraIds = quadrasFiltradas.map((q) => q.id);

      let queryReservas = supabase
        .from("reservas")
        .select(`
          id,
          quadra_id,
          user_cpf,
          nome_cliente,
          data,
          hora,
          status,
          preco_total,
          pago_via_pix,
          created_at,
          updated_at,
          phone,
          id_transacao_pix,
          usuario_id,
          origem
        `)
        .in("quadra_id", quadraIds)
        .gte("data", fromISO)
        .lte("data", toISO)
        .order("data", { ascending: true })
        .order("hora", { ascending: true });

      if (String(incluirCanceladas || "").toLowerCase() !== "true") {
        queryReservas = queryReservas.not("status", "in", '(cancelled,canceled,cancelado,cancelada)');
      }

      const { data: reservas, error: reservasError } = await queryReservas;

      if (reservasError) {
        console.error("[GESTOR/RESERVAS][GET] Erro ao buscar reservas:", reservasError);
        return res.status(500).json({
          error: "Erro ao buscar reservas do gestor.",
        });
      }

      const reservasLista = reservas || [];
      const reservaIds = reservasLista.map((r) => r.id);

      let pagamentosMap = new Map();

      if (reservaIds.length > 0) {
        const { data: pagamentos, error: pagamentosError } = await supabase
          .from("pagamentos")
          .select(`
            id,
            reserva_id,
            status,
            meio_pagamento,
            created_at,
            updated_at
          `)
          .in("reserva_id", reservaIds)
          .order("updated_at", { ascending: false });

        if (pagamentosError) {
          console.error("[GESTOR/RESERVAS][GET] Erro ao buscar pagamentos:", pagamentosError);
        } else {
          for (const pg of pagamentos || []) {
            if (!pagamentosMap.has(pg.reserva_id)) {
              pagamentosMap.set(pg.reserva_id, pg);
            }
          }
        }
      }

      const quadrasMap = new Map(
        quadrasLista.map((q) => [q.id, q])
      );

      const reservasComQuadra = reservasLista.map((reserva) => {
        const quadra = quadrasMap.get(reserva.quadra_id) || null;
        const pagamento = pagamentosMap.get(reserva.id) || null;
        const statusPagamento = statusPagamentoReserva(reserva, pagamento);

        return {
          ...reserva,
          nome: reserva.nome_cliente || "",
          usuario_nome: reserva.nome_cliente || "",
          status_pagamento: statusPagamento,
          pago_via_pix_db: !!reserva.pago_via_pix,
          // compatibilidade visual temporária com o frontend atual
          pago_via_pix: statusPagamento === "PAGO",
          quadra: quadra ? mapQuadraGestorV2(quadra) : null,
        };
      });

      return res.json({
        quadras: quadrasLista.map(mapQuadraGestorV2),
        reservas: reservasComQuadra,
        filtros: {
          quadraId: quadraId || null,
          dataInicio: fromISO,
          dataFim: toISO,
        },
      });
    } catch (err) {
      console.error("[GESTOR/RESERVAS][GET] Erro inesperado:", err);
      return res.status(500).json({
        error: "Erro interno em /gestor/reservas.",
      });
    }
  }
);
// -----------------------------------------
// GET /gestor/reservas/:id  → detalhe de UMA reserva do gestor
// Usado quando o Gestor clica num horário vermelho
// Retorna:
//   - reserva  (dados da tabela reservas)
//   - quadra   (dados básicos da quadra, para exibir nome dinâmico etc.)
// -----------------------------------------
app.get("/gestor/reservas/:id", autenticarPainel, async (req, res) => {
  try {
    const gestorId = req.user.id;
    const reservaId = req.params.id;

    if (!gestorId) {
      return res.status(400).json({
        error: "Token inválido em /gestor/reservas/:id",
      });
    }

    if (!reservaId) {
      return res.status(400).json({
        error: "Parâmetro :id é obrigatório em /gestor/reservas/:id",
      });
    }

    // 1) Busca a reserva
    const { data: reserva, error: reservaError } = await supabase
      .from("reservas")
.select(
  `
  id,
  quadra_id,
  user_cpf,
  data,
  hora,
  status,
  preco_total,
  pago_via_pix,
  origem,
  created_at,
  phone,
  id_transacao_pix,
  usuario_id
`
)

      .eq("id", reservaId)
      .single();

    if (reservaError) {
      console.error(
        "[GESTOR/RESERVAS][GET/:id] Erro ao buscar reserva:",
        reservaError
      );
      return res.status(500).json({
        error: "Erro ao buscar reserva em /gestor/reservas/:id",
      });
    }

    if (!reserva) {
      return res.status(404).json({
        error: "Reserva não encontrada.",
      });
    }

    // 2) Busca a quadra associada
    const { data: quadra, error: quadraError } = await supabase
      .from("quadras")
      .select(
        `
        id,
        empresa_id,
        gestor_id,
        tipo,
        material,
        modalidade,
        informacoes,
        aviso,
        status
      `
      )
      .eq("id", reserva.quadra_id)
      .single();

    if (quadraError) {
      console.error(
        "[GESTOR/RESERVAS][GET/:id] Erro ao buscar quadra da reserva:",
        quadraError
      );
      return res.status(500).json({
        error: "Erro ao buscar quadra associada à reserva.",
      });
    }

    if (!quadra) {
      return res.status(404).json({
        error: "Quadra associada à reserva não encontrada.",
      });
    }

    // 3) Garante que a quadra dessa reserva pertence ao gestor logado
    if (quadra.gestor_id !== gestorId) {
      console.warn(
        "[GESTOR/RESERVAS][GET/:id] Reserva não pertence a este gestor:",
        {
          gestorId,
          quadraGestorId: quadra.gestor_id,
        }
      );
      return res.status(403).json({
        error: "Esta reserva não pertence a nenhuma quadra deste gestor.",
      });
    }

    // 4) Monta resposta (já pronta para preencher o formulário de edição)
    const resposta = {
      reserva,
      quadra: {
        ...quadra,
        nome_dinamico: buildNomeQuadraDinamico
          ? buildNomeQuadraDinamico(quadra)
          : undefined,
      },
    };

    return res.json(resposta);
  } catch (err) {
    console.error("[GESTOR/RESERVAS][GET/:id] Erro inesperado:", err);
    return res.status(500).json({
      error: "Erro interno em /gestor/reservas/:id",
    });
  }
});

// -----------------------------------------
// GET /gestor/reservas/grade → grade tipo "cinema" de uma quadra
// Query:
//   - quadraId  (obrigatório)
//   - dataInicio (opcional, AAAA-MM-DD ou DD/MM/AAAA; default: hoje)
//   - dataFim    (opcional, AAAA-MM-DD ou DD/MM/AAAA; default: dataInicio + 6 dias)
//   - filtro     (opcional: "disponivel", "reservada", "bloqueado", "todas"; default: "todas")
// Retorno: slots por dia/hora com status: DISPONIVEL | RESERVADO | BLOQUEADO
// -----------------------------------------
app.get("/gestor/reservas/grade", autenticarPainel, async (req, res) => {
  try {
    const gestorId = req.user.id;
    const { quadraId, dataInicio, dataFim, filtro } = req.query || {};

    if (!gestorId) {
      return res.status(400).json({
        error: "Token inválido ou sem id de usuário em /gestor/reservas/grade",
      });
    }

    if (!quadraId) {
      return res.status(400).json({
        error: "Parâmetro quadraId é obrigatório em /gestor/reservas/grade",
      });
    }

    // 1) Garante que a quadra pertence ao Gestor (reaproveita helper já existente)
    try {
      await validarQuadraDoGestor(quadraId, gestorId);
    } catch (e) {
      console.error("[GESTOR/RESERVAS/GRADE] Quadra inválida:", e);
      return res.status(403).json({
        error: "Quadra não pertence a este gestor ou não existe.",
      });
    }

    // 2) Trata datas (usa o mesmo parser do fluxo de agendamento)
    const hoje = new Date();
    let dtInicio =
      dataInicio && dataInicio.trim()
        ? parseDataAgendamentoBr(dataInicio)
        : hoje;
    if (!dtInicio || Number.isNaN(dtInicio.getTime())) {
      return res.status(400).json({
        error:
          "dataInicio inválida. Use AAAA-MM-DD ou DD/MM/AAAA em /gestor/reservas/grade.",
      });
    }

    let dtFim;
    if (dataFim && dataFim.trim()) {
      dtFim = parseDataAgendamentoBr(dataFim);
      if (!dtFim || Number.isNaN(dtFim.getTime())) {
        return res.status(400).json({
          error:
            "dataFim inválida. Use AAAA-MM-DD ou DD/MM/AAAA em /gestor/reservas/grade.",
        });
      }
    } else {
      // Default: 7 dias de janela (hoje + 6)
      dtFim = new Date(dtInicio);
      dtFim.setDate(dtFim.getDate() + 6);
    }

    // Garante dtInicio <= dtFim
    if (dtFim.getTime() < dtInicio.getTime()) {
      const tmp = dtInicio;
      dtInicio = dtFim;
      dtFim = tmp;
    }

    // Limita range a 31 dias para não sobrecarregar
    const MS_DIA = 24 * 60 * 60 * 1000;
    const diffDias = Math.round((dtFim - dtInicio) / MS_DIA);
    if (diffDias > 31) {
      return res.status(400).json({
        error:
          "Intervalo máximo permitido em /gestor/reservas/grade é de 31 dias.",
      });
    }

    const fromISO = formatDateISO(dtInicio);
    const toISO = formatDateISO(dtFim);

    // Normaliza filtro
    const filtroNorm = (filtro || "todas").toLowerCase();
    const filtroValido = ["todas", "disponivel", "reservada", "bloqueado"];
    const filtroFinal = filtroValido.includes(filtroNorm)
      ? filtroNorm
      : "todas";

    // 3) Busca regras de horários da quadra (por dia da semana)
    const { data: regras, error: regrasError } = await supabase
      .from("regras_horarios")
      .select("id, dia_da_semana, hora_inicio, hora_fim, valor")
      .eq("id_quadra", quadraId)
      .order("dia_da_semana", { ascending: true })
      .order("hora_inicio", { ascending: true });

    if (regrasError) {
      console.error(
        "[GESTOR/RESERVAS/GRADE] Erro ao buscar regras_horarios:",
        regrasError
      );
      return res.status(500).json({
        error: "Erro ao buscar regras de horários em /gestor/reservas/grade",
      });
    }

    // Se não há regras, não há nada para mostrar
    if (!regras || regras.length === 0) {
      return res.status(200).json({
        quadra_id: quadraId,
        data_inicio: fromISO,
        data_fim: toISO,
        filtro: filtroFinal,
        slots: [],
      });
    }

    // 4) Busca reservas da quadra no intervalo
    const { data: reservas, error: reservasError } = await supabase
      .from("reservas")
      .select(
        `
        id,
        quadra_id,
        data,
        hora,
        status,
        preco_total,
        pago_via_pix,
        user_cpf,
        phone,
        id_transacao_pix,
        usuario_id,
        created_at
      `
      )
      .eq("quadra_id", quadraId)
      .gte("data", fromISO)
      .lte("data", toISO)
      .order("data", { ascending: true })
      .order("hora", { ascending: true });

    if (reservasError) {
      console.error(
        "[GESTOR/RESERVAS/GRADE] Erro ao buscar reservas:",
        reservasError
      );
      return res.status(500).json({
        error: "Erro ao buscar reservas em /gestor/reservas/grade",
      });
    }

    // 5) Busca bloqueios da quadra no intervalo
    const { data: bloqueios, error: bloqueiosError } = await supabase
      .from("bloqueios_quadra")
      .select(
        `
        id,
        quadra_id,
        data,
        hora_inicio,
        hora_fim,
        motivo,
        created_at
      `
      )
      .eq("quadra_id", quadraId)
      .gte("data", fromISO)
      .lte("data", toISO)
      .order("data", { ascending: true })
      .order("hora_inicio", { ascending: true });

    if (bloqueiosError) {
      console.error(
        "[GESTOR/RESERVAS/GRADE] Erro ao buscar bloqueios:",
        bloqueiosError
      );
      return res.status(500).json({
        error: "Erro ao buscar bloqueios em /gestor/reservas/grade",
      });
    }

    // 6) Indexa reservas por (data|hora) só se estiverem ocupando o slot
    const reservasPorChave = new Map();
    for (const r of reservas || []) {
      // Considera somente pending/paid como ocupando o horário.
      if (!r || !["pending", "paid"].includes(r.status)) continue;
      const chave = `${r.data}|${r.hora}`;
      reservasPorChave.set(chave, r);
    }

    // 7) Indexa bloqueios por data
    const bloqueiosPorData = new Map();
    for (const b of bloqueios || []) {
      if (!b || !b.data) continue;
      const lista = bloqueiosPorData.get(b.data) || [];
      lista.push(b);
      bloqueiosPorData.set(b.data, lista);
    }

    // Helper para HH:MM -> minutos
    function horaParaMinutos(horaStr) {
      if (!horaStr || typeof horaStr !== "string") return null;
      const [hStr, mStr] = horaStr.split(":");
      const h = Number(hStr);
      const m = Number(mStr ?? "0");
      if (
        Number.isNaN(h) ||
        Number.isNaN(m) ||
        h < 0 ||
        h > 23 ||
        m < 0 ||
        m > 59
      ) {
        return null;
      }
      return h * 60 + m;
    }

    // Helper: verifica se o slot [horaSlot, horaSlot + 60) está dentro de algum bloqueio do dia
    function encontrarBloqueioParaSlot(dataISO, horaSlot) {
      const lista = bloqueiosPorData.get(dataISO);
      if (!lista || lista.length === 0) return null;

      const slotInicioMin = horaParaMinutos(horaSlot);
      if (slotInicioMin === null) return null;
      const slotFimMin = slotInicioMin + 60;

      for (const b of lista) {
        const iniB = horaParaMinutos(b.hora_inicio);
        const fimB = horaParaMinutos(b.hora_fim);
        if (iniB === null || fimB === null) continue;

        // Interseção simples: se o intervalo do slot tem sobreposição com o bloqueio
        const sobrepoe = !(slotFimMin <= iniB || slotInicioMin >= fimB);
        if (sobrepoe) {
          return b;
        }
      }
      return null;
    }

    // 8) Monta a grade por dia + regras (cada regra já é 1 slot de 1h)
    const slots = [];
    const regrasPorDiaSemana = new Map();
    for (const r of regras) {
      const dia = r.dia_da_semana;
      const lista = regrasPorDiaSemana.get(dia) || [];
      lista.push(r);
      regrasPorDiaSemana.set(dia, lista);
    }

    const dtIter = new Date(dtInicio);
    while (dtIter.getTime() <= dtFim.getTime()) {
      const dataISO = formatDateISO(dtIter);
      const diaSemana = dtIter.getDay(); // 0 = Domingo ... 6 = Sábado

      const regrasDia = regrasPorDiaSemana.get(diaSemana) || [];
      for (const regra of regrasDia) {
        const hora = regra.hora_inicio;
        const chave = `${dataISO}|${hora}`;
        const reserva = reservasPorChave.get(chave) || null;
        const bloqueio = encontrarBloqueioParaSlot(dataISO, hora);

        let statusSlot = "DISPONIVEL";
        if (bloqueio) {
          statusSlot = "BLOQUEADO"; // cinza
        }
        if (reserva) {
          statusSlot = "RESERVADO"; // vermelho tem prioridade visual
        }

        // Aplica filtro (se não for "todas")
        if (filtroFinal === "disponivel" && statusSlot !== "DISPONIVEL") {
          continue;
        }
        if (filtroFinal === "reservada" && statusSlot !== "RESERVADO") {
          continue;
        }
        if (filtroFinal === "bloqueado" && statusSlot !== "BLOQUEADO") {
          continue;
        }

        slots.push({
          data: dataISO,
          hora,
          status: statusSlot, // DISPONIVEL | RESERVADO | BLOQUEADO
          preco_hora: regra.valor,
          reserva,
          bloqueio,
        });
      }

      dtIter.setDate(dtIter.getDate() + 1);
    }

    return res.status(200).json({
      quadra_id: quadraId,
      data_inicio: fromISO,
      data_fim: toISO,
      filtro: filtroFinal,
      slots,
    });
  } catch (err) {
    console.error("[GESTOR/RESERVAS/GRADE] Erro inesperado:", err);
    return res.status(500).json({
      error: "Erro interno em /gestor/reservas/grade",
    });
  }
});
// -----------------------------------------
// ADMIN - SLOTS DAS RESERVAS (VISUALIZAÇÃO ESTILO CINEMA)
// -----------------------------------------
// GET /admin/reservas/grade
// Query params:
//   - quadraId (obrigatório)
//   - dataInicio (opcional: AAAA-MM-DD ou DD/MM/AAAA; default: hoje)
//   - dataFim    (opcional: AAAA-MM-DD ou DD/MM/AAAA; default: dataInicio + 6 dias)
//   - filtro     (opcional: "disponivel" | "reservada" | "bloqueado" | "todas"; default: "todas")
// Retorno: slots por dia/hora com status: DISPONIVEL | RESERVADO | BLOQUEADO
// -----------------------------------------
app.get(
  "/admin/reservas/grade",
  autenticarPainel,
  garantirAdmin,
  async (req, res) => {
    try {
      const { quadraId, dataInicio, dataFim, filtro } = req.query || {};

      if (!quadraId) {
        return res.status(400).json({
          error: "Parâmetro quadraId é obrigatório em /admin/reservas/grade",
        });
      }

      // 1) Trata datas (reaproveita o mesmo parser do sistema)
      const hoje = new Date();
      let dtInicio =
        dataInicio && String(dataInicio).trim()
          ? parseDataAgendamentoBr(String(dataInicio))
          : hoje;

      if (!dtInicio || Number.isNaN(dtInicio.getTime())) {
        return res.status(400).json({
          error:
            "dataInicio inválida. Use AAAA-MM-DD ou DD/MM/AAAA em /admin/reservas/grade.",
        });
      }

      let dtFim;
      if (dataFim && String(dataFim).trim()) {
        dtFim = parseDataAgendamentoBr(String(dataFim));
        if (!dtFim || Number.isNaN(dtFim.getTime())) {
          return res.status(400).json({
            error:
              "dataFim inválida. Use AAAA-MM-DD ou DD/MM/AAAA em /admin/reservas/grade.",
          });
        }
      } else {
        dtFim = new Date(dtInicio);
        dtFim.setDate(dtFim.getDate() + 6);
      }

      // garante dtInicio <= dtFim
      if (dtFim.getTime() < dtInicio.getTime()) {
        const tmp = dtInicio;
        dtInicio = dtFim;
        dtFim = tmp;
      }

      // limita range (31 dias)
      const MS_DIA = 24 * 60 * 60 * 1000;
      const diffDias = Math.round((dtFim - dtInicio) / MS_DIA);
      if (diffDias > 31) {
        return res.status(400).json({
          error:
            "Intervalo máximo permitido em /admin/reservas/grade é de 31 dias.",
        });
      }

      const dtInicioISO = formatDateISO(dtInicio); // helper já existe no seu index
      const dtFimISO = formatDateISO(dtFim);

      // 2) Busca reservas do período (paid/pending bloqueiam, canceled não bloqueia)
const { data: reservas, error: errR } = await supabase
  .from("reservas")
  .select(
    `
    id,
    quadra_id,
    data,
    hora,
    status,
    origem,
    user_cpf,
    phone,
    preco_total
  `
  )
  .eq("quadra_id", quadraId)
  .gte("data", dtInicioISO)
  .lte("data", dtFimISO);



      if (errR) {
        console.error("[ADMIN/RESERVAS/GRADE] Erro ao buscar reservas:", errR);
        return res.status(500).json({
          error: "Erro ao buscar reservas em /admin/reservas/grade",
          detail: errR.message,
        });
      }

      // 3) Busca bloqueios do período
      const { data: bloqueios, error: errB } = await supabase
        .from("bloqueios_quadra")
        .select("id, quadra_id, data, hora_inicio, hora_fim")
        .eq("quadra_id", quadraId)
        .gte("data", dtInicioISO)
        .lte("data", dtFimISO);

      if (errB) {
        console.error("[ADMIN/RESERVAS/GRADE] Erro ao buscar bloqueios:", errB);
        return res.status(500).json({
          error: "Erro ao buscar bloqueios em /admin/reservas/grade",
          detail: errB.message,
        });
      }

      // 4) Busca regras de horários/preços (agenda) — schema REAL:
// regras_horarios: id_quadra, dia_da_semana, hora_inicio, hora_fim, valor
const { data: regrasRaw, error: errA } = await supabase
  .from("regras_horarios")
  .select("id, id_quadra, dia_da_semana, hora_inicio, hora_fim, valor")
  .eq("id_quadra", quadraId);

if (errA) {
  console.error("[ADMIN/RESERVAS/GRADE] Erro ao buscar agenda:", errA);
  return res.status(500).json({
    error: "Erro ao buscar agenda em /admin/reservas/grade",
    detail: errA.message,
  });
}

// Normaliza para o resto do código continuar igual (sem refatorar tudo)
const regras = (regrasRaw || []).map((r) => ({
  ...r,
  quadra_id: r.id_quadra,                 // alias
  dia_semana: r.dia_da_semana,            // alias
  preco_hora: r.valor,                    // alias
}));



      // 5) Monta mapas rápidos
      const mapReservas = new Map();
      (reservas || []).forEach((r) => {
        // chave = dataISO + "|" + hora
        const dataISO = String(r.data || "").slice(0, 10);
        const hora = String(r.hora || "");
        if (!dataISO || !hora) return;

        // paid/pending bloqueiam; canceled não
        const st = String(r.status || "").toLowerCase();
        if (st === "canceled") return;

        mapReservas.set(`${dataISO}|${hora}`, r);
      });

      const bloqueadoNoHorario = (dataISO, horaStr) => {
        const horaMin = String(horaStr || "").slice(0, 5);
        for (const b of bloqueios || []) {
          const d = String(b.data || "").slice(0, 10);
          if (d !== dataISO) continue;

          const hi = String(b.hora_inicio || "").slice(0, 5);
          const hf = String(b.hora_fim || "").slice(0, 5);

          // intervalo [hi, hf) — mesmo padrão do restante do sistema
          if (horaMin >= hi && horaMin < hf) return true;
        }
        return false;
      };

      const diaSemanaIndex = (dateObj) => {
        // JS: 0=Dom .. 6=Sáb  | seu banco normalmente usa 0..6 também
        return dateObj.getDay();
      };

      const rangeDias = [];
      for (let d = new Date(dtInicio); d <= dtFim; d = new Date(d.getTime() + MS_DIA)) {
        rangeDias.push(new Date(d));
      }

      // 6) Gera grade: para cada dia, slots pelas regras
      const filtroNorm = String(filtro || "todas").toLowerCase();

      const grade = rangeDias.map((dia) => {
        const dataISO = formatDateISO(dia);
        const dow = diaSemanaIndex(dia);

        const regrasDia = (regras || []).filter(
          (r) => Number(r.dia_semana) === Number(dow)
        );

        const slots = [];

        // para cada regra, cria slots de 1h em 1h
        for (const rg of regrasDia) {
          const hi = String(rg.hora_inicio || "").slice(0, 5);
          const hf = String(rg.hora_fim || "").slice(0, 5);
          if (!hi || !hf) continue;

          const [h1, m1] = hi.split(":").map(Number);
          const [h2, m2] = hf.split(":").map(Number);

          // converte para minutos
          let ini = h1 * 60 + (m1 || 0);
          const fim = h2 * 60 + (m2 || 0);

          while (ini < fim) {
            const hIni = String(Math.floor(ini / 60)).padStart(2, "0");
            const mIni = String(ini % 60).padStart(2, "0");
            const horaSlot = `${hIni}:${mIni}`;

            const reserva = mapReservas.get(`${dataISO}|${horaSlot}`) || null;
            const bloqueado = bloqueadoNoHorario(dataISO, horaSlot);

            let statusSlot = "DISPONIVEL";
            if (bloqueado) statusSlot = "BLOQUEADO";
            else if (reserva) statusSlot = "RESERVADO";

            const slotObj = {
              data: dataISO,
              hora: horaSlot,
              preco_hora: rg.preco_hora ?? 0,
              status: statusSlot,
              reserva: reserva
                ? {
                    id: reserva.id,
                    status: reserva.status,
                    origem: reserva.origem,
                    cpf: reserva.user_cpf,
                    phone: reserva.phone,
                    preco_total: reserva.preco_total,
                  }
                : null,
            };

            // aplica filtro
            if (filtroNorm === "todas") slots.push(slotObj);
            else if (filtroNorm === "disponivel" && statusSlot === "DISPONIVEL")
              slots.push(slotObj);
            else if (filtroNorm === "reservada" && statusSlot === "RESERVADO")
              slots.push(slotObj);
            else if (filtroNorm === "bloqueado" && statusSlot === "BLOQUEADO")
              slots.push(slotObj);

            ini += 60; // 1h
          }
        }

        return { data: dataISO, dia_semana: dow, slots };
      });

      return res.status(200).json({ grade });
    } catch (err) {
      console.error("[ADMIN/RESERVAS/GRADE] Erro inesperado:", err);
      return res.status(500).json({
        error: "Erro inesperado em /admin/reservas/grade",
        detail: err.message,
      });
    }
  }
);

// -----------------------------------------
// CRUD de Reservas via Painel do Gestor
// -----------------------------------------

// Helper interno para validar hora HH:MM
function validarHoraHHMM(hora) {
  if (!hora || typeof hora !== "string") return null;
  const m = hora.match(/^(\d{2}):(\d{2})$/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (
    Number.isNaN(h) ||
    Number.isNaN(min) ||
    h < 0 ||
    h > 23 ||
    min < 0 ||
    min > 59
  ) {
    return null;
  }
  return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}

// -----------------------------------------
// POST /gestor/reservas → criar reserva manual (painel Gestor)
// Regras novas:
// - não permite data passada
// - não permite horário vencido no mesmo dia
// - exige hora cheia
// - respeita regras_horarios
// - respeita bloqueios_quadra
// - respeita quantidade_quadras
// -----------------------------------------
app.post(
  "/gestor/reservas",
  authPainel,
  permitirTipos("GESTOR"),
  async (req, res) => {
    try {
      const gestorId = req.usuarioPainel.id;
      const {
        quadraId,
        data,
        hora,
        nome,
        cpf,
        phone,
        valor,
      } = req.body || {};

      if (!quadraId || !data || !hora || !cpf || !nome) {
        return res.status(400).json({
          error: "Campos obrigatórios: quadraId, data, hora, nome e cpf.",
        });
      }

      const horaHHMM = normalizarHoraReservaPainel(hora);
      if (!horaHHMM) {
        return res.status(400).json({
          error: "Hora inválida. Use o formato HH:MM.",
        });
      }

      if (!horaHHMM.endsWith(":00")) {
        return res.status(400).json({
          error: "A reserva manual deve ser criada em hora cheia.",
        });
      }

      const dataObj = parseDataAgendamentoBr(data);
      if (!dataObj) {
        return res.status(400).json({
          error: "Data inválida. Use AAAA-MM-DD ou DD/MM/AAAA.",
        });
      }

      const dataISO = formatDateISO(dataObj);
      const inicioReserva = criarDataHoraLocalReserva(dataISO, horaHHMM);
      const agora = new Date();

      if (inicioReserva.getTime() < agora.getTime()) {
        return res.status(400).json({
          error: "Não é permitido criar reserva em data/horário passado.",
        });
      }

      const { data: quadra, error: erroQuadra } = await supabase
        .from("quadras")
        .select(`
          id,
          gestor_id,
          status,
          quantidade_quadras,
          empresa_id
        `)
        .eq("id", quadraId)
        .single();

      if (erroQuadra) {
        console.error("[GESTOR/RESERVAS][POST] Erro ao buscar quadra:", erroQuadra);
        return res.status(500).json({ error: "Erro ao validar quadra." });
      }

      if (!quadra || String(quadra.gestor_id) !== String(gestorId)) {
        return res.status(403).json({ error: "Quadra não pertence a este gestor." });
      }

      if (String(quadra.status || "").toLowerCase() !== "ativa") {
        return res.status(400).json({ error: "A quadra está inativa e não pode receber reservas." });
      }

      // anti-duplicidade
      const { data: existentes, error: exErr } = await supabase
        .from("reservas")
        .select("id, status")
        .eq("quadra_id", quadraId)
        .eq("data", dataISO)
        .eq("hora", horaHHMM);

      if (exErr) {
        console.error("[GESTOR/RESERVAS][POST] Erro ao checar duplicidade:", exErr);
        return res.status(500).json({ error: "Erro ao validar disponibilidade." });
      }

      const ocupadas = (existentes || []).filter((r) => isReservaBloqueante(r.status)).length;
      const capacidade = Math.max(1, Number(quadra.quantidade_quadras || 1));

      if (ocupadas >= capacidade) {
        return res.status(409).json({ error: "Horário já está totalmente ocupado para esta quadra." });
      }

      const { empresa, error: erroEmpresa } = await buscarEmpresaDoGestorComTrial(gestorId);
      if (erroEmpresa || !empresa) {
        console.error("[GESTOR/RESERVAS][POST] Erro ao buscar empresa/trial:", erroEmpresa);
        return res.status(500).json({ error: "Erro ao validar empresa do gestor." });
      }

      // regra nova: reserva manual/painel = offline pendente
      const reservaBase = {
        quadra_id: quadraId,
        user_cpf: cpf || null,
        phone: phone || null,
        nome_cliente: nome || null,
        data: dataISO,
        hora: horaHHMM,
        status: "pending",
        origem: "painel",
        preco_total: Number(valor || 0),
        pago_via_pix: false,
        id_transacao_pix: null,
      };

      const regraTaxa = calcularTaxaNovaRegra({
        empresa,
        reserva: reservaBase,
      });

      const payload = {
        ...reservaBase,
        taxa_plataforma: regraTaxa.taxa,
      };

      const { data: criada, error: insErr } = await supabase
        .from("reservas")
        .insert([payload])
        .select(`
          id,
          quadra_id,
          user_cpf,
          data,
          hora,
          status,
          preco_total,
          taxa_plataforma,
          created_at,
          phone,
          origem,
          pago_via_pix,
          id_transacao_pix
        `)
        .single();

      if (insErr) {
        console.error("[GESTOR/RESERVAS][POST] Erro ao inserir:", insErr);
        return res.status(500).json({ error: "Erro ao criar reserva." });
      }

      await criarOuAtualizarPagamentoDaReserva(criada, quadra, empresa);

      return res.status(201).json({
        item: criada,
        financeiro: {
          taxa_plataforma: regraTaxa.taxa,
          tipo_taxa: regraTaxa.tipo_taxa,
        },
      });
    } catch (err) {
      console.error("[GESTOR/RESERVAS][POST] Erro inesperado:", err);
      return res.status(500).json({ error: "Erro interno ao criar reserva." });
    }
  }
);
app.get(
  "/gestor/reservas/calendario",
  authPainel,
  permitirTipos("GESTOR"),
  async (req, res) => {
    try {
      const gestorId = req.usuarioPainel.id;
      const dataInicio = parseDateISO(req.query?.data_inicio);
      const dataFim = parseDateISO(req.query?.data_fim);

      if (!dataInicio || !dataFim) {
        return res.status(400).json({
          error: "data_inicio e data_fim são obrigatórios no formato YYYY-MM-DD.",
        });
      }

      if (dataFim < dataInicio) {
        return res.status(400).json({
          error: "data_fim não pode ser anterior a data_inicio.",
        });
      }

      const { data: quadras, error: quadrasError } = await supabase
        .from("quadras")
        .select("id, tipo, material, modalidade, empresa_id")
        .eq("gestor_id", gestorId);

      if (quadrasError) {
        console.error("[GESTOR/CALENDARIO] Erro ao buscar quadras:", quadrasError);
        return res.status(500).json({
          error: "Erro ao buscar quadras do gestor.",
        });
      }

      const quadraIds = (quadras || []).map((q) => q.id).filter(Boolean);
      if (!quadraIds.length) return res.json([]);

      const quadrasMap = new Map((quadras || []).map((q) => [q.id, q]));

      const { data: reservas, error: reservasError } = await supabase
        .from("reservas")
        .select(`
          id,
          quadra_id,
          usuario_id,
          nome_cliente,
          user_cpf,
          phone,
          data,
          hora,
          status,
          preco_total,
          pago_via_pix,
          created_at
        `)
        .in("quadra_id", quadraIds)
        .gte("data", dataInicio)
        .lte("data", dataFim)
        .order("data", { ascending: true })
        .order("hora", { ascending: true });

      if (reservasError) {
        console.error("[GESTOR/CALENDARIO] Erro ao buscar reservas:", reservasError);
        return res.status(500).json({
          error: "Erro ao buscar reservas do calendário.",
        });
      }

      const usuarioIds = [...new Set(
        (reservas || []).map((r) => r.usuario_id).filter(Boolean)
      )];

      let usuariosMap = new Map();

      if (usuarioIds.length > 0) {
        const { data: usuarios, error: usuariosError } = await supabase
          .from("usuarios")
          .select("id, nome_completo, cpf, celular")
          .in("id", usuarioIds);

        if (usuariosError) {
          console.warn("[GESTOR/CALENDARIO] Aviso ao buscar usuários:", usuariosError);
        } else {
          usuariosMap = new Map((usuarios || []).map((u) => [u.id, u]));
        }
      }

      const itens = (reservas || []).map((reserva) => {
        const quadra = quadrasMap.get(reserva.quadra_id) || null;
        const usuario = reserva.usuario_id
          ? usuariosMap.get(reserva.usuario_id)
          : null;

        return {
          id: reserva.id,
          data: reserva.data,
          hora: reserva.hora,
          status: reserva.status,
          preco_total: Number(reserva.preco_total || 0),
          pago_via_pix: !!reserva.pago_via_pix,
          created_at: reserva.created_at,
          quadra: quadra
            ? {
                id: quadra.id,
                nome: buildNomeQuadraDinamico(quadra),
                empresa_id: quadra.empresa_id,
              }
            : null,
          cliente: {
            usuario_id: reserva.usuario_id || null,
            nome:
              String(reserva.nome_cliente || usuario?.nome_completo || "").trim() ||
              "Cliente sem nome",
            cpf:
              normalizarCpf(
                String(reserva.user_cpf || usuario?.cpf || "").replace(/\D/g, "")
              ) || "—",
            telefone:
              String(reserva.phone || usuario?.celular || "").trim() || "—",
          },
        };
      });

      return res.json(itens);
    } catch (err) {
      console.error("[GESTOR/CALENDARIO] Erro geral:", err);
      return res.status(500).json({
        error: "Erro interno ao carregar calendário global.",
      });
    }
  }
);
// -----------------------------------------
// PUT /gestor/reservas/:id → editar reserva (painel Gestor)
// - Permite alterar: quadra, data, hora, cpf, telefone, valor
// - NÃO permite editar reservas canceladas
// - Garante que a reserva pertence a uma quadra do gestor logado
// - Respeita a regra: pending/paid = reservado; cancelled = libera
// -----------------------------------------
app.put("/gestor/reservas/:id", autenticarPainel, async (req, res) => {
  try {
    const gestorId = String(req.user?.id || "");
    const reservaId = req.params.id;
    const { quadraId, data, hora, cpf, phone, valor } = req.body || {};

    if (!gestorId) {
      return res
        .status(401)
        .json({ error: "Usuário gestor não identificado." });
    }

    if (!reservaId) {
      return res.status(400).json({
        error: "Parâmetro :id é obrigatório em /gestor/reservas/:id.",
      });
    }

    // 1) Buscar reserva + quadra associada para validar o dono
    const { data: reservaExistente, error: erroReserva } = await supabase
      .from("reservas")
      .select(
        `
        id,
        quadra_id,
        data,
        hora,
        status,
        preco_total,
        user_cpf,
        phone,
        pago_via_pix,
        id_transacao_pix,
        quadras (
          id,
          gestor_id
        )
      `
      )
      .eq("id", reservaId)
      .single();

    if (erroReserva) {
      console.error(
        "[GESTOR/RESERVAS][UPDATE] Erro ao buscar reserva para edição:",
        erroReserva
      );
      return res.status(500).json({
        error: "Erro ao buscar reserva em /gestor/reservas/:id.",
      });
    }

    if (!reservaExistente) {
      return res.status(404).json({
        error: "Reserva não encontrada em /gestor/reservas/:id.",
      });
    }

    // Garantir que a reserva pertence a uma quadra do gestor logado
    const quadraReserva = reservaExistente.quadras;
    if (!quadraReserva || String(quadraReserva.gestor_id) !== gestorId) {
      return res.status(403).json({
        error:
          "Você não tem permissão para editar esta reserva (quadra não pertence ao gestor logado).",
      });
    }

    // Não permitir edição de reservas canceladas
    if (
      reservaExistente.status === "cancelled" ||
      reservaExistente.status === "canceled"
    ) {
      return res.status(400).json({
        error: "Não é possível editar uma reserva cancelada.",
      });
    }

    // Helper: normalizar hora para HH:MM (evita 18:00:00 vs 18:00)
    const normalizarHoraHHMM = (h) => {
      if (!h) return h;
      const s = String(h).trim();
      if (s.length >= 5) return s.slice(0, 5);
      return s;
    };

    // 2) Definir novos valores (fallback para o atual)
    const quadraIdNovo = quadraId || reservaExistente.quadra_id;
    const dataNova = data || reservaExistente.data;
    const horaNova = normalizarHoraHHMM(hora || reservaExistente.hora);
    const cpfNovo = cpf || reservaExistente.user_cpf;
    const phoneNovo = phone || reservaExistente.phone;

    // valor: se vier vazio/null/NaN, salva null (não força 0)
    let valorNovo = null;
    if (valor !== undefined && valor !== null && String(valor).trim() !== "") {
      const n = Number(valor);
      valorNovo = Number.isFinite(n) ? n : null;
    } else if (reservaExistente.preco_total !== undefined && reservaExistente.preco_total !== null) {
      const n = Number(reservaExistente.preco_total);
      valorNovo = Number.isFinite(n) ? n : null;
    }

    // 3) Se mudou a quadra, conferir se a nova quadra também é do gestor
    if (quadraId && quadraId !== reservaExistente.quadra_id) {
      const { data: quadraNova, error: erroQuadraNova } = await supabase
        .from("quadras")
        .select("id, gestor_id")
        .eq("id", quadraIdNovo)
        .single();

      if (erroQuadraNova) {
        console.error(
          "[GESTOR/RESERVAS][UPDATE] Erro ao validar nova quadra:",
          erroQuadraNova
        );
        return res.status(500).json({
          error:
            "Erro ao validar a nova quadra em /gestor/reservas/:id (PUT).",
        });
      }

      if (!quadraNova || String(quadraNova.gestor_id) !== gestorId) {
        return res.status(403).json({
          error:
            "Você não pode mover a reserva para uma quadra que não pertence ao gestor logado.",
        });
      }
    }

    // 4) Verificar conflito de horário na nova quadra/data/hora
    // Regra: qualquer reserva pending ou paid bloqueia o horário
    const { data: conflito, error: erroConflito } = await supabase
      .from("reservas")
      .select("id, status")
      .eq("quadra_id", quadraIdNovo)
      .eq("data", dataNova)
      .eq("hora", horaNova)
      .in("status", ["pending", "paid"])
      .neq("id", reservaId)
      .maybeSingle();

    if (erroConflito) {
      console.error(
        "[GESTOR/RESERVAS][UPDATE] Erro ao checar conflito:",
        erroConflito
      );
      return res.status(500).json({
        error: "Erro ao verificar conflito de horário em /gestor/reservas/:id.",
      });
    }

    if (conflito) {
      return res.status(409).json({
        error: "HORARIO_OCUPADO",
        detalhe:
          "Já existe outra reserva ativa (pending/paid) para esta quadra nesta data e horário.",
      });
    }

    // 5) Atualizar a reserva
    const { data: reservaAtualizada, error: erroUpdate } = await supabase
      .from("reservas")
      .update({
        quadra_id: quadraIdNovo,
        data: dataNova,
        hora: horaNova,
        user_cpf: cpfNovo,
        phone: phoneNovo,
        preco_total: valorNovo,
      })
      .eq("id", reservaId)
      .select(
        `
        id,
        quadra_id,
        data,
        hora,
        status,
        preco_total,
        user_cpf,
        phone
      `
      )
      .single();

    if (erroUpdate) {
      console.error(
        "[GESTOR/RESERVAS][UPDATE] Erro ao atualizar reserva:",
        erroUpdate
      );
      return res.status(500).json({
        error: "Erro ao atualizar reserva em /gestor/reservas/:id.",
      });
    }

    console.log(
      "[GESTOR/RESERVAS][UPDATE] Reserva editada com sucesso:",
      reservaAtualizada
    );

    return res.json(reservaAtualizada);
  } catch (err) {
    console.error("[GESTOR/RESERVAS][UPDATE] Erro inesperado:", err);
    return res.status(500).json({
      error: "Erro interno ao editar reserva pelo painel do gestor.",
    });
  }
});


// -----------------------------------------
// PATCH /gestor/reservas/:id/cancelar → cancelar reserva (painel Gestor)
// - Marca a reserva como "cancelled"
// - Libera o horário na lógica de disponibilidade
// - Mantém a reserva para estatísticas de cancelamento
// -----------------------------------------
app.patch(
  "/gestor/reservas/:id/marcar-pago",
  authPainel,
  permitirTipos("GESTOR"),
  async (req, res) => {
    try {
      const gestorId = req.usuarioPainel.id;
      const reservaId = req.params.id;

      const reserva = await buscarReservaDoGestor({
        reservaId,
        gestorId,
      });

      if (!reserva) {
        return res.status(404).json({
          error: "Reserva não encontrada para este gestor.",
        });
      }

      const statusAtual = normalizeReservaStatusOperacional(reserva.status);

      if (statusAtual === "canceled") {
        return res.status(400).json({
          error: "Não é possível marcar como paga uma reserva cancelada.",
        });
      }

      if (statusAtual === "no_show") {
        return res.status(400).json({
          error: "Não é possível marcar como paga uma reserva marcada como no-show.",
        });
      }

      const { data, error } = await supabase
        .from("reservas")
        .update({
          status: "paid",
          updated_at: new Date().toISOString(),
        })
        .eq("id", reservaId)
        .select("id, status, pago_via_pix, data, hora, quadra_id")
        .single();

      if (error) {
        console.error("[GESTOR/RESERVAS][MARCAR-PAGO] Erro ao atualizar:", error);
        return res.status(500).json({
          error: "Erro ao marcar reserva como paga.",
        });
      }

      return res.json({
        ok: true,
        reserva: data,
      });
    } catch (err) {
      console.error("[GESTOR/RESERVAS][MARCAR-PAGO] Erro inesperado:", err);
      return res.status(500).json({
        error: "Erro interno ao marcar reserva como paga.",
      });
    }
  }
);
app.patch(
  "/gestor/reservas/:id/no-show",
  authPainel,
  permitirTipos("GESTOR"),
  async (req, res) => {
    try {
      const gestorId = req.usuarioPainel.id;
      const reservaId = req.params.id;

      const reserva = await buscarReservaDoGestor({
        reservaId,
        gestorId,
      });

      if (!reserva) {
        return res.status(404).json({
          error: "Reserva não encontrada para este gestor.",
        });
      }

      const statusAtual = normalizeReservaStatusOperacional(reserva.status);

      if (statusAtual === "canceled") {
        return res.status(400).json({
          error: "Reserva cancelada não pode ser marcada como no-show.",
        });
      }

      const { data, error } = await supabase
        .from("reservas")
        .update({
          status: "no_show",
          updated_at: new Date().toISOString(),
        })
        .eq("id", reservaId)
        .select("id, status, pago_via_pix, data, hora, quadra_id")
        .single();

      if (error) {
        console.error("[GESTOR/RESERVAS][NO-SHOW] Erro ao atualizar:", error);
        return res.status(500).json({
          error: "Erro ao marcar reserva como no-show.",
        });
      }

      return res.json({
        ok: true,
        reserva: data,
      });
    } catch (err) {
      console.error("[GESTOR/RESERVAS][NO-SHOW] Erro inesperado:", err);
      return res.status(500).json({
        error: "Erro interno ao marcar reserva como no-show.",
      });
    }
  }
);
app.patch(
  "/gestor/reservas/:id/cancelar",
  autenticarPainel,
  async (req, res) => {
    try {
      const gestorId = req.user.id;
      const reservaId = req.params.id;

      if (!gestorId) {
        return res
          .status(401)
          .json({ error: "Usuário gestor não identificado." });
      }

      if (!reservaId) {
        return res.status(400).json({
          error:
            "Parâmetro :id é obrigatório em PATCH /gestor/reservas/:id/cancelar."
        });
      }

      // 1) Buscar reserva + quadra associada
      const { data: reservaExistente, error: erroReserva } = await supabase
        .from("reservas")
        .select(
          `
          id,
          quadra_id,
          data,
          hora,
          status,
          preco_total,
          quadras (
            id,
            gestor_id
          )
        `
        )
        .eq("id", reservaId)
        .single();

      if (erroReserva) {
        console.error(
          "[GESTOR/RESERVAS][CANCEL] Erro ao buscar reserva:",
          erroReserva
        );
        return res.status(500).json({
          error: "Erro ao buscar reserva em /gestor/reservas/:id/cancelar."
        });
      }

      if (!reservaExistente) {
        return res.status(404).json({
          error: "Reserva não encontrada."
        });
      }

      const quadraDaReserva = reservaExistente.quadras;

      if (!quadraDaReserva || quadraDaReserva.gestor_id !== gestorId) {
        return res.status(403).json({
          error: "Esta reserva não pertence a uma quadra deste gestor."
        });
      }

      if (
        reservaExistente.status === "cancelled" ||
        reservaExistente.status === "canceled"
      ) {
        // Já está cancelada → apenas retorna o registro
        return res.json(reservaExistente);
      }

      // 2) Marcar como cancelada
      const { data: reservaCancelada, error: erroUpdate } = await supabase
        .from("reservas")
.update({
  status: "canceled",
  updated_at: new Date().toISOString(),
        })
        .eq("id", reservaId)
        .select("*")
        .single();

      if (erroUpdate) {
        console.error(
          "[GESTOR/RESERVAS][CANCEL] Erro ao cancelar reserva:",
          erroUpdate
        );
        return res.status(500).json({
          error:
            "Erro ao cancelar reserva em /gestor/reservas/:id/cancelar."
        });
      }

      console.log("[GESTOR/RESERVAS][CANCEL] Reserva cancelada via painel:", {
        gestorId,
        reservaId,
        quadra_id: reservaCancelada.quadra_id,
        data: reservaCancelada.data,
        hora: reservaCancelada.hora
      });

      return res.json(reservaCancelada);
    } catch (err) {
      console.error("[GESTOR/RESERVAS][CANCEL] Erro inesperado:", err);
      return res.status(500).json({
        error: "Erro interno ao cancelar reserva pelo painel do gestor."
      });
    }
  }
);

// -----------------------------------------
// DELETE /gestor/reservas/:id  → cancelar reserva (soft delete)
// - PADRÃO: status reservas = pending|paid|canceled
// - Cancela pagamento/repasses vinculados (se existirem) -> status="canceled"
// - Libera o horário na agenda (slots só consideram pending/paid como ocupando)
// -----------------------------------------
app.delete("/gestor/reservas/:id", autenticarPainel, async (req, res) => {
  try {
    const gestorId = req.user?.id;
    const reservaId = req.params?.id;

    if (!gestorId) {
      return res.status(401).json({
        error: "Token inválido em /gestor/reservas/:id (DELETE).",
      });
    }

    if (!reservaId) {
      return res.status(400).json({
        error: "Parâmetro id é obrigatório em /gestor/reservas/:id (DELETE).",
      });
    }

    // ==========================================================
    // Helpers locais (não dependem de nada externo)
    // ==========================================================
    function normalizeReservaStatusOperacional(input) {
  const v = String(input || "").trim().toLowerCase();

  if (!v) return "pending";

  if (["pendente", "pending"].includes(v)) return "pending";
  if (["pago", "paid", "approved", "aprovado", "confirmado"].includes(v)) return "paid";
  if (["cancelado", "cancelada", "canceled", "cancelled"].includes(v)) return "canceled";
  if (["no_show", "noshow", "nao_compareceu", "não_compareceu", "falta"].includes(v)) return "no_show";

  return v;
}

function isReservaExcluidaDeRelatorio(status) {
  const st = normalizeReservaStatusOperacional(status);
  return st === "canceled" || st === "no_show";
}

function isReservaEfetivada(status) {
  return normalizeReservaStatusOperacional(status) === "paid";
}
    function normalizeReservaStatus(s) {
      const v = String(s || "").toLowerCase().trim();
      if (!v) return "pending";

      // PT antigos
      if (v === "pendente") return "pending";
      if (v === "pago") return "paid";
      if (v === "cancelado") return "canceled";

      // EN antigo
      if (v === "cancelled") return "canceled";

      if (v === "pending" || v === "paid" || v === "canceled") return v;

      // fallback conservador: ocupa
      return "pending";
    }

    // 1) Busca reserva
    const { data: reserva, error: reservaError } = await supabase
      .from("reservas")
      .select(
        `
        id,
        quadra_id,
        data,
        hora,
        status,
        preco_total,
        pago_via_pix,
        origem,
        user_cpf,
        phone,
        usuario_id
      `
      )
      .eq("id", reservaId)
      .single();

    if (reservaError) {
      console.error("[GESTOR/RESERVAS][DEL/:id] Erro ao buscar reserva:", reservaError);
      return res.status(500).json({
        error: "Erro ao buscar reserva em /gestor/reservas/:id (DELETE).",
      });
    }

    if (!reserva) {
      return res.status(404).json({
        error: "Reserva não encontrada em /gestor/reservas/:id (DELETE).",
      });
    }

    // 2) Garante que a reserva é de uma quadra do gestor logado
    try {
      await validarQuadraDoGestor(reserva.quadra_id, gestorId);
    } catch (errValid) {
      console.error("[GESTOR/RESERVAS][DEL/:id] Quadra não pertence ao gestor:", errValid);
      return res.status(403).json({
        error: "Reserva não pertence a uma quadra deste gestor.",
      });
    }

    // 3) Se já estiver cancelada (canceled), evita operação repetida
    if (normalizeReservaStatus(reserva.status) === "canceled") {
      return res.status(409).json({
        error: "RESERVA_JA_CANCELADA",
        detalhe: "Esta reserva já está com status canceled.",
      });
    }

    // ==========================================================
    // 3.1) Se houver pagamento vinculado e estiver paid, cancelar
    //      e cancelar repasses vinculados (se existirem)
    // ==========================================================
    let pagamentoVinculado = null;
    let repassesAfetados = [];

    try {
      const { data: pag, error: pagError } = await supabase
        .from("pagamentos")
        .select("id,status,reserva_id,mp_payment_id")
        .eq("reserva_id", reservaId)
        .maybeSingle();

      if (pagError) {
        console.warn("[GESTOR/RESERVAS][DEL/:id] Aviso ao buscar pagamento vinculado:", pagError);
      } else if (pag) {
        pagamentoVinculado = pag;

        const statusPag = String(pag.status || "").toLowerCase().trim();
        const ehPaid = statusPag === "paid";

        if (ehPaid) {
          // 1) Marca pagamento como canceled
          const { error: updPagErr } = await supabase
            .from("pagamentos")
            .update({
              status: "canceled",
              updated_at: new Date().toISOString(),
            })
            .eq("id", pag.id);

          if (updPagErr) {
            console.warn("[GESTOR/RESERVAS][DEL/:id] Aviso ao cancelar pagamento:", updPagErr);
          }

          // 2) Descobre repasses ligados a esse pagamento e marca como canceled
          const { data: links, error: linksErr } = await supabase
            .from("repasses_pagamentos")
            .select("repasse_id,pagamento_id")
            .eq("pagamento_id", pag.id);

          if (linksErr) {
            console.warn("[GESTOR/RESERVAS][DEL/:id] Aviso ao buscar repasses_pagamentos:", linksErr);
          } else {
            const repasseIds = (links || [])
              .map((x) => x.repasse_id)
              .filter(Boolean);

            repassesAfetados = repasseIds;

            if (repasseIds.length) {
              const { error: updRepErr } = await supabase
                .from("repasses")
                .update({
                  status: "canceled",
                  updated_at: new Date().toISOString(),
                })
                .in("id", repasseIds);

              if (updRepErr) {
                console.warn("[GESTOR/RESERVAS][DEL/:id] Aviso ao cancelar repasse(s):", updRepErr);
              }
            }
          }
        }
      }
    } catch (e) {
      console.warn(
        "[GESTOR/RESERVAS][DEL/:id] Aviso: falha inesperada no bloco de pagamentos/repasses (não bloqueia o cancelamento):",
        e
      );
    }

    // 4) Atualiza reserva para status "canceled" (soft delete)
    const { data: reservaAtualizada, error: updateError } = await supabase
      .from("reservas")
      .update({
        status: "canceled",
        updated_at: new Date().toISOString(),
      })
      .eq("id", reservaId)
      .neq("status", "canceled") // idempotência
      .select(
        `
        id,
        quadra_id,
        data,
        hora,
        status,
        preco_total,
        pago_via_pix,
        user_cpf,
        phone,
        usuario_id,
        origem
      `
      )
      .single();

    if (updateError) {
      console.error("[GESTOR/RESERVAS][DEL/:id] Erro ao cancelar reserva:", updateError);
      return res.status(500).json({
        error: "Erro ao cancelar reserva em /gestor/reservas/:id (DELETE).",
      });
    }

    return res.json({
      message: "Reserva cancelada com sucesso.",
      reserva: reservaAtualizada,
      pagamento: pagamentoVinculado
        ? {
            id: pagamentoVinculado.id,
            mp_payment_id: pagamentoVinculado.mp_payment_id || null,
            status_anterior: pagamentoVinculado.status,
          }
        : null,
      repasses_afetados: repassesAfetados,
    });
  } catch (err) {
    console.error("[GESTOR/RESERVAS][DEL/:id] Erro inesperado:", err);
    return res.status(500).json({
      error: "Erro interno em /gestor/reservas/:id (DELETE).",
    });
  }
});
// ==========================================================
// GESTOR — CLIENTES
// Baseado nas reservas das quadras do gestor
// ==========================================================

function formatarCpfClientePainel(cpf) {
  const digits = String(cpf || "").replace(/\D/g, "");
  if (digits.length !== 11) return String(cpf || "").trim() || "";
  return digits.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4");
}

function normalizarStatusHistoricoCliente(status) {
  const s = String(status || "").trim().toLowerCase();
  if (["cancelled", "cancelado", "cancelada"].includes(s)) return "canceled";
  if (["paid", "pago", "approved", "aprovado"].includes(s)) return "paid";
  if (["pending", "pendente", "in_process", "processing", "aguardando"].includes(s)) {
    return "pending";
  }
  return s || "pending";
}

function montarIdentificadorClientePainel(reserva) {
  const cpfDigits = String(reserva?.user_cpf || "").replace(/\D/g, "");
  const phoneDigits = String(reserva?.phone || "").replace(/\D/g, "");
  const usuarioId = String(reserva?.usuario_id || "").trim();

  if (cpfDigits) return `cpf_${cpfDigits}`;
  if (phoneDigits) return `phone_${phoneDigits}`;
  if (usuarioId) return `user_${usuarioId}`;
  return `anon_${reserva?.id || Date.now()}`;
}

function formatarNomeQuadraClientePainel(quadra) {
  if (!quadra) return "Quadra";

  if (quadra.apelido) return quadra.apelido;

  const tipo = quadra.tipo || "Quadra";
  const modalidades = Array.isArray(quadra.modalidades)
    ? quadra.modalidades.filter(Boolean)
    : [];

  if (modalidades.length > 0) {
    return `${tipo} - ${modalidades.join(", ")}`;
  }

  if (quadra.modalidade) {
    return `${tipo} - ${quadra.modalidade}`;
  }

  return tipo;
}

function calcularStatusClientePainel(ultimaReservaValida) {
  if (!ultimaReservaValida) return "inativo";

  const hoje = new Date();
  const dataUltima = new Date(`${String(ultimaReservaValida).slice(0, 10)}T12:00:00`);
  const diffMs = hoje.getTime() - dataUltima.getTime();
  const diffDias = Math.floor(diffMs / (1000 * 60 * 60 * 24));

  return diffDias <= 30 ? "ativo" : "inativo";
}

function reservaContaComoAtivaNoCliente(status) {
  return normalizarStatusHistoricoCliente(status) !== "canceled";
}

function clienteBateBuscaPainel(cliente, busca) {
  const termo = String(busca || "").trim().toLowerCase();
  if (!termo) return true;

  const nome = String(cliente.nome || "").toLowerCase();
  const cpf = String(cliente.cpf || "").toLowerCase();
  const telefone = String(cliente.telefone || "").toLowerCase();

  return nome.includes(termo) || cpf.includes(termo) || telefone.includes(termo);
}

function parseClienteIdPainel(clienteId) {
  const raw = String(clienteId || "").trim();

  if (raw.startsWith("cpf_")) {
    return { tipo: "cpf", valor: raw.slice(4).replace(/\D/g, "") };
  }
  if (raw.startsWith("phone_")) {
    return { tipo: "phone", valor: raw.slice(6).replace(/\D/g, "") };
  }
  if (raw.startsWith("user_")) {
    return { tipo: "user", valor: raw.slice(5) };
  }
  if (raw.startsWith("anon_")) {
    return { tipo: "anon", valor: raw.slice(5) };
  }

  // compatibilidade: se vier só CPF
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 11) {
    return { tipo: "cpf", valor: digits };
  }

  return { tipo: "raw", valor: raw };
}

// GET /gestor/clientes
app.get(
  "/gestor/clientes",
  authPainel,
  permitirTipos("GESTOR"),
  async (req, res) => {
    try {
      const gestorId = req.usuarioPainel.id;
      const { busca = "" } = req.query || {};

      const { data: quadras, error: quadrasError } = await supabase
        .from("quadras")
        .select("id")
        .eq("gestor_id", gestorId);

      if (quadrasError) {
        console.error("[GESTOR/CLIENTES][GET] Erro ao buscar quadras:", quadrasError);
        return res.status(500).json({ error: "Erro ao buscar quadras do gestor." });
      }

      const quadraIds = (quadras || []).map((q) => q.id).filter(Boolean);

      if (quadraIds.length === 0) {
        return res.json([]);
      }

      const { data: reservas, error: reservasError } = await supabase
        .from("reservas")
        .select(`
          id,
          quadra_id,
          user_cpf,
          nome_cliente,
          data,
          hora,
          status,
          preco_total,
          created_at,
          phone,
          usuario_id
        `)
        .in("quadra_id", quadraIds)
        .order("data", { ascending: false })
        .order("hora", { ascending: false });

      if (reservasError) {
        console.error("[GESTOR/CLIENTES][GET] Erro ao buscar reservas:", reservasError);
        return res.status(500).json({ error: "Erro ao buscar reservas dos clientes." });
      }

      const usuarioIds = [...new Set(
        (reservas || []).map((r) => r.usuario_id).filter(Boolean)
      )];

      let usuariosMap = new Map();

      if (usuarioIds.length > 0) {
        const { data: usuarios, error: usuariosError } = await supabase
          .from("usuarios")
          .select("id, nome_completo, cpf, celular")
          .in("id", usuarioIds);

        if (usuariosError) {
          console.warn("[GESTOR/CLIENTES][GET] Aviso ao buscar usuarios:", usuariosError);
        } else {
          usuariosMap = new Map((usuarios || []).map((u) => [u.id, u]));
        }
      }

      const clientesMap = new Map();

      for (const reserva of reservas || []) {
        const usuario = reserva.usuario_id ? usuariosMap.get(reserva.usuario_id) : null;

        const clienteId = montarIdentificadorClientePainel(reserva);
        const cpfDigitsReserva = String(reserva.user_cpf || "").replace(/\D/g, "");
        const cpfFinal = formatarCpfClientePainel(
          cpfDigitsReserva || usuario?.cpf || ""
        );

        const telefoneFinal =
          String(reserva.phone || usuario?.celular || "").trim() || "—";

        const nomeFinal =
          String(reserva.nome_cliente || usuario?.nome_completo || "").trim() ||
          "Cliente sem nome";

        const dataReserva = String(reserva.data || "").slice(0, 10);
        const contaNoAtivo = reservaContaComoAtivaNoCliente(reserva.status);

        if (!clientesMap.has(clienteId)) {
          clientesMap.set(clienteId, {
            id: clienteId,
            nome: nomeFinal,
            cpf: cpfFinal || "—",
            telefone: telefoneFinal,
            email: "",
            totalReservas: 0,
            totalGasto: 0,
            ultimaReserva: null,
            dataCadastro: dataReserva || null,
          });
        }

        const cliente = clientesMap.get(clienteId);

        // atualiza nome/telefone/cpf se vier algo melhor
        if ((!cliente.nome || cliente.nome === "Cliente sem nome") && nomeFinal) {
          cliente.nome = nomeFinal;
        }
        if ((cliente.telefone === "—" || !cliente.telefone) && telefoneFinal) {
          cliente.telefone = telefoneFinal;
        }
        if ((cliente.cpf === "—" || !cliente.cpf) && cpfFinal) {
          cliente.cpf = cpfFinal;
        }

        if (dataReserva) {
          if (!cliente.dataCadastro || dataReserva < cliente.dataCadastro) {
            cliente.dataCadastro = dataReserva;
          }
          if (contaNoAtivo && (!cliente.ultimaReserva || dataReserva > cliente.ultimaReserva)) {
            cliente.ultimaReserva = dataReserva;
          }
        }

        if (contaNoAtivo) {
          cliente.totalReservas += 1;
          cliente.totalGasto += Number(reserva.preco_total || 0);
        }
      }

      const clientes = Array.from(clientesMap.values())
        .map((cliente) => ({
          ...cliente,
          totalGasto: Number(cliente.totalGasto || 0),
          status: calcularStatusClientePainel(cliente.ultimaReserva),
        }))
        .filter((cliente) => clienteBateBuscaPainel(cliente, busca))
        .sort((a, b) => {
          const nomeA = String(a.nome || "").toLowerCase();
          const nomeB = String(b.nome || "").toLowerCase();
          return nomeA.localeCompare(nomeB, "pt-BR");
        });

      return res.json(clientes);
    } catch (err) {
      console.error("[GESTOR/CLIENTES][GET] Erro inesperado:", err);
      return res.status(500).json({ error: "Erro interno ao listar clientes." });
    }
  }
);

// GET /gestor/clientes/:clienteId/historico
app.get(
  "/gestor/clientes/:clienteId/historico",
  authPainel,
  permitirTipos("GESTOR"),
  async (req, res) => {
    try {
      const gestorId = req.usuarioPainel.id;
      const { clienteId } = req.params;

      if (!clienteId) {
        return res.status(400).json({ error: "clienteId é obrigatório." });
      }

      const { data: quadras, error: quadrasError } = await supabase
        .from("quadras")
        .select("id")
        .eq("gestor_id", gestorId);

      if (quadrasError) {
        console.error("[GESTOR/CLIENTES][HIST] Erro ao buscar quadras:", quadrasError);
        return res.status(500).json({ error: "Erro ao buscar quadras do gestor." });
      }

      const quadraIds = (quadras || []).map((q) => q.id).filter(Boolean);

      if (quadraIds.length === 0) {
        return res.json([]);
      }

      const identificador = parseClienteIdPainel(clienteId);

      let query = supabase
        .from("reservas")
        .select(`
          id,
          quadra_id,
          user_cpf,
          nome_cliente,
          data,
          hora,
          status,
          preco_total,
          created_at,
          phone,
          usuario_id,
          quadras (
            id,
            tipo,
            apelido,
            modalidade,
            modalidades,
            empresa_id,
            empresas (
              id,
              nome
            )
          )
        `)
        .in("quadra_id", quadraIds)
        .order("data", { ascending: false })
        .order("hora", { ascending: false });

      if (identificador.tipo === "cpf") {
        const cpfDigits = identificador.valor;
        const cpfFormatado = formatarCpfClientePainel(cpfDigits);
        query = query.or(`user_cpf.eq.${cpfDigits},user_cpf.eq.${cpfFormatado}`);
      } else if (identificador.tipo === "phone") {
        const phoneDigits = identificador.valor;
        query = query.ilike("phone", `%${phoneDigits}%`);
      } else if (identificador.tipo === "user") {
        query = query.eq("usuario_id", identificador.valor);
      } else if (identificador.tipo === "anon") {
        query = query.eq("id", identificador.valor);
      }

      const { data: reservas, error: reservasError } = await query;

      if (reservasError) {
        console.error("[GESTOR/CLIENTES][HIST] Erro ao buscar histórico:", reservasError);
        return res.status(500).json({ error: "Erro ao buscar histórico do cliente." });
      }

      const historico = (reservas || []).map((reserva) => ({
        id: reserva.id,
        data: String(reserva.data || "").slice(0, 10),
        hora: String(reserva.hora || "").slice(0, 5),
        tipoQuadra: formatarNomeQuadraClientePainel(reserva.quadras),
        valor: Number(reserva.preco_total || 0),
        status: normalizarStatusHistoricoCliente(reserva.status),
        empresa: reserva.quadras?.empresas?.nome || "",
        created_at: reserva.created_at || null,
      }));

      return res.json(historico);
    } catch (err) {
      console.error("[GESTOR/CLIENTES][HIST] Erro inesperado:", err);
      return res.status(500).json({ error: "Erro interno ao buscar histórico do cliente." });
    }
  }
);
// ==========================================================
// ADMIN — RESERVAS (GLOBAL)
// - Admin enxerga tudo
// - Admin cria/edita/cancela
// - Reservas do painel: origem="painel" e status="pending" (não gera financeiro/repasses)
// - Anti-duplicidade: bloqueia mesmo slot quando status != "canceled"
// ==========================================================

// helper local (não depende de nada externo)
function isOcupando(status) {
  return String(status || "").toLowerCase() !== "canceled";
}

// -----------------------------------------
// GET /admin/reservas
// Query (opcionais):
//  - inicio=YYYY-MM-DD
//  - fim=YYYY-MM-DD
//  - status=pending|paid|canceled
//  - origem=painel|whatsapp
//  - gestorId=UUID
//  - empresaId=UUID
//  - quadraId=UUID
//  - cpf=texto
//  - phone=texto
// -----------------------------------------
app.get("/admin/reservas", autenticarPainel, garantirAdmin, async (req, res) => {
  try {
    const {
      inicio,
      fim,
      status,
      origem,
      gestorId,
      empresaId,
      quadraId,
      cpf,
      phone
    } = req.query || {};

    let q = supabase
      .from("reservas")
      .select(
        `
        id,
        quadra_id,
        user_cpf,
        data,
        hora,
        status,
        preco_total,
        pago_via_pix,
        created_at,
        phone,
        id_transacao_pix,
        usuario_id,
        origem,
        quadras (
          id,
          tipo,
          material,
          modalidade,
          gestor_id,
          empresa_id,
          taxa_plataforma_override,
          empresas (
            id,
            nome,
            gestor_id
          )
        )
        `
      )
      .order("created_at", { ascending: false });

    if (status) q = q.eq("status", status);
    if (origem) q = q.eq("origem", origem);
    if (quadraId) q = q.eq("quadra_id", quadraId);
    if (cpf) q = q.ilike("user_cpf", `%${cpf}%`);
    if (phone) q = q.ilike("phone", `%${phone}%`);

    // filtro por período (coluna "data" da reserva)
    if (inicio) q = q.gte("data", inicio);
    if (fim) q = q.lte("data", fim);

    // filtro por gestor/empresa (via relacionamento de quadras)
    if (gestorId) q = q.eq("quadras.gestor_id", gestorId);
    if (empresaId) q = q.eq("quadras.empresa_id", empresaId);

    const { data: itens, error } = await q;

    if (error) {
      console.error("[ADMIN/RESERVAS][GET] Erro:", error);
      return res.status(500).json({ error: "Erro ao listar reservas (admin)." });
    }

    return res.json({ itens: itens || [] });
  } catch (err) {
    console.error("[ADMIN/RESERVAS][GET] Erro inesperado:", err);
    return res.status(500).json({ error: "Erro ao listar reservas (admin)." });
  }
});

// -----------------------------------------
// POST /admin/reservas
// Body:
//  - quadraId (obrigatório)
//  - data (YYYY-MM-DD) obrigatório
//  - hora (ex: "18:00") obrigatório
//  - cpf (opcional)
//  - phone (opcional)
//  - preco_total (opcional)
// Regras (PADRÃO PAINEL):
// - origem="painel"
// - status="paid" (CONFIRMADA no ato, igual painel do gestor)
// - NÃO cria pagamentos / NÃO gera repasse (pago_via_pix=false)
// - Anti-duplicidade: bloqueia se já existir reserva no mesmo slot com status != canceled
// -----------------------------------------
app.post("/admin/reservas", autenticarPainel, garantirAdmin, async (req, res) => {
  try {
    const { quadraId, data, hora, cpf, phone, preco_total } = req.body || {};

    if (!quadraId || !data || !hora) {
      return res.status(400).json({ error: "quadraId, data e hora são obrigatórios." });
    }

    // 1) Anti-duplicidade (ocupa slot se status != canceled)
    const { data: existe, error: exErr } = await supabase
      .from("reservas")
      .select("id, status")
      .eq("quadra_id", quadraId)
      .eq("data", data)
      .eq("hora", hora)
      .limit(1);

    if (exErr) {
      console.error("[ADMIN/RESERVAS][POST] Erro ao checar duplicidade:", exErr);
      return res.status(500).json({ error: "Erro ao validar disponibilidade do horário." });
    }

    if (existe && existe.length && isOcupando(existe[0].status)) {
      return res.status(409).json({ error: "Horário já reservado para esta quadra (pending/paid)." });
    }

    // 2) Cria reserva manual/painel (CONFIRMADA)
    const payload = {
      quadra_id: quadraId,
      user_cpf: cpf || null,
      phone: phone || null,
      data,
      hora,

      // ✅ PADRÃO PAINEL
      status: "paid",
      origem: "painel",

      preco_total: Number(preco_total || 0),

      // ✅ NÃO entra em financeiro/repasses
      pago_via_pix: false,
      id_transacao_pix: null
    };

    const { data: criada, error: insErr } = await supabase
      .from("reservas")
      .insert([payload])
      .select(
        `
        id,
        quadra_id,
        user_cpf,
        data,
        hora,
        status,
        preco_total,
        created_at,
        phone,
        origem,
        pago_via_pix,
        id_transacao_pix,
        quadras (
          id,
          tipo,
          material,
          modalidade,
          gestor_id,
          empresa_id,
          empresas ( id, nome )
        )
        `
      )
      .single();

    if (insErr) {
      console.error("[ADMIN/RESERVAS][POST] Erro ao inserir:", insErr);
      return res.status(500).json({ error: "Erro ao criar reserva (admin)." });
    }

    return res.status(201).json({ item: criada });
  } catch (err) {
    console.error("[ADMIN/RESERVAS][POST] Erro inesperado:", err);
    return res.status(500).json({ error: "Erro ao criar reserva (admin)." });
  }
});



// -----------------------------------------
// PUT /admin/reservas/:id
// Body (qualquer um):
//  - quadraId, data, hora, cpf, phone, preco_total
//
// Regras:
// - mantém origem="painel" para reservas criadas no painel
// - NÃO permite setar paid manualmente aqui (status não é editável por essa rota)
// - Anti-duplicidade ao mudar slot (quadra/data/hora)
// -----------------------------------------
app.put("/admin/reservas/:id", autenticarPainel, garantirAdmin, async (req, res) => {
  try {
    const reservaId = req.params.id;
    const { quadraId, data, hora, cpf, phone, preco_total } = req.body || {};

    // 1) Carrega reserva atual
    const { data: atual, error: atErr } = await supabase
      .from("reservas")
      .select("id, quadra_id, data, hora, status, origem")
      .eq("id", reservaId)
      .single();

    if (atErr || !atual) {
      return res.status(404).json({ error: "Reserva não encontrada." });
    }

    // 2) Se mudar slot, valida duplicidade
    const novoQuadraId = quadraId || atual.quadra_id;
    const novaData = data || atual.data;
    const novaHora = hora || atual.hora;

    const mudouSlot =
      String(novoQuadraId) !== String(atual.quadra_id) ||
      String(novaData) !== String(atual.data) ||
      String(novaHora) !== String(atual.hora);

    if (mudouSlot) {
      const { data: existe, error: exErr } = await supabase
        .from("reservas")
        .select("id, status")
        .eq("quadra_id", novoQuadraId)
        .eq("data", novaData)
        .eq("hora", novaHora)
        .neq("id", reservaId)
        .limit(1);

      if (exErr) {
        console.error("[ADMIN/RESERVAS][PUT] Erro ao checar duplicidade:", exErr);
        return res.status(500).json({ error: "Erro ao validar disponibilidade do horário." });
      }

      if (existe && existe.length && isOcupando(existe[0].status)) {
        return res.status(409).json({ error: "Horário já reservado para esta quadra (pending/paid)." });
      }
    }

    // 3) Atualiza campos permitidos (status NÃO)
    const patch = {
      quadra_id: novoQuadraId,
      data: novaData,
      hora: novaHora,
      user_cpf: cpf !== undefined ? (cpf || null) : undefined,
      phone: phone !== undefined ? (phone || null) : undefined,
      preco_total: preco_total !== undefined ? Number(preco_total || 0) : undefined,
      updated_at: new Date().toISOString()
    };

    // remove undefined
    Object.keys(patch).forEach((k) => patch[k] === undefined && delete patch[k]);

    const { data: atualizado, error: upErr } = await supabase
      .from("reservas")
      .update(patch)
      .eq("id", reservaId)
      .select(
        `
        id,
        quadra_id,
        user_cpf,
        data,
        hora,
        status,
        preco_total,
        created_at,
        phone,
        origem,
        quadras (
          id,
          tipo,
          material,
          modalidade,
          gestor_id,
          empresa_id,
          empresas ( id, nome )
        )
        `
      )
      .single();

    if (upErr) {
      console.error("[ADMIN/RESERVAS][PUT] Erro ao atualizar:", upErr);
      return res.status(500).json({ error: "Erro ao atualizar reserva (admin)." });
    }

    return res.json({ item: atualizado });
  } catch (err) {
    console.error("[ADMIN/RESERVAS][PUT] Erro inesperado:", err);
    return res.status(500).json({ error: "Erro ao atualizar reserva (admin)." });
  }
});

// -----------------------------------------
// DELETE /admin/reservas/:id  (cancelamento "soft")
// Regra: vira status="canceled"
// -----------------------------------------
app.delete("/admin/reservas/:id", autenticarPainel, garantirAdmin, async (req, res) => {
  try {
    const reservaId = req.params.id;

    const { data: atualizado, error } = await supabase
      .from("reservas")
      .update({
  status: "canceled",
  updated_at: new Date().toISOString(),
})
.eq("id", reservaId)
.neq("status", "canceled") // ✅ não reprocessa se já estava cancelada
.select("id, status")
.maybeSingle();


    if (error) {
      console.error("[ADMIN/RESERVAS][DELETE] Erro:", error);
      return res.status(500).json({ error: "Erro ao cancelar reserva (admin)." });
    }

    return res.json({ ok: true, item: atualizado });
  } catch (err) {
    console.error("[ADMIN/RESERVAS][DELETE] Erro inesperado:", err);
    return res.status(500).json({ error: "Erro ao cancelar reserva (admin)." });
  }
});


// ============================================================================
// BLOCO AGENDA – VISÃO "CINEMA" (GRID DE SLOTS) PARA O PAINEL DO GESTOR
// ============================================================================
//
// GET /gestor/agenda/grid
// Query params:
//   - quadraId (obrigatório): UUID da quadra
//   - from     (opcional): data inicial (AAAA-MM-DD ou DD/MM/AAAA). Default = hoje
//   - to       (opcional): data final   (AAAA-MM-DD ou DD/MM/AAAA). Default = hoje+6 dias (7 dias no total)
//
// Retorno:
// {
//   quadraId: "...",
//   from: "2025-12-10",
//   to: "2025-12-16",
//   dias: [
//     {
//       data: "2025-12-10",
//       dia_da_semana: 3, // 0=Dom .. 6=Sáb
//       slots: [
//         {
//           horario: "18:00-19:00",
//           hora_inicio: "18:00",
//           hora_fim: "19:00",
//           status: "LIVRE" | "RESERVADO" | "BLOQUEADO",
//           reserva_id: "... ou null",
//           reserva_status: "pending" | "paid" | null,
//           preco: 80.0
//         }
//       ]
//     },
//     ...
//   ]
// }
// ============================================================================

app.get(
  "/gestor/agenda/grid",
  authPainel,
  permitirTipos("GESTOR"),
  async (req, res) => {
    // Helpers internos da rota
    function normalizarDataQuery(str) {
      if (!str) return null;
      const s = String(str).trim();
      try {
        // Aceita DD/MM/AAAA usando helper existente
        if (s.includes("/")) {
          const dt = parseDataAgendamentoBr(s);
          return formatDateISO(dt);
        }

        // Aceita AAAA-MM-DD
        if (s.includes("-")) {
          const [anoStr, mesStr, diaStr] = s.split("-");
          const ano = parseInt(anoStr, 10);
          const mes = parseInt(mesStr, 10);
          const dia = parseInt(diaStr, 10);
          const dt = new Date(ano, mes - 1, dia);
          if (Number.isNaN(dt.getTime())) return null;
          return formatDateISO(dt);
        }

        return null;
      } catch (_) {
        return null;
      }
    }

    function gerarIntervaloDatas(isoInicio, isoFimInclusivo) {
      const dias = [];
      const [a1, m1, d1] = isoInicio.split("-").map((n) => parseInt(n, 10));
      const [a2, m2, d2] = isoFimInclusivo.split("-").map((n) => parseInt(n, 10));

      let dt = new Date(a1, m1 - 1, d1);
      const dtFim = new Date(a2, m2 - 1, d2);

      // Normaliza hora para meia-noite
      dt.setHours(0, 0, 0, 0);
      dtFim.setHours(0, 0, 0, 0);

      while (dt.getTime() <= dtFim.getTime()) {
        dias.push({
          iso: formatDateISO(dt),
          diaSemana: dt.getDay(), // 0=Dom .. 6=Sáb (mesmo padrão de regras_horarios)
        });
        dt.setDate(dt.getDate() + 1);
      }

      return dias;
    }

    function horaParaMinutos(horaStr) {
      if (!horaStr) return null;
      const [hStr, mStr] = String(horaStr).split(":");
      const h = parseInt(hStr, 10);
      const m = parseInt(mStr || "0", 10);
      if (Number.isNaN(h) || Number.isNaN(m)) return null;
      return h * 60 + m;
    }

    function slotEstaBloqueado(horaInicioSlot, bloqueiosDoDia) {
      const minSlot = horaParaMinutos(horaInicioSlot);
      if (minSlot === null) return false;

      for (const b of bloqueiosDoDia) {
        // Se não tiver hora_inicio/hora_fim, consideramos bloqueio do dia inteiro
        const minIni =
          b.hora_inicio != null ? horaParaMinutos(b.hora_inicio) : 0;
        const minFim =
          b.hora_fim != null ? horaParaMinutos(b.hora_fim) : 24 * 60;

        if (minIni === null || minFim === null) continue;

        // Slot considerado bloqueado se o início dele estiver dentro do intervalo
        if (minSlot >= minIni && minSlot < minFim) {
          return true;
        }
      }

      return false;
    }

    try {
      const gestorId = req.usuarioPainel.id;
      const { quadraId, from, to } = req.query || {};

      if (!quadraId) {
        return res.status(400).json({
          error: "Parâmetro quadraId é obrigatório em /gestor/agenda/grid.",
        });
      }

      // Garante que a quadra pertence a este gestor
      await validarQuadraDoGestor(quadraId, gestorId);

      // Define período padrão (7 dias a partir de hoje) se nada for enviado
      const hoje = new Date();
      hoje.setHours(0, 0, 0, 0);

      let fromISO = normalizarDataQuery(from) || formatDateISO(hoje);

      let dtFimDefault = new Date(hoje);
      dtFimDefault.setDate(dtFimDefault.getDate() + 6);
      let toISO = normalizarDataQuery(to) || formatDateISO(dtFimDefault);

      if (!fromISO || !toISO) {
        return res.status(400).json({
          error:
            "Datas inválidas em /gestor/agenda/grid. Use AAAA-MM-DD ou DD/MM/AAAA.",
        });
      }

      // Se vier invertido, corrige (from <= to)
      if (fromISO > toISO) {
        const tmp = fromISO;
        fromISO = toISO;
        toISO = tmp;
      }

      const intervalo = gerarIntervaloDatas(fromISO, toISO);
      if (!intervalo || intervalo.length === 0) {
        return res.status(400).json({
          error: "Intervalo de datas vazio em /gestor/agenda/grid.",
        });
      }

      const diasSemanaUnicos = [
        ...new Set(intervalo.map((d) => d.diaSemana)),
      ];

      // 1) Busca regras de horário (grade base)
      const { data: regras, error: regrasError } = await supabase
        .from("regras_horarios")
        .select(
          `
          id,
          id_quadra,
          dia_da_semana,
          hora_inicio,
          hora_fim,
          valor
        `
        )
        .eq("id_quadra", quadraId)
        .in("dia_da_semana", diasSemanaUnicos)
        .order("dia_da_semana", { ascending: true })
        .order("hora_inicio", { ascending: true });

      if (regrasError) {
        console.error(
          "[AGENDA/GRID][REGRAS] Erro ao buscar regras:",
          regrasError
        );
        return res.status(500).json({
          error: "Erro ao buscar regras de horário em /gestor/agenda/grid.",
        });
      }

      // 2) Busca reservas no período (pending/paid contam como ocupadas)
      const { data: reservas, error: reservasError } = await supabase
        .from("reservas")
        .select(
          `
          id,
          quadra_id,
          data,
          hora,
          status,
          preco_total
        `
        )
        .eq("quadra_id", quadraId)
        .gte("data", fromISO)
        .lte("data", toISO);

      if (reservasError) {
        console.error(
          "[AGENDA/GRID][RESERVAS] Erro ao buscar reservas:",
          reservasError
        );
        return res.status(500).json({
          error: "Erro ao buscar reservas em /gestor/agenda/grid.",
        });
      }

      // 3) Busca bloqueios no período
      const { data: bloqueios, error: bloqueiosError } = await supabase
        .from("bloqueios_quadra")
        .select(
          `
          id,
          quadra_id,
          data,
          hora_inicio,
          hora_fim,
          motivo
        `
        )
        .eq("quadra_id", quadraId)
        .gte("data", fromISO)
        .lte("data", toISO);

      if (bloqueiosError) {
        console.error(
          "[AGENDA/GRID][BLOQUEIOS] Erro ao buscar bloqueios:",
          bloqueiosError
        );
        return res.status(500).json({
          error: "Erro ao buscar bloqueios em /gestor/agenda/grid.",
        });
      }

      const regrasArr = regras || [];
      const reservasArr = reservas || [];
      const bloqueiosArr = bloqueios || [];

      // 4) Monta a grade dia a dia
      const diasSaida = intervalo.map((dia) => {
        const dataISO = dia.iso;

        const regrasDoDia = regrasArr.filter(
          (r) => r.dia_da_semana === dia.diaSemana
        );

        const reservasDoDia = reservasArr.filter(
          (r) => r.data === dataISO
        );

        const bloqueiosDoDia = bloqueiosArr.filter(
          (b) => b.data === dataISO
        );

        const slots = regrasDoDia.map((regra) => {
          const horaIniStr = regra.hora_inicio.slice(0, 5);
          const horaFimStr = regra.hora_fim.slice(0, 5);

          const bloqueado = slotEstaBloqueado(
            horaIniStr,
            bloqueiosDoDia
          );

          const reservaSlot = reservasDoDia.find(
            (r) =>
              r.hora &&
              r.hora.slice(0, 5) === horaIniStr &&
              ["pending", "paid"].includes(r.status)
          );

          let statusSlot = "LIVRE";
          if (bloqueado) {
            statusSlot = "BLOQUEADO"; // cinza no frontend
          } else if (reservaSlot) {
            statusSlot = "RESERVADO"; // vermelho no frontend
          }

          return {
            horario: `${horaIniStr}-${horaFimStr}`,
            hora_inicio: horaIniStr,
            hora_fim: horaFimStr,
            status: statusSlot, // LIVRE | RESERVADO | BLOQUEADO
            reserva_id: reservaSlot ? reservaSlot.id : null,
            reserva_status: reservaSlot ? reservaSlot.status : null,
            preco: regra.valor,
          };
        });

        return {
          data: dataISO,
          dia_da_semana: dia.diaSemana,
          slots,
        };
      });

      return res.json({
        quadraId,
        from: fromISO,
        to: toISO,
        dias: diasSaida,
      });
    } catch (err) {
      console.error("[AGENDA/GRID] Erro geral:", err);
      return res.status(500).json({
        error: "Erro interno em /gestor/agenda/grid.",
      });
    }
  }
);

// -----------------------------------------
// GET /admin/quadras  → lista todas as quadras (Admin)
// -----------------------------------------
app.get(
  "/admin/quadras",
  autenticarPainel,
  garantirAdmin,
  async (req, res) => {
  try {
    const { data, error } = await supabase
      .from("quadras")
      .select(
        `
        id,
        tipo,
        material,
        modalidade,
        informacoes,
        aviso,
        url_imagem_header,
        url_imagem_2,
        url_imagem_3,
        gestor_id,
        empresa_id
      `
      )
      .order("tipo", { ascending: true })
      .order("material", { ascending: true })
      .order("modalidade", { ascending: true });

    if (error) {
      console.error("[ADMIN QUADRAS] Erro ao listar quadras:", error);
      return res.status(500).json({
        error: "Erro ao listar quadras (admin)",
        detail: error.message
      });
    }

    const quadras = (data || []).map((q) => ({
      ...q,
      nome_dinamico: buildNomeQuadraDinamico(q)
    }));

    return res.status(200).json({
      quadras
    });
  } catch (err) {
    console.error("[ADMIN QUADRAS] Erro geral:", err);
    return res.status(500).json({
      error: "Erro inesperado em /admin/quadras",
      detail: err.message
    });
  }
});


// -----------------------------------------
// GET /admin/quadras/:id  → detalhe de uma quadra (Admin)
// -----------------------------------------
app.get(
  "/admin/quadras/:id",
  autenticarPainel,
  garantirAdmin,
  async (req, res) => {
  try {
    const { id: quadraId } = req.params;

    const { data, error } = await supabase
      .from("quadras")
      .select(
        `
        id,
        tipo,
        material,
        modalidade,
        informacoes,
        aviso,
        url_imagem_header,
        url_imagem_2,
        url_imagem_3,
        gestor_id,
        empresa_id
      `
      )
      .eq("id", quadraId)
      .single();

    if (error) {
      console.error("[ADMIN QUADRA DETALHE] Erro ao buscar quadra:", error);
      return res.status(500).json({
        error: "Erro ao buscar quadra (admin)",
        detail: error.message
      });
    }

    if (!data) {
      return res.status(404).json({
        error: "Quadra não encontrada"
      });
    }

    const quadraComNome = {
      ...data,
      nome_dinamico: buildNomeQuadraDinamico(data)
    };

    return res.status(200).json(quadraComNome);
  } catch (err) {
    console.error("[ADMIN QUADRA DETALHE] Erro geral:", err);
    return res.status(500).json({
      error: "Erro inesperado em /admin/quadras/:id",
      detail: err.message
    });
  }
});


// -----------------------------------------
// PUT /admin/quadras/:id  → Admin pode editar qualquer quadra
// -----------------------------------------
app.put(
  "/admin/quadras/:id",
  autenticarPainel,
  garantirAdmin,
  async (req, res) => {
  try {
    const { id: quadraId } = req.params;

    const updatesBase = buildQuadraUpdateBody(req.body);
    const updates = { ...updatesBase }; // espalha os campos permitidos

    // Admin também pode reatribuir gestor se quiser
    if (req.body && req.body.gestor_id) {
      updates.gestor_id = req.body.gestor_id;
    }

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({
        error: "Nenhum campo válido para atualização foi enviado (admin)"
      });
    }

    const { data, error } = await supabase
      .from("quadras")
      .update(updates)
      .eq("id", quadraId)
      .select(
        `
        id,
        tipo,
        material,
        modalidade,
        informacoes,
        aviso,
        url_imagem_header,
        url_imagem_2,
        url_imagem_3,
        gestor_id,
        empresa_id
      `
      )
      .single();

    if (error) {
      console.error("[ADMIN QUADRA UPDATE] Erro ao atualizar quadra:", error);
      return res.status(500).json({
        error: "Erro ao atualizar quadra (admin)",
        detail: error.message
      });
    }

    if (!data) {
      return res.status(404).json({
        error: "Quadra não encontrada"
      });
    }

    const quadraComNome = {
      ...data,
      nome_dinamico: buildNomeQuadraDinamico(data)
    };

    return res.status(200).json(quadraComNome);
  } catch (err) {
    console.error("[ADMIN QUADRA UPDATE] Erro geral:", err);
    return res.status(500).json({
      error: "Erro inesperado em /admin/quadras/:id (PUT)",
      detail: err.message
    });
  }
});


// =========================================
// 11.y Financeiro – Admin & Gestor (overview)
// =========================================

// Helper interno: agrupa pagamentos por dia (AAAA-MM-DD)
function groupByDay(items, dateField) {
  const map = new Map();
  for (const item of items) {
    const raw = item[dateField];
    if (!raw) continue;
    const dia = String(raw).slice(0, 10); // assume ISO / 'AAAA-MM-DD'
    if (!map.has(dia)) {
      map.set(dia, {
        dia,
        total_bruto: 0,
        taxa_plataforma: 0,
        valor_liquido: 0,
        qtd_pagamentos: 0
      });
    }
    const row = map.get(dia);
    const bruto = Number(item.valor_total || 0);
    const taxa = Number(item.taxa_plataforma || 0);
    const liquido = Number(item.valor_liquido_gestor || 0);
    row.total_bruto += bruto;
    row.taxa_plataforma += taxa;
    row.valor_liquido += liquido;
    row.qtd_pagamentos += 1;
  }
  return Array.from(map.values()).sort((a, b) => a.dia.localeCompare(b.dia));
}

// -----------------------------------------
// Helper principal: overview financeiro (base)
// - por padrão, considera SOMENTE PIX (meio_pagamento="pix")
// - e aplica filtro de status via query (?status=paid|cancelled)
// -----------------------------------------
async function buildFinanceiroOverviewBase(params) {
  const { from, to, status, gestorId, quadraId, meio_pagamento } = params || {};

  // Datas padrão: últimos 7 dias
  const hoje = new Date();
  const seteDiasAtras = new Date();
  seteDiasAtras.setDate(hoje.getDate() - 6);

  const fromStr =
    typeof from === "string" && from.length >= 10
      ? from.slice(0, 10)
      : seteDiasAtras.toISOString().slice(0, 10);

  const toStr =
    typeof to === "string" && to.length >= 10
      ? to.slice(0, 10)
      : hoje.toISOString().slice(0, 10);

  // Janela em created_at (pagamentos)
  const fromDateTime = `${fromStr}T00:00:00`;
  const toDateTime = `${toStr}T23:59:59`;

  // ✅ default: pix
  const meio = String(meio_pagamento || "pix").toLowerCase().trim();

  // 1) Busca pagamentos no período
  const { data: pagamentos, error: errPag } = await supabase
    .from("pagamentos")
    .select("*")
    .gte("created_at", fromDateTime)
    .lte("created_at", toDateTime);

  if (errPag) {
    console.error("[FINANCEIRO] Erro ao buscar pagamentos:", errPag);
    throw errPag;
  }

  let pagamentosList = pagamentos || [];

  // ✅ filtra por meio de pagamento (pix por padrão)
  // (aceita vazio/nulo como pix, pra não quebrar dados antigos)
  pagamentosList = pagamentosList.filter((p) => {
    const mp = String(p.meio_pagamento || "").toLowerCase().trim();
    if (!mp) return meio === "pix";
    return mp === meio;
  });

  // ✅ aplica filtro por status (paid/cancelled) antes de calcular tudo
  pagamentosList = filtrarPagamentosPorStatus(pagamentosList, status);

  if (pagamentosList.length === 0) {
    return {
      period: { from: fromStr, to: toStr },
      filtros: {
        gestorId: gestorId || null,
        quadraId: quadraId || null,
        status: status || null,
        meio_pagamento: meio
      },
      kpis: {
        qtd_pagamentos: 0,
        receita_bruta: 0,
        taxa_plataforma: 0,
        valor_liquido: 0
      },
      por_dia: { labels: [], receita_bruta: [], valor_liquido: [] },
      por_quadra: [],
      ultimos_pagamentos: []
    };
  }

  // 2) Busca reservas vinculadas a esses pagamentos
  const reservaIds = Array.from(
    new Set(
      pagamentosList
        .map((p) => p.reserva_id)
        .filter((id) => typeof id === "string" && id.length > 0)
    )
  );

  let reservasList = [];
  if (reservaIds.length > 0) {
    const { data: reservas, error: errRes } = await supabase
      .from("reservas")
      .select(
        `
        id,
        data,
        hora,
        preco_total,
        status,
        quadra_id,
        user_cpf,
        phone
      `
      )
      .in("id", reservaIds);

    if (errRes) {
      console.error("[FINANCEIRO] Erro ao buscar reservas:", errRes);
      throw errRes;
    }
    reservasList = reservas || [];
  }

  const reservasMap = new Map();
  for (const r of reservasList) reservasMap.set(r.id, r);

  // 3) Busca quadras dessas reservas
  const quadraIds = Array.from(
    new Set(
      reservasList
        .map((r) => r.quadra_id)
        .filter((id) => typeof id === "string" && id.length > 0)
    )
  );

  let quadrasList = [];
  if (quadraIds.length > 0) {
    const { data: quadras, error: errQ } = await supabase
      .from("quadras")
      .select(
        `
        id,
        tipo,
        material,
        modalidade,
        gestor_id
      `
      )
      .in("id", quadraIds);

    if (errQ) {
      console.error("[FINANCEIRO] Erro ao buscar quadras:", errQ);
      throw errQ;
    }
    quadrasList = quadras || [];
  }

  const quadrasMap = new Map();
  for (const q of quadrasList) quadrasMap.set(q.id, q);

  // 4) Aplica filtros de gestor/quadra
  let filtered = pagamentosList;

  if (gestorId || quadraId) {
    filtered = pagamentosList.filter((p) => {
      const reserva = reservasMap.get(p.reserva_id);
      if (!reserva) return false;
      const quadra = quadrasMap.get(reserva.quadra_id);
      if (!quadra) return false;

      if (gestorId && quadra.gestor_id !== gestorId) return false;
      if (quadraId && reserva.quadra_id !== quadraId) return false;
      return true;
    });
  }

  // 5) KPIs gerais
  let receitaBruta = 0;
  let taxaPlataforma = 0;
  let valorLiquido = 0;

  for (const p of filtered) {
    receitaBruta += Number(p.valor_total || 0);
    taxaPlataforma += Number(p.taxa_plataforma || 0);
    valorLiquido += Number(p.valor_liquido_gestor || 0);
  }

  // 6) Agrupamento por dia (created_at)
  const porDiaArray = groupByDay(filtered, "created_at");
  const labels = porDiaArray.map((d) => d.dia);
  const valoresBrutos = porDiaArray.map((d) => d.total_bruto);
  const valoresLiquidos = porDiaArray.map((d) => d.valor_liquido);

  // 7) Agrupamento por quadra
  const porQuadraMap = new Map();

  for (const p of filtered) {
    const reserva = reservasMap.get(p.reserva_id);
    if (!reserva) continue;
    const quadra = quadrasMap.get(reserva.quadra_id);
    if (!quadra) continue;

    const key = quadra.id;
    if (!porQuadraMap.has(key)) {
      porQuadraMap.set(key, {
        quadra_id: quadra.id,
        quadra_nome: buildNomeQuadraDinamico(quadra),
        gestor_id: quadra.gestor_id,
        qtd_pagamentos: 0,
        receita_bruta: 0,
        taxa_plataforma: 0,
        valor_liquido: 0
      });
    }

    const row = porQuadraMap.get(key);
    row.qtd_pagamentos += 1;
    row.receita_bruta += Number(p.valor_total || 0);
    row.taxa_plataforma += Number(p.taxa_plataforma || 0);
    row.valor_liquido += Number(p.valor_liquido_gestor || 0);
  }

  const porQuadra = Array.from(porQuadraMap.values()).sort(
    (a, b) => b.receita_bruta - a.receita_bruta
  );

  // 8) Últimos pagamentos
  const ultimosPagamentos = filtered
    .slice()
    .sort((a, b) => String(b.created_at || "").localeCompare(String(a.created_at || "")))
    .slice(0, 20)
    .map((p) => {
      const reserva = reservasMap.get(p.reserva_id);
      const quadra = reserva ? quadrasMap.get(reserva.quadra_id) : null;
      return {
        pagamento_id: p.id,
        created_at: p.created_at,
        reserva_id: p.reserva_id,
        quadra_id: reserva ? reserva.quadra_id : null,
        quadra_nome: quadra ? buildNomeQuadraDinamico(quadra) : "QUADRA SEM DEFINIÇÃO",
        gestor_id: quadra ? quadra.gestor_id : null,
        data_reserva: reserva ? reserva.data : null,
        hora_reserva: reserva ? reserva.hora : null,
        valor_total: Number(p.valor_total || 0),
        taxa_plataforma: Number(p.taxa_plataforma || 0),
        valor_liquido_gestor: Number(p.valor_liquido_gestor || 0),
        status: p.status || null,
        meio_pagamento: p.meio_pagamento || null
      };
    });

  return {
    period: { from: fromStr, to: toStr },
    filtros: {
      gestorId: gestorId || null,
      quadraId: quadraId || null,
      status: status || null,
      meio_pagamento: meio
    },
    kpis: {
      qtd_pagamentos: filtered.length,
      receita_bruta: receitaBruta,
      taxa_plataforma: taxaPlataforma,
      valor_liquido: valorLiquido
    },
    por_dia: {
      labels,
      receita_bruta: valoresBrutos,
      valor_liquido: valoresLiquidos
    },
    por_quadra: porQuadra,
    ultimos_pagamentos: ultimosPagamentos
  };
}


// -----------------------------------------
// Rota: Financeiro Admin - overview
// -----------------------------------------
app.get(
  "/admin/financeiro-overview",
  autenticarPainel,
  garantirAdmin,
  async (req, res) => {
  try {
    const { from, to, status, gestorId, quadraId } = req.query;

const overview = await buildFinanceiroOverviewBase({
  from,
  to,
  status: status || "paid",
  gestorId: gestorId || null,
  quadraId: quadraId || null
});


    return res.status(200).json(overview);
  } catch (err) {
    console.error("[FINANCEIRO ADMIN] Erro em /admin/financeiro-overview:", err);
    return res.status(500).json({
      error: "Erro ao montar financeiro admin",
      detail: err.message
    });
  }
});

// -----------------------------------------
// Rota: Financeiro Gestor - overview
// Query: ?from=AAAA-MM-DD&to=AAAA-MM-DD&status=paid|cancelled
// -----------------------------------------
app.get(
  "/gestor/financeiro-overview",
  autenticarPainel,
  async (req, res) => {
    try {
      const { from, to, status } = req.query; // ✅ adiciona status
      const gestorId = req.user.id;

      if (!gestorId) {
        return res.status(400).json({
          error: "gestorId inválido em /gestor/financeiro-overview"
        });
      }

      const overview = await buildFinanceiroOverviewBase({
        from,
        to,
        status, // ✅ passa pro helper
        gestorId,
        quadraId: null
      });

      return res.status(200).json(overview);
    } catch (err) {
      console.error(
        "[FINANCEIRO GESTOR] Erro em /gestor/financeiro-overview:",
        err
      );
      return res.status(500).json({
        error: "Erro ao montar financeiro do gestor",
        detail: err.message
      });
    }
  }
);
// =========================================
// GESTOR — FINANCEIRO V2 (compatibilidade com front novo)
// =========================================

function normalizarStatusFinanceiroV2(status) {
  const s = String(status || "").toLowerCase().trim();
  if (["paid", "pago", "approved", "aprovado", "confirmado"].includes(s)) return "paid";
  if (["cancelled", "canceled", "cancelado", "cancelada"].includes(s)) return "canceled";
  if (["pending", "pendente", "in_process", "processing", "aguardando"].includes(s)) return "pending";
  return s || "pending";
}

function obterPeriodoFinanceiroV2(query = {}) {
  const hoje = new Date();
  const inicioMes = new Date(hoje.getFullYear(), hoje.getMonth(), 1);
  const fimHoje = new Date(hoje);
  fimHoje.setHours(23, 59, 59, 999);

  const from =
    parseDateISO(query.from) ||
    parseDateISO(query.inicio) ||
    parseDataAgendamentoBr(query.dataInicio) ||
    inicioMes;

  const to =
    parseDateISO(query.to) ||
    parseDateISO(query.fim) ||
    parseDataAgendamentoBr(query.dataFim) ||
    fimHoje;

  return {
    from: formatDateISO(from),
    to: formatDateISO(to),
  };
}

async function buscarPagamentosFinanceiroGestorV2({
  gestorId,
  from,
  to,
  status,
  quadraId = null,
}) {
  const overviewBase = await buildFinanceiroOverviewBase({
    from,
    to,
    status,
    gestorId,
    quadraId,
  });

  return overviewBase;
}

async function buscarPagamentosRawGestorV2({
  gestorId,
  from,
  to,
  status,
  quadraId = null,
}) {
  const base = await buildFinanceiroOverviewBase({
    from,
    to,
    status,
    gestorId,
    quadraId,
  });

  return base?.ultimos_pagamentos || [];
}

// GET /gestor/financeiro/overview
app.get(
  "/gestor/financeiro/overview",
  authPainel,
  permitirTipos("GESTOR"),
  async (req, res) => {
    try {
      const gestorId = req.usuarioPainel.id;
      const { from, to } = obterPeriodoFinanceiroV2(req.query || {});
      const quadraId = String(req.query?.quadraId || "").trim() || null;

      const total = await buscarPagamentosFinanceiroGestorV2({
        gestorId,
        from,
        to,
        quadraId,
        status: "paid",
      });

      const pendente = await buscarPagamentosFinanceiroGestorV2({
        gestorId,
        from,
        to,
        quadraId,
        status: "pending",
      });

      const cancelado = await buscarPagamentosFinanceiroGestorV2({
        gestorId,
        from,
        to,
        quadraId,
        status: "canceled",
      });

      const pagamentosPixPagos = await buscarPagamentosPixDetalhados({
        gestorId,
        quadraId,
        from,
        to,
      });

      const { disponiveis, bloqueados, repassados } =
        await separarPagamentosPorEscrow(pagamentosPixPagos);

      const resumoDisponivel = resumirPagamentos(disponiveis);
      const resumoBloqueado = resumirPagamentos(bloqueados);
      const resumoRepassado = resumirPagamentos(repassados);

      const { empresa } = await buscarPrimeiraEmpresaDoGestor(gestorId);

      return res.json({
        total,
        pendente,
        cancelado,
        escrow: {
          saldo_disponivel: Number(resumoDisponivel.valor_liquido || 0),
          saldo_bloqueado: Number(resumoBloqueado.valor_liquido || 0),
          saldo_ja_repassado: Number(resumoRepassado.valor_liquido || 0),
          qtd_disponiveis: Number(resumoDisponivel.qtd_pagamentos || 0),
          qtd_bloqueadas: Number(resumoBloqueado.qtd_pagamentos || 0),
          qtd_ja_repassadas: Number(resumoRepassado.qtd_pagamentos || 0),
          disponiveis: resumoDisponivel.ultimos_pagamentos || [],
          bloqueadas: resumoBloqueado.ultimos_pagamentos || [],
        },
        mensalidade: {
          valor: Number(empresa?.mensalidade_valor || 0),
          vencimento: empresa?.mensalidade_vencimento || null,
        },
      });
    } catch (err) {
      console.error("[GESTOR/FINANCEIRO/V2][OVERVIEW] Erro:", err);
      return res
        .status(500)
        .json({ error: "Erro ao carregar overview financeiro." });
    }
  }
);

// GET /gestor/financeiro/reservas-por-dia
app.get(
  "/gestor/financeiro/reservas-por-dia",
  authPainel,
  permitirTipos("GESTOR"),
  async (req, res) => {
    try {
      const gestorId = req.usuarioPainel.id;
      const { from, to } = obterPeriodoFinanceiroV2(req.query || {});
      const quadraId = String(req.query?.quadraId || "").trim() || null;

      const base = await buildFinanceiroOverviewBase({
        from,
        to,
        status: "paid",
        gestorId,
        quadraId,
      });

      const labels = base?.por_dia?.labels || [];
      const receita = base?.por_dia?.receita_bruta || [];
      const liquido = base?.por_dia?.valor_liquido || [];

      const itens = labels.map((dia, idx) => ({
        dia,
        receita_bruta: Number(receita[idx] || 0),
        valor_liquido: Number(liquido[idx] || 0),
      }));

      return res.json(itens);
    } catch (err) {
      console.error("[GESTOR/FINANCEIRO/V2][RESERVAS-POR-DIA] Erro:", err);
      return res.status(500).json({ error: "Erro ao carregar reservas por dia." });
    }
  }
);

// GET /gestor/financeiro/transacoes
app.get(
  "/gestor/financeiro/transacoes",
  authPainel,
  permitirTipos("GESTOR"),
  async (req, res) => {
    try {
      const gestorId = req.usuarioPainel.id;
      const { from, to } = obterPeriodoFinanceiroV2(req.query || {});
      const quadraId = String(req.query?.quadraId || "").trim() || null;

      const pagos = await buscarPagamentosRawGestorV2({
        gestorId,
        from,
        to,
        status: "paid",
        quadraId,
      });

      const itens = (pagos || []).map((p) => ({
        id: p.pagamento_id || p.id,
        created_at: p.created_at,
        data_reserva: p.data_reserva || null,
        hora_reserva: p.hora_reserva || null,
        quadra_nome: p.quadra_nome || "Quadra",
        valor_total: Number(p.valor_total || 0),
        taxa_plataforma: Number(p.taxa_plataforma || 0),
        valor_liquido_gestor: Number(p.valor_liquido_gestor || 0),
        status: normalizarStatusFinanceiroV2(p.status),
        meio_pagamento: p.meio_pagamento || "pix",
      }));

      return res.json(itens);
    } catch (err) {
      console.error("[GESTOR/FINANCEIRO/V2][TRANSACOES] Erro:", err);
      return res.status(500).json({ error: "Erro ao carregar transações." });
    }
  }
);

// GET /gestor/dados-bancarios
app.get(
  "/gestor/dados-bancarios",
  authPainel,
  permitirTipos("GESTOR"),
  async (req, res) => {
    try {
      const gestorId = req.usuarioPainel.id;

      const { empresa, error } = await buscarPrimeiraEmpresaDoGestor(gestorId);

      if (error) {
        console.error("[GESTOR/FINANCEIRO/V2][DADOS-BANCARIOS] Erro:", error);
        return res.status(500).json({ error: "Erro ao buscar dados bancários." });
      }

      return res.json({
        chavePix: empresa?.chave_pix || "",
        nomeTitular: empresa?.nome_titular || "",
      });
    } catch (err) {
      console.error("[GESTOR/FINANCEIRO/V2][DADOS-BANCARIOS] Erro inesperado:", err);
      return res.status(500).json({ error: "Erro ao carregar dados bancários." });
    }
  }
);

// GET /gestor/repasses
// compatibilidade com o front novo: retorna array direto
app.get(
  "/gestor/repasses",
  authPainel,
  permitirTipos("GESTOR"),
  async (req, res) => {
    try {
      const gestorId = req.usuarioPainel.id;

      const { data, error } = await supabase
        .from("repasses")
        .select("*")
        .eq("gestor_id", gestorId)
        .order("created_at", { ascending: false });

      if (error) {
        console.error("[GESTOR/FINANCEIRO/V2][REPASSES] Erro:", error);
        return res.status(500).json({ error: "Erro ao listar repasses." });
      }

      return res.json(data || []);
    } catch (err) {
      console.error("[GESTOR/FINANCEIRO/V2][REPASSES] Erro inesperado:", err);
      return res.status(500).json({ error: "Erro ao listar repasses." });
    }
  }
);

// GET /gestor/repasses/:id
app.get(
  "/gestor/repasses/:id",
  authPainel,
  permitirTipos("GESTOR"),
  async (req, res) => {
    try {
      const gestorId = req.usuarioPainel.id;
      const repasseId = req.params.id;

      const { data: repasse, error: errR } = await supabase
        .from("repasses")
        .select("*")
        .eq("id", repasseId)
        .single();

      if (errR || !repasse) {
        console.error("[GESTOR/FINANCEIRO/V2][REPASSE-DETALHE] Erro repasse:", errR);
        return res.status(404).json({ error: "Repasse não encontrado." });
      }

      if (String(repasse.gestor_id) !== String(gestorId)) {
        return res.status(403).json({ error: "Acesso negado a este repasse." });
      }

      const { data: links, error: errL } = await supabase
        .from("repasses_pagamentos")
        .select("pagamento_id")
        .eq("repasse_id", repasseId);

      if (errL) {
        console.error("[GESTOR/FINANCEIRO/V2][REPASSE-DETALHE] Erro links:", errL);
        return res.status(500).json({ error: "Erro ao buscar pagamentos do repasse." });
      }

      const pagamentoIds = (links || []).map((l) => l.pagamento_id).filter(Boolean);

      let pagamentos = [];
      if (pagamentoIds.length > 0) {
        const { data: pags, error: errP } = await supabase
          .from("pagamentos")
          .select("*")
          .in("id", pagamentoIds)
          .order("created_at", { ascending: false });

        if (errP) {
          console.error("[GESTOR/FINANCEIRO/V2][REPASSE-DETALHE] Erro pagamentos:", errP);
          return res.status(500).json({ error: "Erro ao buscar detalhe do repasse." });
        }

        pagamentos = (pags || []).map((p) => ({
          ...p,
          status: normalizarStatusFinanceiroV2(p.status),
        }));
      }

      return res.json({ repasse, pagamentos });
    } catch (err) {
      console.error("[GESTOR/FINANCEIRO/V2][REPASSE-DETALHE] Erro inesperado:", err);
      return res.status(500).json({ error: "Erro ao buscar detalhe do repasse." });
    }
  }
);

// POST /gestor/repasses/solicitar
app.post(
  "/gestor/repasses/solicitar",
  authPainel,
  permitirTipos("GESTOR"),
  async (req, res) => {
    try {
      const gestorId = req.usuarioPainel.id;

      const { empresa, error: empresaError } =
        await buscarPrimeiraEmpresaDoGestor(gestorId);

      if (empresaError || !empresa) {
        console.error("[GESTOR/REPASSE] Erro ao buscar empresa:", empresaError);
        return res
          .status(500)
          .json({ error: "Não foi possível identificar a empresa do gestor." });
      }

      const chavePix =
        String(req.body?.chave_pix || empresa?.chave_pix || "").trim();

      if (!chavePix) {
        return res.status(400).json({
          error: "Chave PIX é obrigatória para solicitar repasse.",
        });
      }

      const pagamentosPixPagos = await buscarPagamentosPixDetalhados({
        gestorId,
      });

      const { disponiveis } = await separarPagamentosPorEscrow(
        pagamentosPixPagos
      );

      if (!disponiveis.length) {
        return res.status(400).json({
          error:
            "Não há saldo disponível para repasse. Reservas PIX só ficam elegíveis após a data da reserva passar.",
        });
      }

      let totalBruto = 0;
      let totalTaxa = 0;
      let totalLiquido = 0;

      for (const p of disponiveis) {
        totalBruto += Number(p.valor_total || 0);
        totalTaxa += Number(p.taxa_plataforma || 0);
        totalLiquido += Number(p.valor_liquido_gestor || 0);
      }

      totalBruto = round2(totalBruto);
      totalTaxa = round2(totalTaxa);
      totalLiquido = round2(totalLiquido);

      if (totalLiquido <= 0) {
        return res.status(400).json({
          error: "Saldo disponível insuficiente para solicitar repasse.",
        });
      }

      const hojeISO = getTodaySaoPauloISO();
      const competencia = `${hojeISO.slice(0, 7)}-01`;

      const { data: repasseCriado, error: repasseError } = await supabase
        .from("repasses")
        .insert([
          {
            gestor_id: gestorId,
            competencia,
            status: "pendente",
            valor_total_bruto: totalBruto,
            valor_total_taxa: totalTaxa,
            valor_total_liquido: totalLiquido,
            observacao: `Solicitação via painel gestor | PIX: ${chavePix} | Escrow liberado até ${hojeISO}`,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          },
        ])
        .select()
        .single();

      if (repasseError || !repasseCriado) {
        console.error("[GESTOR/REPASSE] Erro ao criar repasse:", repasseError);
        return res.status(500).json({ error: "Erro ao solicitar repasse." });
      }

      const vinculos = disponiveis.map((p) => ({
        repasse_id: repasseCriado.id,
        pagamento_id: p.id,
      }));

      const { error: linkError } = await supabase
        .from("repasses_pagamentos")
        .insert(vinculos);

      if (linkError) {
        console.error("[GESTOR/REPASSE] Erro ao vincular pagamentos:", linkError);
        return res.status(500).json({
          error: "Repasse criado, mas falhou ao vincular pagamentos.",
        });
      }

      return res.status(201).json({
        ok: true,
        repasse: repasseCriado,
        resumo: {
          valor_total_bruto: totalBruto,
          valor_total_taxa: totalTaxa,
          valor_total_liquido: totalLiquido,
          qtd_pagamentos: disponiveis.length,
        },
      });
    } catch (err) {
      console.error("[GESTOR/REPASSE] Erro inesperado:", err);
      return res
        .status(500)
        .json({ error: "Erro interno ao solicitar repasse." });
    }
  }
);
const GRAPH_API_VERSION = process.env.META_GRAPH_API_VERSION || "v24.0";
const GRAPH_API_BASE = `https://graph.facebook.com/${GRAPH_API_VERSION}`;
const META_APP_ID = process.env.META_APP_ID;
const META_APP_SECRET = process.env.META_APP_SECRET;

async function metaGraphRequest(path, { method = "GET", token, query, body } = {}) {
  const url = new URL(`${GRAPH_API_BASE}${path}`);

  if (query) {
    Object.entries(query).forEach(([k, v]) => {
      if (v !== undefined && v !== null) url.searchParams.set(k, v);
    });
  }

  const resp = await fetch(url.toString(), {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });

  const json = await resp.json().catch(() => ({}));

  if (!resp.ok) {
    const err = new Error(json?.error?.message || `Erro Graph API ${resp.status}`);
    err.status = resp.status;
    err.details = json;
    throw err;
  }

  return json;
}

app.post(
  "/api/meta/oauth",
  authPainel,
  permitirTipos("GESTOR"),
  async (req, res) => {
    try {
      const gestorId = req.usuarioPainel.id;
      const { code, waba_id, phone_number_id } = req.body || {};

      if (!code || !waba_id || !phone_number_id) {
        return res.status(400).json({
          error: "code, waba_id e phone_number_id são obrigatórios.",
        });
      }

      const tokenResp = await metaGraphRequest("/oauth/access_token", {
        method: "GET",
        query: {
          client_id: META_APP_ID,
          client_secret: META_APP_SECRET,
          code,
        },
      });

      const businessToken = tokenResp?.access_token;
      if (!businessToken) {
        return res.status(400).json({
          error: "Não foi possível obter o business token da Meta.",
        });
      }

      try {
        await metaGraphRequest(`/${waba_id}/subscribed_apps`, {
          method: "POST",
          token: businessToken,
        });
      } catch (subErr) {
        console.error("[META/OAUTH] subscribed_apps falhou:", subErr?.details || subErr);
      }

      const { empresa, error: empErr } = await buscarEmpresaDoGestorComTrial(gestorId);

      if (empErr || !empresa) {
        console.error("[META/OAUTH] Erro ao buscar empresa do gestor:", empErr);
        return res.status(500).json({ error: "Empresa do gestor não encontrada." });
      }

      const { data, error } = await supabase
        .from("empresas")
        .update({
          meta_waba_id: String(waba_id),
          meta_phone_number_id: String(phone_number_id),
          meta_access_token: businessToken,
          meta_token_obtained_at: new Date().toISOString(),
        })
        .eq("id", empresa.id)
        .eq("gestor_id", gestorId)
        .select(`
          id,
          nome,
          meta_waba_id,
          meta_phone_number_id,
          meta_token_obtained_at
        `)
        .single();

      if (error) {
        console.error("[META/OAUTH] Erro ao salvar credenciais:", error);
        return res.status(500).json({ error: "Erro ao salvar credenciais Meta." });
      }

      return res.json({
        ok: true,
        empresa: data,
      });
    } catch (err) {
      console.error("[META/OAUTH] Erro:", err?.details || err);
      return res.status(err?.status || 500).json({
        error: err?.message || "Erro interno no onboarding Meta.",
      });
    }
  }
);

// =========================================
// 11.z Repasses – Admin & Gestor
// =========================================

// ------------------------------
// Helpers de status "pago"
// ------------------------------
function isPagamentoPago(status) {
  const s = String(status || "").toLowerCase().trim();
  // seja tolerante com variações (depende de como você salva no webhook)
  return (
    s === "pago" ||
    s === "paid" ||
    s === "approved" ||
    s === "aprovado" ||
    s === "confirmado"
  );
}
function isPagamentoCancelado(status) {
  const s = String(status || "").toLowerCase().trim();
  return (
    s === "cancelled" ||
    s === "canceled" ||
    s === "cancelado" ||
    s === "cancelada"
  );
}

// status esperado da query: "paid" | "cancelled" | (vazio)
function filtrarPagamentosPorStatus(lista, statusQuery) {
  const st = String(statusQuery || "").toLowerCase().trim();
  if (!st) return lista;

  if (st === "paid") {
    return (lista || []).filter((p) => isPagamentoPago(p.status));
  }

  if (st === "cancelled" || st === "canceled" || st === "cancelado") {
    return (lista || []).filter(
      (p) => isPagamentoCancelado(p.status) && !isPagamentoPago(p.status)
    );
  }

  // Se vier qualquer outro valor, não filtra (pra não “sumir” tudo)
  return lista;
}


function normalizarYYYYMM(yyyyMm) {
  // aceita "2025-12" ou "2025-12-01"
  const raw = String(yyyyMm || "").trim();
  if (!raw) return null;
  if (/^\d{4}-\d{2}$/.test(raw)) return raw;
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw.slice(0, 7);
  return null;
}

function firstDayFromYYYYMM(yyyyMm) {
  const m = normalizarYYYYMM(yyyyMm);
  if (!m) return null;
  return `${m}-01`;
}

// ------------------------------
// Carrega pagamentos elegíveis (pago) por gestor e período,
// e que AINDA NÃO estejam em repasse nenhum.
// ------------------------------
async function buscarPagamentosElegiveisParaRepasse({
  gestorId,
  from,
  to
}) {
  if (!gestorId) throw new Error("gestorId é obrigatório");

  // Período padrão: mês atual (se não vier nada)
  const hoje = new Date();
  const yyyy = hoje.getFullYear();
  const mm = String(hoje.getMonth() + 1).padStart(2, "0");
  const defaultFrom = `${yyyy}-${mm}-01`;

  const fromStr =
    typeof from === "string" && from.length >= 10 ? from.slice(0, 10) : defaultFrom;

  const toStr =
    typeof to === "string" && to.length >= 10
      ? to.slice(0, 10)
      : new Date(yyyy, hoje.getMonth() + 1, 0).toISOString().slice(0, 10); // último dia do mês

  const fromDateTime = `${fromStr}T00:00:00`;
  const toDateTime = `${toStr}T23:59:59`;

  // 1) Busca pagamentos no período
  const { data: pagamentos, error: errPag } = await supabase
    .from("pagamentos")
    .select("*")
    .gte("created_at", fromDateTime)
    .lte("created_at", toDateTime);

  if (errPag) throw errPag;

  const pagos = (pagamentos || []).filter((p) => isPagamentoPago(p.status));

  if (pagos.length === 0) {
    return { from: fromStr, to: toStr, pagamentos: [] };
  }

  // 2) Busca reservas dos pagamentos
  const reservaIds = Array.from(
    new Set(
      pagos
        .map((p) => p.reserva_id)
        .filter((id) => typeof id === "string" && id.length > 0)
    )
  );

  const { data: reservas, error: errRes } = await supabase
    .from("reservas")
    .select("id, quadra_id, data, hora, user_cpf, phone, preco_total, status")
    .in("id", reservaIds);

  if (errRes) throw errRes;

  const reservasMap = new Map();
  for (const r of reservas || []) reservasMap.set(r.id, r);

  // 3) Busca quadras para filtrar por gestor
  const quadraIds = Array.from(
    new Set(
      (reservas || [])
        .map((r) => r.quadra_id)
        .filter((id) => typeof id === "string" && id.length > 0)
    )
  );

  const { data: quadras, error: errQ } = await supabase
    .from("quadras")
    .select("id, tipo, material, modalidade, gestor_id")
    .in("id", quadraIds);

  if (errQ) throw errQ;

  const quadrasMap = new Map();
  for (const q of quadras || []) quadrasMap.set(q.id, q);

  // 4) Filtra pagamentos do gestor
  const doGestor = pagos.filter((p) => {
    const r = reservasMap.get(p.reserva_id);
    if (!r) return false;
    const q = quadrasMap.get(r.quadra_id);
    if (!q) return false;
    return String(q.gestor_id) === String(gestorId);
  });

  if (doGestor.length === 0) {
    return { from: fromStr, to: toStr, pagamentos: [] };
  }

  // 5) Remove pagamentos já vinculados a algum repasse
  const pagamentoIds = doGestor.map((p) => p.id);

  const { data: vinculos, error: errV } = await supabase
    .from("repasses_pagamentos")
    .select("pagamento_id")
    .in("pagamento_id", pagamentoIds);

  if (errV) throw errV;

  const jaVinculados = new Set((vinculos || []).map((v) => v.pagamento_id));
  const elegiveis = doGestor.filter((p) => !jaVinculados.has(p.id));

  // 6) Enriquecimento básico (para detalhe da listagem)
  const pagamentosDetalhados = elegiveis.map((p) => {
    const r = reservasMap.get(p.reserva_id);
    const q = r ? quadrasMap.get(r.quadra_id) : null;
    return {
      ...p,
      reserva: r || null,
      quadra: q
        ? {
            id: q.id,
            tipo: q.tipo,
            material: q.material,
            modalidade: q.modalidade,
            gestor_id: q.gestor_id
          }
        : null
    };
  });

  return { from: fromStr, to: toStr, pagamentos: pagamentosDetalhados };
}

// =====================================================
// ADMIN: GERAR REPASSE (cria repasse + vincula pagamentos)
// POST /admin/repasses/gerar
// body: { gestorId, from?, to?, competencia? ("YYYY-MM") }
// =====================================================
app.post(
  "/admin/repasses/gerar",
  autenticarPainel,
  garantirAdmin,
  async (req, res) => {
    try {
      const { gestorId, from, to, competencia } = req.body || {};

      if (!gestorId) {
        return res.status(400).json({ error: "gestorId é obrigatório" });
      }

      const periodo = await buscarPagamentosElegiveisParaRepasse({
        gestorId,
        from,
        to
      });

      const pagamentos = periodo.pagamentos || [];

      if (pagamentos.length === 0) {
        return res.status(200).json({
          ok: true,
          message: "Nenhum pagamento elegível para repasse neste período.",
          periodo: { from: periodo.from, to: periodo.to },
          repasse: null
        });
      }

      // Totais calculados a partir de pagamentos (schema: bruto/taxa/liquido)
let totalBruto = 0;
let totalTaxa = 0;
let totalLiquido = 0;

for (const p of pagamentos) {
  totalBruto += Number(p.valor_total || 0);
  totalTaxa += Number(p.taxa_plataforma || 0);
  totalLiquido += Number(p.valor_liquido_gestor || 0);
}

const competenciaYYYYMM = normalizarYYYYMM(competencia) || periodo.from.slice(0, 7);
const competenciaData = firstDayFromYYYYMM(competenciaYYYYMM);

// 1) cria repasse
const { data: repasseCriado, error: errRep } = await supabase
  .from("repasses")
  .insert([
    {
      gestor_id: gestorId,
      competencia: competenciaData, // date (YYYY-MM-01)
      valor_total_bruto: round2(totalBruto),
      valor_total_taxa: round2(totalTaxa),
      valor_total_liquido: round2(totalLiquido),
      status: "pendente"
    }
  ])
  .select("*")
  .single();

if (errRep) {
  console.error("[REPASSE] Erro ao criar repasse:", errRep);
  throw errRep;
}


      // 2) vincula pagamentos ao repasse
      const vinculosInsert = pagamentos.map((p) => ({
        repasse_id: repasseCriado.id,
        pagamento_id: p.id
      }));

      const { error: errLink } = await supabase
        .from("repasses_pagamentos")
        .insert(vinculosInsert);

      if (errLink) {
        console.error("[REPASSE] Erro ao vincular pagamentos:", errLink);
        throw errLink;
      }

      return res.status(201).json({
        ok: true,
        periodo: { from: periodo.from, to: periodo.to },
        repasse: repasseCriado,
        qtd_pagamentos: pagamentos.length
      });
    } catch (err) {
      console.error("[ADMIN REPASSES] Erro em /admin/repasses/gerar:", err);
      return res.status(500).json({
        error: "Erro ao gerar repasse",
        detail: err.message
      });
    }
  }
);

// =========================================
// ADMIN: LISTAR REPASSES
// GET /admin/repasses?gestorId=&status=&competencia=YYYY-MM
// =========================================
app.get(
  "/admin/repasses",
  autenticarPainel,
  garantirAdmin,
  async (req, res) => {
    try {
      const { gestorId, status, competencia } = req.query || {};

      let query = supabase
        .from("repasses")
        .select("*")
        .order("created_at", { ascending: false });

      if (gestorId) query = query.eq("gestor_id", gestorId);
      if (status) query = query.eq("status", status);

      const comp = normalizarYYYYMM(competencia);
      if (comp) {
        query = query.gte("competencia", `${comp}-01`).lte("competencia", `${comp}-31`);
      }

      const { data, error } = await query;

      if (error) throw error;

      return res.status(200).json({ repasses: data || [] });
    } catch (err) {
      console.error("[ADMIN REPASSES] Erro em /admin/repasses:", err);
      return res.status(500).json({
        error: "Erro ao listar repasses",
        detail: err.message
      });
    }
  }
);

// =========================================
// ADMIN: DETALHE DO REPASSE (com pagamentos)
// GET /admin/repasses/:id
// =========================================
app.get(
  "/admin/repasses/:id",
  autenticarPainel,
  garantirAdmin,
  async (req, res) => {
    try {
      const repasseId = req.params.id;

      const { data: repasse, error: errR } = await supabase
        .from("repasses")
        .select("*")
        .eq("id", repasseId)
        .single();

      if (errR) throw errR;

      const { data: links, error: errL } = await supabase
        .from("repasses_pagamentos")
        .select("pagamento_id")
        .eq("repasse_id", repasseId);

      if (errL) throw errL;

      const pagamentoIds = (links || []).map((l) => l.pagamento_id);

      let pagamentos = [];
      if (pagamentoIds.length > 0) {
        const { data: pags, error: errP } = await supabase
          .from("pagamentos")
          .select("*")
          .in("id", pagamentoIds)
          .order("created_at", { ascending: false });

        if (errP) throw errP;
        pagamentos = pags || [];
      }

      return res.status(200).json({ repasse, pagamentos });
    } catch (err) {
      console.error("[ADMIN REPASSES] Erro em /admin/repasses/:id:", err);
      return res.status(500).json({
        error: "Erro ao buscar detalhe do repasse",
        detail: err.message
      });
    }
  }
);

// =========================================
// ADMIN: MARCAR REPASSE COMO PAGO
// PUT /admin/repasses/:id/pagar
// body: { data_pagamento?: "YYYY-MM-DD", observacao?: string }
// =========================================
app.put(
  "/admin/repasses/:id/pagar",
  autenticarPainel,
  garantirAdmin,
  async (req, res) => {
    try {
      const repasseId = req.params.id;
      const { data_pagamento, observacao } = req.body || {};

      const payload = {
        status: "pago",
        data_pagamento: data_pagamento ? String(data_pagamento).slice(0, 10) : new Date().toISOString().slice(0, 10),
        ...(typeof observacao === "string" ? { observacao } : {})
      };

      const { data, error } = await supabase
        .from("repasses")
        .update(payload)
        .eq("id", repasseId)
        .select("*")
        .single();

      if (error) throw error;

      return res.status(200).json({ ok: true, repasse: data });
    } catch (err) {
      console.error("[ADMIN REPASSES] Erro em /admin/repasses/:id/pagar:", err);
      return res.status(500).json({
        error: "Erro ao marcar repasse como pago",
        detail: err.message
      });
    }
  }
);

// =========================================
// 11.z CMS de Textos – WhatsApp & Flow
// =========================================

// -----------------------------------------
// Helpers para montar filtros de mensagens
// -----------------------------------------
function buildMensagensFilter(query) {
  const { contexto, chave, gestorId, quadraId } = query || {};
  const filter = {};

  if (contexto) filter.contexto = contexto;
  if (chave) filter.chave = chave;
  if (gestorId) filter.gestor_id = gestorId;
  if (quadraId) filter.quadra_id = quadraId;

  return filter;
}

// Pequeno helper para aplicar filtros em uma query do Supabase
function applyFilters(query, filter) {
  let q = query;
  for (const [key, value] of Object.entries(filter)) {
    if (value !== undefined && value !== null && value !== "") {
      q = q.eq(key, value);
    }
  }
  return q;
}

// =========================================
// 11.z.1 MENSAGENS WHATSAPP (Admin & Gestor)
// =========================================

// ---------- ADMIN: listar mensagens ----------
app.get(
  "/admin/mensagens-whatsapp",
  autenticarPainel,
  garantirAdmin,
  async (req, res) => {
  try {
    const filter = buildMensagensFilter(req.query);

    let query = supabase
      .from("mensagens_whatsapp")
      .select(
        `
        id,
        chave,
        contexto,
        gestor_id,
        quadra_id,
        conteudo,
        updated_at
      `
      )
      .order("chave", { ascending: true });

    query = applyFilters(query, filter);

    const { data, error } = await query;

    if (error) {
      console.error("[ADMIN MSG WHATS] Erro ao listar mensagens:", error);
      return res.status(500).json({
        error: "Erro ao listar mensagens_whatsapp (admin)",
        detail: error.message
      });
    }

    return res.status(200).json({ mensagens: data || [] });
  } catch (err) {
    console.error("[ADMIN MSG WHATS] Erro geral:", err);
    return res.status(500).json({
      error: "Erro inesperado em /admin/mensagens-whatsapp",
      detail: err.message
    });
  }
});

// ---------- ADMIN: obter 1 mensagem ----------
app.get(
  "/admin/mensagens-whatsapp/:id",
  autenticarPainel,
  garantirAdmin,
  async (req, res) => {
  try {
    const { id } = req.params;

    const { data, error } = await supabase
      .from("mensagens_whatsapp")
      .select(
        `
        id,
        chave,
        contexto,
        gestor_id,
        quadra_id,
        conteudo,
        updated_at
      `
      )
      .eq("id", id)
      .single();

    if (error) {
      console.error("[ADMIN MSG WHATS DETALHE] Erro ao buscar mensagem:", error);
      return res.status(500).json({
        error: "Erro ao buscar mensagem_whatsapp (admin)",
        detail: error.message
      });
    }

    if (!data) {
      return res.status(404).json({ error: "Mensagem não encontrada" });
    }

    return res.status(200).json(data);
  } catch (err) {
    console.error("[ADMIN MSG WHATS DETALHE] Erro geral:", err);
    return res.status(500).json({
      error: "Erro inesperado em /admin/mensagens-whatsapp/:id",
      detail: err.message
    });
  }
});

// ---------- ADMIN: criar mensagem ----------
app.post(
  "/admin/mensagens-whatsapp",
  autenticarPainel,
  garantirAdmin,
  async (req, res) => {
  try {
    const { chave, contexto, conteudo, gestor_id, quadra_id } = req.body || {};

    if (!chave || !contexto || !conteudo) {
      return res.status(400).json({
        error:
          "Campos obrigatórios: chave, contexto e conteudo para criar mensagem_whatsapp"
      });
    }

    const now = new Date().toISOString();

    const { data, error } = await supabase
      .from("mensagens_whatsapp")
      .insert([
        {
          chave,
          contexto,
          conteudo,
          gestor_id: gestor_id || null,
          quadra_id: quadra_id || null,
          updated_at: now
        }
      ])
      .select(
        `
        id,
        chave,
        contexto,
        gestor_id,
        quadra_id,
        conteudo,
        updated_at
      `
      )
      .single();

    if (error) {
      console.error("[ADMIN MSG WHATS CREATE] Erro ao criar mensagem:", error);
      return res.status(500).json({
        error: "Erro ao criar mensagem_whatsapp (admin)",
        detail: error.message
      });
    }

    return res.status(201).json(data);
  } catch (err) {
    console.error("[ADMIN MSG WHATS CREATE] Erro geral:", err);
    return res.status(500).json({
      error: "Erro inesperado em POST /admin/mensagens-whatsapp",
      detail: err.message
    });
  }
});

// ---------- ADMIN: editar mensagem ----------
app.put(
  "/admin/mensagens-whatsapp/:id",
  autenticarPainel,
  garantirAdmin,
  async (req, res) => {
  try {
    const { id } = req.params;
    const { chave, contexto, conteudo, gestor_id, quadra_id } = req.body || {};

    const update = {};
    if (chave !== undefined) update.chave = chave;
    if (contexto !== undefined) update.contexto = contexto;
    if (conteudo !== undefined) update.conteudo = conteudo;
    if (gestor_id !== undefined) update.gestor_id = gestor_id;
    if (quadra_id !== undefined) update.quadra_id = quadra_id;
    update.updated_at = new Date().toISOString();

    if (Object.keys(update).length === 1 && update.updated_at) {
      return res.status(400).json({
        error:
          "Nenhum campo (chave/contexto/conteudo/gestor_id/quadra_id) foi enviado para atualização"
      });
    }

    const { data, error } = await supabase
      .from("mensagens_whatsapp")
      .update(update)
      .eq("id", id)
      .select(
        `
        id,
        chave,
        contexto,
        gestor_id,
        quadra_id,
        conteudo,
        updated_at
      `
      )
      .single();

    if (error) {
      console.error("[ADMIN MSG WHATS UPDATE] Erro ao atualizar mensagem:", error);
      return res.status(500).json({
        error: "Erro ao atualizar mensagem_whatsapp (admin)",
        detail: error.message
      });
    }

    if (!data) {
      return res.status(404).json({ error: "Mensagem não encontrada" });
    }

    return res.status(200).json(data);
  } catch (err) {
    console.error("[ADMIN MSG WHATS UPDATE] Erro geral:", err);
    return res.status(500).json({
      error: "Erro inesperado em PUT /admin/mensagens-whatsapp/:id",
      detail: err.message
    });
  }
});
// ==========================================================
// GESTOR — CONVERSAS / INBOX HUMANO
// separado do editor antigo de mensagens_whatsapp
// ==========================================================

function formatarHoraInboxPainel(dataIso) {
  if (!dataIso) return "";
  const dt = new Date(dataIso);
  if (Number.isNaN(dt.getTime())) return "";

  const agora = new Date();
  const hoje = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate());
  const ontem = new Date(hoje);
  ontem.setDate(ontem.getDate() - 1);

  const diaMsg = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate());

  if (diaMsg.getTime() === hoje.getTime()) {
    return dt.toLocaleTimeString("pt-BR", {
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  if (diaMsg.getTime() === ontem.getTime()) {
    return "Ontem";
  }

  return dt.toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
  });
}

function mapConversaInboxGestor(item, naoLidas = 0) {
  return {
    id: item.id,
    nome: item.nome_contato || "Contato",
    telefone: item.telefone_contato || "",
    ultimaMensagem: item.ultima_mensagem || "",
    hora: formatarHoraInboxPainel(item.ultima_mensagem_em || item.updated_at),
    naoLidas: Number(naoLidas || 0),
    avatar: null,
    tipo: item.tipo_conversa === "gestor_admin" ? "admin" : "cliente",
    status: item.status || "pendente",
    clienteId: item.cliente_ref || item.cliente_id || null,
    updated_at: item.updated_at || null,
  };
}

function mapMensagemInboxGestor(item, gestorId) {
  return {
    id: item.id,
    texto: item.mensagem || "",
    enviada: String(item.remetente_tipo || "").toLowerCase() === "gestor" &&
      String(item.remetente_id || "") === String(gestorId),
    hora: item.created_at
      ? new Date(item.created_at).toLocaleTimeString("pt-BR", {
          hour: "2-digit",
          minute: "2-digit",
        })
      : "",
    created_at: item.created_at || null,
    remetente_tipo: item.remetente_tipo || "",
  };
}

async function resolverReferenciaHistoricoPorConversaOuCliente(identificador, gestorId) {
  const raw = String(identificador || "").trim();

  const pareceUuid =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(raw);

  if (pareceUuid) {
    const { data: conversa, error } = await supabase
      .from("conversas_atendimento")
      .select(`
        id,
        gestor_id,
        cliente_id,
        cliente_ref,
        telefone_contato
      `)
      .eq("id", raw)
      .single();

    if (!error && conversa && String(conversa.gestor_id) === String(gestorId)) {
      if (conversa.cliente_ref) return String(conversa.cliente_ref);
      if (conversa.cliente_id) return `user_${conversa.cliente_id}`;
      if (conversa.telefone_contato) {
        const phoneDigits = String(conversa.telefone_contato).replace(/\D/g, "");
        if (phoneDigits) return `phone_${phoneDigits}`;
      }
    }
  }

  return raw;
}

async function buscarHistoricoClienteGestor(gestorId, identificadorEntrada) {
  const identificadorResolvido =
    await resolverReferenciaHistoricoPorConversaOuCliente(
      identificadorEntrada,
      gestorId
    );

  const { data: quadras, error: quadrasError } = await supabase
    .from("quadras")
    .select("id")
    .eq("gestor_id", gestorId);

  if (quadrasError) throw quadrasError;

  const quadraIds = (quadras || []).map((q) => q.id).filter(Boolean);
  if (quadraIds.length === 0) return [];

  const identificador = parseClienteIdPainel(identificadorResolvido);

  let query = supabase
    .from("reservas")
    .select(`
      id,
      quadra_id,
      user_cpf,
      nome_cliente,
      data,
      hora,
      status,
      preco_total,
      created_at,
      phone,
      usuario_id,
      quadras (
        id,
        tipo,
        apelido,
        modalidade,
        modalidades,
        empresa_id,
        empresas (
          id,
          nome
        )
      )
    `)
    .in("quadra_id", quadraIds)
    .order("data", { ascending: false })
    .order("hora", { ascending: false });

  if (identificador.tipo === "cpf") {
    const cpfDigits = identificador.valor;
    const cpfFormatado = formatarCpfClientePainel(cpfDigits);
    query = query.or(`user_cpf.eq.${cpfDigits},user_cpf.eq.${cpfFormatado}`);
  } else if (identificador.tipo === "phone") {
    const phoneDigits = identificador.valor;
    query = query.ilike("phone", `%${phoneDigits}%`);
  } else if (identificador.tipo === "user") {
    query = query.eq("usuario_id", identificador.valor);
  } else if (identificador.tipo === "anon") {
    query = query.eq("id", identificador.valor);
  }

  const { data: reservas, error: reservasError } = await query;
  if (reservasError) throw reservasError;

  return (reservas || []).map((reserva) => ({
    id: reserva.id,
    data: String(reserva.data || "").slice(0, 10),
    hora: String(reserva.hora || "").slice(0, 5),
    tipoQuadra: formatarNomeQuadraClientePainel(reserva.quadras),
    valor: Number(reserva.preco_total || 0),
    status: normalizarStatusHistoricoCliente(reserva.status),
    empresa: reserva.quadras?.empresas?.nome || "",
    created_at: reserva.created_at || null,
  }));
}
// ==========================================================
// ADMIN — HELPERS DASHBOARD V2 (Inbox + Tickets)
// reutiliza o mesmo shape visual do Gestor, mas com escopo global
// ==========================================================

function gerarProtocoloTicketAdmin(ticketId) {
  const base = String(ticketId || "").replace(/-/g, "").toUpperCase();
  return `TKT-${base.slice(0, 8) || "SEMID"}`;
}

function normalizarStatusTicketAdmin(status) {
  const s = String(status || "").trim().toLowerCase();

  if (!s) return "aberto";
  if (["aberto", "open"].includes(s)) return "aberto";
  if (["pendente", "pending"].includes(s)) return "pendente";
  if (["em_andamento", "em andamento", "andamento", "in_progress"].includes(s)) {
    return "em_andamento";
  }
  if (["resolvido", "resolved"].includes(s)) return "resolvido";
  if (["fechado", "closed"].includes(s)) return "fechado";
  if (["cancelado", "canceled", "cancelled"].includes(s)) return "cancelado";

  return s;
}

function mapTicketAdminItem(ticket, extras = {}) {
  return {
    id: ticket.id,
    protocolo: gerarProtocoloTicketAdmin(ticket.id),
    status: normalizarStatusTicketAdmin(ticket.status),
    descricao: ticket.descricao || "",
    created_at: ticket.created_at || null,
    updated_at: ticket.updated_at || ticket.created_at || null,
    gestor_id: ticket.gestor_id || null,
    gestor_nome: extras.gestor_nome || "",
    empresa_id: extras.empresa_id || null,
    empresa_nome: extras.empresa_nome || "",
  };
}

function mapConversaInboxAdmin(item, naoLidas = 0, extras = {}) {
  return {
    id: item.id,
    nome: item.nome_contato || "Contato",
    telefone: item.telefone_contato || "",
    ultimaMensagem: item.ultima_mensagem || "",
    hora: formatarHoraInboxPainel(item.ultima_mensagem_em || item.updated_at),
    naoLidas: Number(naoLidas || 0),
    avatar: null,
    tipo: item.tipo_conversa === "gestor_admin" ? "admin" : "cliente",
    status: item.status || "pendente",
    clienteId: item.cliente_ref || item.cliente_id || null,
    updated_at: item.updated_at || null,

    // extras do escopo admin
    gestorId: item.gestor_id || null,
    gestorNome: extras.gestor_nome || "",
    empresaId: extras.empresa_id || null,
    empresaNome: extras.empresa_nome || "",
  };
}

function mapMensagemInboxAdmin(item, adminId) {
  return {
    id: item.id,
    texto: item.mensagem || "",
    enviada:
      String(item.remetente_tipo || "").toLowerCase() === "admin" &&
      String(item.remetente_id || "") === String(adminId),
    hora: item.created_at
      ? new Date(item.created_at).toLocaleTimeString("pt-BR", {
          hour: "2-digit",
          minute: "2-digit",
        })
      : "",
    created_at: item.created_at || null,
    remetente_tipo: item.remetente_tipo || "",
  };
}

async function buscarGestoresMapAdmin(gestorIds = []) {
  const ids = [...new Set((gestorIds || []).filter(Boolean))];
  const map = new Map();

  if (!ids.length) return map;

  const { data, error } = await supabase
    .from("gestores")
    .select("id, nome, email")
    .in("id", ids);

  if (error) {
    console.warn("[ADMIN/V2] Aviso ao buscar gestores:", error);
    return map;
  }

  for (const g of data || []) {
    map.set(g.id, g);
  }

  return map;
}

async function buscarEmpresasPorGestorMapAdmin(gestorIds = []) {
  const ids = [...new Set((gestorIds || []).filter(Boolean))];
  const map = new Map();

  if (!ids.length) return map;

  const { data, error } = await supabase
    .from("empresas")
    .select("id, nome, gestor_id, created_at")
    .in("gestor_id", ids)
    .order("created_at", { ascending: true });

  if (error) {
    console.warn("[ADMIN/V2] Aviso ao buscar empresas:", error);
    return map;
  }

  for (const emp of data || []) {
    // regra atual do projeto: 1 gestor = 1 complexo
    // se houver mais de uma por legado, pega a primeira
    if (!map.has(emp.gestor_id)) {
      map.set(emp.gestor_id, emp);
    }
  }

  return map;
}

async function resolverFiltroGestorPorEmpresaAdmin(empresaId) {
  if (!empresaId) return null;

  const { data, error } = await supabase
    .from("empresas")
    .select("id, gestor_id, nome")
    .eq("id", empresaId)
    .maybeSingle();

  if (error) {
    throw error;
  }

  return data || null;
}
// GET /gestor/conversas
app.get(
  "/gestor/conversas",
  authPainel,
  permitirTipos("GESTOR"),
  async (req, res) => {
    try {
      const gestorId = req.usuarioPainel.id;
      const { busca = "", filtro = "tudo" } = req.query || {};

      const { data: conversas, error } = await supabase
        .from("conversas_atendimento")
        .select(`
          id,
          tipo_conversa,
          status,
          nome_contato,
          telefone_contato,
          ultima_mensagem,
          ultima_mensagem_em,
          updated_at,
          cliente_id,
          cliente_ref
        `)
        .eq("gestor_id", gestorId)
        .order("updated_at", { ascending: false });

      if (error) {
        console.error("[GESTOR/CONVERSAS][GET] Erro ao listar conversas:", error);
        return res.status(500).json({ error: "Erro ao listar conversas." });
      }

      const ids = (conversas || []).map((c) => c.id);
      const unreadMap = new Map();

      if (ids.length > 0) {
        const { data: unreadRows, error: unreadError } = await supabase
          .from("conversa_mensagens")
          .select("conversa_id, remetente_tipo, lida")
          .in("conversa_id", ids)
          .eq("lida", false)
          .in("remetente_tipo", ["cliente", "admin"]);

        if (unreadError) {
          console.warn("[GESTOR/CONVERSAS][GET] Aviso ao buscar não lidas:", unreadError);
        } else {
          for (const row of unreadRows || []) {
            unreadMap.set(
              row.conversa_id,
              Number(unreadMap.get(row.conversa_id) || 0) + 1
            );
          }
        }
      }

      const termo = String(busca || "").trim().toLowerCase();
      const filtroNorm = String(filtro || "tudo").toLowerCase();

      const itens = (conversas || [])
        .map((c) => mapConversaInboxGestor(c, unreadMap.get(c.id) || 0))
        .filter((item) => {
          const matchBusca =
            !termo ||
            String(item.nome || "").toLowerCase().includes(termo) ||
            String(item.telefone || "").toLowerCase().includes(termo);

          let matchFiltro = true;
          if (filtroNorm === "nao-lidas") {
            matchFiltro = Number(item.naoLidas || 0) > 0;
          } else if (filtroNorm === "pendentes") {
            matchFiltro = String(item.status || "").toLowerCase() === "pendente";
          } else if (filtroNorm === "lidas") {
            matchFiltro = Number(item.naoLidas || 0) === 0;
          }

          return matchBusca && matchFiltro;
        });

      return res.json(itens);
    } catch (err) {
      console.error("[GESTOR/CONVERSAS][GET] Erro inesperado:", err);
      return res.status(500).json({ error: "Erro interno ao listar conversas." });
    }
  }
);

// GET /gestor/conversas/:conversaId/mensagens
app.get(
  "/gestor/conversas/:conversaId/mensagens",
  authPainel,
  permitirTipos("GESTOR"),
  async (req, res) => {
    try {
      const gestorId = req.usuarioPainel.id;
      const { conversaId } = req.params;

      const { data: conversa, error: conversaError } = await supabase
        .from("conversas_atendimento")
        .select("id, gestor_id")
        .eq("id", conversaId)
        .single();

      if (conversaError || !conversa) {
        console.error("[GESTOR/CONVERSAS][MENSAGENS][GET] Erro conversa:", conversaError);
        return res.status(404).json({ error: "Conversa não encontrada." });
      }

      if (String(conversa.gestor_id) !== String(gestorId)) {
        return res.status(403).json({ error: "Conversa não pertence a este gestor." });
      }

      const { data: mensagens, error } = await supabase
        .from("conversa_mensagens")
        .select(`
          id,
          conversa_id,
          remetente_tipo,
          remetente_id,
          mensagem,
          lida,
          created_at
        `)
        .eq("conversa_id", conversaId)
        .order("created_at", { ascending: true });

      if (error) {
        console.error("[GESTOR/CONVERSAS][MENSAGENS][GET] Erro ao listar mensagens:", error);
        return res.status(500).json({ error: "Erro ao listar mensagens da conversa." });
      }

      const mensagensMapeadas = (mensagens || []).map((m) =>
        mapMensagemInboxGestor(m, gestorId)
      );

      const idsNaoLidos = (mensagens || [])
        .filter(
          (m) =>
            !m.lida &&
            ["cliente", "admin"].includes(String(m.remetente_tipo || "").toLowerCase())
        )
        .map((m) => m.id);

      if (idsNaoLidos.length > 0) {
        await supabase
          .from("conversa_mensagens")
          .update({ lida: true })
          .in("id", idsNaoLidos);
      }

      if (idsNaoLidos.length > 0) {
        await supabase
          .from("conversas_atendimento")
          .update({ status: "lida" })
          .eq("id", conversaId);
      }

      return res.json(mensagensMapeadas);
    } catch (err) {
      console.error("[GESTOR/CONVERSAS][MENSAGENS][GET] Erro inesperado:", err);
      return res.status(500).json({ error: "Erro interno ao listar mensagens." });
    }
  }
);

// POST /gestor/conversas/:conversaId/mensagens
app.post(
  "/gestor/conversas/:conversaId/mensagens",
  authPainel,
  permitirTipos("GESTOR"),
  async (req, res) => {
    try {
      const gestorId = req.usuarioPainel.id;
      const { conversaId } = req.params;
      const texto = String(req.body?.texto || req.body?.mensagem || "").trim();

      if (!texto) {
        return res.status(400).json({ error: "Texto da mensagem é obrigatório." });
      }

      const { data: conversa, error: conversaError } = await supabase
        .from("conversas_atendimento")
        .select("id, gestor_id, status")
        .eq("id", conversaId)
        .single();

      if (conversaError || !conversa) {
        console.error("[GESTOR/CONVERSAS][MENSAGENS][POST] Erro conversa:", conversaError);
        return res.status(404).json({ error: "Conversa não encontrada." });
      }

      if (String(conversa.gestor_id) !== String(gestorId)) {
        return res.status(403).json({ error: "Conversa não pertence a este gestor." });
      }

      const { data: mensagemCriada, error } = await supabase
        .from("conversa_mensagens")
        .insert([
          {
            conversa_id: conversaId,
            remetente_tipo: "gestor",
            remetente_id: gestorId,
            mensagem: texto,
            lida: true,
          },
        ])
        .select(`
          id,
          conversa_id,
          remetente_tipo,
          remetente_id,
          mensagem,
          lida,
          created_at
        `)
        .single();

      if (error || !mensagemCriada) {
        console.error("[GESTOR/CONVERSAS][MENSAGENS][POST] Erro ao enviar mensagem:", error);
        return res.status(500).json({ error: "Erro ao enviar mensagem." });
      }

      return res.status(201).json(mapMensagemInboxGestor(mensagemCriada, gestorId));
    } catch (err) {
      console.error("[GESTOR/CONVERSAS][MENSAGENS][POST] Erro inesperado:", err);
      return res.status(500).json({ error: "Erro interno ao enviar mensagem." });
    }
  }
);
// GET /admin/dashboard
app.get(
  "/admin/dashboard",
  authPainel,
  permitirTipos("ADMIN"),
  async (req, res) => {
    try {
      const hoje = new Date().toISOString().slice(0, 10);

      const [
        empresasCountRes,
        quadrasCountRes,
        gestoresCountRes,
        reservasHojeRes,
        conversasRes,
        ticketsRes,
      ] = await Promise.all([
        supabase.from("empresas").select("id", { count: "exact", head: true }),
        supabase.from("quadras").select("id", { count: "exact", head: true }),
        supabase.from("gestores").select("id", { count: "exact", head: true }),
        supabase
          .from("reservas")
          .select("id", { count: "exact", head: true })
          .eq("data", hoje),
        supabase
          .from("conversas_atendimento")
          .select("id, status", { count: "exact" })
          .order("updated_at", { ascending: false })
          .limit(10),
        supabase
          .from("admin_tickets")
          .select("id, status, descricao, gestor_id, created_at", { count: "exact" })
          .order("created_at", { ascending: false })
          .limit(10),
      ]);

      if (empresasCountRes.error) throw empresasCountRes.error;
      if (quadrasCountRes.error) throw quadrasCountRes.error;
      if (gestoresCountRes.error) throw gestoresCountRes.error;
      if (reservasHojeRes.error) throw reservasHojeRes.error;
      if (conversasRes.error) throw conversasRes.error;
      if (ticketsRes.error) throw ticketsRes.error;

      const conversas = conversasRes.data || [];
      const tickets = ticketsRes.data || [];

      const ticketsAbertos = tickets.filter((t) =>
        ["aberto", "pendente", "em_andamento"].includes(
          String(t.status || "").toLowerCase()
        )
      ).length;

      const ticketsFechados = tickets.filter((t) =>
        ["fechado", "resolvido", "cancelado"].includes(
          String(t.status || "").toLowerCase()
        )
      ).length;

      const conversasPendentes = conversas.filter(
        (c) => String(c.status || "").toLowerCase() === "pendente"
      ).length;

      return res.json({
        resumo: {
          empresasTotal: empresasCountRes.count || 0,
          quadrasTotal: quadrasCountRes.count || 0,
          gestoresAtivos: gestoresCountRes.count || 0,
          reservasHoje: reservasHojeRes.count || 0,
          conversasAbertas: conversasRes.count || 0,
          conversasPendentes,
          ticketsAbertos,
          ticketsFechados,
        },
        ultimasConversas: conversas,
        ultimosTickets: tickets,
      });
    } catch (err) {
      console.error("[ADMIN/DASHBOARD][GET] Erro ao montar dashboard:", err);
      return res.status(500).json({
        error: "Erro ao carregar dashboard do admin.",
      });
    }
  }
);
// ==========================================================
// ADMIN V2 — TICKETS GLOBAIS
// GET /admin/tickets
// Retorna todos os tickets do sistema para a coluna de tickets do Admin
// ==========================================================
app.get(
  "/admin/tickets",
  authPainel,
  permitirTipos("ADMIN"),
  async (req, res) => {
    try {
      const {
        status = "",
        busca = "",
        gestor_id = "",
        empresa_id = "",
      } = req.query || {};

      let gestorIdFiltro = String(gestor_id || "").trim();

      // Se vier empresa_id, converte para gestor_id
      if (!gestorIdFiltro && empresa_id) {
        const { data: empresaRef, error: empresaError } = await supabase
          .from("empresas")
          .select("id, gestor_id, nome")
          .eq("id", empresa_id)
          .maybeSingle();

        if (empresaError) {
          console.error("[ADMIN/TICKETS][GET] Erro ao resolver empresa:", empresaError);
          return res.status(500).json({ error: "Erro ao resolver empresa do filtro." });
        }

        if (!empresaRef) {
          return res.json({ items: [], total: 0 });
        }

        gestorIdFiltro = String(empresaRef.gestor_id || "").trim();
      }

      let query = supabase
        .from("admin_tickets")
        .select("id, gestor_id, status, descricao, created_at")
        .order("created_at", { ascending: false });

      if (status) {
        query = query.eq("status", String(status).trim());
      }

      if (gestorIdFiltro) {
        query = query.eq("gestor_id", gestorIdFiltro);
      }

      const { data: tickets, error } = await query;

      if (error) {
        console.error("[ADMIN/TICKETS][GET] Erro ao listar tickets:", error);
        return res.status(500).json({ error: "Erro ao listar tickets." });
      }

      // Busca nome do gestor e empresa vinculada
      const gestorIds = [
        ...new Set((tickets || []).map((t) => t.gestor_id).filter(Boolean)),
      ];

      const gestoresMap = new Map();
      const empresasMap = new Map();

      if (gestorIds.length > 0) {
        const { data: gestores, error: gestoresError } = await supabase
          .from("gestores")
          .select("id, nome, email")
          .in("id", gestorIds);

        if (gestoresError) {
          console.warn("[ADMIN/TICKETS][GET] Aviso ao buscar gestores:", gestoresError);
        } else {
          for (const gestor of gestores || []) {
            gestoresMap.set(gestor.id, gestor);
          }
        }

        const { data: empresas, error: empresasError } = await supabase
          .from("empresas")
          .select("id, nome, gestor_id, created_at")
          .in("gestor_id", gestorIds)
          .order("created_at", { ascending: true });

        if (empresasError) {
          console.warn("[ADMIN/TICKETS][GET] Aviso ao buscar empresas:", empresasError);
        } else {
          for (const empresa of empresas || []) {
            if (!empresasMap.has(empresa.gestor_id)) {
              empresasMap.set(empresa.gestor_id, empresa);
            }
          }
        }
      }

      const termo = String(busca || "").trim().toLowerCase();

      const items = (tickets || [])
        .map((ticket) => {
          const gestor = gestoresMap.get(ticket.gestor_id) || {};
          const empresa = empresasMap.get(ticket.gestor_id) || {};
          const protocoloBase = String(ticket.id || "")
            .replace(/-/g, "")
            .toUpperCase()
            .slice(0, 8);

          return {
            id: ticket.id,
            protocolo: `TKT-${protocoloBase || "SEMID"}`,
            status: String(ticket.status || "aberto").trim().toLowerCase(),
            descricao: ticket.descricao || "",
            created_at: ticket.created_at || null,
            updated_at: ticket.created_at || null,
            gestorId: ticket.gestor_id || null,
            gestorNome: gestor.nome || "",
            empresaId: empresa.id || null,
            empresaNome: empresa.nome || "",
          };
        })
        .filter((item) => {
          if (!termo) return true;

          return (
            String(item.protocolo || "").toLowerCase().includes(termo) ||
            String(item.status || "").toLowerCase().includes(termo) ||
            String(item.descricao || "").toLowerCase().includes(termo) ||
            String(item.gestorNome || "").toLowerCase().includes(termo) ||
            String(item.empresaNome || "").toLowerCase().includes(termo)
          );
        });

      return res.json({
        items,
        total: items.length,
      });
    } catch (err) {
      console.error("[ADMIN/TICKETS][GET] Erro inesperado:", err);
      return res.status(500).json({ error: "Erro interno ao listar tickets." });
    }
  }
);

// PATCH /admin/tickets/:ticketId
app.patch(
  "/admin/tickets/:ticketId",
  authPainel,
  permitirTipos("ADMIN"),
  async (req, res) => {
    try {
      const { ticketId } = req.params;
      const status = normalizarStatusTicketAdmin(req.body?.status);
      const descricao =
        req.body?.descricao !== undefined
          ? String(req.body.descricao || "").trim()
          : undefined;

      if (!ticketId) {
        return res.status(400).json({ error: "ticketId é obrigatório." });
      }

      const statusPermitidos = [
        "aberto",
        "pendente",
        "em_andamento",
        "resolvido",
        "fechado",
        "cancelado",
      ];

      if (!statusPermitidos.includes(status)) {
        return res.status(400).json({
          error:
            "Status inválido. Use: aberto, pendente, em_andamento, resolvido, fechado ou cancelado.",
        });
      }

      const updatePayload = {
        status,
      };

      if (descricao !== undefined) {
        updatePayload.descricao = descricao || null;
      }

      const { data: atualizado, error } = await supabase
        .from("admin_tickets")
        .update(updatePayload)
        .eq("id", ticketId)
        .select("id, gestor_id, status, descricao, created_at")
        .single();

      if (error || !atualizado) {
        console.error("[ADMIN/TICKETS][PATCH] Erro ao atualizar ticket:", error);
        return res.status(404).json({ error: "Ticket não encontrado." });
      }

      const gestoresMap = await buscarGestoresMapAdmin([atualizado.gestor_id]);
      const empresasMap = await buscarEmpresasPorGestorMapAdmin([atualizado.gestor_id]);

      const gestor = gestoresMap.get(atualizado.gestor_id) || {};
      const empresa = empresasMap.get(atualizado.gestor_id) || {};

      try {
        await logAudit(req, {
          acao: "ADMIN_TICKET_UPDATE",
          entidade_tipo: "TICKET",
          entidade_id: atualizado.id,
          resumo: `Ticket ${atualizado.id} atualizado para ${status}`,
          detalhes: { status, descricao: atualizado.descricao || null },
        });
      } catch (_) {}

      return res.json({
        ok: true,
        ticket: mapTicketAdminItem(atualizado, {
          gestor_nome: gestor.nome || "",
          empresa_id: empresa.id || null,
          empresa_nome: empresa.nome || "",
        }),
      });
    } catch (err) {
      console.error("[ADMIN/TICKETS][PATCH] Erro inesperado:", err);
      return res.status(500).json({ error: "Erro interno ao atualizar ticket." });
    }
  }
);

// GET /admin/conversas
// ==========================================================
// ADMIN V2 — INBOX GLOBAL
// GET /admin/conversas
// Retorna todas as conversas do sistema para popular o DashboardInbox do Admin
// ==========================================================
app.get(
  "/admin/conversas",
  authPainel,
  permitirTipos("ADMIN"),
  async (req, res) => {
    try {
      const {
        busca = "",
        filtro = "tudo",
        gestor_id = "",
        empresa_id = "",
      } = req.query || {};

      let gestorIdFiltro = String(gestor_id || "").trim();

      // Se vier empresa_id, converte para gestor_id
      if (!gestorIdFiltro && empresa_id) {
        const { data: empresaRef, error: empresaError } = await supabase
          .from("empresas")
          .select("id, gestor_id, nome")
          .eq("id", empresa_id)
          .maybeSingle();

        if (empresaError) {
          console.error("[ADMIN/CONVERSAS][GET] Erro ao resolver empresa:", empresaError);
          return res.status(500).json({ error: "Erro ao resolver empresa do filtro." });
        }

        if (!empresaRef) {
          return res.json({ items: [], total: 0 });
        }

        gestorIdFiltro = String(empresaRef.gestor_id || "").trim();
      }

      let query = supabase
        .from("conversas_atendimento")
        .select(`
          id,
          gestor_id,
          tipo_conversa,
          status,
          nome_contato,
          telefone_contato,
          ultima_mensagem,
          ultima_mensagem_em,
          updated_at,
          cliente_id,
          cliente_ref
        `)
        .order("updated_at", { ascending: false });

      if (gestorIdFiltro) {
        query = query.eq("gestor_id", gestorIdFiltro);
      }

      const { data: conversas, error } = await query;

      if (error) {
        console.error("[ADMIN/CONVERSAS][GET] Erro ao listar conversas:", error);
        return res.status(500).json({ error: "Erro ao listar conversas." });
      }

      // Conta mensagens não lidas por conversa
      const conversaIds = (conversas || []).map((c) => c.id);
      const unreadMap = new Map();

      if (conversaIds.length > 0) {
        const { data: unreadRows, error: unreadError } = await supabase
          .from("conversa_mensagens")
          .select("conversa_id, remetente_tipo, lida")
          .in("conversa_id", conversaIds)
          .eq("lida", false)
          .in("remetente_tipo", ["cliente", "gestor"]);

        if (unreadError) {
          console.warn("[ADMIN/CONVERSAS][GET] Aviso ao buscar não lidas:", unreadError);
        } else {
          for (const row of unreadRows || []) {
            unreadMap.set(
              row.conversa_id,
              Number(unreadMap.get(row.conversa_id) || 0) + 1
            );
          }
        }
      }

      // Busca nome do gestor e empresa vinculada
      const gestorIds = [
        ...new Set((conversas || []).map((c) => c.gestor_id).filter(Boolean)),
      ];

      const gestoresMap = new Map();
      const empresasMap = new Map();

      if (gestorIds.length > 0) {
        const { data: gestores, error: gestoresError } = await supabase
          .from("gestores")
          .select("id, nome, email")
          .in("id", gestorIds);

        if (gestoresError) {
          console.warn("[ADMIN/CONVERSAS][GET] Aviso ao buscar gestores:", gestoresError);
        } else {
          for (const gestor of gestores || []) {
            gestoresMap.set(gestor.id, gestor);
          }
        }

        const { data: empresas, error: empresasError } = await supabase
          .from("empresas")
          .select("id, nome, gestor_id, created_at")
          .in("gestor_id", gestorIds)
          .order("created_at", { ascending: true });

        if (empresasError) {
          console.warn("[ADMIN/CONVERSAS][GET] Aviso ao buscar empresas:", empresasError);
        } else {
          for (const empresa of empresas || []) {
            // regra prática: pega a primeira empresa do gestor
            if (!empresasMap.has(empresa.gestor_id)) {
              empresasMap.set(empresa.gestor_id, empresa);
            }
          }
        }
      }

      const termo = String(busca || "").trim().toLowerCase();
      const filtroNorm = String(filtro || "tudo").trim().toLowerCase();

      const items = (conversas || [])
        .map((c) => {
          const gestor = gestoresMap.get(c.gestor_id) || {};
          const empresa = empresasMap.get(c.gestor_id) || {};

          return {
            id: c.id,
            nome: c.nome_contato || "Contato",
            telefone: c.telefone_contato || "",
            ultimaMensagem: c.ultima_mensagem || "",
            hora: formatarHoraInboxPainel(c.ultima_mensagem_em || c.updated_at),
            naoLidas: Number(unreadMap.get(c.id) || 0),
            avatar: null,
            tipo: c.tipo_conversa === "gestor_admin" ? "admin" : "cliente",
            status: c.status || "pendente",
            clienteId: c.cliente_ref || c.cliente_id || null,
            updated_at: c.updated_at || null,
            gestorId: c.gestor_id || null,
            gestorNome: gestor.nome || "",
            empresaId: empresa.id || null,
            empresaNome: empresa.nome || "",
          };
        })
        .filter((item) => {
          const matchBusca =
            !termo ||
            String(item.nome || "").toLowerCase().includes(termo) ||
            String(item.telefone || "").toLowerCase().includes(termo) ||
            String(item.gestorNome || "").toLowerCase().includes(termo) ||
            String(item.empresaNome || "").toLowerCase().includes(termo);

          let matchFiltro = true;

          if (filtroNorm === "nao-lidas") {
            matchFiltro = Number(item.naoLidas || 0) > 0;
          } else if (filtroNorm === "pendentes") {
            matchFiltro = String(item.status || "").toLowerCase() === "pendente";
          } else if (filtroNorm === "lidas") {
            matchFiltro = Number(item.naoLidas || 0) === 0;
          }

          return matchBusca && matchFiltro;
        });

      return res.json({
        items,
        total: items.length,
      });
    } catch (err) {
      console.error("[ADMIN/CONVERSAS][GET] Erro inesperado:", err);
      return res.status(500).json({ error: "Erro interno ao listar conversas." });
    }
  }
);

// GET /admin/conversas/:conversaId/mensagens
app.get(
  "/admin/conversas/:conversaId/mensagens",
  authPainel,
  permitirTipos("ADMIN"),
  async (req, res) => {
    try {
      const adminId = req.usuarioPainel.id;
      const { conversaId } = req.params;

      const { data: conversa, error: conversaError } = await supabase
        .from("conversas_atendimento")
        .select(`
          id,
          gestor_id,
          tipo_conversa,
          status,
          nome_contato,
          telefone_contato,
          ultima_mensagem,
          ultima_mensagem_em,
          updated_at,
          cliente_id,
          cliente_ref
        `)
        .eq("id", conversaId)
        .single();

      if (conversaError || !conversa) {
        console.error("[ADMIN/CONVERSAS][MENSAGENS][GET] Erro conversa:", conversaError);
        return res.status(404).json({ error: "Conversa não encontrada." });
      }

      const { data: mensagens, error } = await supabase
        .from("conversa_mensagens")
        .select(`
          id,
          conversa_id,
          remetente_tipo,
          remetente_id,
          mensagem,
          lida,
          created_at
        `)
        .eq("conversa_id", conversaId)
        .order("created_at", { ascending: true });

      if (error) {
        console.error("[ADMIN/CONVERSAS][MENSAGENS][GET] Erro ao listar mensagens:", error);
        return res.status(500).json({ error: "Erro ao listar mensagens da conversa." });
      }

      const gestoresMap = await buscarGestoresMapAdmin([conversa.gestor_id]);
      const empresasMap = await buscarEmpresasPorGestorMapAdmin([conversa.gestor_id]);

      const gestor = gestoresMap.get(conversa.gestor_id) || {};
      const empresa = empresasMap.get(conversa.gestor_id) || {};

      const mensagensMapeadas = (mensagens || []).map((m) =>
        mapMensagemInboxAdmin(m, adminId)
      );

      const idsNaoLidos = (mensagens || [])
        .filter(
          (m) =>
            !m.lida &&
            ["cliente", "gestor"].includes(String(m.remetente_tipo || "").toLowerCase())
        )
        .map((m) => m.id);

      if (idsNaoLidos.length > 0) {
        await supabase
          .from("conversa_mensagens")
          .update({ lida: true })
          .in("id", idsNaoLidos);

        await supabase
          .from("conversas_atendimento")
          .update({ status: "lida" })
          .eq("id", conversaId);
      }

      return res.json({
        conversa: {
          id: conversa.id,
          nome: conversa.nome_contato || "Contato",
          telefone: conversa.telefone_contato || "",
          tipo: conversa.tipo_conversa || "humano",
          status: conversa.status || "pendente",
          clienteId: conversa.cliente_ref || conversa.cliente_id || null,
          gestorId: conversa.gestor_id || null,
          gestorNome: gestor.nome || "",
          empresaId: empresa.id || null,
          empresaNome: empresa.nome || "",
          ultimaMensagem: conversa.ultima_mensagem || "",
          updated_at: conversa.updated_at || null,
        },
        mensagens: mensagensMapeadas,
      });
    } catch (err) {
      console.error("[ADMIN/CONVERSAS][MENSAGENS][GET] Erro inesperado:", err);
      return res.status(500).json({ error: "Erro interno ao listar mensagens." });
    }
  }
);

// POST /admin/conversas/:conversaId/mensagens
app.post(
  "/admin/conversas/:conversaId/mensagens",
  authPainel,
  permitirTipos("ADMIN"),
  async (req, res) => {
    try {
      const adminId = req.usuarioPainel.id;
      const { conversaId } = req.params;
      const texto = String(req.body?.texto || req.body?.mensagem || "").trim();

      if (!texto) {
        return res.status(400).json({ error: "Texto da mensagem é obrigatório." });
      }

      const { data: conversa, error: conversaError } = await supabase
        .from("conversas_atendimento")
        .select(`
          id,
          gestor_id,
          status,
          nome_contato,
          telefone_contato
        `)
        .eq("id", conversaId)
        .single();

      if (conversaError || !conversa) {
        console.error("[ADMIN/CONVERSAS][MENSAGENS][POST] Erro conversa:", conversaError);
        return res.status(404).json({ error: "Conversa não encontrada." });
      }

      const telefoneDestino = String(conversa.telefone_contato || "").replace(/\D/g, "");

      if (!telefoneDestino) {
        return res.status(400).json({
          error: "Esta conversa não possui telefone/wa_id válido para envio pelo WhatsApp.",
        });
      }

      // 1) envia para a Meta usando o helper oficial já existente no seu index.js
      let metaResponse = null;
      try {
        metaResponse = await callWhatsAppAPI(buildTextMessage(telefoneDestino, texto));
      } catch (metaErr) {
        console.error("[ADMIN/CONVERSAS][MENSAGENS][POST] Erro Meta:", metaErr);
        return res.status(502).json({
          error: "Falha ao enviar mensagem pela API oficial da Meta.",
          detail: metaErr.message || String(metaErr),
        });
      }

      // 2) grava no histórico local apenas se a Meta aceitou
      const { data: mensagemCriada, error } = await supabase
        .from("conversa_mensagens")
        .insert([
          {
            conversa_id: conversaId,
            remetente_tipo: "admin",
            remetente_id: adminId,
            mensagem: texto,
            lida: true,
            created_at: new Date().toISOString(),
          },
        ])
        .select(`
          id,
          conversa_id,
          remetente_tipo,
          remetente_id,
          mensagem,
          lida,
          created_at
        `)
        .single();

      if (error || !mensagemCriada) {
        console.error("[ADMIN/CONVERSAS][MENSAGENS][POST] Erro ao salvar mensagem:", error);
        return res.status(500).json({
          error: "Mensagem enviada na Meta, mas falhou ao salvar no histórico local.",
        });
      }

      await supabase
        .from("conversas_atendimento")
        .update({
          status: "lida",
          ultima_mensagem: texto,
          ultima_mensagem_em: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq("id", conversaId);

      try {
        await logAudit(req, {
          acao: "ADMIN_ENVIOU_MENSAGEM_SUPORTE",
          entidade_tipo: "CONVERSA",
          entidade_id: conversaId,
          resumo: `Admin respondeu conversa ${conversaId}`,
          detalhes: {
            telefone: telefoneDestino,
            texto,
          },
        });
      } catch (_) {}

      return res.status(201).json({
        ok: true,
        mensagem: mapMensagemInboxAdmin(mensagemCriada, adminId),
        meta: metaResponse,
      });
    } catch (err) {
      console.error("[ADMIN/CONVERSAS][MENSAGENS][POST] Erro inesperado:", err);
      return res.status(500).json({ error: "Erro interno ao enviar mensagem." });
    }
  }
);
// GET /gestor/clientes/:clienteId/historico-reservas
// aceita tanto clienteId real quanto o id da conversa
app.get(
  "/gestor/clientes/:clienteId/historico-reservas",
  authPainel,
  permitirTipos("GESTOR"),
  async (req, res) => {
    try {
      const gestorId = req.usuarioPainel.id;
      const { clienteId } = req.params;

      if (!clienteId) {
        return res.status(400).json({ error: "clienteId é obrigatório." });
      }

      const historico = await buscarHistoricoClienteGestor(gestorId, clienteId);
      return res.json(historico);
    } catch (err) {
      console.error("[GESTOR/CLIENTES][HIST-RESERVAS] Erro inesperado:", err);
      return res.status(500).json({ error: "Erro interno ao buscar histórico de reservas." });
    }
  }
);
// ---------- GESTOR: listar mensagens (somente dele) ----------
app.get("/gestor/mensagens-whatsapp", autenticarPainel, async (req, res) => {
  try {
    const { contexto, chave, quadraId } = req.query;
    const gestorId = req.user.id;

    if (!gestorId) {
      return res.status(400).json({
        error:
          "Parâmetro gestorId é obrigatório em /gestor/mensagens-whatsapp"
      });
    }

    const filter = buildMensagensFilter({
      contexto,
      chave,
      gestorId,
      quadraId
    });

    let query = supabase
      .from("mensagens_whatsapp")
      .select(
        `
        id,
        chave,
        contexto,
        gestor_id,
        quadra_id,
        conteudo,
        updated_at
      `
      )
      .eq("gestor_id", gestorId)
      .order("chave", { ascending: true });

    query = applyFilters(query, filter);

    const { data, error } = await query;

    if (error) {
      console.error("[GESTOR MSG WHATS] Erro ao listar mensagens:", error);
      return res.status(500).json({
        error: "Erro ao listar mensagens_whatsapp do gestor",
        detail: error.message
      });
    }

    return res.status(200).json({ mensagens: data || [] });
  } catch (err) {
    console.error("[GESTOR MSG WHATS] Erro geral:", err);
    return res.status(500).json({
      error: "Erro inesperado em /gestor/mensagens-whatsapp",
      detail: err.message
    });
  }
});

// ---------- GESTOR: editar mensagem (apenas dele) ----------
app.put(
  "/gestor/mensagens-whatsapp/:id",
  autenticarPainel,
  async (req, res) => {
  try {
    const gestorId = req.user.id;

    const { id } = req.params;

    if (!gestorId) {
      return res.status(400).json({
        error:
          "Parâmetro gestorId é obrigatório em /gestor/mensagens-whatsapp/:id (PUT)"
      });
    }

    const { conteudo } = req.body || {};

    if (conteudo === undefined) {
      return res.status(400).json({
        error: "Campo conteudo é obrigatório para o gestor editar a mensagem"
      });
    }

    const update = {
      conteudo,
      updated_at: new Date().toISOString()
    };

    const { data, error } = await supabase
      .from("mensagens_whatsapp")
      .update(update)
      .eq("id", id)
      .eq("gestor_id", gestorId)
      .select(
        `
        id,
        chave,
        contexto,
        gestor_id,
        quadra_id,
        conteudo,
        updated_at
      `
      )
      .single();

    if (error) {
      console.error(
        "[GESTOR MSG WHATS UPDATE] Erro ao atualizar mensagem:",
        error
      );
      return res.status(500).json({
        error: "Erro ao atualizar mensagem_whatsapp do gestor",
        detail: error.message
      });
    }

    if (!data) {
      return res.status(404).json({
        error: "Mensagem não encontrada para este gestor"
      });
    }

    return res.status(200).json(data);
  } catch (err) {
    console.error("[GESTOR MSG WHATS UPDATE] Erro geral:", err);
    return res.status(500).json({
      error:
        "Erro inesperado em PUT /gestor/mensagens-whatsapp/:id",
      detail: err.message
    });
  }
});

// =========================================
// 11.z.2 FLOW_TEXTOS (Admin & Gestor)
// =========================================

// ---------- ADMIN: listar textos de Flow ----------
app.get(
  "/admin/flow-textos",
  autenticarPainel,
  garantirAdmin,
  async (req, res) => {
  try {
    const { screen_id, contexto, chave, gestorId, quadraId } = req.query;

    let query = supabase
      .from("flow_textos")
      .select(
        `
        id,
        screen_id,
        chave,
        contexto,
        gestor_id,
        quadra_id,
        conteudo
      `
      )
      .order("screen_id", { ascending: true })
      .order("chave", { ascending: true });

    if (screen_id) query = query.eq("screen_id", screen_id);
    if (contexto) query = query.eq("contexto", contexto);
    if (chave) query = query.eq("chave", chave);
    if (gestorId) query = query.eq("gestor_id", gestorId);
    if (quadraId) query = query.eq("quadra_id", quadraId);

    const { data, error } = await query;

    if (error) {
      console.error("[ADMIN FLOW TXT] Erro ao listar flow_textos:", error);
      return res.status(500).json({
        error: "Erro ao listar flow_textos (admin)",
        detail: error.message
      });
    }

    return res.status(200).json({ textos: data || [] });
  } catch (err) {
    console.error("[ADMIN FLOW TXT] Erro geral:", err);
    return res.status(500).json({
      error: "Erro inesperado em /admin/flow-textos",
      detail: err.message
    });
  }
});

// ---------- ADMIN: criar texto de Flow ----------
app.post(
  "/admin/flow-textos",
  autenticarPainel,
  garantirAdmin,
  async (req, res) => {
  try {
    const {
      screen_id,
      chave,
      contexto,
      conteudo,
      gestor_id,
      quadra_id
    } = req.body || {};

    if (!screen_id || !chave || !contexto || !conteudo) {
      return res.status(400).json({
        error:
          "Campos obrigatórios: screen_id, chave, contexto e conteudo para criar flow_textos"
      });
    }

    const { data, error } = await supabase
      .from("flow_textos")
      .insert([
        {
          screen_id,
          chave,
          contexto,
          conteudo,
          gestor_id: gestor_id || null,
          quadra_id: quadra_id || null
        }
      ])
      .select(
        `
        id,
        screen_id,
        chave,
        contexto,
        gestor_id,
        quadra_id,
        conteudo
      `
      )
      .single();

    if (error) {
      console.error("[ADMIN FLOW TXT CREATE] Erro ao criar flow_texto:", error);
      return res.status(500).json({
        error: "Erro ao criar flow_texto (admin)",
        detail: error.message
      });
    }

    return res.status(201).json(data);
  } catch (err) {
    console.error("[ADMIN FLOW TXT CREATE] Erro geral:", err);
    return res.status(500).json({
      error: "Erro inesperado em POST /admin/flow-textos",
      detail: err.message
    });
  }
});

// ---------- ADMIN: editar texto de Flow ----------
app.put(
  "/admin/flow-textos/:id",
  autenticarPainel,
  garantirAdmin,
  async (req, res) => {
  try {
    const { id } = req.params;
    const {
      screen_id,
      chave,
      contexto,
      conteudo,
      gestor_id,
      quadra_id
    } = req.body || {};

    const update = {};
    if (screen_id !== undefined) update.screen_id = screen_id;
    if (chave !== undefined) update.chave = chave;
    if (contexto !== undefined) update.contexto = contexto;
    if (conteudo !== undefined) update.conteudo = conteudo;
    if (gestor_id !== undefined) update.gestor_id = gestor_id;
    if (quadra_id !== undefined) update.quadra_id = quadra_id;

    if (Object.keys(update).length === 0) {
      return res.status(400).json({
        error:
          "Nenhum campo válido foi enviado para atualização de flow_textos"
      });
    }

    const { data, error } = await supabase
      .from("flow_textos")
      .update(update)
      .eq("id", id)
      .select(
        `
        id,
        screen_id,
        chave,
        contexto,
        gestor_id,
        quadra_id,
        conteudo
      `
      )
      .single();

    if (error) {
      console.error("[ADMIN FLOW TXT UPDATE] Erro ao atualizar flow_texto:", error);
      return res.status(500).json({
        error: "Erro ao atualizar flow_texto (admin)",
        detail: error.message
      });
    }

    if (!data) {
      return res.status(404).json({ error: "flow_texto não encontrado" });
    }

    return res.status(200).json(data);
  } catch (err) {
    console.error("[ADMIN FLOW TXT UPDATE] Erro geral:", err);
    return res.status(500).json({
      error: "Erro inesperado em PUT /admin/flow-textos/:id",
      detail: err.message
    });
  }
});

// ---------- GESTOR: listar textos de Flow (somente dele) ----------
app.get("/gestor/flow-textos", autenticarPainel, async (req, res) => {
  try {
    const { screen_id, contexto, chave, quadraId } = req.query;
    const gestorId = req.user.id;


    if (!gestorId) {
      return res.status(400).json({
        error: "Parâmetro gestorId é obrigatório em /gestor/flow-textos"
      });
    }

    let query = supabase
      .from("flow_textos")
      .select(
        `
        id,
        screen_id,
        chave,
        contexto,
        gestor_id,
        quadra_id,
        conteudo
      `
      )
      .eq("gestor_id", gestorId)
      .order("screen_id", { ascending: true })
      .order("chave", { ascending: true });

    if (screen_id) query = query.eq("screen_id", screen_id);
    if (contexto) query = query.eq("contexto", contexto);
    if (chave) query = query.eq("chave", chave);
    if (quadraId) query = query.eq("quadra_id", quadraId);

    const { data, error } = await query;

    if (error) {
      console.error("[GESTOR FLOW TXT] Erro ao listar flow_textos:", error);
      return res.status(500).json({
        error: "Erro ao listar flow_textos do gestor",
        detail: error.message
      });
    }

    return res.status(200).json({ textos: data || [] });
  } catch (err) {
    console.error("[GESTOR FLOW TXT] Erro geral:", err);
    return res.status(500).json({
      error: "Erro inesperado em /gestor/flow-textos",
      detail: err.message
    });
  }
});

// ---------- GESTOR: editar texto de Flow (apenas dele) ----------
app.put("/gestor/flow-textos/:id", autenticarPainel, async (req, res) => {
  try {
    const gestorId = req.user.id;

    const { id } = req.params;

    if (!gestorId) {
      return res.status(400).json({
        error:
          "Parâmetro gestorId é obrigatório em /gestor/flow-textos/:id (PUT)"
      });
    }

    const { conteudo } = req.body || {};

    if (conteudo === undefined) {
      return res.status(400).json({
        error: "Campo conteudo é obrigatório para o gestor editar o texto"
      });
    }

    const update = { conteudo };

    const { data, error } = await supabase
      .from("flow_textos")
      .update(update)
      .eq("id", id)
      .eq("gestor_id", gestorId)
      .select(
        `
        id,
        screen_id,
        chave,
        contexto,
        gestor_id,
        quadra_id,
        conteudo
      `
      )
      .single();

    if (error) {
      console.error(
        "[GESTOR FLOW TXT UPDATE] Erro ao atualizar flow_texto:",
        error
      );
      return res.status(500).json({
        error: "Erro ao atualizar flow_texto do gestor",
        detail: error.message
      });
    }

    if (!data) {
      return res.status(404).json({
        error: "flow_texto não encontrado para este gestor"
      });
    }

    return res.status(200).json(data);
  } catch (err) {
    console.error("[GESTOR FLOW TXT UPDATE] Erro geral:", err);
    return res.status(500).json({
      error: "Erro inesperado em PUT /gestor/flow-textos/:id",
      detail: err.message
    });
  }
});
const IS_CRON_INSTANCE =
  process.env.NODE_APP_INSTANCE === undefined ||
  process.env.NODE_APP_INSTANCE === "0";

if (IS_CRON_INSTANCE) {
  // ==========================================================
  // CRON 1: cancelar reservas pendentes PIX com mais de 30 min
  // IMPORTANTE:
  // - cancela SOMENTE pago_via_pix = true
  // - reservas "pagar no local" NÃO entram aqui
  // ==========================================================
  cron.schedule("* * * * *", async () => {
    try {
      const limiteISO = new Date(
        Date.now() - 30 * 60 * 1000
      ).toISOString();

      const { data, error } = await supabase
        .from("reservas")
        .update({
          status: "canceled",
          updated_at: new Date().toISOString(),
        })
        .in("status", ["pending", "pendente"])
        .eq("pago_via_pix", true)
        .lt("created_at", limiteISO)
        .select("id");

      if (error) {
        console.error("[CRON RESERVAS PIX] Erro ao cancelar reservas expiradas:", error);
        return;
      }

      if (data?.length) {
        console.log(
          `[CRON RESERVAS PIX] Reservas expiradas canceladas: ${data.length}`,
          data.map((r) => r.id)
        );
      }
    } catch (err) {
      console.error("[CRON RESERVAS PIX] Erro inesperado:", err);
    }
  });

  // ==========================================================
  // CRON 2: cobrança automática de mensalidade
  // Registra o débito como lançamento financeiro na tabela pagamentos
  // com tipo_taxa="mensalidade" e meio_pagamento="saldo"
  // ==========================================================
  cron.schedule("0 3 * * *", async () => {
    try {
      const hojeISO = getTodaySaoPauloISO();

      const { data: empresas, error: empresasError } = await supabase
        .from("empresas")
        .select(`
          id,
          nome,
          gestor_id,
          mensalidade_valor,
          mensalidade_vencimento
        `)
        .not("mensalidade_valor", "is", null)
        .not("mensalidade_vencimento", "is", null)
        .lte("mensalidade_vencimento", hojeISO);

      if (empresasError) {
        console.error("[CRON MENSALIDADE] Erro ao buscar empresas vencidas:", empresasError);
        return;
      }

      for (const empresa of empresas || []) {
        const valorMensalidade = Number(empresa.mensalidade_valor || 0);
        const vencimento = String(empresa.mensalidade_vencimento || "").slice(0, 10);

        if (!valorMensalidade || !vencimento) continue;

        try {
          const saldo = await calcularSaldoDisponivelEmpresaEscrow(empresa.id);

          if (Number(saldo.saldo_disponivel || 0) < valorMensalidade) {
            console.log(
              `[CRON MENSALIDADE] Empresa ${empresa.id} sem saldo disponível suficiente.`
            );
            continue;
          }

          const competenciaRef = vencimento.slice(0, 7).replace("-", "");
          const mpPaymentId = `MENSALIDADE_${empresa.id}_${competenciaRef}`;

          const { error: lancamentoError } = await supabase
            .from("pagamentos")
            .upsert(
              [
                {
                  reserva_id: null,
                  valor_total: valorMensalidade,
                  taxa_plataforma: 0,
                  valor_liquido_gestor: Number(valorMensalidade) * -1,
                  status: "paid",
                  meio_pagamento: "saldo",
                  mp_payment_id: mpPaymentId,
                  mp_qr_code: null,
                  mp_payload: null,
                  tipo_taxa: "mensalidade",
                  referencia_reserva_origem: "mensalidade_automatica",
                  created_at: new Date().toISOString(),
                  updated_at: new Date().toISOString(),
                },
              ],
              { onConflict: "mp_payment_id" }
            );

          if (lancamentoError) {
            console.error(
              `[CRON MENSALIDADE] Erro ao registrar cobrança da empresa ${empresa.id}:`,
              lancamentoError
            );
            continue;
          }

          const novoVencimento = addMonthsToISODate(vencimento, 1);

          const { error: updateEmpresaError } = await supabase
            .from("empresas")
            .update({
              mensalidade_vencimento: novoVencimento,
              updated_at: new Date().toISOString(),
            })
            .eq("id", empresa.id);

          if (updateEmpresaError) {
            console.error(
              `[CRON MENSALIDADE] Erro ao atualizar vencimento da empresa ${empresa.id}:`,
              updateEmpresaError
            );
            continue;
          }

          console.log(
            `[CRON MENSALIDADE] Cobrança executada para empresa ${empresa.id}. Próximo vencimento: ${novoVencimento}`
          );
        } catch (empresaErr) {
          console.error(
            `[CRON MENSALIDADE] Erro ao processar empresa ${empresa.id}:`,
            empresaErr
          );
        }
      }
    } catch (err) {
      console.error("[CRON MENSALIDADE] Erro inesperado:", err);
    }
  });
} else {
  console.log(
    `[CRON JOBS] Desativados nesta instância (NODE_APP_INSTANCE=${process.env.NODE_APP_INSTANCE}).`
  );
}

// ROTA DE DIAGNÓSTICO DO CRON (Acesse pelo navegador: /teste-cron)
app.get("/teste-cron", authPainel, permitirTipos("ADMIN"), async (req, res) => {

  const agora = new Date();
  const limiteISO = new Date(agora.getTime() - 30 * 60 * 1000).toISOString();

  console.log("--- DEBUG CRON ---");
  console.log("Hora Agora (Server):", agora.toISOString());
  console.log("Hora Limite (30min atrás):", limiteISO);

  // Tenta buscar o que seria cancelado (SELECT)
  const { data: candidatos, error: errSelect } = await supabase
    .from("reservas")
    .select("id, created_at, status")
    .in("status", ["pending", "pendente"])
    .lt("created_at", limiteISO);

  if (errSelect) {
    return res.json({ erro: "Erro ao consultar", detalhe: errSelect });
  }

  // Tenta efetivar o cancelamento (UPDATE)
  const { data: atualizados, error: errUpdate } = await supabase
    .from("reservas")
.update({
  status: "canceled",
  updated_at: new Date().toISOString(),
})
.in("status", ["pending", "pendente"])
.lt("created_at", limiteISO)
    .select();

  if (errUpdate) {
    return res.json({ 
      erro: "Erro ao atualizar (Provável RLS)", 
      detalhe: errUpdate,
      candidatos_encontrados: candidatos 
    });
  }

  res.json({
    status: "Sucesso",
    candidatos_a_apagar: candidatos,
    registros_atualizados: atualizados,
    msg: atualizados.length === 0 ? "Nenhuma reserva antiga encontrada para cancelar." : "Limpeza feita!"
  });
});
// -----------------------------------------
// 12. Sobe o servidor
// -----------------------------------------
const port = PORT || 3000;
app.listen(port, () => {
  console.log(`VaiTerPlay rodando na porta ${port}`);
  console.log(
    "Dica: Teste com 'Oi' no WhatsApp. CPF nos agendamentos ok! Adicione coluna 'phone' em reservas."
  );
});
// ===================================================
// 🚀 FIX NODE 22 — executar async inicialização corretamente
// ===================================================
async function startServer() {
  // Nada aqui dentro ainda — só inicialização quando necessário
}

startServer().catch(err => {
  console.error("[INIT ERROR]", err);
});
