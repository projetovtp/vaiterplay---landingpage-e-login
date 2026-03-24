import React, { useMemo, useState } from "react";
import { useAdminDashboard } from "../../hooks/api/useAdminDashboard";

function formatarDataHora(value) {
  if (!value) return "—";
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "—";

  return date.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatarData(value) {
  if (!value) return "—";
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "—";

  return date.toLocaleDateString("pt-BR");
}

function corStatusTicket(status) {
  const s = String(status || "").toLowerCase();

  if (s === "fechado" || s === "resolvido") return "#065f46";
  if (s === "cancelado") return "#7f1d1d";
  if (s === "em_andamento") return "#92400e";
  if (s === "pendente") return "#1d4ed8";
  return "#374151";
}

function fundoStatusTicket(status) {
  const s = String(status || "").toLowerCase();

  if (s === "fechado" || s === "resolvido") return "#d1fae5";
  if (s === "cancelado") return "#fee2e2";
  if (s === "em_andamento") return "#fef3c7";
  if (s === "pendente") return "#dbeafe";
  return "#f3f4f6";
}

function KpiCard({ titulo, valor, subtitulo }) {
  return (
    <div style={styles.kpiCard}>
      <div style={styles.kpiTitle}>{titulo}</div>
      <div style={styles.kpiValue}>{valor}</div>
      <div style={styles.kpiSubtitle}>{subtitulo}</div>
    </div>
  );
}

function SectionCard({ title, right, children }) {
  return (
    <section style={styles.card}>
      <div style={styles.cardHeader}>
        <div style={styles.cardTitle}>{title}</div>
        {right ? <div>{right}</div> : null}
      </div>
      <div style={styles.cardBody}>{children}</div>
    </section>
  );
}

function EmptyState({ title, description }) {
  return (
    <div style={styles.emptyState}>
      <strong style={{ fontSize: 16 }}>{title}</strong>
      <span style={{ color: "#6b7280" }}>{description}</span>
    </div>
  );
}

export default function AdminDashboardPage() {
  const {
    loadingInicial,
    loadingConversas,
    loadingMensagens,
    loadingTickets,
    enviandoMensagem,
    atualizandoTicketId,
    error,

    conversas,
    conversaAtiva,
    mensagens,
    tickets,
    estatisticas,

    filtrosConversas,
    setFiltrosConversas,
    filtrosTickets,
    setFiltrosTickets,

    carregarTudo,
    selecionarConversa,
    enviarMensagem,
    atualizarTicket,
  } = useAdminDashboard();

  const [textoMensagem, setTextoMensagem] = useState("");

  const ticketsVisiveis = useMemo(() => {
    const termo = String(filtrosTickets.busca || "").trim().toLowerCase();
    const status = String(filtrosTickets.status || "").trim().toLowerCase();

    return (tickets || []).filter((item) => {
      const matchBusca =
        !termo ||
        String(item.protocolo || "").toLowerCase().includes(termo) ||
        String(item.descricao || "").toLowerCase().includes(termo) ||
        String(item.empresaNome || "").toLowerCase().includes(termo) ||
        String(item.gestorNome || "").toLowerCase().includes(termo);

      const matchStatus =
        !status || String(item.status || "").toLowerCase() === status;

      return matchBusca && matchStatus;
    });
  }, [tickets, filtrosTickets.busca, filtrosTickets.status]);

  async function handleEnviarMensagem(e) {
    e.preventDefault();

    const ok = await enviarMensagem(textoMensagem);
    if (ok) {
      setTextoMensagem("");
    }
  }

  return (
    <div style={styles.page}>
      <div style={styles.header}>
        <div>
          <div style={styles.eyebrow}>Painel Administrativo</div>
<h1 style={styles.title}>Painel Administrativo</h1>
<p style={styles.subtitle}>
  Inbox global, suporte humano e tickets centralizados.
</p>
        </div>

        <button type="button" style={styles.primaryButton} onClick={carregarTudo}>
          Atualizar painel
        </button>
      </div>

      {error ? <div style={styles.errorBanner}>{error}</div> : null}

      <div style={styles.kpiGrid}>
        <KpiCard
          titulo="Conversas"
          valor={estatisticas.totalConversas}
          subtitulo="Inbox global"
        />
        <KpiCard
          titulo="Não lidas"
          valor={estatisticas.conversasNaoLidas}
          subtitulo="Aguardando suporte"
        />
        <KpiCard
          titulo="Tickets abertos"
          valor={estatisticas.ticketsAbertos}
          subtitulo="Pendentes de ação"
        />
        <KpiCard
          titulo="Tickets encerrados"
          valor={estatisticas.ticketsFechados}
          subtitulo="Resolvidos/fechados"
        />
      </div>

      <div style={styles.mainGrid}>
        <SectionCard
          title="Inbox global"
          right={
            <div style={styles.inlineFilters}>
              <select
                value={filtrosConversas.filtro}
                onChange={(e) =>
                  setFiltrosConversas((prev) => ({
                    ...prev,
                    filtro: e.target.value,
                  }))
                }
                style={styles.select}
              >
                <option value="tudo">Tudo</option>
                <option value="nao-lidas">Não lidas</option>
                <option value="pendentes">Pendentes</option>
                <option value="lidas">Lidas</option>
              </select>
            </div>
          }
        >
          <div style={styles.toolbar}>
            <input
              type="text"
              placeholder="Buscar por nome, telefone, empresa..."
              value={filtrosConversas.busca}
              onChange={(e) =>
                setFiltrosConversas((prev) => ({
                  ...prev,
                  busca: e.target.value,
                }))
              }
              style={styles.input}
            />
          </div>

          <div style={styles.scrollArea}>
            {loadingInicial || loadingConversas ? (
              <EmptyState
                title="Carregando conversas"
                description="Buscando o inbox global do suporte."
              />
            ) : conversas.length === 0 ? (
              <EmptyState
                title="Sem conversas"
                description="Nenhuma conversa encontrada para os filtros aplicados."
              />
            ) : (
              conversas.map((item) => {
                const ativo = conversaAtiva?.id === item.id;

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => selecionarConversa(item)}
                    style={{
                      ...styles.inboxItem,
                      ...(ativo ? styles.inboxItemActive : {}),
                    }}
                  >
                    <div style={styles.inboxTop}>
                      <strong style={styles.inboxName}>{item.nome}</strong>
                      <span style={styles.inboxTime}>
                        {item.hora || formatarDataHora(item.updated_at)}
                      </span>
                    </div>

                    <div style={styles.inboxMeta}>
                      <span>{item.telefone || "Sem telefone"}</span>
                    </div>

                    <div style={styles.inboxMeta}>
                      <span>{item.empresaNome || "Empresa não identificada"}</span>
                    </div>

                    <div style={styles.inboxPreviewRow}>
                      <span style={styles.inboxPreview}>
                        {item.ultimaMensagem || "Sem mensagens ainda."}
                      </span>

                      {Number(item.naoLidas || 0) > 0 ? (
                        <span style={styles.unreadBadge}>{item.naoLidas}</span>
                      ) : null}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </SectionCard>

        <SectionCard
          title={
            conversaAtiva
              ? `Chat de suporte — ${conversaAtiva.nome}`
              : "Chat de suporte"
          }
          right={
            conversaAtiva ? (
              <div style={styles.chatHeaderMeta}>
                <span>{conversaAtiva.empresaNome || "Sem empresa"}</span>
                <span>•</span>
                <span>{conversaAtiva.telefone || "Sem telefone"}</span>
              </div>
            ) : null
          }
        >
          {!conversaAtiva ? (
            <EmptyState
              title="Nenhuma conversa selecionada"
              description="Clique em uma conversa no inbox para abrir o atendimento."
            />
          ) : (
            <>
              <div style={styles.chatMessages}>
                {loadingMensagens ? (
                  <EmptyState
                    title="Carregando histórico"
                    description="Buscando mensagens da conversa."
                  />
                ) : mensagens.length === 0 ? (
                  <EmptyState
                    title="Sem histórico"
                    description="Esta conversa ainda não possui mensagens registradas."
                  />
                ) : (
                  mensagens.map((msg) => (
                    <div
                      key={msg.id}
                      style={{
                        ...styles.messageRow,
                        justifyContent: msg.enviada ? "flex-end" : "flex-start",
                      }}
                    >
                      <div
                        style={{
                          ...styles.messageBubble,
                          ...(msg.enviada
                            ? styles.messageBubbleSent
                            : styles.messageBubbleReceived),
                        }}
                      >
                        <div style={styles.messageText}>{msg.texto}</div>
                        <div style={styles.messageMeta}>
                          {msg.hora || formatarDataHora(msg.created_at)}
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>

              <form onSubmit={handleEnviarMensagem} style={styles.chatComposer}>
                <textarea
                  value={textoMensagem}
                  onChange={(e) => setTextoMensagem(e.target.value)}
                  placeholder="Digite a resposta do suporte..."
                  style={styles.textarea}
                  rows={4}
                />

                <div style={styles.chatActions}>
                  <div style={styles.chatInfo}>
                    Respondendo como <strong>Admin / Suporte</strong>
                  </div>

                  <button
                    type="submit"
                    style={styles.primaryButton}
                    disabled={enviandoMensagem || !textoMensagem.trim()}
                  >
                    {enviandoMensagem ? "Enviando..." : "Enviar mensagem"}
                  </button>
                </div>
              </form>
            </>
          )}
        </SectionCard>

        <SectionCard
          title="Tickets globais"
          right={
            <select
              value={filtrosTickets.status}
              onChange={(e) =>
                setFiltrosTickets((prev) => ({
                  ...prev,
                  status: e.target.value,
                }))
              }
              style={styles.select}
            >
              <option value="">Todos os status</option>
              <option value="aberto">Aberto</option>
              <option value="pendente">Pendente</option>
              <option value="em_andamento">Em andamento</option>
              <option value="resolvido">Resolvido</option>
              <option value="fechado">Fechado</option>
              <option value="cancelado">Cancelado</option>
            </select>
          }
        >
          <div style={styles.toolbar}>
            <input
              type="text"
              placeholder="Buscar por protocolo, empresa, descrição..."
              value={filtrosTickets.busca}
              onChange={(e) =>
                setFiltrosTickets((prev) => ({
                  ...prev,
                  busca: e.target.value,
                }))
              }
              style={styles.input}
            />
          </div>

          <div style={styles.scrollArea}>
            {loadingInicial || loadingTickets ? (
              <EmptyState
                title="Carregando tickets"
                description="Buscando tickets globais do sistema."
              />
            ) : ticketsVisiveis.length === 0 ? (
              <EmptyState
                title="Sem tickets"
                description="Nenhum ticket encontrado para os filtros aplicados."
              />
            ) : (
              ticketsVisiveis.map((ticket) => (
                <div key={ticket.id} style={styles.ticketCard}>
                  <div style={styles.ticketTop}>
                    <div>
                      <strong style={styles.ticketProtocol}>
                        {ticket.protocolo}
                      </strong>
                      <div style={styles.ticketCompany}>
                        {ticket.empresaNome || "Empresa não identificada"}
                      </div>
                    </div>

                    <span
                      style={{
                        ...styles.ticketStatus,
                        color: corStatusTicket(ticket.status),
                        background: fundoStatusTicket(ticket.status),
                      }}
                    >
                      {ticket.status}
                    </span>
                  </div>

                  <div style={styles.ticketDescription}>
                    {ticket.descricao || "Sem descrição."}
                  </div>

                  <div style={styles.ticketMeta}>
                    <span>Gestor: {ticket.gestorNome || "—"}</span>
                    <span>Criado em: {formatarData(ticket.created_at)}</span>
                  </div>

                  <div style={styles.ticketActions}>
                    <select
                      value={ticket.status}
                      onChange={(e) =>
                        atualizarTicket(ticket.id, { status: e.target.value })
                      }
                      style={styles.select}
                      disabled={atualizandoTicketId === ticket.id}
                    >
                      <option value="aberto">Aberto</option>
                      <option value="pendente">Pendente</option>
                      <option value="em_andamento">Em andamento</option>
                      <option value="resolvido">Resolvido</option>
                      <option value="fechado">Fechado</option>
                      <option value="cancelado">Cancelado</option>
                    </select>
                  </div>
                </div>
              ))
            )}
          </div>
        </SectionCard>
      </div>
    </div>
  );
}

const styles = {
  page: {
    display: "grid",
    gap: 16,
    padding: 16,
    background: "#f6f8fb",
    minHeight: "100%",
  },

  header: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 16,
    flexWrap: "wrap",
  },

  eyebrow: {
    fontSize: 12,
    fontWeight: 700,
    textTransform: "uppercase",
    letterSpacing: "0.08em",
    color: "#2563eb",
    marginBottom: 6,
  },

  title: {
    margin: 0,
    fontSize: 28,
    lineHeight: 1.1,
    color: "#111827",
  },

  subtitle: {
    margin: "6px 0 0",
    color: "#6b7280",
    fontSize: 14,
  },

  errorBanner: {
    background: "#fee2e2",
    border: "1px solid #fecaca",
    color: "#991b1b",
    borderRadius: 14,
    padding: "12px 14px",
    fontSize: 14,
  },

  kpiGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
    gap: 16,
  },

  kpiCard: {
    background: "#ffffff",
    border: "1px solid #e5e7eb",
    borderRadius: 20,
    padding: 18,
    boxShadow: "0 8px 24px rgba(15, 23, 42, 0.06)",
    display: "grid",
    gap: 8,
  },

  kpiTitle: {
    fontSize: 13,
    color: "#6b7280",
    fontWeight: 600,
  },

  kpiValue: {
    fontSize: 30,
    fontWeight: 800,
    color: "#111827",
    lineHeight: 1,
  },

  kpiSubtitle: {
    fontSize: 12,
    color: "#9ca3af",
  },

  mainGrid: {
    display: "grid",
    gridTemplateColumns: "340px minmax(420px, 1fr) 360px",
    gap: 16,
    alignItems: "stretch",
    minHeight: "70vh",
  },

  card: {
    background: "#ffffff",
    border: "1px solid #e5e7eb",
    borderRadius: 22,
    boxShadow: "0 10px 28px rgba(15, 23, 42, 0.06)",
    minHeight: 0,
    display: "flex",
    flexDirection: "column",
    overflow: "hidden",
  },

  cardHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 12,
    padding: "16px 18px",
    borderBottom: "1px solid #eef2f7",
    flexWrap: "wrap",
  },

  cardTitle: {
    fontSize: 16,
    fontWeight: 800,
    color: "#111827",
  },

  cardBody: {
    display: "flex",
    flexDirection: "column",
    minHeight: 0,
    flex: 1,
  },

  toolbar: {
    padding: "14px 16px 0",
  },

  scrollArea: {
    padding: 16,
    overflowY: "auto",
    display: "grid",
    gap: 12,
    minHeight: 0,
  },

  input: {
    width: "100%",
    borderRadius: 12,
    border: "1px solid #d1d5db",
    padding: "12px 14px",
    outline: "none",
    fontSize: 14,
    background: "#fff",
  },

  select: {
    borderRadius: 12,
    border: "1px solid #d1d5db",
    padding: "10px 12px",
    outline: "none",
    fontSize: 14,
    background: "#fff",
  },

  inlineFilters: {
    display: "flex",
    gap: 8,
    alignItems: "center",
  },

  primaryButton: {
    border: "none",
    borderRadius: 12,
    background: "#111827",
    color: "#fff",
    padding: "12px 16px",
    fontWeight: 700,
    cursor: "pointer",
  },

  inboxItem: {
    border: "1px solid #e5e7eb",
    background: "#fff",
    borderRadius: 16,
    padding: 14,
    textAlign: "left",
    cursor: "pointer",
    display: "grid",
    gap: 8,
  },

  inboxItemActive: {
    border: "1px solid #93c5fd",
    background: "#eff6ff",
  },

  inboxTop: {
    display: "flex",
    justifyContent: "space-between",
    gap: 8,
    alignItems: "center",
  },

  inboxName: {
    fontSize: 14,
    color: "#111827",
  },

  inboxTime: {
    fontSize: 12,
    color: "#6b7280",
    whiteSpace: "nowrap",
  },

  inboxMeta: {
    fontSize: 12,
    color: "#6b7280",
  },

  inboxPreviewRow: {
    display: "flex",
    justifyContent: "space-between",
    gap: 10,
    alignItems: "center",
  },

  inboxPreview: {
    fontSize: 13,
    color: "#374151",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },

  unreadBadge: {
    minWidth: 22,
    height: 22,
    borderRadius: 999,
    background: "#111827",
    color: "#fff",
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: 12,
    fontWeight: 700,
    padding: "0 6px",
  },

  chatHeaderMeta: {
    display: "flex",
    gap: 8,
    alignItems: "center",
    color: "#6b7280",
    fontSize: 12,
    flexWrap: "wrap",
  },

  chatMessages: {
    flex: 1,
    minHeight: 0,
    overflowY: "auto",
    background: "#f8fafc",
    padding: 16,
    display: "grid",
    gap: 12,
  },

  messageRow: {
    display: "flex",
  },

  messageBubble: {
    maxWidth: "78%",
    borderRadius: 18,
    padding: "12px 14px",
    display: "grid",
    gap: 8,
    boxShadow: "0 4px 10px rgba(15, 23, 42, 0.04)",
  },

  messageBubbleSent: {
    background: "#111827",
    color: "#ffffff",
    borderBottomRightRadius: 6,
  },

  messageBubbleReceived: {
    background: "#ffffff",
    color: "#111827",
    border: "1px solid #e5e7eb",
    borderBottomLeftRadius: 6,
  },

  messageText: {
    whiteSpace: "pre-wrap",
    wordBreak: "break-word",
    fontSize: 14,
    lineHeight: 1.5,
  },

  messageMeta: {
    fontSize: 11,
    opacity: 0.75,
  },

  chatComposer: {
    borderTop: "1px solid #eef2f7",
    padding: 16,
    display: "grid",
    gap: 12,
    background: "#fff",
  },

  textarea: {
    width: "100%",
    resize: "vertical",
    minHeight: 96,
    borderRadius: 14,
    border: "1px solid #d1d5db",
    padding: "12px 14px",
    outline: "none",
    fontSize: 14,
    fontFamily: "inherit",
  },

  chatActions: {
    display: "flex",
    justifyContent: "space-between",
    gap: 12,
    alignItems: "center",
    flexWrap: "wrap",
  },

  chatInfo: {
    color: "#6b7280",
    fontSize: 13,
  },

  ticketCard: {
    border: "1px solid #e5e7eb",
    borderRadius: 16,
    padding: 14,
    display: "grid",
    gap: 10,
    background: "#fff",
  },

  ticketTop: {
    display: "flex",
    justifyContent: "space-between",
    gap: 12,
    alignItems: "flex-start",
  },

  ticketProtocol: {
    fontSize: 14,
    color: "#111827",
  },

  ticketCompany: {
    fontSize: 12,
    color: "#6b7280",
    marginTop: 4,
  },

  ticketStatus: {
    borderRadius: 999,
    padding: "6px 10px",
    fontSize: 12,
    fontWeight: 700,
    textTransform: "capitalize",
    whiteSpace: "nowrap",
  },

  ticketDescription: {
    fontSize: 13,
    color: "#374151",
    lineHeight: 1.5,
    whiteSpace: "pre-wrap",
    wordBreak: "break-word",
  },

  ticketMeta: {
    display: "grid",
    gap: 4,
    fontSize: 12,
    color: "#6b7280",
  },

  ticketActions: {
    display: "flex",
    justifyContent: "flex-end",
  },

  emptyState: {
    minHeight: 220,
    display: "grid",
    placeItems: "center",
    textAlign: "center",
    gap: 8,
    padding: 24,
  },
};