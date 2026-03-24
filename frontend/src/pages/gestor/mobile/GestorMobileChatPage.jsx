import React, { useState, useRef, useEffect, useMemo } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useGestorMensagens } from "../../../hooks/api";
import { LoadingSpinner, EmptyState, ErrorMessage } from "../../../components/ui";
import {
  formatarMoeda,
  formatarDataBR,
  formatarHoraStr,
  formatarStatus,
} from "../../../utils/formatters";

const IconBack = () => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
    <path d="M19 12H5M12 19l-7-7 7-7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const IconDoc = () => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    <polyline points="14 2 14 8 20 8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    <line x1="16" y1="13" x2="8" y2="13" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    <line x1="16" y1="17" x2="8" y2="17" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    <polyline points="10 9 9 9 8 9" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const IconInfo = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
    <path d="M12 2C6.48 2 2 6.48 2 12C2 17.52 6.48 22 12 22C17.52 22 22 17.52 22 12C22 6.48 17.52 2 12 2ZM13 17H11V15H13V17ZM13 13H11V7H13V13Z" />
  </svg>
);

const IconMenu = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
    <path d="M3 18H21V16H3V18ZM3 13H21V11H3V13ZM3 6V8H21V6H3Z" />
  </svg>
);

const IconSend = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
    <path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z" />
  </svg>
);

const IconPlus = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor">
    <path d="M19 13H13V19H11V13H5V11H11V5H13V11H19V13Z" />
  </svg>
);

const IconChevronDown = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
    <path d="M7.41 8.59L12 13.17L16.59 8.59L18 10L12 16L6 10L7.41 8.59Z" />
  </svg>
);

const IconClose = () => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#6b7280" strokeWidth="2">
    <line x1="18" y1="6" x2="6" y2="18" />
    <line x1="6" y1="6" x2="18" y2="18" />
  </svg>
);

function normalizarMensagem(msg) {
  return {
    id: msg?.id || `tmp_${Date.now()}`,
    texto: msg?.texto || "",
    enviada: !!msg?.enviada,
    hora: msg?.hora || "",
    created_at: msg?.created_at || null,
    remetente_tipo: msg?.remetente_tipo || "",
    pendenteLocal: !!msg?.pendenteLocal,
  };
}
const SUPORTE_VTP_ID = "__suporte_vtp_fixo__";

function getContatoSuporteFixo() {
  return {
    id: SUPORTE_VTP_ID,
    nome: "Suporte VaiTerPlay",
    telefone: "",
    online: false,
    status: "suporte",
    naoLidas: 0,
    fixo: true,
  };
}

function getMensagensSuporteFixo() {
  return [
    {
      id: "suporte-vtp-info",
      texto: "Canal fixo do suporte VaiTerPlay.",
      enviada: false,
      hora: "",
      created_at: null,
      remetente_tipo: "sistema",
      pendenteLocal: false,
    },
  ];
}
export default function GestorMobileChatPage() {
  const { chatId } = useParams();
  const navigate = useNavigate();
  const [novaMensagem, setNovaMensagem] = useState("");
  const mensagensContainerRef = useRef(null);

  const {
    conversas,
    mensagens: mensagensApi,
    historicoReservas: historicoApi,
    loading,
    erro,
    limparErro,
    listarConversas,
    obterMensagens,
    enviarMensagem: enviarMensagemApi,
    obterHistoricoReservas,
  } = useGestorMensagens();

  const [mensagens, setMensagens] = useState([]);
  const [carregandoInicial, setCarregandoInicial] = useState(true);
  const [modalHistoricoAberto, setModalHistoricoAberto] = useState(false);
  const [historicoReservas, setHistoricoReservas] = useState([]);
  const [carregandoHistorico, setCarregandoHistorico] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [acoesPanelAberto, setAcoesPanelAberto] = useState(false);
  const [mostrarScrollBtn, setMostrarScrollBtn] = useState(false);

  useEffect(() => {
  async function carregar() {
    try {
      setCarregandoInicial(true);

      if (chatId === SUPORTE_VTP_ID) {
        await listarConversas({ busca: "", filtro: "tudo" });
        setMensagens(getMensagensSuporteFixo().map(normalizarMensagem));
        return;
      }

      await Promise.allSettled([
        listarConversas({ busca: "", filtro: "tudo" }),
        obterMensagens(chatId),
      ]);
    } finally {
      setCarregandoInicial(false);
    }
  }

  if (chatId) {
    carregar();
  }
}, [chatId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
  if (chatId === SUPORTE_VTP_ID) {
    setMensagens(getMensagensSuporteFixo().map(normalizarMensagem));
    return;
  }

  if (Array.isArray(mensagensApi)) {
    setMensagens(mensagensApi.map(normalizarMensagem));
  }
}, [mensagensApi, chatId]);

  const contato = useMemo(() => {
  if (chatId === SUPORTE_VTP_ID) {
    return getContatoSuporteFixo();
  }

  const lista = Array.isArray(conversas) ? conversas : [];
  const conversa = lista.find((item) => String(item.id) === String(chatId));

  return {
    id: conversa?.id || chatId,
    clienteId: conversa?.clienteId || null,
    nome: conversa?.nome || `Conversa #${chatId}`,
    telefone: conversa?.telefone || "",
    online: false,
    status: conversa?.status || "",
    naoLidas: Number(conversa?.naoLidas || 0),
    fixo: !!conversa?.fixo,
  };
}, [conversas, chatId]);

  function scrollToBottom(behavior = "smooth") {
    if (mensagensContainerRef.current) {
      mensagensContainerRef.current.scrollTo({
        top: mensagensContainerRef.current.scrollHeight,
        behavior,
      });
    }
  }

  useEffect(() => {
    scrollToBottom();
  }, [mensagens]);

  useEffect(() => {
    const container = mensagensContainerRef.current;
    if (!container) return;

    function handleScroll() {
      const distFromBottom = container.scrollHeight - container.scrollTop - container.clientHeight;
      setMostrarScrollBtn(distFromBottom > 120);
    }

    container.addEventListener("scroll", handleScroll, { passive: true });
    return () => container.removeEventListener("scroll", handleScroll);
  }, []);

  async function abrirHistoricoContato() {
  if (chatId === SUPORTE_VTP_ID) return;

  const idHistorico = contato?.clienteId || chatId;

  setModalHistoricoAberto(true);
  setCarregandoHistorico(true);

  try {
    const data = await obterHistoricoReservas(idHistorico);
    setHistoricoReservas(Array.isArray(data) ? data : []);
  } catch (err) {
    console.error("[CHAT] Erro ao carregar histórico:", err);
    setHistoricoReservas([]);
  } finally {
    setCarregandoHistorico(false);
  }
}

  function fecharModalHistorico() {
    setModalHistoricoAberto(false);
    setHistoricoReservas([]);
  }

  async function enviarMensagem() {
    const texto = String(novaMensagem || "").trim();
    if (!texto || enviando || chatId === SUPORTE_VTP_ID) return;

    const tempId = `tmp_${Date.now()}`;
    const horaAtual = new Date().toLocaleTimeString("pt-BR", {
      hour: "2-digit",
      minute: "2-digit",
    });

    const msgLocal = normalizarMensagem({
      id: tempId,
      texto,
      enviada: true,
      hora: horaAtual,
      pendenteLocal: true,
    });

    setMensagens((prev) => [...prev, msgLocal]);
    setNovaMensagem("");
    setEnviando(true);
    setAcoesPanelAberto(false);

    try {
      const resposta = await enviarMensagemApi(chatId, { texto });
      const msgReal = normalizarMensagem(resposta);

      setMensagens((prev) =>
        prev.map((item) => (item.id === tempId ? msgReal : item))
      );
    } catch (err) {
      console.error("[CHAT] Erro ao enviar mensagem:", err);
      setMensagens((prev) => prev.filter((item) => item.id !== tempId));
      setNovaMensagem(texto);
    } finally {
      setEnviando(false);
    }
  }

  const temTexto = String(novaMensagem || "").trim().length > 0;
  const historicoData = Array.isArray(historicoApi) && historicoApi.length > 0
    ? historicoApi
    : historicoReservas;

  return (
    <div className="mob-chat">
      <ErrorMessage mensagem={erro} onDismiss={limparErro} />

      <div className="mob-chat-header">
        <button
          className="mob-chat-back"
          onClick={() => navigate("/gestor/mensagens")}
          aria-label="Voltar"
        >
          <IconBack />
        </button>

        <div className="mob-chat-header-avatar">
        {contato?.fixo ? "VT" : String(contato.nome || "C").charAt(0).toUpperCase()}
        </div>

        <div className="mob-chat-header-info">
          <div className="mob-chat-header-name">{contato.nome}</div>
          <div className="mob-chat-header-status">
            {contato.telefone || (contato.status === "pendente" ? "pendente" : "atendimento")}
          </div>
        </div>

        {!contato?.fixo && (
  <button
    className="mob-chat-history-btn"
    onClick={abrirHistoricoContato}
    aria-label="Ver histórico de reservas"
  >
    <IconDoc />
  </button>
)}
      </div>

      <div ref={mensagensContainerRef} className="mob-chat-messages">
        {carregandoInicial ? (
          <LoadingSpinner mensagem="Carregando mensagens..." tamanho={24} />
        ) : mensagens.length === 0 ? (
          <EmptyState
            titulo="Nenhuma mensagem ainda"
            descricao="Envie a primeira mensagem para iniciar a conversa"
            compact
          />
        ) : (
          mensagens.map((msg) => (
            <div
              key={msg.id}
              className={`mob-chat-msg ${msg.enviada ? "mob-chat-msg--sent" : "mob-chat-msg--received"}`}
            >
              <div
                className={`mob-chat-bubble ${msg.enviada ? "mob-chat-bubble--sent" : "mob-chat-bubble--received"}`}
                style={msg.pendenteLocal ? { opacity: 0.75 } : undefined}
              >
                <div className="mob-chat-bubble-text">{msg.texto}</div>
                <div className="mob-chat-bubble-time">{msg.hora}</div>
              </div>
            </div>
          ))
        )}
      </div>

      {mostrarScrollBtn && (
        <button
          className="mob-chat-scroll-btn"
          onClick={() => scrollToBottom()}
          aria-label="Rolar para o final"
        >
          <IconChevronDown />
        </button>
      )}

      {acoesPanelAberto && (
        <div className="mob-chat-actions">
          <button
            className="mob-chat-action-btn mob-chat-action-btn--support"
            type="button"
            disabled
            title="Função visual preparada. Integração operacional fica para a próxima camada."
          >
            <IconInfo />
            <span>Transferir para suporte VaiTerPlay</span>
          </button>
          <button
            className="mob-chat-action-btn mob-chat-action-btn--menu"
            type="button"
            disabled
            title="Função visual preparada. Integração operacional fica para a próxima camada."
          >
            <IconMenu />
            <span>Enviar Menu Inicial</span>
          </button>
        </div>
      )}

      <div className="mob-chat-input-area">
        <button
          className={`mob-chat-plus-btn${acoesPanelAberto ? " mob-chat-plus-btn--active" : ""}`}
          onClick={() => setAcoesPanelAberto((prev) => !prev)}
          aria-label={acoesPanelAberto ? "Fechar ações" : "Abrir ações"}
          type="button"
        >
          <IconPlus />
        </button>
        <input
  type="text"
  className="mob-chat-input"
  placeholder="Digite uma mensagem"
  value={novaMensagem}
  onChange={(e) => setNovaMensagem(e.target.value)}
  onKeyDown={(e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      enviarMensagem();
    }
  }}
  onFocus={() => setAcoesPanelAberto(false)}
  aria-label="Mensagem"
  disabled={chatId === SUPORTE_VTP_ID || enviando}
/>
<button
  className={`mob-chat-send-btn ${temTexto ? "mob-chat-send-btn--active" : "mob-chat-send-btn--disabled"}`}
  onClick={enviarMensagem}
  disabled={!temTexto || enviando || chatId === SUPORTE_VTP_ID}
  aria-label="Enviar mensagem"
  type="button"
>
  <IconSend />
</button>
      </div>

      {modalHistoricoAberto && (
        <div
          className="mob-chat-modal-overlay"
          onClick={(e) => {
            if (e.target === e.currentTarget) fecharModalHistorico();
          }}
        >
          <div className="mob-chat-modal" onClick={(e) => e.stopPropagation()}>
            <div className="mob-chat-modal-handle" />

            <div className="mob-chat-modal-header">
              <div>
                <h2 className="mob-chat-modal-title">Histórico de Reservas</h2>
                <div className="mob-chat-modal-subtitle">
                  {contato.nome}
                  {contato.telefone ? ` • ${contato.telefone}` : ""}
                </div>
              </div>
              <button className="mob-chat-modal-close" onClick={fecharModalHistorico} aria-label="Fechar">
                <IconClose />
              </button>
            </div>

            {carregandoHistorico ? (
              <LoadingSpinner mensagem="Carregando histórico..." tamanho={24} />
            ) : historicoData.length === 0 ? (
              <EmptyState titulo="Nenhuma reserva encontrada." compact />
            ) : (
              <div className="mob-chat-reservas-list">
                {historicoData.map((reserva) => (
                  <div key={reserva.id} className="mob-chat-reserva-card">
                    <div className="mob-chat-reserva-top">
                      <div>
                        <div className="mob-chat-reserva-quadra">{reserva.tipoQuadra}</div>
                        <div className="mob-chat-reserva-date">
                          {formatarDataBR(reserva.data)} às {formatarHoraStr(reserva.hora)}
                        </div>
                      </div>
                      <span className={`mob-chat-status-tag mob-chat-status-tag--${reserva.status}`}>
                        {formatarStatus(reserva.status)}
                      </span>
                    </div>
                    <div className="mob-chat-reserva-valor">
                      {formatarMoeda(reserva.valor)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
