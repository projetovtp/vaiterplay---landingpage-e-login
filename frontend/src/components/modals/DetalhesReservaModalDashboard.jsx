import React, { useEffect, useMemo, useState } from "react";
import PropTypes from "prop-types";
import { useGestorReservas } from "../../hooks/api";
import { ErrorMessage, ConfirmacaoModal } from "../../components/ui";
import useFocusTrap from "../../hooks/useFocusTrap";
import {
  formatarMoeda,
  formatarDataBR,
  formatarHoraStr,
} from "../../utils/formatters";

function formatarCPFLocal(valor) {
  const digits = String(valor || "").replace(/\D/g, "").slice(0, 11);
  if (digits.length <= 3) return digits;
  if (digits.length <= 6) return `${digits.slice(0, 3)}.${digits.slice(3)}`;
  if (digits.length <= 9) {
    return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6)}`;
  }
  return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`;
}

function formatarTelefoneLocal(valor) {
  const digits = String(valor || "").replace(/\D/g, "").slice(0, 11);
  if (!digits) return "";
  if (digits.length <= 2) return `(${digits}`;
  if (digits.length <= 6) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
  if (digits.length <= 10) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  }
  return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
}

function resolverNomeQuadra(quadra) {
  if (!quadra) return "Quadra";
  if (typeof quadra === "string") return quadra;

  const tipo =
    quadra.tipo ||
    quadra.nome ||
    quadra.label ||
    quadra.titulo ||
    "Quadra";

  const modalidade = quadra.modalidade || quadra.esporte || quadra.subtipo || "";

  return modalidade ? `${tipo} - ${modalidade}` : tipo;
}

function normalizarValorInicial(reserva, isNovaReserva, slotInfo) {
  if (isNovaReserva) return String(reserva?.preco_hora ?? "");
  return String(slotInfo?.preco_hora ?? "");
}

function extrairListaReservas(reserva) {
  if (!reserva) return [];
  if (Array.isArray(reserva.todasReservas)) return reserva.todasReservas;
  if (reserva.id) return [reserva];
  return [];
}

const DetalhesReservaModalDashboard = ({
  aberto,
  onFechar,
  reserva,
  onCancelado,
  onCriada,
  onAtualizado,
}) => {
  const containerRef = useFocusTrap(aberto, onFechar);
  const { criar, cancelar, loading } = useGestorReservas();

  const [erro, setErro] = useState("");
  const [modoNova, setModoNova] = useState(false);
  const [nome, setNome] = useState("");
  const [cpf, setCpf] = useState("");
  const [phone, setPhone] = useState("");
  const [valor, setValor] = useState("");
  const [confirmacaoAberta, setConfirmacaoAberta] = useState(false);
  const [itemParaConfirmar, setItemParaConfirmar] = useState(null);

  const listaReservas = useMemo(() => extrairListaReservas(reserva), [reserva]);
  const isNovaReserva = Boolean(
    reserva && (reserva.isNovaReserva || (!reserva.id && listaReservas.length === 0))
  );
  const mostrarFormulario = isNovaReserva || modoNova;
  const slotInfo = reserva?.slotInfo || null;
  const infoSlot = isNovaReserva ? reserva : slotInfo;

  useEffect(() => {
    if (!aberto) return;

    setModoNova(false);
    setNome("");
    setCpf("");
    setPhone("");
    setValor(normalizarValorInicial(reserva, isNovaReserva, slotInfo));
    setErro("");
    setConfirmacaoAberta(false);
    setItemParaConfirmar(null);
  }, [aberto, reserva, isNovaReserva, slotInfo]);

  if (!aberto || !reserva) return null;

  const notificarAtualizacao = () => {
    if (typeof onCancelado === "function") onCancelado();
    if (typeof onCriada === "function") onCriada();
    if (typeof onAtualizado === "function") onAtualizado();
  };

  const nomeQuadra = resolverNomeQuadra(infoSlot?.quadra);

  const solicitarCancelamento = (item) => {
    setItemParaConfirmar({
      id: item.id,
      tipoQuadra: resolverNomeQuadra(item.quadra),
      data: item.data,
      hora: item.hora,
      valor: Number(item.preco_total || item.valor || 0),
    });
    setConfirmacaoAberta(true);
  };

  const executarCancelamento = async () => {
    if (!itemParaConfirmar?.id) return;

    setConfirmacaoAberta(false);

    try {
      setErro("");
      await cancelar(itemParaConfirmar.id);
      if (typeof onCancelado === "function") onCancelado();
      if (typeof onAtualizado === "function") onAtualizado();
      onFechar();
    } catch (error) {
      console.error("[CANCELAR RESERVA] Erro:", error);
      setErro(error?.response?.data?.error || "Erro ao cancelar reserva.");
    } finally {
      setItemParaConfirmar(null);
    }
  };

  const handleCriarReserva = async () => {
    const info = isNovaReserva ? reserva : slotInfo;

    if (!info?.quadra_id || !info?.data || !info?.hora) {
      setErro("Não foi possível identificar a quadra, data ou horário.");
      return;
    }

    if (!cpf || !nome) {
      setErro("Informe pelo menos CPF e nome do cliente.");
      return;
    }

    try {
      setErro("");

      const body = {
        quadraId: info.quadra_id,
        data: info.data,
        hora: info.hora,
        nome: nome.trim(),
        cpf: String(cpf).replace(/\D/g, ""),
        phone: String(phone || "").replace(/\D/g, ""),
      };

      if (valor !== "") {
        body.valor = Number(valor);
      }

      await criar(body);

      if (typeof onCriada === "function") onCriada();
      if (typeof onAtualizado === "function") onAtualizado();

      onFechar();
    } catch (error) {
      console.error("[CRIAR RESERVA] Erro:", error);
      setErro(error?.response?.data?.error || "Erro ao criar reserva.");
    }
  };

  const titulo = mostrarFormulario
    ? "Nova Reserva"
    : `Reservas do horário (${listaReservas.length})`;

  return (
    <>
      <div
        className="dash-modal-overlay"
        onClick={(e) => {
          if (e.target === e.currentTarget) onFechar();
        }}
      >
        <div
          ref={containerRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby="detalhes-dashboard-modal-titulo"
          tabIndex="-1"
          className="dash-modal dash-modal--md"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="dash-modal-header">
            <div className="dash-modal-header-left">
              {modoNova && !isNovaReserva && (
                <button
                  type="button"
                  className="dash-modal-back"
                  aria-label="Voltar"
                  onClick={() => {
                    setModoNova(false);
                    setErro("");
                  }}
                >
                  ←
                </button>
              )}
              <h3 id="detalhes-dashboard-modal-titulo" className="dash-modal-title">
                {titulo}
              </h3>
            </div>

            <button
              type="button"
              onClick={onFechar}
              className="dash-modal-close"
              aria-label="Fechar modal"
            >
              ×
            </button>
          </div>

          <ErrorMessage mensagem={erro} onDismiss={() => setErro("")} />

          {mostrarFormulario ? (
            <div className="dash-fields">
              <div className="dash-nova-reserva-info">
                <div>
                  <div className="dash-field-label">Quadra</div>
                  <div className="dash-field-value">{nomeQuadra}</div>
                </div>
                <div>
                  <div className="dash-field-label">Data e Horário</div>
                  <div className="dash-field-value">
                    {formatarDataBR(infoSlot?.data)} às {formatarHoraStr(infoSlot?.hora)}
                  </div>
                </div>
              </div>

              <div>
                <label
                  className="dash-field-label"
                  style={{ marginBottom: 6, display: "block" }}
                >
                  Nome do Cliente *
                </label>
                <input
                  type="text"
                  className="dash-form-input"
                  value={nome}
                  onChange={(e) => setNome(e.target.value)}
                  placeholder="Nome completo"
                />
              </div>

              <div>
                <label
                  className="dash-field-label"
                  style={{ marginBottom: 6, display: "block" }}
                >
                  CPF *
                </label>
                <input
                  type="text"
                  className="dash-form-input"
                  value={cpf}
                  onChange={(e) => setCpf(formatarCPFLocal(e.target.value))}
                  placeholder="000.000.000-00"
                />
              </div>

              <div>
                <label
                  className="dash-field-label"
                  style={{ marginBottom: 6, display: "block" }}
                >
                  Telefone
                </label>
                <input
                  type="text"
                  className="dash-form-input"
                  value={phone}
                  onChange={(e) => setPhone(formatarTelefoneLocal(e.target.value))}
                  placeholder="(00) 00000-0000"
                />
              </div>

              <div>
                <label
                  className="dash-field-label"
                  style={{ marginBottom: 6, display: "block" }}
                >
                  Valor
                </label>
                <input
                  type="number"
                  className="dash-form-input"
                  value={valor}
                  onChange={(e) => setValor(e.target.value)}
                  placeholder="0.00"
                  step="0.01"
                />
              </div>
            </div>
          ) : (
            <div className="dash-fields" style={{ maxHeight: "55vh", overflowY: "auto" }}>
              {listaReservas.length === 0 ? (
                <div className="dash-empty">Nenhuma reserva encontrada para este horário.</div>
              ) : (
                listaReservas.map((item, idx) => {
                  const pago = Boolean(
                    item?.pago_via_pix ||
                      item?.status === "paid" ||
                      item?.status === "pago"
                  );

                  return (
                    <div key={item.id || idx} className="dash-reserva-card">
                      <div className="dash-reserva-card-header">
                        <h4 className="dash-reserva-card-title">Reserva {idx + 1}</h4>
                        <span
                          className={`dash-status-tag ${
                            pago
                              ? "dash-status-tag--reservado"
                              : "dash-status-tag--pendente"
                          }`}
                        >
                          {pago ? "Pago" : "Pendente"}
                        </span>
                      </div>

                      <div className="dash-fields">
                        <div>
                          <div className="dash-field-label">Quadra</div>
                          <div className="dash-field-value">
                            {resolverNomeQuadra(item.quadra)}
                          </div>
                        </div>

                        <div>
                          <div className="dash-field-label">Data e Horário</div>
                          <div className="dash-field-value">
                            {formatarDataBR(item.data)} às {formatarHoraStr(item.hora)}
                          </div>
                        </div>

                        {(item.nome || item.usuario_nome || item.user_name) && (
                          <div>
                            <div className="dash-field-label">Cliente</div>
                            <div className="dash-field-value">
                              {item.nome || item.usuario_nome || item.user_name}
                            </div>
                          </div>
                        )}

                        {(item.user_cpf || item.cpf) && (
                          <div>
                            <div className="dash-field-label">CPF</div>
                            <div className="dash-field-value">
                              {formatarCPFLocal(item.user_cpf || item.cpf)}
                            </div>
                          </div>
                        )}

                        {(item.phone || item.telefone || item.clienteTelefone) && (
                          <div>
                            <div className="dash-field-label">Telefone</div>
                            <div className="dash-field-value">
                              {formatarTelefoneLocal(
                                item.phone || item.telefone || item.clienteTelefone
                              )}
                            </div>
                          </div>
                        )}

                        <div>
                          <div className="dash-field-label">Valor</div>
                          <div className="dash-field-value dash-field-value--lg">
                            {formatarMoeda(item.preco_total || item.valor || 0)}
                          </div>
                        </div>

                        {item.id ? (
                          <button
                            type="button"
                            className="dash-btn--cancel-sm"
                            onClick={() => solicitarCancelamento(item)}
                            disabled={loading}
                          >
                            {loading ? "Cancelando..." : "Cancelar Reserva"}
                          </button>
                        ) : null}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          <div className="dash-modal-actions">
            <button
              type="button"
              className="dash-btn dash-btn--secondary"
              onClick={onFechar}
            >
              Fechar
            </button>

            {mostrarFormulario ? (
              <button
                type="button"
                className="dash-btn dash-btn--primary"
                onClick={handleCriarReserva}
                disabled={loading}
              >
                {loading ? "Salvando..." : "Criar Reserva"}
              </button>
            ) : (
              <button
                type="button"
                className="dash-btn dash-btn--primary"
                onClick={() => {
                  setModoNova(true);
                  setValor(String(slotInfo?.preco_hora ?? ""));
                  setErro("");
                }}
              >
                + Adicionar Reserva
              </button>
            )}
          </div>
        </div>
      </div>

      <ConfirmacaoModal
        aberto={confirmacaoAberta}
        reserva={itemParaConfirmar}
        onFechar={() => {
          setConfirmacaoAberta(false);
          setItemParaConfirmar(null);
        }}
        onConfirmar={executarCancelamento}
      />
    </>
  );
};

const reservaShape = PropTypes.shape({
  id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  isNovaReserva: PropTypes.bool,
  data: PropTypes.string,
  hora: PropTypes.string,
  hora_fim: PropTypes.string,
  quadra: PropTypes.oneOfType([PropTypes.object, PropTypes.string]),
  quadra_id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  nome: PropTypes.string,
  usuario_nome: PropTypes.string,
  user_name: PropTypes.string,
  user_cpf: PropTypes.string,
  cpf: PropTypes.string,
  phone: PropTypes.string,
  telefone: PropTypes.string,
  clienteTelefone: PropTypes.string,
  pago_via_pix: PropTypes.bool,
  status: PropTypes.string,
  preco_total: PropTypes.number,
  valor: PropTypes.number,
  preco_hora: PropTypes.number,
  todasReservas: PropTypes.array,
  slotInfo: PropTypes.object,
});

DetalhesReservaModalDashboard.propTypes = {
  aberto: PropTypes.bool.isRequired,
  onFechar: PropTypes.func.isRequired,
  reserva: reservaShape,
  onCancelado: PropTypes.func,
  onCriada: PropTypes.func,
  onAtualizado: PropTypes.func,
};

export default DetalhesReservaModalDashboard;