import React, { useEffect, useMemo, useRef, useState } from "react";
import apiClient from "../../api/client";
import logoVaiTerPlay from "../../assets/Design sem nome (4).png";
import { EmptyState, LoadingSpinner } from "../../components/ui";

const SUPORTE_VTP_ID = "__suporte_vtp_fixo__";

function initialsFromName(nome) {
  const partes = String(nome || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  if (partes.length === 0) return "?";
  if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();
  return `${partes[0][0]}${partes[1][0]}`.toUpperCase();
}

function resolverWaIdConversa(conversa) {
  const bruto =
    conversa?.waId ||
    conversa?.wa_id ||
    conversa?.telefone ||
    conversa?.telefone_contato ||
    "";

  return String(bruto).replace(/\D/g, "");
}

const IconPin = () => (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="#1c7c54" style={{ flexShrink: 0 }}>
    <path d="M16,12V4H17V2H7V4H8V12L6,14V16H11.2V22H12.8V16H18V14L16,12M8.8,14L10,12.8V4H14V12.8L15.2,14H8.8Z" />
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

const IconDoc = () => (
  <svg
    width="18"
    height="18"
    viewBox="0 0 24 24"
    fill="none"
    stroke="#ffffff"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
    <polyline points="14 2 14 8 20 8" />
    <line x1="16" y1="13" x2="8" y2="13" />
    <line x1="16" y1="17" x2="8" y2="17" />
    <polyline points="10 9 9 9 8 9" />
  </svg>
);

const ContactItem = ({ contato, isActive, onClick, isBrand }) => (
  <div
    className={`dash-contact${isActive ? " dash-contact--active" : ""}${contato.fixo ? " dash-contact--pinned" : ""}`}
    onClick={onClick}
    role="button"
    tabIndex={0}
    onKeyDown={(event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        onClick();
      }
    }}
  >
    {isBrand ? (
      <div className="dash-contact-avatar dash-contact-avatar--brand">
        <img src={logoVaiTerPlay} alt="VaiTerPlay" />
      </div>
    ) : (
      <div className="dash-contact-avatar">
        {contato.avatar || initialsFromName(contato.nome)}
      </div>
    )}

    <div className="dash-contact-info">
      <div className="dash-contact-row">
        <div className="dash-contact-name-group">
          <div className="dash-contact-name">{contato.nome}</div>
          {contato.fixo && <IconPin />}
          {!contato.fixo && (
            <div className="dash-contact-phone">{contato.telefone}</div>
          )}
        </div>
        <div className="dash-contact-time">{contato.hora}</div>
      </div>

      <div className="dash-contact-preview-row">
        <div className="dash-contact-preview">{contato.ultimaMensagem}</div>
        {contato.naoLidas > 0 && (
          <div className="dash-contact-unread">{contato.naoLidas}</div>
        )}
      </div>
    </div>
  </div>
);

function renderMensagemChat(msg) {
  if (msg.tipo === "menu") {
    return (
      <div key={msg.id} className="dash-msg dash-msg--sent">
        <div className="dash-msg-menu">
          <div className="dash-msg-menu-content">
            <div className="dash-msg-menu-title">Bem-vindo ao Vai Ter Play! 🎉</div>
            <div className="dash-msg-menu-desc">
              Agende sua quadra com rapidez e segurança.
            </div>
            <div className="dash-msg-menu-desc">
              Escolha uma opção para continuar 👇
            </div>
            <div className="dash-msg-menu-desc">
              Estamos aqui para te ajudar! 💪
            </div>
            <div className="dash-msg-menu-buttons">
              <button type="button" className="dash-msg-menu-btn">
                Atendimento
              </button>
              <button type="button" className="dash-msg-menu-btn">
                Agendar quadra
              </button>
              <button type="button" className="dash-msg-menu-btn">
                Meus agendamentos
              </button>
            </div>
            <div className="dash-msg-time" style={{ marginTop: 8 }}>
              {msg.hora}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      key={msg.id}
      className={`dash-msg ${msg.enviada ? "dash-msg--sent" : "dash-msg--received"}`}
    >
      <div
        className={`dash-msg-bubble ${
          msg.enviada
            ? "dash-msg-bubble--sent"
            : "dash-msg-bubble--received"
        }`}
      >
        {msg.texto}
        <div className="dash-msg-time">{msg.hora}</div>
      </div>
    </div>
  );
}

const DashboardInbox = ({
  buscaMensagens,
  onBuscaMensagensChange,
  filtroMensagens,
  onFiltroMensagensChange,
  conversas,
  conversaSelecionada,
  onSelecionarConversa,
  mensagensChat,
  carregandoConversas,
  carregandoMensagens,
  novaMensagem,
  onNovaMensagemChange,
  enviandoMensagem,
  onEnviarMensagem,
  onAbrirHistorico,
  onErro,
  onTicketAberto,
  contatosComNaoLidas,
}) => {
  const mensagensContainerRef = useRef(null);
  const [abrindoTicket, setAbrindoTicket] = useState(false);

  const reportarErro = (mensagem) => {
    if (typeof onErro === "function") onErro(mensagem || "");
  };

  const handleAbrirTicket = async (conversa) => {
    if (!conversa || conversa.fixo || abrindoTicket) return;

    const descricaoInformada = window.prompt(
      "Descreva o problema para escalar este atendimento para o Admin:",
      ""
    );

    if (descricaoInformada === null) return;

    const descricao = String(descricaoInformada || "").trim();
    if (!descricao) {
      reportarErro("Descreva o problema para abrir o ticket.");
      return;
    }

    const waId = resolverWaIdConversa(conversa);
    if (!waId) {
      reportarErro("Não foi possível identificar o waId/telefone desta conversa.");
      return;
    }

    try {
      setAbrindoTicket(true);
      reportarErro("");

      await apiClient.post("/gestor/tickets", {
        descricao,
        motivo: descricao,
        waId,
        clienteId: conversa?.clienteId || null,
        conversaId: conversa?.id || null,
        telefone: conversa?.telefone || null,
        nome: conversa?.nome || null,
      });

      window.alert("Ticket escalado para o Admin com sucesso.");

      if (typeof onTicketAberto === "function") {
        await Promise.resolve(onTicketAberto(conversa));
      }
    } catch (error) {
      console.error("[DASH/INBOX/TICKET] Erro:", error);
      reportarErro(error?.response?.data?.error || "Erro ao abrir ticket.");
    } finally {
      setAbrindoTicket(false);
    }
  };

  useEffect(() => {
    if (mensagensContainerRef.current) {
      mensagensContainerRef.current.scrollTop =
        mensagensContainerRef.current.scrollHeight;
    }
  }, [mensagensChat, carregandoMensagens]);

  const listaConversas = useMemo(
    () => (Array.isArray(conversas) ? conversas : []),
    [conversas]
  );

  const listaMensagens = useMemo(
    () => (Array.isArray(mensagensChat) ? mensagensChat : []),
    [mensagensChat]
  );

  return (
    <div className="card dash-inbox">
      <h3>Inbox de Mensagens</h3>

      <div className="dash-inbox-grid">
        <div className="dash-contacts">
          <div className="dash-contacts-header">
            <input
              type="text"
              className="dash-contacts-search"
              placeholder="Buscar..."
              value={buscaMensagens}
              onChange={(event) =>
                onBuscaMensagensChange?.(event.target.value)
              }
            />

            <div className="dash-contacts-filters">
              <button
                type="button"
                className={`dash-filter-btn${
                  filtroMensagens === "tudo" ? " dash-filter-btn--active" : ""
                }`}
                onClick={() => onFiltroMensagensChange?.("tudo")}
              >
                Tudo
              </button>

              <button
                type="button"
                className={`dash-filter-btn${
                  filtroMensagens === "nao-lidas"
                    ? " dash-filter-btn--active"
                    : ""
                }`}
                onClick={() => onFiltroMensagensChange?.("nao-lidas")}
              >
                <span>Não lidas</span>
                {contatosComNaoLidas > 0 && (
                  <span className="dash-filter-badge">
                    {contatosComNaoLidas > 9 ? "9+" : contatosComNaoLidas}
                  </span>
                )}
              </button>
            </div>
          </div>

          <div className="dash-contacts-list">
            {carregandoConversas ? (
              <div style={{ padding: 16 }}>
                <LoadingSpinner mensagem="Carregando conversas..." />
              </div>
            ) : listaConversas.length === 0 ? (
              <div style={{ padding: 16 }}>
                <EmptyState titulo="Nenhuma conversa encontrada." compact />
              </div>
            ) : (
              listaConversas.map((contato) => (
                <ContactItem
                  key={contato.id}
                  contato={contato}
                  isActive={conversaSelecionada?.id === contato.id}
                  onClick={() => onSelecionarConversa?.(contato)}
                  isBrand={contato.fixo}
                />
              ))
            )}
          </div>
        </div>

        <div className="dash-chat">
          <div className="dash-chat-header">
            <div className="dash-chat-avatar">
              {conversaSelecionada?.fixo ? (
                <img src={logoVaiTerPlay} alt="VaiTerPlay" />
              ) : (
                <span className="dash-chat-avatar-text">
                  {conversaSelecionada
                    ? initialsFromName(conversaSelecionada.nome)
                    : "?"}
                </span>
              )}
            </div>

            <div className="dash-chat-user">
              <div className="dash-chat-user-name">
                {conversaSelecionada?.nome || "Selecione um contato"}
              </div>
              <div className="dash-chat-user-phone">
                {conversaSelecionada?.telefone || ""}
              </div>
            </div>

            {conversaSelecionada && !conversaSelecionada.fixo && (
              <div
                style={{
                  marginLeft: "auto",
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                }}
              >
                <button
                  type="button"
                  className="dash-btn-sm"
                  onClick={() => handleAbrirTicket(conversaSelecionada)}
                  title="Escalar para o Admin"
                  style={{ whiteSpace: "nowrap" }}
                  disabled={abrindoTicket}
                >
                  {abrindoTicket ? "Enviando..." : "🎫 Escalar para o Admin"}
                </button>

                <button
                  type="button"
                  className="dash-chat-history-btn"
                  onClick={() => onAbrirHistorico?.(conversaSelecionada)}
                  title="Ver Histórico"
                >
                  <IconDoc />
                </button>
              </div>
            )}
          </div>

          <div className="dash-chat-messages" ref={mensagensContainerRef}>
            {!conversaSelecionada ? (
              <div style={{ padding: 16 }}>
                <EmptyState
                  titulo="Selecione uma conversa para visualizar o chat."
                  compact
                />
              </div>
            ) : carregandoMensagens ? (
              <div style={{ padding: 16 }}>
                <LoadingSpinner mensagem="Carregando mensagens..." />
              </div>
            ) : listaMensagens.length === 0 ? (
              <div style={{ padding: 16 }}>
                <EmptyState titulo="Nenhuma mensagem ainda." compact />
              </div>
            ) : (
              listaMensagens.map((msg) => renderMensagemChat(msg))
            )}
          </div>

          <div className="dash-chat-actions">
            <button
              type="button"
              className="dash-chat-action-btn dash-chat-action-btn--support"
            >
              <IconInfo />
              <span>Transferir para suporte VaiTerPlay</span>
            </button>

            <button
              type="button"
              className="dash-chat-action-btn dash-chat-action-btn--menu"
            >
              <IconMenu />
              <span>Enviar Menu Inicial</span>
            </button>
          </div>

          <div className="dash-chat-input-area">
            <input
              type="text"
              className="dash-chat-input"
              placeholder="Digite uma mensagem..."
              value={novaMensagem}
              onChange={(event) =>
                onNovaMensagemChange?.(event.target.value)
              }
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  onEnviarMensagem?.();
                }
              }}
              disabled={
                !conversaSelecionada ||
                conversaSelecionada.id === SUPORTE_VTP_ID ||
                enviandoMensagem
              }
            />

            <button
              type="button"
              className="dash-chat-send-btn"
              onClick={() => onEnviarMensagem?.()}
              disabled={
                !conversaSelecionada ||
                conversaSelecionada.id === SUPORTE_VTP_ID ||
                !String(novaMensagem || "").trim() ||
                enviandoMensagem
              }
            >
              {enviandoMensagem ? "..." : "➤"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default DashboardInbox;