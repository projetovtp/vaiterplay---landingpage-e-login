// src/pages/gestor/mobile/GestorMobileFinanceiroPage.jsx
import React, { useState, useEffect } from "react";
import { useGestorFinanceiro } from "../../../hooks/api";
import { LoadingSpinner, EmptyState } from "../../../components/ui";

function mapOverviewShape(overview) {
  if (!overview) return { kpis: {} };

  if (overview.kpis) return overview;

  return {
    kpis: {
      valor_liquido: Number(overview.valor_liquido || 0),
      receita_bruta: Number(overview.receita_bruta || 0),
      taxa_plataforma: Number(overview.taxa_plataforma || 0),
      qtd_pagamentos: Number(overview.qtd_pagamentos || 0),
    },
  };
}

function mapRepasseItem(repasse) {
  return {
    ...repasse,
    valor_total_liquido: Number(
      repasse?.valor_total_liquido ?? repasse?.valor_liquido ?? 0
    ),
  };
}

function statusRepasseTexto(status) {
  const v = String(status || "").toLowerCase();
  if (v === "pago" || v === "concluido" || v === "concluído") return "Pago";
  if (v === "pendente") return "Pendente";
  if (v === "recusado" || v === "rejeitado") return "Recusado";
  return status || "—";
}

export default function GestorMobileFinanceiroPage() {
  const {
  loading,
  erro,
  obterOverview,
  listarRepasses,
} = useGestorFinanceiro();
  const [overviewPendente, setOverviewPendente] = useState({ kpis: {} });
  const [overviewTotal, setOverviewTotal] = useState({ kpis: {} });
  const [repassesData, setRepassesData] = useState([]);
  const [carregado, setCarregado] = useState(false);
  
  useEffect(() => {
  async function carregar() {
    try {
      const [overviewResp, repassesResp] = await Promise.all([
        obterOverview(),
        listarRepasses(),
      ]);

      const ov = overviewResp || {};

      setOverviewPendente(mapOverviewShape(ov.pendente || {}));
      setOverviewTotal(mapOverviewShape(ov.total || ov));
      setRepassesData(
        (Array.isArray(repassesResp) ? repassesResp : []).map(mapRepasseItem)
      );
    } catch (error) {
      console.error("[MOBILE/FINANCEIRO] Erro ao carregar:", error);
      setOverviewPendente({ kpis: {} });
      setOverviewTotal({ kpis: {} });
      setRepassesData([]);
    } finally {
      setCarregado(true);
    }
  }

  carregar();
}, [obterOverview, listarRepasses]);

  const totalAReceber = overviewPendente?.kpis?.valor_liquido || 0;
  const totalRecebido = overviewTotal?.kpis?.valor_liquido || 0;

  function formatBRL(v) {
    return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(v);
  }

  function formatDateBR(dateStr) {
    if (!dateStr) return "—";
    const date = new Date(dateStr);
    if (isNaN(date.getTime())) return dateStr;
    return date.toLocaleDateString("pt-BR");
  }

  return (
    <div style={{
      flex: 1,
      display: "flex",
      flexDirection: "column",
      backgroundColor: "#f0f2f5",
      minHeight: 0
    }}>
            {erro && (
        <div style={{ padding: "12px 16px", color: "#b91c1c", fontSize: 14 }}>
          {erro}
        </div>
      )}
      {/* Cards principais */}
      <div style={{
        padding: "16px",
        display: "flex",
        flexDirection: "column",
        gap: 16
      }}>
        <div style={{
          background: "linear-gradient(135deg, #3b82f6 0%, #2563eb 100%)",
          borderRadius: 16,
          padding: "24px",
          color: "#fff",
          boxShadow: "0 8px 24px rgba(59, 130, 246, 0.25)"
        }}>
          <div style={{ fontSize: 14, opacity: 0.95, marginBottom: 8 }}>Total a Receber</div>
          <div style={{ fontSize: 36, fontWeight: 800, marginBottom: 4 }}>
            {loading && !carregado ? "..." : formatBRL(totalAReceber)}
          </div>
          <div style={{ fontSize: 12, opacity: 0.8 }}>Disponível para repasse</div>
        </div>

        <div style={{
          background: "linear-gradient(135deg, #10b981 0%, #059669 100%)",
          borderRadius: 16,
          padding: "24px",
          color: "#fff",
          boxShadow: "0 8px 24px rgba(16, 185, 129, 0.25)"
        }}>
          <div style={{ fontSize: 14, opacity: 0.95, marginBottom: 8 }}>Total Recebido</div>
          <div style={{ fontSize: 36, fontWeight: 800, marginBottom: 4 }}>
            {loading && !carregado ? "..." : formatBRL(totalRecebido)}
          </div>
          <div style={{ fontSize: 12, opacity: 0.8 }}>Total já recebido</div>
        </div>
      </div>

      {/* Ações rápidas */}
      <div style={{
        padding: "0 16px 16px 16px"
      }}>
        <button
          style={{
            width: "100%",
            padding: "16px",
            backgroundColor: "#37648c",
            color: "#fff",
            border: "none",
            borderRadius: 12,
            fontSize: 16,
            fontWeight: 600,
            cursor: "pointer",
            boxShadow: "0 4px 12px rgba(55, 100, 140, 0.3)"
          }}
        >
          Solicitar Repasse
        </button>
      </div>

      {/* Histórico recente */}
      <div style={{
        flex: 1,
        backgroundColor: "#fff",
        borderTopLeftRadius: 20,
        borderTopRightRadius: 20,
        padding: "20px 16px",
        overflowY: "auto"
      }}>
        <div style={{
          fontSize: 18,
          fontWeight: 700,
          color: "#111827",
          marginBottom: 16
        }}>
          Histórico Recente
        </div>
        <div style={{
          display: "flex",
          flexDirection: "column",
          gap: 12
        }}>
          {loading && !carregado ? (
            <LoadingSpinner mensagem="Carregando..." tamanho={24} />
          ) : repassesData.length === 0 ? (
            <EmptyState titulo="Nenhum repasse encontrado" compact />
          ) : (
            repassesData.map((repasse) => (
              <div
                key={repasse.id}
                style={{
                  padding: "16px",
                  backgroundColor: "#f9fafb",
                  borderRadius: 12,
                  border: "1px solid #e5e7eb"
                }}
              >
                <div style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginBottom: 8
                }}>
                  <div style={{
                    fontSize: 16,
                    fontWeight: 600,
                    color: "#111827"
                  }}>
                    Repasse #{repasse.id}
                  </div>
                  <div style={{
                    fontSize: 18,
                    fontWeight: 700,
                    color: "#059669"
                  }}>
                    {formatBRL(repasse.valor_total_liquido)}
                  </div>
                </div>
                <div style={{
                  fontSize: 13,
                  color: "#6b7280"
                }}>
                  {formatDateBR(repasse.data_pagamento || repasse.created_at)} • {statusRepasseTexto(repasse.status)}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
