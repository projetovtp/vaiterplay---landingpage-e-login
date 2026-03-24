import React, { useEffect, useMemo, useState, useCallback } from "react";
import { useGestorReservas, useGestorQuadras, useGestorAgenda } from "../../hooks/api";
import { ErrorMessage, LoadingSpinner, EmptyState } from "../../components/ui";

const DIAS_SEMANA = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

const formatarDataBR = (isoDate) => {
  if (!isoDate) return "";
  const [ano, mes, dia] = String(isoDate).split("-");
  if (!ano || !mes || !dia) return isoDate;
  return `${dia}/${mes}/${ano}`;
};

const formatarMoeda = (valor) => {
  if (!valor && valor !== 0) return "R$ 0,00";
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(Number(valor) || 0);
};

const formatarCPF = (cpf) => {
  if (!cpf) return "";
  const cpfLimpo = String(cpf).replace(/\D/g, "");
  if (cpfLimpo.length !== 11) return cpf;
  return cpfLimpo.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4");
};

const formatarTelefone = (telefone) => {
  if (!telefone) return "";
  const telLimpo = String(telefone).replace(/\D/g, "");
  if (telLimpo.length === 11) {
    return telLimpo.replace(/(\d{2})(\d{5})(\d{4})/, "($1) $2-$3");
  }
  if (telLimpo.length === 10) {
    return telLimpo.replace(/(\d{2})(\d{4})(\d{4})/, "($1) $2-$3");
  }
  return telefone;
};

const getNomeDiaSemana = (dataISO) => {
  const data = new Date(`${dataISO}T12:00:00`);
  return DIAS_SEMANA[data.getDay()] || "";
};

const getNomeMes = (mes) => {
  const meses = [
    "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
    "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro",
  ];
  return meses[mes] || "";
};

const dataISOHojeLocal = () => {
  const hoje = new Date();
  const yyyy = hoje.getFullYear();
  const mm = String(hoje.getMonth() + 1).padStart(2, "0");
  const dd = String(hoje.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
};

const adicionarDiasISO = (dataISO, dias) => {
  const data = new Date(`${dataISO}T12:00:00`);
  data.setDate(data.getDate() + dias);
  return data.toISOString().slice(0, 10);
};

const obterInicioSemanaISO = (dataISO) => {
  const data = new Date(`${dataISO}T12:00:00`);
  data.setDate(data.getDate() - data.getDay());
  return data.toISOString().slice(0, 10);
};

const obterFimSemanaISO = (dataISO) => {
  const inicio = new Date(`${obterInicioSemanaISO(dataISO)}T12:00:00`);
  inicio.setDate(inicio.getDate() + 6);
  return inicio.toISOString().slice(0, 10);
};

const obterInicioMesISO = (data) => {
  const d = new Date(data.getFullYear(), data.getMonth(), 1, 12, 0, 0, 0);
  return d.toISOString().slice(0, 10);
};

const obterFimMesISO = (data) => {
  const d = new Date(data.getFullYear(), data.getMonth() + 1, 0, 12, 0, 0, 0);
  return d.toISOString().slice(0, 10);
};

const normalizarHoraHHMM = (valor) => {
  if (!valor) return "";
  const match = String(valor).trim().match(/^(\d{2}):(\d{2})(?::\d{2})?$/);
  if (!match) return String(valor).slice(0, 5);
  return `${match[1]}:${match[2]}`;
};

const horaParaMinutos = (valor) => {
  const hhmm = normalizarHoraHHMM(valor);
  if (!hhmm) return null;
  const [hh, mm] = hhmm.split(":").map(Number);
  if (Number.isNaN(hh) || Number.isNaN(mm)) return null;
  return hh * 60 + mm;
};

const extrairModalidades = (quadra) => {
  if (Array.isArray(quadra?.modalidades) && quadra.modalidades.length > 0) {
    return quadra.modalidades.map((item) => String(item || "").trim()).filter(Boolean);
  }
  if (quadra?.modalidade) {
    return [String(quadra.modalidade).trim()].filter(Boolean);
  }
  return [];
};

const extrairNomeQuadra = (quadra) => {
  if (!quadra) return "Quadra não encontrada";
  if (quadra.nome) return quadra.nome;
  if (quadra.apelido) return quadra.apelido;

  const tipo = quadra.tipo || quadra.estrutura || "Quadra";
  const modalidades = extrairModalidades(quadra);
  if (modalidades.length > 0) {
    return `${tipo} - ${modalidades.join(" / ")}`;
  }
  return tipo;
};

const obterQuantidadeQuadras = (quadra) => {
  return Number(quadra?.quantidadeQuadras || quadra?.quantidade_quadras || 1) || 1;
};

const isReservaCancelada = (status) => {
  const st = String(status || "").trim().toLowerCase();
  return ["cancelled", "canceled", "cancelado", "cancelada"].includes(st);
};

const obterStatusPagamento = (reserva) => {
  const statusPagamento = String(reserva?.status_pagamento || "").trim().toUpperCase();
  if (statusPagamento === "PAGO") return "PAGO";
  if (statusPagamento === "PENDENTE") return "PENDENTE";
  if (reserva?.pago_via_pix === true) return "PAGO";

  const statusReserva = String(reserva?.status || "").trim().toLowerCase();
  if (["paid", "pago"].includes(statusReserva)) return "PAGO";
  return "PENDENTE";
};

const CampoReserva = ({ label, children }) => (
  <div>
    <label className="rv-modal-field-label">{label}</label>
    <div className="rv-modal-field-value">{children}</div>
  </div>
);

const DadosCliente = ({ reserva }) => {
  const nome = reserva?.usuario_nome || reserva?.nome || reserva?.nome_cliente;

  return (
    <div>
      <label className="rv-modal-field-label">Dados do Cliente</label>
      <div style={{ marginTop: 6, display: "flex", flexDirection: "column", gap: 6 }}>
        {nome ? (
          <div className="rv-client-row">
            <span className="rv-client-row-label">Nome: </span>
            <span className="rv-client-row-value">{nome}</span>
          </div>
        ) : null}

        {reserva?.user_cpf ? (
          <div className="rv-client-row">
            <span className="rv-client-row-label">CPF: </span>
            <span className="rv-client-row-value">{formatarCPF(reserva.user_cpf)}</span>
          </div>
        ) : null}

        {reserva?.phone ? (
          <div className="rv-client-row">
            <span className="rv-client-row-label">Telefone: </span>
            <span className="rv-client-row-value">{formatarTelefone(reserva.phone)}</span>
          </div>
        ) : null}
      </div>
    </div>
  );
};

const ReservaCard = ({ reserva, index, onCancelar, cancelando }) => {
  const statusPg = obterStatusPagamento(reserva);
  const nomeQuadra = extrairNomeQuadra(reserva?.quadra);

  return (
    <div className="rv-reserva-item">
      <div className="rv-reserva-item-header">
        <h4 className="rv-reserva-item-title">Reserva {index + 1}</h4>
        <span className={`rv-modal-status rv-modal-status--${statusPg === "PAGO" ? "reservado" : "pendente"}`}>
          {statusPg === "PAGO" ? "Reservado" : "Pendente"}
        </span>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <CampoReserva label="Quadra">{nomeQuadra}</CampoReserva>
        <CampoReserva label="Data e Horário">
          {formatarDataBR(reserva.data)} às {normalizarHoraHHMM(reserva.hora)}
        </CampoReserva>
        <DadosCliente reserva={reserva} />
        <CampoReserva label="Valor">
          <span className="rv-modal-field-value--lg">{formatarMoeda(reserva.preco_total || 0)}</span>
        </CampoReserva>

        <button
          type="button"
          className="dash-btn--cancel-sm"
          onClick={() => onCancelar(reserva.id)}
          disabled={cancelando}
        >
          {cancelando ? "Cancelando..." : "Cancelar Reserva"}
        </button>
      </div>
    </div>
  );
};

const DetalhesReservaModal = ({ aberto, onFechar, reserva, reservas, onCancelado, onCriada }) => {
  const { cancelar: cancelarReserva, criar: criarReserva } = useGestorReservas();
  const [cancelando, setCancelando] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const [nome, setNome] = useState("");
  const [cpf, setCpf] = useState("");
  const [phone, setPhone] = useState("");
  const [valor, setValor] = useState("");

  const reservasDoSlot = reserva?.todasReservas || reservas || [];
  const listaReservas = reservasDoSlot.length > 0 ? reservasDoSlot : (reserva ? [reserva] : []);
  const reservaAtual = listaReservas[0] || reserva;
  const temMultiplasReservas = listaReservas.length > 1;
  const isNovaReserva = Boolean(reservaAtual && !reservaAtual.id);

  useEffect(() => {
    if (!aberto || !isNovaReserva) return;
    setValor(reservaAtual?.preco_hora ? String(reservaAtual.preco_hora) : "");
    setNome("");
    setCpf("");
    setPhone("");
    setErro("");
  }, [aberto, isNovaReserva, reservaAtual]);

  if (!aberto || !reservaAtual) return null;

  const handleCancelar = async (reservaId) => {
    if (!window.confirm("Tem certeza que deseja cancelar esta reserva?")) return;
    try {
      setCancelando(true);
      setErro("");
      await cancelarReserva(reservaId);
      onCancelado?.();
      onFechar();
    } catch (error) {
      console.error("[CANCELAR RESERVA] Erro:", error);
      setErro(error?.response?.data?.error || "Erro ao cancelar reserva.");
    } finally {
      setCancelando(false);
    }
  };

  const handleCriarReserva = async () => {
    try {
      setSalvando(true);
      setErro("");

      if (!cpf || !nome) {
        setErro("Informe pelo menos CPF e nome do cliente.");
        return;
      }

      const body = {
        quadraId: reservaAtual.quadra_id,
        data: reservaAtual.data,
        hora: normalizarHoraHHMM(reservaAtual.hora),
        nome,
        cpf,
        phone,
      };

      if (valor !== "") {
        body.valor = Number(valor);
      }

      await criarReserva(body);
      onCriada?.();
      onFechar();
    } catch (error) {
      console.error("[CRIAR RESERVA] Erro:", error);
      setErro(error?.response?.data?.error || "Erro ao criar reserva.");
    } finally {
      setSalvando(false);
    }
  };

  const statusPagamento = obterStatusPagamento(reservaAtual);
  const nomeQuadra = extrairNomeQuadra(reservaAtual.quadra);

  const tituloModal = isNovaReserva
    ? "Nova Reserva"
    : temMultiplasReservas
      ? `Detalhe das reservas (${listaReservas.length})`
      : "Detalhes da Reserva";

  return (
    <div className="vt-modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) onFechar(); }}>
      <div className="vt-modal" style={{ maxWidth: temMultiplasReservas ? 700 : 500 }} onClick={(e) => e.stopPropagation()}>
        <div className="vt-modal-header">
          <h3 className="dash-modal-title">{tituloModal}</h3>
          <button type="button" className="vt-modal-close" onClick={onFechar}>×</button>
        </div>

        <div className="vt-modal-body" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <ErrorMessage mensagem={erro} onDismiss={() => setErro("")} />

          {temMultiplasReservas && !isNovaReserva ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 16, maxHeight: "60vh", overflowY: "auto" }}>
              {listaReservas.map((reservaItem, index) => (
                <ReservaCard
                  key={reservaItem.id || index}
                  reserva={reservaItem}
                  index={index}
                  onCancelar={handleCancelar}
                  cancelando={cancelando}
                />
              ))}
            </div>
          ) : (
            <>
              <CampoReserva label="Quadra">{nomeQuadra}</CampoReserva>
              <CampoReserva label="Data e Horário">
                {formatarDataBR(reservaAtual.data)} às {normalizarHoraHHMM(reservaAtual.hora)}
              </CampoReserva>

              {!isNovaReserva ? (
                <>
                  <DadosCliente reserva={reservaAtual} />
                  <div style={{ display: "flex", gap: 24 }}>
                    <div style={{ flex: 1 }}>
                      <CampoReserva label="Valor">
                        <span className="rv-modal-field-value--lg">{formatarMoeda(reservaAtual.preco_total || 0)}</span>
                      </CampoReserva>
                    </div>
                    <div style={{ flex: 1 }}>
                      <label className="rv-modal-field-label">Status do Pagamento</label>
                      <div style={{ marginTop: 4 }}>
                        <span className={`rv-modal-status rv-modal-status--${statusPagamento === "PAGO" ? "reservado" : "pendente"}`}>
                          {statusPagamento === "PAGO" ? "Reservado" : "Pendente"}
                        </span>
                      </div>
                    </div>
                  </div>
                </>
              ) : (
                <>
                  <div className="form-field">
                    <label>Nome do Cliente *</label>
                    <input type="text" value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Nome completo" />
                  </div>
                  <div className="form-field">
                    <label>CPF *</label>
                    <input type="text" value={cpf} onChange={(e) => setCpf(e.target.value)} placeholder="000.000.000-00" />
                  </div>
                  <div className="form-field">
                    <label>Telefone</label>
                    <input type="text" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="(00) 00000-0000" />
                  </div>
                  <div className="form-field">
                    <label>Valor</label>
                    <input type="number" value={valor} onChange={(e) => setValor(e.target.value)} placeholder="0.00" step="0.01" />
                  </div>
                </>
              )}
            </>
          )}
        </div>

        <div className="dash-modal-actions">
          <button type="button" className="dash-btn dash-btn--secondary" onClick={onFechar}>Fechar</button>
          {!isNovaReserva && !temMultiplasReservas ? (
            <button type="button" className="dash-btn dash-btn--danger" onClick={() => handleCancelar(reservaAtual.id)} disabled={cancelando}>
              {cancelando ? "Cancelando..." : "Cancelar Reserva"}
            </button>
          ) : null}
          {isNovaReserva ? (
            <button type="button" className="dash-btn dash-btn--primary" onClick={handleCriarReserva} disabled={salvando}>
              {salvando ? "Salvando..." : "Criar Reserva"}
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
};

const SlotCard = ({ slotAgregado, totalQuadras, onClickDisponivel, onClickReservado }) => {
  const pagas = slotAgregado.reservadasPagas || 0;
  const pendentes = slotAgregado.reservadasPendentes || 0;
  const disponiveis = slotAgregado.disponiveis || 0;
  const totalReservadas = pagas + pendentes;
  const isBloqueado = slotAgregado.bloqueadas > 0 && totalReservadas === 0;

  let status = "DISPONIVEL";
  if (isBloqueado) status = "BLOQUEADO";
  else if (totalReservadas > 0) status = "RESERVADO";

  const handleClick = () => {
    if (isBloqueado) return;
    if (status === "DISPONIVEL") {
      onClickDisponivel(slotAgregado.hora, slotAgregado.preco_hora);
    } else if (status === "RESERVADO") {
      onClickReservado(slotAgregado.hora, slotAgregado.reservas || []);
    }
  };

  let cardClass = "dash-slot-card";
  if (isBloqueado) cardClass += " dash-slot-card--bloqueado";
  else if (totalReservadas > 0 && disponiveis === 0) cardClass += " dash-slot-card--ocupado";
  else if (totalReservadas > 0) cardClass += " dash-slot-card--misto";

  return (
    <div className={cardClass} onClick={handleClick}>
      <div className="dash-slot-card-hora">{slotAgregado.hora} - {slotAgregado.hora_fim}</div>
      {isBloqueado ? (
        <div className="dash-slot-card-status-text">Bloqueado</div>
      ) : (
        <>
          <div className="dash-slot-card-disp">
            {totalQuadras > 1
              ? `${disponiveis} de ${totalQuadras} disponíveis`
              : disponiveis > 0 ? "Disponível" : "Sem vagas"}
          </div>
          {pagas > 0 ? (
            <div className="dash-slot-card-row dash-slot-card-row--pago">
              <span className="dash-slot-card-dot dash-slot-card-dot--pago" />
              <span>{pagas} pago{pagas > 1 ? "s" : ""}</span>
            </div>
          ) : null}
          {pendentes > 0 ? (
            <div className="dash-slot-card-row dash-slot-card-row--pendente">
              <span className="dash-slot-card-dot dash-slot-card-dot--pendente" />
              <span>{pendentes} pendente{pendentes > 1 ? "s" : ""}</span>
            </div>
          ) : null}
          {slotAgregado.preco_hora > 0 ? (
            <div className="dash-slot-card-preco">{formatarMoeda(slotAgregado.preco_hora)}</div>
          ) : null}
        </>
      )}
    </div>
  );
};

const GrupoQuadras = ({ quadra, slotsAgregados, dataISO, onAbrirModal }) => {
  const totalQuadras = obterQuantidadeQuadras(quadra);

  const handleClickDisponivel = (horaSlot, precoHora) => {
    onAbrirModal({
      quadra_id: quadra.id,
      data: dataISO,
      hora: horaSlot,
      preco_hora: precoHora || 0,
      quadra,
    });
  };

  const handleClickReservado = (horaSlot, reservasSlot) => {
    if (!reservasSlot || reservasSlot.length === 0) return;
    const reservasCompletas = reservasSlot.map((res) => ({
      ...res,
      quadra,
      data: res.data || dataISO,
      hora: normalizarHoraHHMM(res.hora || horaSlot),
      nome: res.nome || res.usuario_nome || res.nome_cliente || "Cliente",
    }));

    onAbrirModal({
      ...reservasCompletas[0],
      todasReservas: reservasCompletas,
    });
  };

  return (
    <div className="rv-group">
      <h4 className="rv-group-title">{extrairNomeQuadra(quadra)}</h4>
      {totalQuadras > 1 ? <p className="rv-group-count">{totalQuadras} quadras iguais</p> : null}

      {slotsAgregados.length === 0 ? (
        <div className="rv-slot-empty">Nenhum horário disponível para esta data.</div>
      ) : (
        <div className="rv-slots">
          {slotsAgregados.map((slotAgregado) => (
            <SlotCard
              key={`${quadra.id}-${slotAgregado.hora}`}
              slotAgregado={slotAgregado}
              totalQuadras={totalQuadras}
              onClickDisponivel={handleClickDisponivel}
              onClickReservado={handleClickReservado}
            />
          ))}
        </div>
      )}
    </div>
  );
};

const GestorReservasPage = () => {
  const { listar: listarReservasApi } = useGestorReservas();
  const { listar: listarQuadrasApi } = useGestorQuadras();
  const { listarRegras, listarBloqueios } = useGestorAgenda();

  const [reservas, setReservas] = useState([]);
  const [quadras, setQuadras] = useState([]);
  const [regrasHorarios, setRegrasHorarios] = useState([]);
  const [bloqueios, setBloqueios] = useState([]);
  const [carregando, setCarregando] = useState(false);
  const [carregandoEstrutura, setCarregandoEstrutura] = useState(false);
  const [erro, setErro] = useState("");

  const [modoVisualizacao, setModoVisualizacao] = useState("dia");
  const [dataSelecionada, setDataSelecionada] = useState(dataISOHojeLocal());
  const [mesAtual, setMesAtual] = useState(() => {
    const hoje = new Date();
    return new Date(hoje.getFullYear(), hoje.getMonth(), 1);
  });
  const [diaClicado, setDiaClicado] = useState(null);

  const [modalAberto, setModalAberto] = useState(false);
  const [reservaSelecionada, setReservaSelecionada] = useState(null);

  const periodoAtual = useMemo(() => {
    if (modoVisualizacao === "dia") {
      return { data: dataSelecionada, dataInicio: dataSelecionada, dataFim: dataSelecionada };
    }
    if (modoVisualizacao === "semana") {
      const dataBase = diaClicado || dataSelecionada;
      return {
        dataInicio: obterInicioSemanaISO(dataBase),
        dataFim: obterFimSemanaISO(dataBase),
      };
    }
    return {
      dataInicio: obterInicioMesISO(mesAtual),
      dataFim: obterFimMesISO(mesAtual),
    };
  }, [modoVisualizacao, dataSelecionada, diaClicado, mesAtual]);

  const carregarEstrutura = useCallback(async () => {
    try {
      setCarregandoEstrutura(true);
      const dataQuadras = await listarQuadrasApi();
      const quadrasData = Array.isArray(dataQuadras) ? dataQuadras : dataQuadras?.quadras || [];
      setQuadras(quadrasData);

      const todasRegras = [];
      const todosBloqueios = [];

      for (const quadra of quadrasData) {
        try {
          const dataRegras = await listarRegras({ quadraId: quadra.id });
          const regras = Array.isArray(dataRegras) ? dataRegras : dataRegras?.regras || [];
          regras.forEach((regra) => todasRegras.push({ ...regra, quadra_id: regra.quadra_id || regra.id_quadra || quadra.id }));
        } catch (_) {}

        try {
          const dataBloqueios = await listarBloqueios({ quadraId: quadra.id });
          const listaBloqueios = Array.isArray(dataBloqueios) ? dataBloqueios : dataBloqueios?.bloqueios || [];
          listaBloqueios.forEach((bloqueio) => todosBloqueios.push({ ...bloqueio, quadra_id: bloqueio.quadra_id || quadra.id }));
        } catch (_) {}
      }

      setRegrasHorarios(todasRegras);
      setBloqueios(todosBloqueios);
    } catch (error) {
      console.error("[RESERVAS] Erro ao carregar quadras/regras:", error);
      setErro(error?.response?.data?.error || "Erro ao carregar estrutura de reservas.");
    } finally {
      setCarregandoEstrutura(false);
    }
  }, [listarQuadrasApi, listarRegras, listarBloqueios]);

  const carregarReservas = useCallback(async (params) => {
    try {
      setCarregando(true);
      setErro("");
      const dados = await listarReservasApi(params);
      setReservas(dados?.reservas || []);
      if (Array.isArray(dados?.quadras) && dados.quadras.length > 0) {
        setQuadras(dados.quadras);
      }
    } catch (error) {
      console.error("[RESERVAS] Erro ao carregar reservas:", error);
      setErro(error?.response?.data?.error || "Erro ao carregar reservas.");
    } finally {
      setCarregando(false);
    }
  }, [listarReservasApi]);

  useEffect(() => {
    carregarEstrutura();
  }, [carregarEstrutura]);

  useEffect(() => {
    carregarReservas(periodoAtual);
  }, [carregarReservas, periodoAtual]);

  const regrasPorQuadra = useMemo(() => {
    const mapa = new Map();
    for (const regra of regrasHorarios) {
      const id = regra.quadra_id || regra.id_quadra;
      if (!id) continue;
      if (!mapa.has(id)) mapa.set(id, []);
      mapa.get(id).push(regra);
    }
    return mapa;
  }, [regrasHorarios]);

  const bloqueiosPorQuadra = useMemo(() => {
    const mapa = new Map();
    for (const bloqueio of bloqueios) {
      const id = bloqueio.quadra_id;
      if (!id) continue;
      if (!mapa.has(id)) mapa.set(id, []);
      mapa.get(id).push(bloqueio);
    }
    return mapa;
  }, [bloqueios]);

  const dataTemRegras = useCallback((dataISO) => {
    if (!dataISO || quadras.length === 0) return false;
    const data = new Date(`${dataISO}T12:00:00`);
    const diaSemana = data.getDay();
    return quadras.some((quadra) => {
      const regrasQuadra = regrasPorQuadra.get(quadra.id) || [];
      return regrasQuadra.some((regra) => Number(regra.dia_semana ?? regra.dia_da_semana) === diaSemana);
    });
  }, [quadras, regrasPorQuadra]);

  const reservasPorData = useMemo(() => {
    const mapa = new Map();
    for (const reserva of reservas) {
      const data = String(reserva.data || "").slice(0, 10);
      if (!data) continue;
      if (!mapa.has(data)) mapa.set(data, []);
      mapa.get(data).push(reserva);
    }
    return mapa;
  }, [reservas]);

  const gerarSlotsDaQuadra = useCallback((quadra, dataISO) => {
    const data = new Date(`${dataISO}T12:00:00`);
    const diaSemana = data.getDay();
    const quantidadeQuadras = obterQuantidadeQuadras(quadra);
    const regrasQuadra = (regrasPorQuadra.get(quadra.id) || [])
      .filter((regra) => Number(regra.dia_semana ?? regra.dia_da_semana) === diaSemana)
      .sort((a, b) => normalizarHoraHHMM(a.hora_inicio).localeCompare(normalizarHoraHHMM(b.hora_inicio)));

    const bloqueiosQuadra = (bloqueiosPorQuadra.get(quadra.id) || [])
      .filter((bloqueio) => String(bloqueio.data).slice(0, 10) === dataISO);

    const slots = [];

    for (const regra of regrasQuadra) {
      const inicioMin = horaParaMinutos(regra.hora_inicio);
      const fimMin = horaParaMinutos(regra.hora_fim);
      if (inicioMin === null || fimMin === null || fimMin <= inicioMin) continue;

      for (let cursor = inicioMin; cursor < fimMin; cursor += 60) {
        const hora = `${String(Math.floor(cursor / 60)).padStart(2, "0")}:${String(cursor % 60).padStart(2, "0")}`;
        const horaFim = `${String(Math.floor((cursor + 60) / 60)).padStart(2, "0")}:${String((cursor + 60) % 60).padStart(2, "0")}`;

        const reservasSlot = reservas.filter((reserva) => {
          if (String(reserva.quadra_id) !== String(quadra.id)) return false;
          if (String(reserva.data).slice(0, 10) !== dataISO) return false;
          if (isReservaCancelada(reserva.status)) return false;
          return normalizarHoraHHMM(reserva.hora) === hora;
        });

        const bloqueiosSlot = bloqueiosQuadra.filter((bloqueio) => {
          if (!bloqueio.hora_inicio && !bloqueio.hora_fim) return true;
          const bIni = horaParaMinutos(bloqueio.hora_inicio);
          const bFim = horaParaMinutos(bloqueio.hora_fim);
          if (bIni === null || bFim === null) return false;
          return cursor < bFim && cursor + 60 > bIni;
        });

        const pagas = reservasSlot.filter((reserva) => obterStatusPagamento(reserva) === "PAGO").length;
        const pendentes = reservasSlot.length - pagas;
        const bloqueadas = bloqueiosSlot.length > 0 ? quantidadeQuadras : 0;
        const disponiveis = bloqueiosSlot.length > 0 ? 0 : Math.max(quantidadeQuadras - reservasSlot.length, 0);

        slots.push({
          data: dataISO,
          hora,
          hora_fim: horaFim,
          disponiveis,
          reservadasPagas: pagas,
          reservadasPendentes: pendentes,
          bloqueadas,
          total: quantidadeQuadras,
          reservas: reservasSlot,
          bloqueios: bloqueiosSlot,
          preco_hora: Number(regra.preco_hora ?? regra.valor ?? 0) || 0,
        });
      }
    }

    return slots;
  }, [bloqueiosPorQuadra, regrasPorQuadra, reservas]);

  const avancarMes = () => setMesAtual(new Date(mesAtual.getFullYear(), mesAtual.getMonth() + 1, 1));
  const retrocederMes = () => setMesAtual(new Date(mesAtual.getFullYear(), mesAtual.getMonth() - 1, 1));
  const avancarDia = () => setDataSelecionada((atual) => adicionarDiasISO(atual, 1));
  const retrocederDia = () => setDataSelecionada((atual) => adicionarDiasISO(atual, -1));
  const avancarSemana = () => setDataSelecionada((atual) => adicionarDiasISO(atual, 7));
  const retrocederSemana = () => setDataSelecionada((atual) => adicionarDiasISO(atual, -7));

  const irParaHoje = () => {
    const hojeISO = dataISOHojeLocal();
    const hoje = new Date(`${hojeISO}T12:00:00`);
    setDataSelecionada(hojeISO);
    setMesAtual(new Date(hoje.getFullYear(), hoje.getMonth(), 1));
    setDiaClicado(null);
  };

  const abrirModal = (dadosReserva) => {
    setReservaSelecionada(dadosReserva);
    setModalAberto(true);
  };

  const fecharModal = () => {
    setModalAberto(false);
    setReservaSelecionada(null);
  };

  const handleMudanca = async () => {
    await carregarReservas(periodoAtual);
  };

  const renderSlotsDoDia = (dataISO) => {
    if (carregandoEstrutura) {
      return <LoadingSpinner mensagem="Carregando horários..." />;
    }

    if (!quadras.length) {
      return <EmptyState titulo="Nenhuma quadra encontrada" descricao="Cadastre suas quadras em Configurações para começar." />;
    }

    const quadrasAtivas = quadras.filter((quadra) => String(quadra.status || "").toLowerCase() === "ativa");

    if (!quadrasAtivas.length) {
      return <EmptyState titulo="Nenhuma quadra ativa" descricao="Reative pelo menos uma quadra para visualizar reservas." />;
    }

    return (
      <div className="rv-groups">
        {quadrasAtivas.map((quadra) => (
          <GrupoQuadras
            key={quadra.id}
            quadra={quadra}
            slotsAgregados={gerarSlotsDaQuadra(quadra, dataISO)}
            dataISO={dataISO}
            onAbrirModal={abrirModal}
          />
        ))}
      </div>
    );
  };

  const renderDetalhesDoDia = (dataISO) => (
    <div>
      <button type="button" className="rv-back-btn" onClick={() => setDiaClicado(null)}>← Voltar</button>
      <h3 className="rv-day-title">Horários de {formatarDataBR(dataISO)}</h3>
      {renderSlotsDoDia(dataISO)}
    </div>
  );

  const renderVisualizacaoSemanal = () => {
    if (diaClicado) return renderDetalhesDoDia(diaClicado);

    const inicioSemanaISO = obterInicioSemanaISO(dataSelecionada);
    const diasSemana = [];

    for (let i = 0; i < 7; i += 1) {
      const dataISO = adicionarDiasISO(inicioSemanaISO, i);
      const reservasDoDia = reservasPorData.get(dataISO) || [];
      diasSemana.push({
        dia: Number(dataISO.slice(8, 10)),
        data: dataISO,
        nomeDia: getNomeDiaSemana(dataISO),
        temRegras: dataTemRegras(dataISO),
        quantidadeReservas: reservasDoDia.length,
      });
    }

    return (
      <div>
        <div className="rv-calendar-header">
          {DIAS_SEMANA.map((d) => <div key={d} className="rv-calendar-header-cell">{d}</div>)}
        </div>
        <div className="rv-calendar-grid">
          {diasSemana.map((dia) => {
            if (!dia.temRegras) {
              return (
                <div key={dia.data} className="rv-calendar-day rv-calendar-day--disabled">
                  <div className="rv-calendar-day-label">{dia.nomeDia}</div>
                  <div className="rv-calendar-day-num" style={{ color: "var(--color-text-muted)" }}>{dia.dia}</div>
                  <div className="rv-calendar-day-sub">Sem regras</div>
                </div>
              );
            }

            return (
              <button
                key={dia.data}
                type="button"
                className={`rv-calendar-day${dia.quantidadeReservas > 0 ? " rv-calendar-day--has-reservas" : ""}`}
                onClick={() => setDiaClicado(dia.data)}
              >
                <div className="rv-calendar-day-label">{dia.nomeDia}</div>
                <div className="rv-calendar-day-num">{dia.dia}</div>
                {dia.quantidadeReservas > 0 ? (
                  <div className="rv-calendar-day-count">
                    {dia.quantidadeReservas} reserva{dia.quantidadeReservas !== 1 ? "s" : ""}
                  </div>
                ) : null}
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  const renderVisualizacaoMensal = () => {
    if (diaClicado) return renderDetalhesDoDia(diaClicado);

    const ano = mesAtual.getFullYear();
    const mes = mesAtual.getMonth();
    const primeiroDia = new Date(ano, mes, 1, 12, 0, 0, 0);
    const ultimoDia = new Date(ano, mes + 1, 0, 12, 0, 0, 0);
    const diasNoMes = ultimoDia.getDate();
    const diaInicialSemana = primeiroDia.getDay();

    const dias = [];
    for (let i = 0; i < diaInicialSemana; i += 1) dias.push(null);

    for (let dia = 1; dia <= diasNoMes; dia += 1) {
      const dataISO = `${ano}-${String(mes + 1).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
      const reservasDoDia = reservasPorData.get(dataISO) || [];
      dias.push({
        dia,
        data: dataISO,
        temRegras: dataTemRegras(dataISO),
        quantidadeReservas: reservasDoDia.length,
      });
    }

    return (
      <div>
        <div className="rv-calendar-header">
          {DIAS_SEMANA.map((d) => <div key={d} className="rv-calendar-header-cell">{d}</div>)}
        </div>
        <div className="rv-calendar-grid">
          {dias.map((dia, index) => {
            if (!dia) return <div key={`empty-${index}`} />;

            if (!dia.temRegras) {
              return (
                <div key={dia.data} className="rv-calendar-day rv-calendar-day--disabled">
                  <div className="rv-calendar-day-num" style={{ color: "var(--color-text-muted)" }}>{dia.dia}</div>
                  <div className="rv-calendar-day-sub">Sem regras</div>
                </div>
              );
            }

            return (
              <button
                key={dia.data}
                type="button"
                className={`rv-calendar-day${dia.quantidadeReservas > 0 ? " rv-calendar-day--has-reservas" : ""}`}
                onClick={() => setDiaClicado(dia.data)}
              >
                <div className="rv-calendar-day-num">{dia.dia}</div>
                {dia.quantidadeReservas > 0 ? (
                  <div className="rv-calendar-day-count">{dia.quantidadeReservas}</div>
                ) : null}
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div className="page">
      <h2 className="page-title">Reservas</h2>
      <p className="rv-subtitle">Visualize e gerencie todas as reservas de todas as suas quadras</p>

      <div className="rv-wrapper">
        <ErrorMessage mensagem={erro} onDismiss={() => setErro("")} />

        <div className="rv-controls">
          <div className="rv-mode-tabs">
            {["dia", "semana", "mes"].map((modo) => (
              <button
                key={modo}
                type="button"
                className={`rv-mode-tab${modoVisualizacao === modo ? " rv-mode-tab--active" : ""}`}
                onClick={() => { setModoVisualizacao(modo); setDiaClicado(null); }}
              >
                {modo === "dia" ? "Dia" : modo === "semana" ? "Semana" : "Mês"}
              </button>
            ))}
          </div>

          <div className="rv-nav">
            {modoVisualizacao === "dia" ? (
              <>
                <button type="button" className="rv-nav-btn" onClick={retrocederDia}>←</button>
                <input type="date" className="rv-date-input" value={dataSelecionada} onChange={(e) => setDataSelecionada(e.target.value)} />
                <button type="button" className="rv-nav-btn" onClick={avancarDia}>→</button>
                <button type="button" className="rv-nav-btn" onClick={irParaHoje}>Hoje</button>
              </>
            ) : null}

            {modoVisualizacao === "semana" ? (
              <>
                <button type="button" className="rv-nav-btn" onClick={retrocederSemana}>←</button>
                <button type="button" className="rv-nav-btn" onClick={irParaHoje}>Hoje</button>
                <button type="button" className="rv-nav-btn" onClick={avancarSemana}>→</button>
              </>
            ) : null}

            {modoVisualizacao === "mes" ? (
              <>
                <button type="button" className="rv-nav-btn" onClick={retrocederMes}>←</button>
                <div className="rv-nav-label">{getNomeMes(mesAtual.getMonth())} {mesAtual.getFullYear()}</div>
                <button type="button" className="rv-nav-btn" onClick={avancarMes}>→</button>
                <button type="button" className="rv-nav-btn" onClick={irParaHoje}>Hoje</button>
              </>
            ) : null}
          </div>
        </div>

        {carregando ? (
          <LoadingSpinner mensagem="Carregando reservas..." />
        ) : (
          <>
            {modoVisualizacao === "dia" ? renderSlotsDoDia(dataSelecionada) : null}
            {modoVisualizacao === "semana" ? renderVisualizacaoSemanal() : null}
            {modoVisualizacao === "mes" ? renderVisualizacaoMensal() : null}
          </>
        )}
      </div>

      {modalAberto ? (
        <DetalhesReservaModal
          aberto={modalAberto}
          onFechar={fecharModal}
          reserva={reservaSelecionada}
          reservas={reservaSelecionada?.todasReservas}
          onCancelado={handleMudanca}
          onCriada={handleMudanca}
        />
      ) : null}
    </div>
  );
};

export default GestorReservasPage;
