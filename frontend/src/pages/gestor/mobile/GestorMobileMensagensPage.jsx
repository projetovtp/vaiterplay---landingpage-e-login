import React, { useState, useEffect, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { useGestorMensagens } from "../../../hooks/api";
import { LoadingSpinner, EmptyState, ErrorMessage } from "../../../components/ui";

const SUPORTE_VTP_ID = "__suporte_vtp_fixo__";

function getConversaSuporteFixo() {
  return {
    id: SUPORTE_VTP_ID,
    nome: "Suporte VaiTerPlay",
    telefone: "",
    ultimaMensagem: "Canal fixo de suporte da plataforma",
    hora: "",
    naoLidas: 0,
    fixo: true,
    tipo: "suporte",
  };
}

export default function GestorMobileMensagensPage() {
  const navigate = useNavigate();
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState("tudo");

  const {
    conversas,
    loading,
    erro,
    limparErro,
    listarConversas,
  } = useGestorMensagens();

  useEffect(() => {
    listarConversas({ busca: "", filtro: "tudo" }).catch((err) => {
      console.error("[MENSAGENS] Erro ao carregar conversas:", err);
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function atualizarLista(novaBusca, novoFiltro) {
    try {
      await listarConversas({
        busca: novaBusca,
        filtro: novoFiltro,
      });
    } catch (err) {
      console.error("[MENSAGENS] Erro ao atualizar conversas:", err);
    }
  }

  function handleBuscaChange(e) {
    const valor = e.target.value;
    setBusca(valor);
  }

  function handleAplicarFiltro(novoFiltro) {
    setFiltro(novoFiltro);
    atualizarLista(busca, novoFiltro);
  }

  useEffect(() => {
    const timer = setTimeout(() => {
      atualizarLista(busca, filtro);
    }, 250);

    return () => clearTimeout(timer);
  }, [busca]); // eslint-disable-line react-hooks/exhaustive-deps

  const conversasDataBrutas = Array.isArray(conversas) ? conversas : [];

  const conversasData = useMemo(() => {
  return [
    getConversaSuporteFixo(),
    ...conversasDataBrutas.filter((conv) => conv?.id !== SUPORTE_VTP_ID),
  ];
}, [conversasDataBrutas]);

  const conversasFiltradas = useMemo(() => {
    const termo = String(busca || "").trim().toLowerCase();

    return conversasData.filter((conv) => {
  if (conv?.fixo) return true;

  const nome = String(conv?.nome || "").toLowerCase();
  const telefone = String(conv?.telefone || "").toLowerCase();
  const ultimaMensagem = String(conv?.ultimaMensagem || "").toLowerCase();

  const matchBusca =
    !termo ||
    nome.includes(termo) ||
    telefone.includes(termo) ||
    ultimaMensagem.includes(termo);

  const matchFiltro =
    filtro === "tudo" ||
    (filtro === "nao-lidas" && Number(conv?.naoLidas || 0) > 0);

  return matchBusca && matchFiltro;
});

  }, [conversasData, busca, filtro]);

  const totalNaoLidas = useMemo(
    () => conversasData.filter((conv) => Number(conv?.naoLidas || 0) > 0).length,
    [conversasData]
  );

  return (
    <div className="mob-msg">
      <ErrorMessage mensagem={erro} onDismiss={limparErro} />

      <div className="mob-msg-search-bar">
        <div className="mob-msg-search-wrap">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
            <circle cx="11" cy="11" r="8" stroke="currentColor" strokeWidth="2" />
            <path d="m21 21-4.35-4.35" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
          <input
            type="text"
            className="mob-msg-search-input"
            placeholder="Buscar conversas"
            value={busca}
            onChange={handleBuscaChange}
            aria-label="Buscar conversas"
          />
        </div>

        <div className="mob-msg-filters">
          <button
            onClick={() => handleAplicarFiltro("tudo")}
            className={`mob-msg-filter-btn${filtro === "tudo" ? " mob-msg-filter-btn--active" : ""}`}
          >
            Tudo
          </button>
          <button
            onClick={() => handleAplicarFiltro("nao-lidas")}
            className={`mob-msg-filter-btn${filtro === "nao-lidas" ? " mob-msg-filter-btn--active" : ""}`}
          >
            Não Lidas
            {totalNaoLidas > 0 && (
              <span className="mob-msg-filter-badge">{totalNaoLidas}</span>
            )}
          </button>
        </div>
      </div>

      <div className="mob-msg-list">
        {loading && conversasData.length === 0 ? (
          <LoadingSpinner mensagem="Carregando conversas..." tamanho={24} />
        ) : conversasFiltradas.length === 0 ? (
          <EmptyState
            titulo="Nenhuma conversa encontrada"
            descricao={
              busca || filtro !== "tudo"
                ? "Tente ajustar a busca ou o filtro"
                : "As conversas de atendimento aparecerão aqui"
            }
            compact
          />
        ) : (
          conversasFiltradas.map((conversa) => (
            <div
              key={conversa.id}
              className="mob-msg-item"
              onClick={() => navigate(`/gestor/mensagens/chat/${conversa.id}`)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  navigate(`/gestor/mensagens/chat/${conversa.id}`);
                }
              }}
            >
              <div className="mob-msg-avatar">
               {conversa?.fixo ? "VT" : String(conversa?.nome || "C").charAt(0).toUpperCase()}
              </div>

              <div className="mob-msg-info">
                <div className="mob-msg-row">
                  <div className="mob-msg-name">{conversa.nome || "Contato"}</div>
                  <div className="mob-msg-time">{conversa.hora || ""}</div>
                </div>
                <div className="mob-msg-preview-row">
                  <div className="mob-msg-preview">
                    {conversa.ultimaMensagem || conversa.telefone || "Sem mensagens ainda"}
                  </div>
                  {!conversa?.fixo && Number(conversa.naoLidas || 0) > 0 && (
                   <div className="mob-msg-unread">{conversa.naoLidas}</div>
                  )}
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
