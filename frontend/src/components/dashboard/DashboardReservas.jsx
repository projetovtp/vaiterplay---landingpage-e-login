import React, { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import DetalhesReservaModalDashboard from "../modals/DetalhesReservaModalDashboard";
import SlotCard from "../ui/SlotCard";
import { formatarDataBR, formatarNomeQuadra } from "../../utils/formatters";

const STATUS_RESERVADO = new Set(["RESERVADO", "RESERVADA"]);
const STATUS_DISPONIVEL = new Set(["DISPONIVEL", "LIVRE"]);

function normalizarHora(hora) {
  return String(hora || "").slice(0, 5);
}

function obterNomeCliente(reserva) {
  return (
    reserva?.nome ||
    reserva?.usuario_nome ||
    reserva?.user_name ||
    reserva?.cliente_nome ||
    reserva?.cliente?.nome ||
    "Cliente"
  );
}

function montarReservaParaNovoAgendamento({ grupo, slotAgregado, dataSelecionada }) {
  const primeiraQuadra = grupo?.quadrasGrupo?.[0] || null;

  if (!primeiraQuadra) return null;

  return {
    isNovaReserva: true,
    quadra_id: primeiraQuadra.id,
    data: dataSelecionada,
    hora: slotAgregado?.hora,
    hora_fim: slotAgregado?.hora_fim,
    preco_hora: Number(slotAgregado?.preco_hora || 0),
    quadra: primeiraQuadra,
    grupoQuadras: (grupo?.totalQuadras || 0) > 1 ? grupo.quadrasGrupo : null,
    slotInfo: {
      quadra_id: primeiraQuadra.id,
      quadra: primeiraQuadra,
      data: dataSelecionada,
      hora: slotAgregado?.hora,
      hora_fim: slotAgregado?.hora_fim,
      preco_hora: Number(slotAgregado?.preco_hora || 0),
    },
  };
}

function montarReservaExistente({ grupo, slotAgregado, quadras, dataSelecionada }) {
  const reservas = Array.isArray(slotAgregado?.reservas) ? slotAgregado.reservas : [];
  if (reservas.length === 0) return null;

  const primeiraQuadra = grupo?.quadrasGrupo?.[0] || null;

  const completas = reservas.map((reserva) => {
    const quadraRelacionada =
      quadras.find((q) => String(q.id) === String(reserva?.quadra_id || reserva?.quadra?.id)) ||
      reserva?.quadra ||
      primeiraQuadra ||
      null;

    return {
      ...reserva,
      quadra: quadraRelacionada,
      quadra_id: reserva?.quadra_id || quadraRelacionada?.id,
      data: reserva?.data || dataSelecionada,
      hora: reserva?.hora || slotAgregado?.hora,
      hora_fim: reserva?.hora_fim || slotAgregado?.hora_fim,
      nome: obterNomeCliente(reserva),
    };
  });

  return {
    ...completas[0],
    todasReservas: completas,
    slotInfo: {
      quadra_id: primeiraQuadra?.id,
      quadra: primeiraQuadra,
      data: dataSelecionada,
      hora: slotAgregado?.hora,
      hora_fim: slotAgregado?.hora_fim,
      preco_hora: Number(slotAgregado?.preco_hora || 0),
    },
  };
}

const DashboardReservas = ({
  dataSelecionada,
  onDataChange,
  quadraSelecionadaId,
  onQuadraChange,
  gruposComSlots,
  carregandoReservas,
  quadras,
  onReservaChanged,
}) => {
  const navigate = useNavigate();
  const [modalAberto, setModalAberto] = useState(false);
  const [reservaSelecionada, setReservaSelecionada] = useState(null);

  const opcoesQuadra = useMemo(() => {
    const vistos = new Set();

    return (Array.isArray(quadras) ? quadras : [])
      .filter(Boolean)
      .map((quadra) => ({
        id: quadra.id,
        nome: formatarNomeQuadra(quadra),
      }))
      .filter((item) => {
        const chave = `${item.id}`;
        if (!item.id || vistos.has(chave)) return false;
        vistos.add(chave);
        return true;
      })
      .sort((a, b) => String(a.nome).localeCompare(String(b.nome), "pt-BR"));
  }, [quadras]);

  function fecharModal() {
    setModalAberto(false);
    setReservaSelecionada(null);
  }

  function handleSlotClick(statusRecebido, slotAgregado, grupo) {
    const status = String(statusRecebido || "").toUpperCase();

    if (STATUS_DISPONIVEL.has(status)) {
      const payload = montarReservaParaNovoAgendamento({
        grupo,
        slotAgregado,
        dataSelecionada,
      });

      if (!payload) return;
      setReservaSelecionada(payload);
      setModalAberto(true);
      return;
    }

    if (STATUS_RESERVADO.has(status)) {
      const payload = montarReservaExistente({
        grupo,
        slotAgregado,
        quadras: Array.isArray(quadras) ? quadras : [],
        dataSelecionada,
      });

      if (!payload) return;
      setReservaSelecionada(payload);
      setModalAberto(true);
    }
  }

  return (
    <>
      <div className="card dash-reservas">
        <div className="dash-reservas-header">
          <h3>Reservas</h3>
          <button className="dash-btn-sm" onClick={() => navigate("/gestor/reservas")}>
            Ver todas
          </button>
        </div>

        <div className="dash-filters">
          <div className="dash-filter-group">
            <label className="dash-filter-label">Data</label>
            <input
              type="date"
              className="dash-filter-input"
              value={dataSelecionada || ""}
              onChange={(e) => onDataChange?.(e.target.value)}
            />
          </div>

          <div className="dash-filter-group">
            <label className="dash-filter-label">Quadra</label>
            <select
              className="dash-filter-select"
              value={quadraSelecionadaId || ""}
              onChange={(e) => onQuadraChange?.(e.target.value)}
            >
              <option value="">Todas as quadras</option>
              {opcoesQuadra.map((quadra) => (
                <option key={quadra.id} value={quadra.id}>
                  {quadra.nome}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="dash-date-label">{formatarDataBR(dataSelecionada)}</div>

        <div className="dash-reservas-scroll">
          {carregandoReservas ? (
            <div className="dash-empty">Carregando...</div>
          ) : !Array.isArray(gruposComSlots) || gruposComSlots.length === 0 ? (
            <div className="dash-empty">Nenhum horário disponível</div>
          ) : (
            <div className="dash-slot-groups">
              {gruposComSlots.map((grupo) => (
                <div key={grupo.nomeGrupo} className="dash-slot-group">
                  <div>
                    <h4 className="dash-slot-group-title">{grupo.nomeGrupo}</h4>
                    {Number(grupo.totalQuadras || 0) > 1 && (
                      <p className="dash-slot-group-count">{grupo.totalQuadras} quadras</p>
                    )}
                  </div>

                  <div className="dash-slot-list">
                    {(Array.isArray(grupo.slotsAgregados) ? grupo.slotsAgregados : [])
                      .slice()
                      .sort((a, b) => normalizarHora(a?.hora).localeCompare(normalizarHora(b?.hora)))
                      .map((slot, index) => (
                        <SlotCard
                          key={`${grupo.nomeGrupo}-${slot?.hora || index}`}
                          slotAgregado={slot}
                          totalQuadras={grupo.totalQuadras}
                          onSlotClick={(status, slotAtual) => handleSlotClick(status, slotAtual, grupo)}
                        />
                      ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {modalAberto && reservaSelecionada && (
        <DetalhesReservaModalDashboard
          aberto={modalAberto}
          onFechar={fecharModal}
          reserva={reservaSelecionada}
          onCancelado={onReservaChanged}
          onCriada={onReservaChanged}
          onAtualizado={onReservaChanged}
        />
      )}
    </>
  );
};

export default DashboardReservas;
