import React, { useState, useEffect, useMemo } from "react";
import { useGestorClientes } from "../../hooks/api";
import { gestorReservasApi } from "../../api/endpoints/gestorReservasApi";
import { LoadingSpinner, ErrorMessage, EmptyState } from "../../components/ui";

function formatBRL(v) {
  const n = Number(v || 0);
  return n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function formatDateBR(yyyyMmDd) {
  if (!yyyyMmDd) return "—";
  const s = String(yyyyMmDd).slice(0, 10);
  const [y, m, d] = s.split("-");
  if (!y || !m || !d) return s;
  return `${d}/${m}/${y}`;
}

function formatHora(hora) {
  if (!hora) return "—";
  return String(hora).slice(0, 5);
}

function formatStatus(status) {
  const statusMap = {
    paid: "Pago",
    pending: "Pendente",
    canceled: "Cancelado",
  };
  return statusMap[status] || status;
}

function statusTagClass(status) {
  const map = {
    paid: "dash-status-tag--pago",
    pending: "dash-status-tag--pendente",
    canceled: "dash-status-tag--cancelado",
  };
  return `dash-status-tag ${map[status] || ""}`;
}

function calcularStatusCliente(cliente) {
  if (cliente?.status === "inativo" || cliente?.status === "ativo") {
    return cliente.status;
  }

  if (!cliente?.ultimaReserva || Number(cliente?.totalReservas || 0) === 0) {
    return "inativo";
  }

  const hoje = new Date();
  const ultimaReserva = new Date(`${String(cliente.ultimaReserva).slice(0, 10)}T12:00:00`);
  const diasSemReserva = Math.floor((hoje - ultimaReserva) / (1000 * 60 * 60 * 24));
  return diasSemReserva <= 30 ? "ativo" : "inativo";
}

function isMesAtual(dataIso) {
  if (!dataIso) return false;
  const dt = new Date(`${String(dataIso).slice(0, 10)}T12:00:00`);
  const hoje = new Date();
  return (
    dt.getFullYear() === hoje.getFullYear() &&
    dt.getMonth() === hoje.getMonth()
  );
}

const IconeDocumento = () => (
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

const IconeAlerta = () => (
  <svg
    width="24"
    height="24"
    viewBox="0 0 24 24"
    fill="none"
    stroke="#ef4444"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
    <line x1="12" y1="9" x2="12" y2="13" />
    <line x1="12" y1="17" x2="12.01" y2="17" />
  </svg>
);

const IconeSeta = ({ direcao = "esquerda" }) => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    {direcao === "esquerda" ? (
      <polyline points="15 18 9 12 15 6" />
    ) : (
      <polyline points="9 18 15 12 9 6" />
    )}
  </svg>
);

export default function GestorClientesPage() {
  const { listar, obterHistorico } = useGestorClientes();

  const [clientes, setClientes] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [busca, setBusca] = useState("");
  const [paginaAtual, setPaginaAtual] = useState(1);
  const itensPorPagina = 10;

  const [modalHistoricoAberto, setModalHistoricoAberto] = useState(false);
  const [clienteSelecionado, setClienteSelecionado] = useState(null);
  const [historicoReservas, setHistoricoReservas] = useState([]);
  const [carregandoHistorico, setCarregandoHistorico] = useState(false);

  const [modalConfirmacaoAberto, setModalConfirmacaoAberto] = useState(false);
  const [reservaParaCancelar, setReservaParaCancelar] = useState(null);

  useEffect(() => {
    carregarClientes();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function carregarClientes() {
    try {
      setCarregando(true);
      setErro("");
      const data = await listar({ busca: "" });
      setClientes(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error("[CLIENTES] Erro ao carregar clientes:", err);
      setClientes([]);
      setErro(err?.response?.data?.error || "Erro ao carregar clientes.");
    } finally {
      setCarregando(false);
    }
  }

  const clientesComStatus = useMemo(
    () =>
      (clientes || []).map((c) => ({
        ...c,
        status: calcularStatusCliente(c),
        totalReservas: Number(c?.totalReservas || 0),
        totalGasto: Number(c?.totalGasto || 0),
      })),
    [clientes]
  );

  const clientesFiltrados = useMemo(() => {
    const termo = String(busca || "").trim().toLowerCase();

    return clientesComStatus.filter((c) => {
      if (!termo) return true;

      return (
        String(c.nome || "").toLowerCase().includes(termo) ||
        String(c.cpf || "").toLowerCase().includes(termo) ||
        String(c.telefone || "").toLowerCase().includes(termo)
      );
    });
  }, [clientesComStatus, busca]);

  const totalPaginas = Math.max(1, Math.ceil(clientesFiltrados.length / itensPorPagina));
  const indiceInicio = (paginaAtual - 1) * itensPorPagina;
  const indiceFim = indiceInicio + itensPorPagina;
  const clientesPaginados = clientesFiltrados.slice(indiceInicio, indiceFim);

  useEffect(() => {
    setPaginaAtual(1);
  }, [busca]);

  useEffect(() => {
    if (paginaAtual > totalPaginas) {
      setPaginaAtual(totalPaginas);
    }
  }, [paginaAtual, totalPaginas]);

  const novosClientesMes = useMemo(
    () => clientesComStatus.filter((c) => isMesAtual(c.dataCadastro)).length,
    [clientesComStatus]
  );

  async function abrirHistoricoCliente(cliente) {
    setClienteSelecionado(cliente);
    setModalHistoricoAberto(true);
    setCarregandoHistorico(true);
    setErro("");

    try {
      const data = await obterHistorico(cliente.id);
      setHistoricoReservas(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error("[CLIENTES] Erro ao carregar histórico:", err);
      setHistoricoReservas([]);
      setErro(err?.response?.data?.error || "Erro ao carregar histórico do cliente.");
    } finally {
      setCarregandoHistorico(false);
    }
  }

  function fecharModalHistorico() {
    setModalHistoricoAberto(false);
    setClienteSelecionado(null);
    setHistoricoReservas([]);
  }

  function podeCancelar(reserva) {
    if (reserva.status !== "pending" && reserva.status !== "paid") return false;
    if (!reserva.created_at) return false;

    const horasDesdeCriacao =
      (new Date() - new Date(reserva.created_at)) / (1000 * 60 * 60);

    return horasDesdeCriacao <= 24;
  }

  function abrirModalConfirmacao(reserva) {
    setReservaParaCancelar(reserva);
    setModalConfirmacaoAberto(true);
  }

  function fecharModalConfirmacao() {
    setModalConfirmacaoAberto(false);
    setReservaParaCancelar(null);
  }

  async function confirmarCancelamento() {
    if (!reservaParaCancelar) return;

    try {
      setErro("");
      await gestorReservasApi.cancelar(reservaParaCancelar.id);

      setHistoricoReservas((prev) =>
        prev.map((r) =>
          r.id === reservaParaCancelar.id ? { ...r, status: "canceled" } : r
        )
      );

      if (clienteSelecionado) {
        setClienteSelecionado((prev) => ({
          ...prev,
          totalReservas: Math.max(0, Number(prev.totalReservas || 0) - 1),
          totalGasto: Math.max(
            0,
            Number(prev.totalGasto || 0) - Number(reservaParaCancelar.valor || 0)
          ),
        }));
      }

      setClientes((prev) =>
        prev.map((c) =>
          c.id === clienteSelecionado?.id
            ? {
                ...c,
                totalReservas: Math.max(0, Number(c.totalReservas || 0) - 1),
                totalGasto: Math.max(
                  0,
                  Number(c.totalGasto || 0) - Number(reservaParaCancelar.valor || 0)
                ),
              }
            : c
        )
      );

      fecharModalConfirmacao();
    } catch (error) {
      console.error("[CLIENTES] Erro ao cancelar reserva:", error);
      setErro(error?.response?.data?.error || "Erro ao cancelar reserva.");
    }
  }

  return (
    <div className="page">
      <h2 className="page-title">Clientes</h2>

      <ErrorMessage mensagem={erro} onDismiss={() => setErro("")} />

      <div className="cl-stats-grid">
        <div className="card cl-stat-card">
          <div className="cl-stat-label">Total de Clientes</div>
          <div className="cl-stat-value">{clientesComStatus.length}</div>
        </div>

        <div className="card cl-stat-card">
          <div className="cl-stat-label">
            Clientes Ativos
            <span className="cl-stat-hint">(Reserva nos últimos 30 dias)</span>
          </div>
          <div className="cl-stat-value">
            {clientesComStatus.filter((c) => c.status === "ativo").length}
          </div>
        </div>

        <div className="card cl-stat-card">
          <div className="cl-stat-label">
            Clientes Inativos
            <span className="cl-stat-hint">(Sem reservas nos últimos 30 dias)</span>
          </div>
          <div className="cl-stat-value">
            {clientesComStatus.filter((c) => c.status === "inativo").length}
          </div>
        </div>

        <div className="card cl-stat-card">
          <div className="cl-stat-label">Novos Clientes (este mês)</div>
          <div className="cl-stat-value">{novosClientesMes}</div>
        </div>
      </div>

      <div className="card cl-stat-card">
        <input
          type="text"
          className="cl-search-input"
          placeholder="Buscar por nome, CPF ou telefone..."
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
        />
      </div>

      {carregando ? (
        <div className="card cl-stat-card">
          <LoadingSpinner mensagem="Carregando clientes..." />
        </div>
      ) : clientesFiltrados.length === 0 ? (
        <div className="card cl-stat-card">
          <EmptyState
            titulo={
              busca
                ? "Nenhum cliente encontrado com essa busca."
                : "Nenhum cliente cadastrado."
            }
            compact
          />
        </div>
      ) : (
        <div className="card cl-table-card">
          <div style={{ overflowX: "auto" }}>
            <table className="dash-history-table">
              <thead>
                <tr>
                  <th>Nome</th>
                  <th>CPF</th>
                  <th>Contato</th>
                  <th>Status</th>
                  <th className="text-right">Reservas</th>
                  <th className="text-right">Total Gasto</th>
                  <th>Última Reserva</th>
                  <th className="text-center">Histórico</th>
                </tr>
              </thead>
              <tbody>
                {clientesPaginados.map((cliente) => (
                  <tr key={cliente.id}>
                    <td className="cl-table-name">{cliente.nome}</td>
                    <td className="cl-table-secondary">{cliente.cpf || "—"}</td>
                    <td className="cl-table-secondary">{cliente.telefone || "—"}</td>
                    <td>
                      <span className={`cl-status-badge cl-status-badge--${cliente.status}`}>
                        {cliente.status === "ativo" ? "Ativo" : "Inativo"}
                      </span>
                    </td>
                    <td className="text-right text-bold">{cliente.totalReservas}</td>
                    <td className="text-right text-bold">{formatBRL(cliente.totalGasto)}</td>
                    <td className="cl-table-secondary">{formatDateBR(cliente.ultimaReserva)}</td>
                    <td className="text-center">
                      <button
                        className="cl-action-btn"
                        onClick={() => abrirHistoricoCliente(cliente)}
                        title="Ver Histórico"
                      >
                        <IconeDocumento />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {totalPaginas > 1 && (
            <div className="cl-pagination">
              <div className="cl-pagination-info">
                Mostrando {indiceInicio + 1} a{" "}
                {Math.min(indiceFim, clientesFiltrados.length)} de{" "}
                {clientesFiltrados.length} clientes
              </div>

              <div className="cl-pagination-controls">
                <button
                  className="cl-pagination-btn"
                  onClick={() => setPaginaAtual((p) => Math.max(1, p - 1))}
                  disabled={paginaAtual === 1}
                >
                  <IconeSeta direcao="esquerda" />
                  Anterior
                </button>

                <div className="cl-pagination-counter">
                  <span>Página</span>
                  <span className="cl-pagination-num">{paginaAtual}</span>
                  <span>de</span>
                  <span className="cl-pagination-num">{totalPaginas}</span>
                </div>

                <button
                  className="cl-pagination-btn"
                  onClick={() => setPaginaAtual((p) => Math.min(totalPaginas, p + 1))}
                  disabled={paginaAtual === totalPaginas}
                >
                  Próxima
                  <IconeSeta direcao="direita" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {modalHistoricoAberto && (
        <div
          className="dash-modal-overlay"
          onClick={(e) => {
            if (e.target === e.currentTarget) fecharModalHistorico();
          }}
        >
          <div
            className="dash-modal dash-modal--lg"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="dash-modal-header">
              <div>
                <h2 className="dash-modal-title">Histórico de Reservas</h2>
                {clienteSelecionado && (
                  <div className="dash-modal-subtitle">
                    {clienteSelecionado.nome} • {clienteSelecionado.cpf || "—"}
                  </div>
                )}
              </div>
              <button className="dash-modal-close" onClick={fecharModalHistorico}>
                ×
              </button>
            </div>

            {clienteSelecionado && (
              <div className="dash-info-box">
                <div className="dash-info-grid">
                  <div>
                    <div className="dash-info-label">Telefone</div>
                    <div className="dash-info-value">{clienteSelecionado.telefone || "—"}</div>
                  </div>
                  <div>
                    <div className="dash-info-label">Total de Reservas</div>
                    <div className="dash-info-value">{clienteSelecionado.totalReservas}</div>
                  </div>
                  <div>
                    <div className="dash-info-label">Total Gasto</div>
                    <div className="dash-info-value dash-info-value--bold">
                      {formatBRL(clienteSelecionado.totalGasto)}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {carregandoHistorico ? (
              <LoadingSpinner mensagem="Carregando histórico..." />
            ) : historicoReservas.length === 0 ? (
              <EmptyState titulo="Nenhuma reserva encontrada." compact />
            ) : (
              <div style={{ overflowX: "auto" }}>
                <table className="dash-history-table">
                  <thead>
                    <tr>
                      <th>Data</th>
                      <th>Horário</th>
                      <th>Tipo de Quadra</th>
                      <th className="text-right">Valor</th>
                      <th className="text-center">Status</th>
                      <th className="text-center">Ações</th>
                    </tr>
                  </thead>
                  <tbody>
                    {historicoReservas.map((reserva) => (
                      <tr key={reserva.id}>
                        <td>{formatDateBR(reserva.data)}</td>
                        <td>{formatHora(reserva.hora)}</td>
                        <td>{reserva.tipoQuadra}</td>
                        <td className="text-right text-bold">{formatBRL(reserva.valor)}</td>
                        <td className="text-center">
                          <span className={statusTagClass(reserva.status)}>
                            {formatStatus(reserva.status)}
                          </span>
                        </td>
                        <td className="text-center">
                          {podeCancelar(reserva) ? (
                            <button
                              className="dash-btn-cancel-table"
                              onClick={() => abrirModalConfirmacao(reserva)}
                              title="Cancelar reserva"
                            >
                              Cancelar
                            </button>
                          ) : (
                            <span className="dash-expired-label">
                              {reserva.status === "canceled"
                                ? "Cancelada"
                                : "Prazo expirado"}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {modalConfirmacaoAberto && reservaParaCancelar && (
        <div
          className="dash-modal-overlay dash-modal-overlay--top"
          onClick={(e) => {
            if (e.target === e.currentTarget) fecharModalConfirmacao();
          }}
        >
          <div
            className="dash-modal dash-modal--sm"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="cl-confirm-icon">
              <div className="cl-confirm-icon-circle">
                <IconeAlerta />
              </div>
            </div>

            <h3 className="cl-confirm-title">Confirmar Cancelamento</h3>
            <p className="cl-confirm-message">
              Tem certeza que deseja cancelar esta reserva?
            </p>

            <div className="dash-confirm-info">
              <div className="dash-confirm-detail">Detalhes da Reserva</div>
              <div className="dash-confirm-title">
                <strong>Data:</strong> {formatDateBR(reservaParaCancelar.data)}
              </div>
              <div className="dash-confirm-title">
                <strong>Horário:</strong> {formatHora(reservaParaCancelar.hora)}
              </div>
              <div className="dash-confirm-title">
                <strong>Quadra:</strong> {reservaParaCancelar.tipoQuadra}
              </div>
              <div className="dash-confirm-title">
                <strong>Valor:</strong> {formatBRL(reservaParaCancelar.valor)}
              </div>
            </div>

            <div className="dash-modal-actions">
              <button
                className="dash-btn dash-btn--secondary"
                onClick={fecharModalConfirmacao}
              >
                Voltar
              </button>
              <button
                className="dash-btn dash-btn--danger"
                onClick={confirmarCancelamento}
              >
                Confirmar Cancelamento
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}