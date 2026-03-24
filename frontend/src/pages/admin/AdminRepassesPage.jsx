import React, { useEffect, useMemo, useState } from "react";
import { useAdminRepasses, useAdminGestores } from "../../hooks/api";
import { ErrorMessage, EmptyState } from "../../components/ui";

function toISODate(d) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function defaultPeriodo30() {
  const fim = new Date();
  const inicio = new Date();
  inicio.setDate(inicio.getDate() - 30);
  return { inicio: toISODate(inicio), fim: toISODate(fim) };
}

function formatBRL(v) {
  const n = Number(v || 0);
  if (!Number.isFinite(n)) return "R$ 0,00";
  return n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function safeNum(v, fallback = 0) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function pickFirst(obj, keys, fallback = null) {
  if (!obj) return fallback;
  for (const key of keys) {
    const value = obj?.[key];
    if (value !== undefined && value !== null && value !== "") return value;
  }
  return fallback;
}

function normStatus(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
}

function isStatusPendente(value) {
  const s = normStatus(value);
  return ["pendente", "pending", "aberto", "open"].includes(s);
}

function normalizarListaRepasses(data) {
  const listaBruta = Array.isArray(data)
    ? data
    : data?.repasses || data?.items || data?.rows || data?.data || [];

  if (!Array.isArray(listaBruta)) return [];

  return listaBruta.map((r, index) => ({
    id: pickFirst(r, ["id", "repasse_id", "repasseId"], `rep-${index}`),
    gestor_nome: pickFirst(r, ["gestor_nome", "gestorNome", "nome_gestor", "nomeGestor"], null),
    gestor_id: pickFirst(r, ["gestor_id", "gestorId"], null),
    status: pickFirst(r, ["status", "situacao", "situation"], "-"),
    competencia: pickFirst(r, ["competencia", "competencia_data", "periodo", "created_at"], null),
    total_liquido: safeNum(
      pickFirst(r, [
        "total_liquido",
        "valor_total_liquido",
        "valor_liquido",
        "valorLiquido",
        "liquido",
      ], 0),
      0
    ),
  }));
}

function normalizarDetalheRepasse(data) {
  const repasseBruto = data?.repasse || data?.detalhe || data?.data || null;
  const pagamentosBrutos = Array.isArray(data?.pagamentos)
    ? data.pagamentos
    : Array.isArray(data?.items)
      ? data.items
      : Array.isArray(data?.rows)
        ? data.rows
        : [];

  const repasse = repasseBruto
    ? {
        id: pickFirst(repasseBruto, ["id", "repasse_id", "repasseId"], null),
        status: pickFirst(repasseBruto, ["status", "situacao", "situation"], "-"),
        competencia: pickFirst(repasseBruto, ["competencia", "competencia_data", "periodo", "created_at"], null),
        valor_total_liquido: safeNum(
          pickFirst(repasseBruto, [
            "valor_total_liquido",
            "total_liquido",
            "valor_liquido",
            "valorLiquido",
            "liquido",
          ], 0),
          0
        ),
      }
    : null;

  const pagamentos = pagamentosBrutos.map((p, index) => ({
    id: pickFirst(p, ["id", "pagamento_id", "pagamentoId"], `pag-${index}`),
    created_at: pickFirst(p, ["created_at", "createdAt", "data_pagamento", "dataPagamento"], null),
    valor_total: safeNum(
      pickFirst(p, ["valor_total", "valorTotal", "bruto", "valor_bruto", "valorBruto"], 0),
      0
    ),
    taxa_plataforma: safeNum(
      pickFirst(p, ["taxa_plataforma", "taxaPlataforma", "taxa", "comissao", "comissão"], 0),
      0
    ),
    valor_liquido_gestor: safeNum(
      pickFirst(
        p,
        ["valor_liquido_gestor", "valorLiquidoGestor", "valor_liquido", "valorLiquido", "liquido"],
        0
      ),
      0
    ),
  }));

  return { repasse, pagamentos };
}

export default function AdminRepassesPage() {
  const def = useMemo(() => defaultPeriodo30(), []);
  const [from, setFrom] = useState(def.inicio);
  const [to, setTo] = useState(def.fim);

  const { gestores, listar: listarGestores } = useAdminGestores();
  const { listar, gerar, obterDetalhe, marcarPago } = useAdminRepasses();

  const [gestorId, setGestorId] = useState("");
  const [status, setStatus] = useState("");
  const [repasses, setRepasses] = useState([]);
  const [loading, setLoading] = useState(false);
  const [erro, setErro] = useState("");

  const [repasseSelecionado, setRepasseSelecionado] = useState(null);
  const [pagamentosDoRepasse, setPagamentosDoRepasse] = useState([]);

  async function carregarGestores() {
    try {
      await listarGestores();
    } catch {}
  }

  async function listarRepasses() {
    setLoading(true);
    setErro("");
    try {
      const data = await listar({
        from,
        to,
        gestorId: gestorId || undefined,
        status: status || undefined,
      });

      const lista = normalizarListaRepasses(data);
      setRepasses(lista);
    } catch (e) {
      setErro(e?.response?.data?.error || "Erro ao listar repasses.");
      setRepasses([]);
    } finally {
      setLoading(false);
    }
  }

  async function gerarRepasse() {
    if (!gestorId) {
      setErro("Selecione um Gestor para gerar repasse.");
      return;
    }

    setLoading(true);
    setErro("");
    try {
      const data = await gerar({ gestorId, from, to });

      await listarRepasses();

      const repasseId =
        data?.repasse?.id ||
        data?.data?.repasse?.id ||
        data?.id ||
        data?.repasse_id ||
        null;

      if (repasseId) {
        await abrirDetalhe(repasseId);
      }
    } catch (e) {
      setErro(e?.response?.data?.error || "Erro ao gerar repasse.");
    } finally {
      setLoading(false);
    }
  }

  async function abrirDetalhe(repasseId) {
    setLoading(true);
    setErro("");
    try {
      const data = await obterDetalhe(repasseId);
      const detalhe = normalizarDetalheRepasse(data);

      setRepasseSelecionado(detalhe.repasse || null);
      setPagamentosDoRepasse(detalhe.pagamentos || []);
    } catch (e) {
      setErro(e?.response?.data?.error || "Erro ao buscar detalhe do repasse.");
      setRepasseSelecionado(null);
      setPagamentosDoRepasse([]);
    } finally {
      setLoading(false);
    }
  }

  async function marcarComoPago(repasseId) {
    setLoading(true);
    setErro("");
    try {
      await marcarPago(repasseId);
      await listarRepasses();
      await abrirDetalhe(repasseId);
    } catch (e) {
      setErro(e?.response?.data?.error || "Erro ao marcar repasse como pago.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    carregarGestores();
    listarRepasses();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div style={{ padding: 16 }}>
      <div style={{ marginBottom: 12 }}>
        <h1 style={{ margin: 0 }}>Repasses (Admin)</h1>
        <div style={{ opacity: 0.75, marginTop: 6, fontSize: 13 }}>
          Liste repasses, gere por período e marque como pago.
        </div>
      </div>

      <ErrorMessage mensagem={erro} onDismiss={() => setErro("")} />

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1fr 1fr 1.2fr 0.8fr 0.8fr",
          gap: 10,
          marginBottom: 12,
        }}
      >
        <div>
          <label style={labelSmall} htmlFor="admin_rep_from">
            De
          </label>
          <input
            id="admin_rep_from"
            name="admin_rep_from"
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            style={inputStyle}
          />
        </div>

        <div>
          <label style={labelSmall} htmlFor="admin_rep_to">
            Até
          </label>
          <input
            id="admin_rep_to"
            name="admin_rep_to"
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            style={inputStyle}
          />
        </div>

        <div>
          <label style={labelSmall} htmlFor="admin_rep_gestor">
            Gestor
          </label>
          <select
            id="admin_rep_gestor"
            name="admin_rep_gestor"
            value={gestorId}
            onChange={(e) => setGestorId(e.target.value)}
            style={inputStyle}
          >
            <option value="">Selecione…</option>
            {(gestores || []).map((g) => (
              <option key={g.id} value={g.id}>
                {g.nome || g.email || g.id}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label style={labelSmall} htmlFor="admin_rep_status">
            Status
          </label>
          <select
            id="admin_rep_status"
            name="admin_rep_status"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            style={inputStyle}
          >
            <option value="">Todos</option>
            <option value="pendente">Pendente</option>
            <option value="pago">Pago</option>
          </select>
        </div>

        <div style={{ display: "flex", alignItems: "end", gap: 8 }}>
          <button type="button" style={btn} onClick={listarRepasses} disabled={loading}>
            {loading ? "..." : "Listar"}
          </button>
          <button type="button" style={btnPrimary} onClick={gerarRepasse} disabled={loading}>
            {loading ? "..." : "Gerar"}
          </button>
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <div style={panel}>
          <div style={{ fontWeight: 800, marginBottom: 10 }}>Repasses</div>

          {repasses.length === 0 ? (
            <EmptyState titulo="Nenhum repasse encontrado." compact />
          ) : (
            <div style={{ display: "grid", gap: 8 }}>
              <div style={rowHead}>
                <div>ID</div>
                <div>Gestor</div>
                <div>Status</div>
                <div style={{ textAlign: "right" }}>Líquido</div>
                <div>Ações</div>
              </div>

              {repasses.map((r) => (
                <div key={r.id} style={row}>
                  <div style={mono} title={r.id}>
                    {String(r.id).slice(0, 8)}…
                  </div>

                  <div style={{ overflow: "hidden", textOverflow: "ellipsis" }}>
                    {r.gestor_nome || r.gestor_id || "-"}
                  </div>

                  <div>{r.status || "-"}</div>

                  <div style={{ textAlign: "right" }}>
                    {formatBRL(r.total_liquido ?? 0)}
                  </div>

                  <div style={{ display: "flex", gap: 8 }}>
                    <button
                      type="button"
                      style={btn}
                      onClick={() => abrirDetalhe(r.id)}
                      disabled={loading}
                    >
                      Ver
                    </button>

                    {isStatusPendente(r.status) ? (
                      <button
                        type="button"
                        style={btnPrimary}
                        onClick={() => marcarComoPago(r.id)}
                        disabled={loading}
                      >
                        Marcar pago
                      </button>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div style={panel}>
          <div style={{ fontWeight: 800, marginBottom: 10 }}>Detalhe</div>

          {!repasseSelecionado ? (
            <div style={{ opacity: 0.75, padding: 10 }}>
              Selecione um repasse para ver os pagamentos vinculados.
            </div>
          ) : (
            <>
              <div style={{ display: "grid", gap: 6, marginBottom: 10 }}>
                <div>
                  <b>ID:</b> <span style={mono}>{repasseSelecionado.id}</span>
                </div>
                <div>
                  <b>Status:</b> {repasseSelecionado.status}
                </div>
                <div>
                  <b>Competência:</b>{" "}
                  {repasseSelecionado.competencia
                    ? String(repasseSelecionado.competencia).slice(0, 10)
                    : "-"}
                </div>
                <div>
                  <b>Líquido:</b>{" "}
                  {formatBRL(
                    repasseSelecionado.valor_total_liquido ??
                      repasseSelecionado.total_liquido ??
                      0
                  )}
                </div>
              </div>

              <div style={{ fontWeight: 700, marginBottom: 8 }}>Pagamentos</div>

              {pagamentosDoRepasse.length === 0 ? (
                <EmptyState titulo="Nenhum pagamento vinculado." compact />
              ) : (
                <div style={{ display: "grid", gap: 8 }}>
                  <div style={rowHeadPag}>
                    <div>ID</div>
                    <div>Data</div>
                    <div style={{ textAlign: "right" }}>Bruto</div>
                    <div style={{ textAlign: "right" }}>Taxa</div>
                    <div style={{ textAlign: "right" }}>Líquido</div>
                  </div>

                  {pagamentosDoRepasse.map((p) => (
                    <div key={p.id} style={rowPag}>
                      <div style={mono} title={p.id}>
                        {String(p.id).slice(0, 8)}…
                      </div>
                      <div style={mono}>
                        {p.created_at ? String(p.created_at).slice(0, 10) : "-"}
                      </div>
                      <div style={{ textAlign: "right" }}>{formatBRL(p.valor_total)}</div>
                      <div style={{ textAlign: "right" }}>{formatBRL(p.taxa_plataforma)}</div>
                      <div style={{ textAlign: "right" }}>
                        {formatBRL(p.valor_liquido_gestor)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

const labelSmall = {
  display: "block",
  fontSize: 12,
  opacity: 0.8,
  marginBottom: 6,
};

const inputStyle = {
  width: "100%",
  padding: 10,
  borderRadius: 10,
  border: "1px solid rgba(255,255,255,0.12)",
  background: "rgba(0,0,0,0.25)",
  color: "inherit",
  outline: "none",
};

const btn = {
  padding: "10px 12px",
  borderRadius: 10,
  border: "1px solid rgba(255,255,255,0.14)",
  background: "rgba(255,255,255,0.06)",
  color: "inherit",
  cursor: "pointer",
};

const btnPrimary = {
  ...btn,
  background: "rgba(0, 160, 255, 0.18)",
  borderColor: "rgba(0, 160, 255, 0.35)",
};

const panel = {
  padding: 12,
  borderRadius: 14,
  border: "1px solid rgba(255,255,255,0.10)",
  background: "rgba(255,255,255,0.03)",
};

const mono = { fontFamily: "monospace" };

const rowHead = {
  display: "grid",
  gridTemplateColumns: "120px 1fr 110px 130px 220px",
  gap: 10,
  padding: 10,
  borderRadius: 12,
  border: "1px solid rgba(255,255,255,0.08)",
  background: "rgba(255,255,255,0.06)",
  fontSize: 12,
  fontWeight: 700,
  opacity: 0.9,
  alignItems: "center",
};

const row = {
  display: "grid",
  gridTemplateColumns: "120px 1fr 110px 130px 220px",
  gap: 10,
  padding: 10,
  borderRadius: 12,
  border: "1px solid rgba(255,255,255,0.08)",
  background: "rgba(0,0,0,0.18)",
  alignItems: "center",
};

const rowHeadPag = {
  display: "grid",
  gridTemplateColumns: "120px 100px 110px 110px 110px",
  gap: 10,
  padding: 10,
  borderRadius: 12,
  border: "1px solid rgba(255,255,255,0.08)",
  background: "rgba(255,255,255,0.06)",
  fontSize: 12,
  fontWeight: 700,
  opacity: 0.9,
  alignItems: "center",
};

const rowPag = {
  display: "grid",
  gridTemplateColumns: "120px 100px 110px 110px 110px",
  gap: 10,
  padding: 10,
  borderRadius: 12,
  border: "1px solid rgba(255,255,255,0.08)",
  background: "rgba(0,0,0,0.18)",
  alignItems: "center",
};